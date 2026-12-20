#!/usr/bin/env node
// Regenerate the seed workflow packages from real DeepSeek Flow document-workflow calls.
//
// Pipeline for every seed in seed-flows.mjs (using the plugin, not a mock):
//   createScaffoldFlow -> normalizeDocumentFlow -> writeFlowDocuments
//   -> loadFlowDocuments({ policy: "prefer-flow" }) -> buildWorkflowPackage
//   -> workflows/<id>/<version>.json, then scripts/build-index.mjs
//
// Usage:
//   node scripts/seeds/generate-seeds.mjs [--plugin <dir>] [--out <dir>] [--keep-workspaces]
//
// Exit codes: 0 success; 1 validation/vendor/build failure; 2 usage or internal error.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { parseCliArgs } from "../lib/catalog.mjs";
import { SEEDS } from "./seed-flows.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..", "..");
const VENDOR_DIR = path.join(REPO_ROOT, "scripts", "vendor");

const HELP = `Regenerate the seed workflow packages and index.json.

Usage:
  node scripts/seeds/generate-seeds.mjs [--plugin <dir>] [--out <dir>] [--keep-workspaces]

Options:
  --plugin <dir>       DeepSeek Flow plugin checkout containing lib/document-workflow.js and
                       lib/hub-protocol.js. Defaults to $DEEPSEEK_FLOW_PLUGIN, then
                       ../dsh-deepseek-flow next to this repository.
  --out <dir>          Repository root to write workflows/ and index.json into (default: this
                       repository). A custom root must already contain scripts/vendor/.
  --keep-workspaces    Keep the temporary document workspaces and print their paths for inspection.
  --help               Show this help.

The generator first verifies that scripts/vendor/ is byte-identical to the plugin's lib/ files
listed in scripts/vendor/manifest.json, so packages are generated and validated against the
same protocol the Hub accepts.`

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function list(value) {
  return value ? value.join(", ") : "(none)";
}

async function verifyVendorMatchesPlugin(pluginRoot) {
  const manifest = JSON.parse(await readFile(path.join(VENDOR_DIR, "manifest.json"), "utf8"));
  const problems = [];
  for (const [name, expected] of Object.entries(manifest.files)) {
    const vendorBytes = await readFile(path.join(VENDOR_DIR, name));
    let upstreamBytes;
    try {
      upstreamBytes = await readFile(path.join(pluginRoot, "lib", name));
    } catch (error) {
      problems.push(`${name}: cannot read ${path.join(pluginRoot, "lib", name)} (${error?.code ?? error})`);
      continue;
    }
    const vendorHash = sha256(vendorBytes);
    const upstreamHash = sha256(upstreamBytes);
    if (vendorBytes.byteLength !== expected.bytes || vendorHash !== expected.sha256) {
      problems.push(`${name}: vendored copy does not match scripts/vendor/manifest.json (${vendorBytes.byteLength} bytes, ${vendorHash})`);
    }
    if (upstreamHash !== vendorHash || upstreamBytes.byteLength !== vendorBytes.byteLength) {
      problems.push(`${name}: scripts/vendor/${name} is not byte-identical to the plugin's lib/${name} (plugin: ${upstreamBytes.byteLength} bytes, ${upstreamHash})`);
    }
  }
  if (problems.length > 0) {
    throw new Error(`Vendored protocol and plugin disagree:\n- ${problems.join("\n- ")}\nRefresh scripts/vendor/ (manifest.json + SOURCE.md) before generating seeds.`);
  }
  return Object.keys(manifest.files).length;
}

async function generateSeed(seed, { doc, hub, outRoot, pluginRoot, keepWorkspaces, workspaceRoot }) {
  const seedDir = path.join(HERE, seed.readmeFile);
  const readme = (await readFile(seedDir, "utf8")).replace(/\r\n/g, "\n").trim();
  const metadata = {
    workflowId: seed.id,
    name: seed.metadata.name,
    version: seed.version,
    description: seed.metadata.description,
    readme,
    category: seed.metadata.category,
    tags: seed.metadata.tags,
    license: seed.metadata.license,
  };
  const metadataErrors = hub.validateUploadMetadata(metadata);
  if (metadataErrors.length > 0) throw new Error(`${seed.id}: invalid seed metadata:\n- ${metadataErrors.join("\n- ")}`);

  // 1. Real document workflow authoring through the plugin's public helpers.
  const scaffold = doc.createScaffoldFlow({
    id: seed.id,
    name: seed.metadata.name,
    description: seed.metadata.description,
    language: "en",
    steps: seed.scaffold.steps,
    connections: seed.scaffold.connections,
    rsi: seed.scaffold.rsi,
  });
  const normalized = doc.normalizeDocumentFlow(scaffold, { storageRoot: workspaceRoot, scope: "hub-seed-authoring" });
  const written = await doc.writeFlowDocuments(normalized);
  const loaded = await doc.loadFlowDocuments(written, { policy: "prefer-flow" });

  // 2. Prove the documents exist on disk and the loaded flow carries their content.
  const workflowDocAbs = path.join(loaded.docRoot, loaded.workflowDoc);
  const workflowOnDisk = await readFile(workflowDocAbs, "utf8");
  if (workflowOnDisk.trimEnd() !== String(loaded.workflowContent).trimEnd()) {
    throw new Error(`${seed.id}: WORKFLOW.md round-trip mismatch after loadFlowDocuments({ policy: "prefer-flow" })`);
  }
  const docPaths = [];
  for (const node of loaded.nodes) {
    const rel = loaded.docs?.[node.id];
    if (!rel) throw new Error(`${seed.id}: no STEP.md binding for node ${node.id}`);
    const content = await readFile(path.join(loaded.docRoot, rel), "utf8");
    if (!content.trim()) throw new Error(`${seed.id}: empty document for node ${node.id}: ${rel}`);
    const embedded = node.data?.prompt ?? node.data?.instructions ?? "";
    if (!embedded.trim()) throw new Error(`${seed.id}: loaded flow node ${node.id} has no embedded instructions`);
    docPaths.push({ node: node.id, path: rel, bytes: Buffer.byteLength(content, "utf8") });
  }
  if (docPaths.length !== loaded.nodes.length) throw new Error(`${seed.id}: document count does not match node count`);

  // 3. Package with the authoritative protocol and write canonical bytes.
  const pkg = hub.buildWorkflowPackage({
    flow: loaded,
    metadata,
    author: seed.author,
    publishedAt: seed.publishedAt,
    minPluginVersion: seed.minPluginVersion,
  });
  const text = hub.packageText(pkg);
  const bytes = Buffer.from(text, "utf8");
  if (bytes.byteLength > hub.HUB_LIMITS.packageBytes) {
    throw new Error(`${seed.id}: package is ${bytes.byteLength} bytes, above the ${hub.HUB_LIMITS.packageBytes}-byte limit`);
  }
  // No local authoring state may leak into a published package.
  for (const forbidden of [workspaceRoot, loaded.docRoot, "hub-seed-authoring"]) {
    if (forbidden && text.includes(forbidden)) throw new Error(`${seed.id}: package unexpectedly contains local authoring path ${forbidden}`);
  }
  for (const localKey of ['"docRoot"', '"docPath"', '"workspace"', '"workflowStructureSignature"', '"documentBase"', '"skillName": "",']) {
    if (text.includes(localKey)) throw new Error(`${seed.id}: package unexpectedly contains local-only field ${localKey}`);
  }

  const relPath = `workflows/${seed.id}/${seed.version}.json`;
  const target = path.join(outRoot, ...relPath.split("/"));
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);

  // 4. Validate the published bytes with the same vendored protocol the Hub CI uses.
  const reread = await readFile(target);
  const validationErrors = hub.validateWorkflowPackage(JSON.parse(reread.toString("utf8")));
  if (validationErrors.length > 0) throw new Error(`${seed.id}: generated package fails protocol validation:\n- ${validationErrors.join("\n- ")}`);

  return {
    id: seed.id,
    version: seed.version,
    path: relPath,
    bytes: bytes.byteLength,
    checksum: sha256(bytes),
    nodes: loaded.nodes.length,
    docs: docPaths.length,
    workflowBytes: Buffer.byteLength(workflowOnDisk, "utf8"),
    pinnedPlugin: `v${seed.minPluginVersion}`,
    readmeBytes: Buffer.byteLength(readme, "utf8"),
  };
}

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2), {
    valueFlags: ["--plugin", "--out"],
    booleanFlags: ["--keep-workspaces", "--help"],
  });
  if (parsed.error) {
    process.stderr.write(`generate-seeds: ${parsed.error}\nTry \`node scripts/seeds/generate-seeds.mjs --help\`.\n`);
    process.exitCode = 2;
    return;
  }
  const { options } = parsed;
  if (options.help) {
    process.stdout.write(`${HELP}\n`);
    return;
  }
  const pluginRoot = path.resolve(options.plugin ?? process.env.DEEPSEEK_FLOW_PLUGIN ?? path.resolve(REPO_ROOT, "..", "dsh-deepseek-flow"));
  const outRoot = path.resolve(options.out ?? REPO_ROOT);
  const keepWorkspaces = options["keep-workspaces"] === true;

  const checked = await verifyVendorMatchesPlugin(pluginRoot);
  process.stdout.write(`Vendored protocol matches plugin at ${pluginRoot} (${checked} files byte-identical).\n`);

  const doc = await import(pathToFileURL(path.join(pluginRoot, "lib", "document-workflow.js")).href);
  const hub = await import(pathToFileURL(path.join(pluginRoot, "lib", "hub-protocol.js")).href);
  for (const required of ["createScaffoldFlow", "normalizeDocumentFlow", "writeFlowDocuments", "loadFlowDocuments"]) {
    if (typeof doc[required] !== "function") throw new Error(`Plugin ${pluginRoot} does not export ${required} from lib/document-workflow.js`);
  }

  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "dsh-hub-seed-authoring-"));
  const results = [];
  try {
    for (const seed of SEEDS) {
      const result = await generateSeed(seed, { doc, hub, outRoot, pluginRoot, keepWorkspaces, workspaceRoot });
      results.push(result);
      process.stdout.write(`  + ${result.id}@${result.version} -> ${result.path} (${result.bytes} bytes, ${result.nodes} nodes / ${result.docs} step docs, WORKFLOW.md ${result.workflowBytes} bytes, sha256 ${result.checksum})\n`);
    }
  } finally {
    if (keepWorkspaces) process.stdout.write(`Kept authoring workspaces under: ${workspaceRoot}\n`);
    else await rm(workspaceRoot, { recursive: true, force: true });
  }

  // 5. Build index.json from every package present in the output repository (not only seeds).
  process.stdout.write("Building index.json from workflows/ ...\n");
  const build = spawnSync(process.execPath, [path.join(REPO_ROOT, "scripts", "build-index.mjs"), "--root", outRoot], { stdio: "inherit" });
  if (build.error) throw build.error;
  if (build.status !== 0) {
    process.stderr.write(`generate-seeds: packages were written, but build-index failed with exit code ${build.status}. Fix the reported errors and rerun \`node scripts/build-index.mjs --root "${outRoot}"\`.\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`Done: ${results.length} seed package(s) written to ${outRoot}.\n`);
}

try {
  await main();
} catch (error) {
  process.stderr.write(`generate-seeds: ${error?.stack ?? error}\n`);
  process.exitCode = 1;
}
