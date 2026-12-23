#!/usr/bin/env node
// Dependency-free protocol and tooling tests for the DeepSeek Flow Hub.
//
//   node scripts/test.mjs
//
// Every mutation test runs against a throwaway copy of the published catalog,
// so the tests never touch the real index, packages, or vendored protocol.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  HUB_CATEGORIES,
  HUB_LICENSES,
  HUB_PROTOCOL,
  HUB_REPOSITORY,
  packageText,
  validateHubIndex,
  validateWorkflowPackage,
} from "./vendor/hub-protocol.js";
import {
  REPO_ROOT,
  canonicalIndexText,
  formatIssues,
  planIndexBuild,
  sha256Hex,
  validateRepository,
} from "./lib/catalog.mjs";
import registerReleaseStatsTests from "./test-release-stats.mjs";
import * as hubSearch from "../site/hub-search.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VALIDATE = path.join(HERE, "validate.mjs");
const BUILD = path.join(HERE, "build-index.mjs");
const PACKAGE_AT = "2026-12-21T02:35:00.000Z";
const SEED_VERSION = "1.0.1";
const SEED_MIN_PLUGIN_VERSION = "0.11.1";

const SEEDS = {
  "source-backed-research-brief": {
    name: "Source-Backed Research Brief",
    category: "research",
    license: "MITNC-1.0",
    nodes: 9,
    gate: "sufficiency",
    branches: { true: "draft", false: "close-gaps" },
  },
  "release-readiness-review": {
    name: "Release Readiness Review",
    category: "engineering",
    license: "MITNC-1.0",
    nodes: 9,
    gate: "gate",
    branches: { true: "decision", false: "remediation" },
  },
  "meeting-to-action-brief": {
    name: "Meeting-to-Action Brief",
    category: "writing",
    license: "MITNC-1.0",
    nodes: 7,
    gate: null,
    branches: null,
  },
};

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const tempRoots = [];
registerReleaseStatsTests(test);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function makeFixture() {
  const root = await mkdtemp(path.join(tmpdir(), "dsh-hub-test-"));
  tempRoots.push(root);
  await cp(path.join(REPO_ROOT, "index.json"), path.join(root, "index.json"));
  await cp(path.join(REPO_ROOT, "workflows"), path.join(root, "workflows"), { recursive: true });
  await mkdir(path.join(root, "scripts"), { recursive: true });
  await cp(path.join(REPO_ROOT, "scripts", "vendor"), path.join(root, "scripts", "vendor"), { recursive: true });
  return root;
}

/** A fixture with workflows + vendored scripts and no index.json yet. */
async function makeWorkflowsOnlyFixture() {
  const root = await mkdtemp(path.join(tmpdir(), "dsh-hub-test-fresh-"));
  tempRoots.push(root);
  await cp(path.join(REPO_ROOT, "workflows"), path.join(root, "workflows"), { recursive: true });
  await mkdir(path.join(root, "scripts"), { recursive: true });
  await cp(path.join(REPO_ROOT, "scripts", "vendor"), path.join(root, "scripts", "vendor"), { recursive: true });
  return root;
}

const indexPathIn = (root) => path.join(root, "index.json");
const packageRel = (id, version = SEED_VERSION) => `workflows/${id}/${version}.json`;
const packagePathIn = (root, rel) => path.join(root, ...rel.split("/"));

async function readJson(file) {
  return JSON.parse(await readFile(file, "utf8"));
}

async function readIndex(root) {
  return readJson(indexPathIn(root));
}

function latestReleaseTime(index) {
  return Math.max(
    ...index.workflows.flatMap((entry) => entry.versions.map((release) => Date.parse(release.publishedAt))),
  );
}

/** Writes a canonically formatted index so format-only errors never interfere. */
async function writeIndex(root, index) {
  await writeFile(indexPathIn(root), canonicalIndexText(index), "utf8");
}

async function readPkg(root, rel) {
  return readJson(packagePathIn(root, rel));
}

/** Writes a package exactly as the publisher would; returns its index release fields. */
async function writePkg(root, rel, pkg) {
  const text = packageText(pkg);
  const file = packagePathIn(root, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text, "utf8");
  return { size: Buffer.byteLength(text, "utf8"), checksum: sha256Hex(Buffer.from(text, "utf8")) };
}

/**
 * Existing catalog plus a second, valid release 1.1.0 of the research workflow.
 * The updated index is canonical and uses an explicit later generatedAt.
 */
async function makeTwoReleaseFixture() {
  const root = await makeFixture();
  const id = "source-backed-research-brief";
  const baseRel = packageRel(id);
  const next = structuredClone(await readPkg(root, baseRel));

  next.version = "1.1.0";
  next.publishedAt = "2026-12-20T15:05:00.000Z";
  next.readme +=
    "\n\n## What changed in 1.1.0\n\nTightened the verification note and clarified how unresolved claims are recorded in the evidence table.\n";
  next.flow.nodes.find((node) => node.id === "verify").data.prompt +=
    "\n- Mark each unresolved claim with an explicit limitation instead of implying that it was verified.";

  const newRel = packageRel(id, "1.1.0");
  const stats = await writePkg(root, newRel, next);

  const index = await readIndex(root);
  const entry = index.workflows.find((item) => item.id === id);
  entry.latest = "1.1.0";
  entry.versions.push({
    version: "1.1.0",
    publishedAt: next.publishedAt,
    minPluginVersion: next.minPluginVersion,
    path: newRel,
    checksum: stats.checksum,
    size: stats.size,
  });
  index.generatedAt = new Date(latestReleaseTime(index) + 60_000).toISOString();
  await writeIndex(root, index);

  return { root, id, baseRel, newRel, next };
}

function runCli(script, args, { cwd = REPO_ROOT } = {}) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    timeout: 120_000,
  });
  return {
    status: result.status,
    signal: result.signal,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    error: result.error,
  };
}

function expectOk(result, label = "catalog") {
  assert.equal(result.ok, true, `${label} should validate:\n${formatIssues(result.errors, result.warnings)}`);
}

function expectError(result, code, { path: at, pathPrefix, includes = [] } = {}) {
  assert.equal(result.ok, false, `expected validation to fail with ${code}, but it passed`);
  const match = result.errors.find((entry) => {
    if (entry.code !== code) return false;
    if (at !== undefined && entry.path !== at) return false;
    if (pathPrefix !== undefined && !entry.path.startsWith(pathPrefix)) return false;
    const haystack = `${entry.message}\n${entry.hint ?? ""}`;
    return includes.every((fragment) => haystack.includes(fragment));
  });
  assert.ok(
    match,
    `expected an error ${code}${at !== undefined ? ` at ${at}` : pathPrefix !== undefined ? ` at ${pathPrefix}…` : ""} containing ${JSON.stringify(includes)}; got:\n${formatIssues(result.errors, result.warnings)}`,
  );
  return match;
}

function expectCodes(result, codes) {
  assert.equal(result.ok, false, "expected validation to fail, but it passed");
  assert.deepEqual(
    result.errors.map((entry) => entry.code).sort(),
    [...codes].sort(),
    `unexpected error set:\n${formatIssues(result.errors, result.warnings)}`,
  );
  return result;
}

function expectAllCode(result, code, count) {
  assert.equal(result.ok, false, "expected validation to fail, but it passed");
  assert.equal(
    result.errors.length,
    count,
    `expected ${count} error(s), got:\n${formatIssues(result.errors, result.warnings)}`,
  );
  for (const entry of result.errors) assert.equal(entry.code, code, formatIssues(result.errors));
}

// ---------------------------------------------------------------------------
// Published catalog
// ---------------------------------------------------------------------------

test("published catalog validates with zero errors/warnings", async () => {
  const result = await validateRepository(REPO_ROOT);
  expectOk(result);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  const index = await readIndex(REPO_ROOT);
  const releaseCount = index.workflows.reduce((sum, entry) => sum + entry.versions.length, 0);
  assert.equal(result.stats.workflows, index.workflows.length);
  assert.equal(result.stats.releases, releaseCount);
  assert.equal(result.stats.packagesVerified, releaseCount);
  assert.equal((await import("./vendor/hub-protocol.js")).HUB_LIMITS.indexBytes, 2 * 1024 * 1024);
  assert.equal((await import("./vendor/hub-protocol.js")).HUB_LIMITS.packageBytes, 1024 * 1024);

  assert.equal(result.stats.packageBytes, index.workflows.reduce(
    (sum, entry) => sum + entry.versions.reduce((inner, release) => inner + release.size, 0),
    0,
  ));
  assert.equal(result.stats.indexBytes, Buffer.byteLength(await readFile(indexPathIn(REPO_ROOT)), "utf8"));
});

test("index.json is canonical, sorted, and contains only protocol-valid entries", async () => {
  const raw = await readFile(path.join(REPO_ROOT, "index.json"), "utf8");
  const index = JSON.parse(raw);
  assert.equal(raw, canonicalIndexText(index), "index.json must be canonically formatted");
  assert.equal(index.schema, 1);
  assert.equal(index.generatedAt, new Date(index.generatedAt).toISOString(), "generatedAt must be a canonical UTC timestamp");
  assert.ok(index.generatedAt >= PACKAGE_AT, "generatedAt must not precede a release publishedAt");
  const ids = index.workflows.map((entry) => entry.id);
  assert.deepEqual(ids, [...ids].sort(), "workflows must be sorted by id");
  assert.deepEqual(validateHubIndex(index), []);

  const expectedSeedIds = Object.keys(SEEDS).sort();
  for (const id of expectedSeedIds) assert.ok(ids.includes(id), `seed workflow ${id} is missing from the catalog`);
  for (const entry of index.workflows) {
    assert.equal(typeof entry.author.github, "string");
    assert.ok(entry.author.github.length > 0);
    assert.ok(HUB_CATEGORIES.includes(entry.category));
    assert.ok(HUB_LICENSES.includes(entry.license));
    assert.ok(entry.versions.length >= 1);
    assert.equal(entry.versions[entry.versions.length - 1].version, entry.latest);
    for (const release of entry.versions) {
      assert.equal(release.path, `workflows/${entry.id}/${release.version}.json`);
    }
  }
  for (const id of expectedSeedIds) {
    const entry = index.workflows.find((item) => item.id === id);
    assert.deepEqual(entry.author, { github: "kanghelyu" });
    assert.equal(entry.latest, SEED_VERSION);
    assert.equal(entry.versions.length, 1);
    const release = entry.versions[0];
    assert.equal(release.version, SEED_VERSION);
    assert.equal(release.minPluginVersion, SEED_MIN_PLUGIN_VERSION);
    assert.equal(release.publishedAt, PACKAGE_AT);
    assert.equal(release.path, packageRel(entry.id));
  }
});

test("seed packages are real, self-contained, useful workflows with English docs", async () => {
  const index = await readIndex(REPO_ROOT);
  assert.equal(Object.keys(SEEDS).length, 3);

  for (const [id, spec] of Object.entries(SEEDS)) {
    const entry = index.workflows.find((item) => item.id === id);
    assert.ok(entry, `seed ${id} is missing from the catalog`);
    assert.equal(entry.name, spec.name);
    assert.equal(entry.category, spec.category);
    assert.equal(entry.license, spec.license);

    const release = entry.versions[0];
    const raw = await readFile(packagePathIn(REPO_ROOT, release.path), "utf8");
    const pkg = JSON.parse(raw);
    assert.deepEqual(validateWorkflowPackage(pkg), []);
    assert.equal(raw, packageText(pkg), "seed packages must use canonical serialization");
    assert.equal(release.checksum, sha256Hex(Buffer.from(raw, "utf8")));
    assert.equal(release.size, Buffer.byteLength(raw, "utf8"));

    assert.equal(pkg.protocol, HUB_PROTOCOL);
    assert.equal(pkg.id, entry.id);
    assert.equal(pkg.name, entry.name);
    assert.equal(pkg.version, SEED_VERSION);
    assert.equal(pkg.minPluginVersion, SEED_MIN_PLUGIN_VERSION);
    assert.equal(pkg.publishedAt, PACKAGE_AT);
    assert.deepEqual(pkg.author, { github: "kanghelyu" });
    assert.equal(pkg.license, spec.license);
    assert.equal(pkg.category, spec.category);
    assert.deepEqual(pkg.tags, entry.tags);
    assert.ok(pkg.description.length >= 20 && pkg.description.endsWith("."));

    // Flow shape, language, and documentation.
    const { flow } = pkg;
    assert.equal(flow.id, entry.id);
    assert.equal(flow.name, entry.name);
    assert.equal(flow.skillName, entry.id);
    assert.equal(flow.language, "en");
    assert.ok(flow.skillDisplayName.startsWith("DSF-"));
    assert.equal(flow.nodes.length, spec.nodes);
    assert.ok(flow.edges.length >= spec.nodes - 1, "these seeds are connected workflows, at least a chain");
    assert.ok(flow.edges.length <= spec.nodes + 2, "seeds stay lean; gates add only branch routing edges");
    assert.equal(flow.nodes[0].kind, "input");
    assert.equal(flow.nodes[flow.nodes.length - 1].kind, "output");
    assert.deepEqual(Object.keys(flow.docs).sort(), flow.nodes.map((node) => node.id).sort());
    // The protocol stores a STEP.md path binding per node; the substantive
    // execution instructions live in node.data and in workflowContent.
    const docPaths = new Set();
    for (const [nodeId, doc] of Object.entries(flow.docs)) {
      assert.equal(typeof doc, "string", `doc for ${nodeId} must be a string`);
      assert.match(doc, /^[a-z0-9]+(?:-[a-z0-9]+)*\/STEP\.md$/, `doc for ${nodeId} must be a safe STEP.md path`);
      assert.equal(docPaths.has(doc), false, `doc path for ${nodeId} must be unique`);
      docPaths.add(doc);
    }
    for (const node of flow.nodes) {
      if (node.kind === "agent") {
        assert.ok(node.data.prompt.length > 120, `agent node ${node.id} needs a substantive prompt`);
        assert.match(node.data.prompt, /[.!?]\s/, `agent prompt ${node.id} should be prose instructions`);
      } else if (node.kind === "condition") {
        assert.ok(node.data.instructions.length > 80, `condition node ${node.id} needs readable instructions`);
        assert.ok(typeof node.data.gateType === "string" && node.data.gateType.length > 0, `condition node ${node.id} needs a gate type`);
      } else {
        assert.ok(node.data.instructions.trim().length > 0, `node ${node.id} needs instructions`);
      }
    }
    assert.ok(flow.workflowContent.startsWith(`# ${entry.name}\n`));
    assert.ok(flow.workflowContent.includes("## Execution order"));
    for (const docPath of docPaths) {
      assert.ok(flow.workflowContent.includes(`](${docPath})`), `WORKFLOW.md should link ${docPath}`);
    }
    assert.equal(flow.workflowDoc, "WORKFLOW.md");

    // A real agent step carries a substantive, standalone prompt or instruction.
    const agentNodes = flow.nodes.filter((node) => node.kind === "agent");
    assert.ok(agentNodes.length >= 4);
    for (const node of agentNodes) {
      const data = node.data ?? {};
      const body = data.prompt ?? data.instructions;
      assert.equal(typeof body, "string");
      assert.ok(body.trim().length > 120, `agent step ${node.id} prompt is too thin`);
      assert.equal(typeof data.label, "string");
    }

    // Gates, where present, expose both branches.
    if (spec.gate) {
      const gate = flow.nodes.find((node) => node.id === spec.gate);
      assert.ok(gate);
      assert.equal(gate.kind, "condition");
      const branches = {};
      for (const edge of flow.edges.filter((item) => item.source === spec.gate)) {
        branches[edge.sourceHandle] = edge.target;
      }
      assert.deepEqual(branches, spec.branches);
    } else {
      assert.equal(flow.nodes.some((node) => node.kind === "condition"), false);
    }

    // Readme: install path, versions, license, privacy.
    const { readme } = pkg;
    assert.ok(readme.includes(`# ${spec.name}`));
    assert.ok(readme.includes("DeepSeek Flow Studio"));
    assert.ok(readme.includes("Workflow Hub"));
    assert.ok(readme.includes(SEED_VERSION));
    assert.ok(readme.includes(SEED_MIN_PLUGIN_VERSION));
    assert.ok(readme.includes(spec.license));
    assert.ok(readme.toLowerCase().includes("opt-in"));
    assert.ok(/privacy|secret/i.test(readme));

    // No authoring-machine residue may leak into published bytes.
    for (const forbidden of [
      "dsh-hub-seed-authoring",
      "AppData",
      "Users\\\\",
      '"docRoot"',
      '"workspaceRoot"',
      "C:\\\\",
    ]) {
      assert.equal(raw.includes(forbidden), false, `${entry.id} leaks forbidden text: ${forbidden}`);
    }
  }
});

test("each seed has distinct identity, category mix, and MITNC-1.0 license", async () => {
  const index = await readIndex(REPO_ROOT);
  const seeds = Object.keys(SEEDS).map((id) => index.workflows.find((entry) => entry.id === id));
  assert.ok(seeds.every(Boolean), "all seed workflows must remain in the catalog");
  assert.equal(new Set(seeds.map((entry) => entry.id)).size, 3);
  assert.ok(seeds.every((entry) => entry.license === "MITNC-1.0"));
  assert.deepEqual(HUB_LICENSES, ["MITNC-1.0", "MIT", "Apache-2.0", "CC-BY-4.0"]);
  assert.deepEqual(
    [...new Set(seeds.map((entry) => entry.category))].sort(),
    ["engineering", "research", "writing"],
  );
  for (const entry of index.workflows) {
    assert.ok(entry.tags.length > 0);
    assert.equal(new Set(entry.tags).size, entry.tags.length, "tags must be unique");
  }
});

// ---------------------------------------------------------------------------
// Index validity
// ---------------------------------------------------------------------------

test("missing index.json -> INDEX_MISSING with build guidance", async () => {
  const root = await makeFixture();
  await rm(indexPathIn(root));
  const result = await validateRepository(root);
  expectCodes(result, ["INDEX_MISSING"]);
  expectError(result, "INDEX_MISSING", { path: "index.json", includes: ["build-index.mjs"] });
});

test("malformed JSON and a UTF-8 BOM are rejected as INDEX_INVALID_JSON", async () => {
  const root = await makeFixture();
  const validText = await readFile(indexPathIn(root), "utf8");

  await writeFile(indexPathIn(root), '{ "schema": 1, "generatedAt": ', "utf8");
  let result = await validateRepository(root);
  expectCodes(result, ["INDEX_INVALID_JSON"]);
  expectError(result, "INDEX_INVALID_JSON", { path: "index.json" });

  const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(validText, "utf8")]);
  await writeFile(indexPathIn(root), bom);
  result = await validateRepository(root);
  expectCodes(result, ["INDEX_INVALID_JSON"]);
  assert.match(formatIssues(result.errors), /BOM|byte order mark/i);
});

test("wrong index schema and unknown root fields -> INDEX_PROTOCOL", async () => {
  const root = await makeFixture();
  const index = await readIndex(root);
  index.schema = 2;
  index.unexpectedRootField = true;
  await writeIndex(root, index);
  const result = await validateRepository(root);
  expectAllCode(result, "INDEX_PROTOCOL", result.errors.length);
  assert.ok(result.errors.length >= 2);
  const text = formatIssues(result.errors);
  assert.match(text, /schema/);
  assert.match(text, /unknown field "unexpectedRootField"/);
});

test("unsorted workflows array -> INDEX_ORDER", async () => {
  const root = await makeFixture();
  const index = await readIndex(root);
  index.workflows.reverse();
  await writeIndex(root, index);
  const result = await validateRepository(root);
  expectCodes(result, ["INDEX_ORDER"]);
  const entry = expectError(result, "INDEX_ORDER", { path: "index.json" });
  assert.match(entry.message, /meeting-to-action-brief/);
  assert.match(entry.message, /release-readiness-review/);
});

test("unsorted versions array -> INDEX_VERSION_ORDER", async () => {
  const { root, id } = await makeTwoReleaseFixture();
  expectOk(await validateRepository(root), "two-release fixture");

  const index = await readIndex(root);
  index.workflows.find((entry) => entry.id === id).versions.reverse();
  await writeIndex(root, index);
  const result = await validateRepository(root);
  expectCodes(result, ["INDEX_VERSION_ORDER"]);
  expectError(result, "INDEX_VERSION_ORDER", {
    pathPrefix: "index.json",
    includes: ["ascending semantic-version order", "1.1.0, 1.0.1"],
  });
});

test("latest must name the highest published version", async () => {
  const { root, id } = await makeTwoReleaseFixture();
  const index = await readIndex(root);
  index.workflows.find((entry) => entry.id === id).latest = SEED_VERSION;
  await writeIndex(root, index);
  const result = await validateRepository(root);
  expectAllCode(result, "INDEX_PROTOCOL", 1);
  expectError(result, "INDEX_PROTOCOL", { path: "index.json", includes: ["latest", "1.1.0"] });
});

test("latest must be strict semantic versioning even when a valid release exists", async () => {
  const { root, id } = await makeTwoReleaseFixture();
  const index = await readIndex(root);
  index.workflows.find((entry) => entry.id === id).latest = "1.1";
  await writeIndex(root, index);
  const result = await validateRepository(root);
  expectAllCode(result, "INDEX_PROTOCOL", 1);
  expectError(result, "INDEX_PROTOCOL", { path: "index.json", includes: ["latest", "strict semantic versioning"] });
});

test("duplicate workflow ids and duplicate versions are rejected", async () => {
  const root = await makeFixture();
  const index = await readIndex(root);
  index.workflows.push(structuredClone(index.workflows[0]));
  await writeIndex(root, index);
  let result = await validateRepository(root);
  assert.equal(result.ok, false);
  assert.ok(result.errors.every((entry) => entry.code === "INDEX_PROTOCOL"));
  const duplicateIdText = formatIssues(result.errors);
  assert.match(duplicateIdText, /duplicate workflow id/);

  const other = await makeFixture();
  const otherIndex = await readIndex(other);
  otherIndex.workflows[0].versions.push(structuredClone(otherIndex.workflows[0].versions[0]));
  await writeIndex(other, otherIndex);
  result = await validateRepository(other);
  assert.equal(result.ok, false);
  assert.ok(result.errors.every((entry) => entry.code === "INDEX_PROTOCOL"));
  assert.match(formatIssues(result.errors), /duplicate versions are not allowed/);
});

test("non-canonical generatedAt -> INDEX_TIMESTAMP", async () => {
  const root = await makeFixture();
  const index = await readIndex(root);
  index.generatedAt = "2026-12-20T15:00:00Z";
  await writeIndex(root, index);
  const result = await validateRepository(root);
  expectCodes(result, ["INDEX_TIMESTAMP"]);
  expectError(result, "INDEX_TIMESTAMP", { path: "index.json" });
});

test("generatedAt older than a release publishedAt -> INDEX_GENERATED_AT", async () => {
  const root = await makeFixture();
  const index = await readIndex(root);
  index.generatedAt = new Date(Date.parse(PACKAGE_AT) - 1000).toISOString();
  await writeIndex(root, index);
  const result = await validateRepository(root);
  expectAllCode(result, "INDEX_GENERATED_AT", index.workflows.length);
  for (const entry of result.errors) {
    assert.match(entry.message, /older than/);
    assert.match(entry.message, /publishedAt/);
  }
  assert.ok(result.errors.some((entry) => entry.message.includes(PACKAGE_AT)));
});

test("non-canonical release publishedAt -> RELEASE_TIMESTAMP (plus index metadata mismatch)", async () => {
  const root = await makeFixture();
  const index = await readIndex(root);
  index.generatedAt = new Date(latestReleaseTime(index) + 60_000).toISOString();
  const nonCanonicalPublishedAt = PACKAGE_AT.replace(".000Z", "Z");
  index.workflows.find((item) => item.id === "meeting-to-action-brief").versions[0].publishedAt = nonCanonicalPublishedAt;
  await writeIndex(root, index);

  const result = await validateRepository(root);
  expectCodes(result, ["RELEASE_TIMESTAMP", "PACKAGE_INDEX_MISMATCH"]);
  expectError(result, "RELEASE_TIMESTAMP", { pathPrefix: "index.json", includes: [nonCanonicalPublishedAt] });
  expectError(result, "PACKAGE_INDEX_MISMATCH", {
    path: packageRel("meeting-to-action-brief"),
    includes: ["publishedAt", nonCanonicalPublishedAt, PACKAGE_AT],
  });
});

// ---------------------------------------------------------------------------
// Package bytes, hashes, sizes
// ---------------------------------------------------------------------------

test("a modified package byte triggers checksum and size mismatches", async () => {
  const root = await makeFixture();
  const rel = packageRel("source-backed-research-brief");
  const file = packagePathIn(root, rel);
  const original = await readFile(file, "utf8");
  await writeFile(file, `${original} `, "utf8");

  const result = await validateRepository(root);
  expectCodes(result, ["PACKAGE_CHECKSUM_MISMATCH", "PACKAGE_SIZE_MISMATCH"]);
  for (const code of ["PACKAGE_CHECKSUM_MISMATCH", "PACKAGE_SIZE_MISMATCH"]) {
    const error = expectError(result, code, { path: rel });
    assert.match(error.hint ?? "", /build-index/i);
  }
  const rawSizeError = result.errors.find((entry) => entry.code === "PACKAGE_SIZE_MISMATCH");
  const originalBytes = Buffer.byteLength(original, "utf8");
  assert.match(rawSizeError.message, new RegExp(`lists size ${originalBytes} bytes`));
  assert.match(rawSizeError.message, new RegExp(`file is ${originalBytes + 1} bytes`));
});

test("index checksum mismatch alone is reported against the index", async () => {
  const root = await makeFixture();
  const index = await readIndex(root);
  const entry = index.workflows.find((item) => item.id === "source-backed-research-brief");
  const release = entry.versions[0];
  release.checksum = "0".repeat(64);
  await writeIndex(root, index);

  const result = await validateRepository(root);
  expectCodes(result, ["PACKAGE_CHECKSUM_MISMATCH"]);
  const error = expectError(result, "PACKAGE_CHECKSUM_MISMATCH", { path: release.path });
  assert.ok(error.message.includes("0".repeat(64)));
  assert.ok(!error.message.includes("expected 0".repeat(2)));
});

test("index size mismatch alone is reported against the index", async () => {
  const root = await makeFixture();
  const index = await readIndex(root);
  const release = index.workflows.find((item) => item.id === "source-backed-research-brief").versions[0];
  const expectedSize = release.size;
  release.size = expectedSize + 1;
  await writeIndex(root, index);

  const result = await validateRepository(root);
  expectCodes(result, ["PACKAGE_SIZE_MISMATCH"]);
  const error = expectError(result, "PACKAGE_SIZE_MISMATCH", { path: release.path });
  assert.match(error.message, new RegExp(`lists size ${expectedSize + 1} bytes`));
  assert.match(error.message, new RegExp(`file is ${expectedSize} bytes`));
});

// ---------------------------------------------------------------------------
// Index-vs-package metadata consistency
// ---------------------------------------------------------------------------

test("entry metadata drift (name, author.name) -> PACKAGE_INDEX_MISMATCH", async () => {
  const root = await makeFixture();
  const index = await readIndex(root);
  const entry = index.workflows.find((item) => item.id === "release-readiness-review");
  entry.name = "Release Readiness Review (edited)";
  entry.author.name = "Kang Helyu";
  await writeIndex(root, index);

  const result = await validateRepository(root);
  expectCodes(result, ["PACKAGE_INDEX_MISMATCH", "PACKAGE_INDEX_MISMATCH"]);
  expectError(result, "PACKAGE_INDEX_MISMATCH", {
    path: packageRel(entry.id),
    includes: ["name", "Release Readiness Review (edited)"],
  });
  expectError(result, "PACKAGE_INDEX_MISMATCH", {
    path: packageRel(entry.id),
    includes: ["author.name", "Kang Helyu"],
  });
});

test("tag order and release minPluginVersion drift -> PACKAGE_INDEX_MISMATCH", async () => {
  const root = await makeFixture();
  const index = await readIndex(root);
  const entry = index.workflows.find((item) => item.id === "source-backed-research-brief");
  const originalTags = [...entry.tags];
  entry.tags = [...originalTags].reverse();
  await writeIndex(root, index);

  let result = await validateRepository(root);
  expectCodes(result, ["PACKAGE_INDEX_MISMATCH"]);
  expectError(result, "PACKAGE_INDEX_MISMATCH", {
    path: packageRel(entry.id),
    includes: ["tags", "citations", "research"],
  });

  entry.tags = originalTags;
  entry.versions[0].minPluginVersion = "0.9.0";
  await writeIndex(root, index);
  result = await validateRepository(root);
  expectCodes(result, ["PACKAGE_INDEX_MISMATCH"]);
  expectError(result, "PACKAGE_INDEX_MISMATCH", {
    path: packageRel(entry.id),
    includes: ["minPluginVersion", "0.9.0", "0.11.1"],
  });
});

// ---------------------------------------------------------------------------
// Whole-package protocol validation
// ---------------------------------------------------------------------------

test("an invalid package fails protocol validation even when index fingerprint is refreshed", async () => {
  const root = await makeFixture();
  const rel = packageRel("source-backed-research-brief");
  const pkg = await readPkg(root, rel);
  pkg.flow.skillName = "another-skill";
  const stats = await writePkg(root, rel, pkg);
  const index = await readIndex(root);
  Object.assign(index.workflows.find((item) => item.id === "source-backed-research-brief").versions[0], stats);
  await writeIndex(root, index);

  const result = await validateRepository(root);
  expectCodes(result, ["PACKAGE_PROTOCOL"]);
  expectError(result, "PACKAGE_PROTOCOL", { path: rel, includes: ["skillName", "must equal the package id"] });
});

test("local-only fields are rejected without echoing private values", async () => {
  const root = await makeFixture();
  const rel = packageRel("source-backed-research-brief");
  const pkg = await readPkg(root, rel);
  const privatePath = "C:\\Users\\alice\\secret-workspace";
  pkg.flow.docRoot = privatePath;
  const stats = await writePkg(root, rel, pkg);
  const index = await readIndex(root);
  Object.assign(index.workflows.find((item) => item.id === "source-backed-research-brief").versions[0], stats);
  await writeIndex(root, index);

  const result = await validateRepository(root);
  expectCodes(result, ["PACKAGE_PROTOCOL"]);
  const error = expectError(result, "PACKAGE_PROTOCOL", { path: rel, includes: ["docRoot", "local-only field"] });
  assert.match(error.message, /must not be published/);
  const everything = JSON.stringify(result);
  assert.equal(everything.includes("alice"), false, "validation output must not echo private values");
  assert.equal(everything.includes("secret-workspace"), false, "validation output must not echo private paths");

  const cli = runCli(VALIDATE, ["--root", root, "--json"]);
  assert.equal(cli.status, 1);
  assert.equal(cli.stdout.includes("alice"), false);
  assert.equal(cli.stdout.includes("secret-workspace"), false);
  assert.equal(cli.stderr.includes("alice"), false);
});

test("hardened Markdown doc paths reject Windows device names and unsafe characters", async () => {
  const root = await makeFixture();
  const rel = packageRel("source-backed-research-brief");
  const pkg = await readPkg(root, rel);
  const index = await readIndex(root);
  const release = index.workflows.find((item) => item.id === "source-backed-research-brief").versions[0];
  const originalFlow = structuredClone(pkg.flow);

  for (const badDoc of ["NUL.md", "notes?.md", "docs/CON/STEP.md", "docs/a<b>.md", "docs/pipe|name.md"]) {
    pkg.flow = structuredClone(originalFlow);
    pkg.flow.workflowDoc = badDoc;
    const stats = await writePkg(root, rel, pkg);
    Object.assign(release, stats);
    await writeIndex(root, index);
    const result = await validateRepository(root);
    expectAllCode(result, "PACKAGE_PROTOCOL", 1);
    expectError(result, "PACKAGE_PROTOCOL", {
      path: rel,
      includes: ["flow.workflowDoc", "safe relative Markdown path"],
    });
  }

  for (const badStep of ["docs/CON/STEP.md", "docs/aux/STEP.md", "01-input/STEP?.md", "01-input/step|name.md"]) {
    pkg.flow = structuredClone(originalFlow);
    pkg.flow.docs.input = badStep;
    const stats = await writePkg(root, rel, pkg);
    Object.assign(release, stats);
    await writeIndex(root, index);
    const result = await validateRepository(root);
    expectAllCode(result, "PACKAGE_PROTOCOL", 1);
    expectError(result, "PACKAGE_PROTOCOL", {
      path: rel,
      includes: ["flow.docs.input", "safe relative Markdown path"],
    });
  }
});

// ---------------------------------------------------------------------------
// Every release, missing/stray files, unsafe paths
// ---------------------------------------------------------------------------

test("every release is checked: corrupt older release checksum is caught", async () => {
  const { root, id, newRel } = await makeTwoReleaseFixture();
  expectOk(await validateRepository(root), "two-release fixture");

  const index = await readIndex(root);
  const entry = index.workflows.find((item) => item.id === id);
  const oldRelease = entry.versions[0];
  oldRelease.checksum = "0".repeat(64);
  await writeIndex(root, index);

  const result = await validateRepository(root);
  expectCodes(result, ["PACKAGE_CHECKSUM_MISMATCH"]);
  expectError(result, "PACKAGE_CHECKSUM_MISMATCH", { path: oldRelease.path, includes: ["0".repeat(64)] });
  assert.equal(result.errors.some((error) => error.path === newRel), false);
});

test("older release metadata is compared with index metadata too", async () => {
  const { root, id, baseRel } = await makeTwoReleaseFixture();
  const pkg = await readPkg(root, baseRel);
  pkg.name = `${pkg.name} (1.0 line)`;
  pkg.flow.name = pkg.name;
  const stats = await writePkg(root, baseRel, pkg);

  const index = await readIndex(root);
  const entry = index.workflows.find((item) => item.id === id);
  const oldRelease = entry.versions[0];
  Object.assign(oldRelease, { checksum: stats.checksum, size: stats.size });
  await writeIndex(root, index);

  const result = await validateRepository(root);
  expectCodes(result, ["PACKAGE_INDEX_MISMATCH"]);
  expectError(result, "PACKAGE_INDEX_MISMATCH", {
    path: baseRel,
    includes: ["name", "1.0 line", "Source-Backed Research Brief"],
  });
});

test("build-index rejects metadata drift between releases and leaves index untouched", async () => {
  const { root, id, baseRel } = await makeTwoReleaseFixture();
  const before = await readFile(indexPathIn(root), "utf8");
  const pkg = await readPkg(root, baseRel);
  pkg.name = `${pkg.name} (diverged)`;
  pkg.flow.name = pkg.name;
  await writePkg(root, baseRel, pkg);
  const modifiedBytes = await readFile(indexPathIn(root), "utf8");
  assert.equal(modifiedBytes, before);

  const plan = await planIndexBuild(root);
  assert.ok(plan.errors.some((error) => error.code === "METADATA_DRIFT"));
  const drift = plan.errors.find((error) => error.code === "METADATA_DRIFT");
  assert.equal(drift.path, packageRel(id, "1.1.0"));
  assert.match(drift.message, /name/);
  assert.match(drift.message, /1\.0\.1/);
  assert.match(drift.message, /1\.1\.0/);
  assert.equal(plan.entries.some((entry) => entry.id === id), false, "a drifted workflow must not be planned");

  const cli = runCli(BUILD, ["--root", root]);
  assert.equal(cli.status, 1);
  assert.match(cli.stderr, /METADATA_DRIFT/);
  assert.match(cli.stderr, /not written/i);
  assert.equal(await readFile(indexPathIn(root), "utf8"), before, "failed build must not clobber index.json");
});

test("missing package and stray workflow file are both reported", async () => {
  const root = await makeFixture();
  const missingRel = packageRel("meeting-to-action-brief");
  await rm(packagePathIn(root, missingRel));
  await writeFile(path.join(root, "workflows", "README.md"), "stray notes\n", "utf8");
  await mkdir(path.join(root, "workflows", "unlisted-copy"), { recursive: true });
  await writeFile(path.join(root, "workflows", "unlisted-copy", "1.0.0.json"), "{}\n", "utf8");

  const result = await validateRepository(root);
  expectCodes(result, ["PACKAGE_MISSING", "UNLISTED_WORKFLOW_FILE", "UNLISTED_WORKFLOW_FILE"]);
  expectError(result, "PACKAGE_MISSING", { path: missingRel });
  expectError(result, "UNLISTED_WORKFLOW_FILE", { path: "workflows/README.md" });
  expectError(result, "UNLISTED_WORKFLOW_FILE", { path: "workflows/unlisted-copy/1.0.0.json" });
});

test("symlinks under workflows/ are never followed", async () => {
  const root = await makeFixture();
  const linkPath = path.join(root, "workflows", "linked-package.json");
  try {
    await symlink(path.join("source-backed-research-brief", `${SEED_VERSION}.json`), linkPath);
  } catch (error) {
    if (["EPERM", "EACCES", "ENOTSUP", "UNKNOWN"].includes(error.code)) {
      console.log("    (skipped: creating symlinks is not permitted on this host)");
      return;
    }
    throw error;
  }
  const result = await validateRepository(root);
  expectCodes(result, ["SYMLINK_NOT_ALLOWED"]);
  expectError(result, "SYMLINK_NOT_ALLOWED", { path: "workflows/linked-package.json" });
});

test("traversal and non-canonical package paths are rejected", async () => {
  const root = await makeFixture();
  const index = await readIndex(root);
  const entry = index.workflows.find((item) => item.id === "source-backed-research-brief");
  const release = entry.versions[0];

  release.path = "../outside.json";
  await writeIndex(root, index);
  let result = await validateRepository(root);
  assert.equal(result.ok, false);
  assert.ok(result.errors.every((error) => error.code === "INDEX_PROTOCOL"));
  assert.ok(result.errors.some((error) => /path/.test(error.message)));
  assert.equal(result.errors.some((error) => error.code === "PACKAGE_MISSING"), false);

  // Nested paths pass the protocol's general safe-path rule, so the catalog
  // validator must enforce its stricter "exactly workflows/<id>/<version>.json".
  release.path = `workflows/${entry.id}/nested/${SEED_VERSION}.json`;
  await writeIndex(root, index);
  assert.deepEqual(validateHubIndex(index), [], "nested path is protocol-tolerated; repo invariant is stricter");
  result = await validateRepository(root);
  expectCodes(result, ["INDEX_PATH"]);
  expectError(result, "INDEX_PATH", {
    pathPrefix: "index.json",
    includes: [`workflows/${entry.id}/nested/${SEED_VERSION}.json`, packageRel(entry.id)],
  });

  release.path = packageRel(entry.id).replace(/\//g, "\\");
  await writeIndex(root, index);
  result = await validateRepository(root);
  assert.equal(result.ok, false);
  assert.ok(result.errors.every((error) => error.code === "INDEX_PROTOCOL"));
});

test("package paths containing query or fragment characters are rejected", async () => {
  for (const suffix of ["?download=1", "#fragment"]) {
    const root = await makeFixture();
    const index = await readIndex(root);
    const entry = index.workflows.find((item) => item.id === "source-backed-research-brief");
    const release = entry.versions[0];
    const baseline = validateHubIndex(index).length;
    assert.equal(baseline, 0, "baseline index must be protocol-valid before mutation");
    release.path = `${packageRel(entry.id)}${suffix}`;
    await writeIndex(root, index);
    const protocolErrors = validateHubIndex(index);
    assert.ok(protocolErrors.length > baseline);
    assert.ok(protocolErrors.some((message) => /path/.test(message)));
    const result = await validateRepository(root);
    assert.equal(result.ok, false);
    assert.ok(result.errors.every((error) => error.code === "INDEX_PROTOCOL"));
    assert.ok(result.errors.some((error) => /path/.test(error.message)));
    assert.equal(result.errors.some((error) => error.code === "PACKAGE_MISSING"), false);
  }
});

// ---------------------------------------------------------------------------
// build-index: deterministic generation and --check freshness
// ---------------------------------------------------------------------------

test("fresh build is deterministic and --check guards canonical formatting", async () => {
  const root = await makeWorkflowsOnlyFixture();
  assert.equal(runCli(VALIDATE, ["--root", root]).status, 1, "missing index must fail validation");

  const first = runCli(BUILD, ["--root", root]);
  assert.equal(first.status, 0, first.stderr);
  const bytes1 = await readFile(indexPathIn(root));
  const index = JSON.parse(bytes1.toString("utf8"));
  const releaseCount = index.workflows.reduce((sum, entry) => sum + entry.versions.length, 0);
  assert.match(first.stdout, new RegExp(`PASS\\s+Wrote index\\.json: ${index.workflows.length} workflows, ${releaseCount} releases`));
  assert.equal(index.generatedAt, new Date(latestReleaseTime(index)).toISOString(), "first build uses the newest publishedAt");
  assert.equal(bytes1.toString("utf8"), canonicalIndexText(index));
  assert.equal(runCli(VALIDATE, ["--root", root]).status, 0);

  const second = runCli(BUILD, ["--root", root]);
  assert.equal(second.status, 0, second.stderr);
  assert.deepEqual(await readFile(indexPathIn(root)), bytes1, "rebuild without changes must be byte-identical");

  const check = runCli(BUILD, ["--check", "--root", root]);
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /PASS\s+index\.json matches packages and canonical formatting/);

  // Semantically identical but non-canonical whitespace must fail --check...
  await writeFile(indexPathIn(root), JSON.stringify(index), "utf8");
  expectOk(await validateRepository(root), "minified-but-semantic index");
  const stale = runCli(BUILD, ["--check", "--root", root]);
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /FAIL/);
  assert.match(stale.stderr, /canonical/i);
  assert.equal((await readFile(indexPathIn(root), "utf8")).startsWith("{"), true);

  // ...and a normal build repairs it to canonical bytes.
  const repaired = runCli(BUILD, ["--root", root]);
  assert.equal(repaired.status, 0, repaired.stderr);
  assert.deepEqual(await readFile(indexPathIn(root)), bytes1);

  // Building from scratch again is deterministic too.
  await rm(indexPathIn(root));
  const rebuilt = runCli(BUILD, ["--root", root]);
  assert.equal(rebuilt.status, 0, rebuilt.stderr);
  assert.deepEqual(await readFile(indexPathIn(root)), bytes1);
});

test("build-index --generated-at accepts a valid future timestamp and rejects bad ones", async () => {
  const root = await makeWorkflowsOnlyFixture();

  const invalid = runCli(BUILD, ["--root", root, "--generated-at", "2026-12-20T14:00:00.000Z"]);
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /BUILD_TIMESTAMP_INVALID/);
  assert.match(invalid.stderr, /older than/i);
  assert.equal(runCli(VALIDATE, ["--root", root]).status, 1, "no index may be written on failure");

  const nonCanonical = runCli(BUILD, ["--root", root, "--generated-at", "2026-12-21"]);
  assert.equal(nonCanonical.status, 1);
  assert.match(nonCanonical.stderr, /BUILD_TIMESTAMP_INVALID/);

  // The catalog may contain releases newer than the original seed fixture,
  // so choose a timestamp comfortably after the current catalog clock.
  const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const valid = runCli(BUILD, ["--root", root, "--generated-at", future]);
  assert.equal(valid.status, 0, valid.stderr);
  const index = await readIndex(root);
  assert.equal(index.generatedAt, future);
  assert.equal(runCli(BUILD, ["--check", "--root", root]).status, 0);
});

test("build-index reports unexpected workflow files and refuses to write", async () => {
  const root = await makeFixture();
  const before = await readFile(indexPathIn(root), "utf8");
  await writeFile(path.join(root, "workflows", "notes.txt"), "not a package\n", "utf8");

  const plan = await planIndexBuild(root);
  assert.ok(plan.errors.some((error) => error.code === "UNEXPECTED_WORKFLOW_FILE"));
  assert.equal(plan.errors.find((error) => error.code === "UNEXPECTED_WORKFLOW_FILE").path, "workflows/notes.txt");

  const cli = runCli(BUILD, ["--root", root]);
  assert.equal(cli.status, 1);
  assert.match(cli.stderr, /UNEXPECTED_WORKFLOW_FILE/);
  assert.match(cli.stderr, /not written/i);
  assert.equal(await readFile(indexPathIn(root), "utf8"), before);
});

test("packages larger than the 1 MiB limit are rejected", async () => {
  const root = await makeFixture();
  const rel = packageRel("meeting-to-action-brief");
  const file = packagePathIn(root, rel);
  const original = await readFile(file, "utf8");
  assert.ok(original.length < 1024 * 1024);
  // Trailing JSON whitespace keeps the package semantically valid while
  // pushing the raw bytes past the 1 MiB limit.
  const oversized = `${original}${" ".repeat(1024 * 1024)}`;
  await writeFile(file, oversized, "utf8");
  assert.ok(Buffer.byteLength(oversized, "utf8") > 1024 * 1024);

  const result = await validateRepository(root);
  expectCodes(result, ["PACKAGE_TOO_LARGE", "PACKAGE_CHECKSUM_MISMATCH", "PACKAGE_SIZE_MISMATCH"]);
  const error = expectError(result, "PACKAGE_TOO_LARGE", { path: rel });
  assert.match(error.message, /1048576|1 MiB/i);
  assert.equal(result.errors.some((entry) => entry.code === "PACKAGE_INVALID_JSON"), false);
});

// ---------------------------------------------------------------------------
// Vendored protocol integrity
// ---------------------------------------------------------------------------

test("vendor manifest mismatch is reported", async () => {
  const root = await makeFixture();
  const manifestPath = path.join(root, "scripts", "vendor", "manifest.json");
  const manifest = await readJson(manifestPath);
  manifest.repository = "someone-else/forked-flow-hub";
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  const result = await validateRepository(root);
  expectCodes(result, ["VENDOR_PROTOCOL_MISMATCH"]);
  expectError(result, "VENDOR_PROTOCOL_MISMATCH", {
    path: "scripts/vendor/manifest.json",
    includes: ["someone-else/forked-flow-hub", "kanghelyu/deepseek-flow-hub"],
  });
});

test("tampered or extra vendored files are detected", async () => {
  const tampered = await makeFixture();
  const protocolFile = path.join(tampered, "scripts", "vendor", "hub-protocol.js");
  await writeFile(protocolFile, `${await readFile(protocolFile, "utf8")}\n// local edit\n`, "utf8");
  let result = await validateRepository(tampered);
  expectCodes(result, ["VENDOR_SIZE_MISMATCH", "VENDOR_HASH_MISMATCH"]);
  expectError(result, "VENDOR_HASH_MISMATCH", { path: "scripts/vendor/hub-protocol.js", includes: ["byte-identical"] });

  const extra = await makeFixture();
  await writeFile(path.join(extra, "scripts", "vendor", "extra.js"), "export const nope = true;\n", "utf8");
  result = await validateRepository(extra);
  expectCodes(result, ["VENDOR_UNLISTED_FILE"]);
  expectError(result, "VENDOR_UNLISTED_FILE", { path: "scripts/vendor/extra.js" });

  const missing = await makeFixture();
  await rm(path.join(missing, "scripts", "vendor", "flow-validation.js"));
  result = await validateRepository(missing);
  expectCodes(result, ["VENDOR_FILE_MISSING"]);
  expectError(result, "VENDOR_FILE_MISSING", { path: "scripts/vendor/flow-validation.js" });
});

// ---------------------------------------------------------------------------
// CLI contracts
// ---------------------------------------------------------------------------

test("CLI exit codes and output contracts: help, JSON, usage errors, broken catalog", async () => {
  const helpValidate = runCli(VALIDATE, ["--help"]);
  assert.equal(helpValidate.status, 0);
  assert.match(helpValidate.stdout, /Usage:/);

  const helpBuild = runCli(BUILD, ["--help"]);
  assert.equal(helpBuild.status, 0);
  assert.match(helpBuild.stdout, /Usage:/);

  const badFlag = runCli(VALIDATE, ["--bogus"]);
  assert.equal(badFlag.status, 2);
  assert.match(badFlag.stderr, /Unknown option/);

  const good = runCli(VALIDATE, ["--json"]);
  assert.equal(good.status, 0, good.stderr);
  const goodJson = JSON.parse(good.stdout);
  assert.equal(goodJson.ok, true);
  assert.equal(goodJson.stats.workflows, (await readIndex(REPO_ROOT)).workflows.length);
  assert.equal(goodJson.root, REPO_ROOT);
  assert.equal(good.stderr, "");

  const root = await makeFixture();
  await rm(indexPathIn(root));
  const bad = runCli(VALIDATE, ["--root", root]);
  assert.equal(bad.status, 1);
  assert.equal(bad.stdout, "");
  assert.match(bad.stderr, /FAIL/);
  assert.match(bad.stderr, /INDEX_MISSING/);
  assert.match(bad.stderr, /build-index\.mjs/);

  const badJson = runCli(VALIDATE, ["--root", root, "--json"]);
  assert.equal(badJson.status, 1);
  const parsed = JSON.parse(badJson.stdout);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.errors[0].code, "INDEX_MISSING");
  assert.equal(parsed.root, root);

  const missingRoot = runCli(VALIDATE, ["--root", path.join(root, "does-not-exist")]);
  assert.equal(missingRoot.status, 1);
  assert.match(missingRoot.stderr, /INDEX_MISSING/);
});

test("build-index CLI refuses to write when a package violates the protocol", async () => {
  const root = await makeFixture();
  const rel = packageRel("source-backed-research-brief");
  const pkg = await readPkg(root, rel);
  pkg.flow.skillName = "wrong-skill";
  await writePkg(root, rel, pkg);
  const before = await readFile(indexPathIn(root), "utf8");

  const build = runCli(BUILD, ["--root", root]);
  assert.equal(build.status, 1);
  assert.match(build.stderr, /FAIL/);
  assert.match(build.stderr, /not written/i);
  assert.match(build.stderr, /PACKAGE_PROTOCOL/);
  assert.equal(await readFile(indexPathIn(root), "utf8"), before);

  const check = runCli(BUILD, ["--check", "--root", root]);
  assert.equal(check.status, 1);
  assert.match(check.stderr, /PACKAGE_PROTOCOL/);
  assert.equal(await readFile(indexPathIn(root), "utf8"), before);
});

test("build-index --check flags a stale fingerprint that a normal build refreshes", async () => {
  const root = await makeFixture();
  const rel = packageRel("source-backed-research-brief");
  const file = packagePathIn(root, rel);
  await writeFile(file, `${await readFile(file, "utf8")} `, "utf8");
  const stale = await readFile(indexPathIn(root), "utf8");

  const check = runCli(BUILD, ["--check", "--root", root]);
  assert.equal(check.status, 1);
  assert.match(check.stderr, /FAIL/);
  assert.match(check.stderr, /PACKAGE_CHECKSUM_MISMATCH/);
  assert.match(check.stderr, /PACKAGE_SIZE_MISMATCH/);
  assert.equal(await readFile(indexPathIn(root), "utf8"), stale, "--check must be read-only");

  const refresh = runCli(BUILD, ["--root", root]);
  assert.equal(refresh.status, 0, refresh.stderr);
  assert.match(refresh.stdout, /PASS\s+Wrote index\.json/);
  const after = await readIndex(root);
  const release = after.workflows.find((entry) => entry.id === "source-backed-research-brief").versions[0];
  assert.equal(release.size, (await readFile(file)).byteLength);
  assert.equal(runCli(BUILD, ["--check", "--root", root]).status, 0);
  assert.equal(runCli(VALIDATE, ["--root", root]).status, 0);
});

// ---------------------------------------------------------------------------
// Catalog site: vendored fuzzy search, downloads UI, build-site staging
// ---------------------------------------------------------------------------

const SITE_DIR = path.join(REPO_ROOT, "site");
const SITE_INDEX = path.join(SITE_DIR, "index.html");
const SITE_HUB_SEARCH = path.join(SITE_DIR, "hub-search.js");
const BUILD_SITE = path.join(HERE, "build-site.mjs");
const STATS_FILE = path.join(REPO_ROOT, "stats.json");
const PLUGIN_HUB_SEARCH = path.resolve(REPO_ROOT, "..", "dsh-deepseek-flow", "src", "client", "hub-search.js");
// Pinned SHA-256 of the vendored module. It must stay byte-identical to the
// plugin's src/client/hub-search.js (re-vendor it and update this constant
// together; never hand-edit the vendored copy).
const HUB_SEARCH_SHA256 = "f170192ca25b55a4bb31fef7c6f06ba3ee2c395916aa39d9d59e32dd80975977";
const HUB_SEARCH_EXPORTS = [
  "HUB_SORT_OPTIONS",
  "entryDownloadCount",
  "entryLatestPublishedAt",
  "formatHubDownloads",
  "formatHubDownloadsExact",
  "hasHubQuery",
  "hubSearchScore",
  "mergeHubDownloads",
  "normalizeHubSearchText",
  "rankHubWorkflows",
  "suggestedHubSort",
  "tokenizeHubQuery",
];

async function pathExists(target) {
  try {
    await stat(target);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function makeSiteBuildFixture() {
  const root = await mkdtemp(path.join(tmpdir(), "dsh-hub-site-build-"));
  tempRoots.push(root);
  await mkdir(path.join(root, "scripts"), { recursive: true });
  await cp(BUILD_SITE, path.join(root, "scripts", "build-site.mjs"));
  await cp(SITE_DIR, path.join(root, "site"), { recursive: true });
  await cp(path.join(REPO_ROOT, "index.json"), path.join(root, "index.json"));
  await cp(path.join(REPO_ROOT, "workflows"), path.join(root, "workflows"), { recursive: true });
  await cp(path.join(REPO_ROOT, "README.md"), path.join(root, "README.md"));
  return { root, script: path.join(root, "scripts", "build-site.mjs") };
}

function sampleSiteEntry(id, name, options = {}) {
  return {
    id,
    name,
    description: "",
    tags: [],
    category: "general",
    author: { github: "kanghelyu" },
    authors: [{ github: "kanghelyu", name: "Kang He" }],
    language: "en",
    latest: "1.0.0",
    versions: [{ version: "1.0.0", publishedAt: "2026-01-01T00:00:00.000Z" }],
    ...options,
  };
}

test("site/hub-search.js matches its pinned SHA-256 and the canonical plugin module", async () => {
  const bytes = await readFile(SITE_HUB_SEARCH);
  assert.equal(
    sha256Hex(bytes),
    HUB_SEARCH_SHA256,
    "site/hub-search.js drifted from its pinned SHA-256; re-vendor it from the plugin and update HUB_SEARCH_SHA256",
  );
  if (await pathExists(PLUGIN_HUB_SEARCH)) {
    assert.deepEqual(
      bytes,
      await readFile(PLUGIN_HUB_SEARCH),
      "site/hub-search.js must stay byte-identical to dsh-deepseek-flow/src/client/hub-search.js",
    );
  }
  for (const name of HUB_SEARCH_EXPORTS) assert.ok(name in hubSearch, `hub-search.js must export ${name}`);
  for (const name of HUB_SEARCH_EXPORTS.filter((key) => key !== "HUB_SORT_OPTIONS")) {
    assert.equal(typeof hubSearch[name], "function", `${name} should be a function`);
  }
  assert.deepEqual(hubSearch.HUB_SORT_OPTIONS, ["hot", "newest", "relevance", "name"]);
});

test("hub-search ranks popular/newest entries and fuzzily matches typos, CJK, authors and filters", () => {
  const sample = [
    sampleSiteEntry("alpha-research-brief", "Alpha Research Brief", {
      description: "Turn a research question into a cited brief.",
      tags: ["research", "brief"],
      category: "research",
      latest: "1.0.1",
      versions: [{ version: "1.0.1", publishedAt: "2026-02-01T00:00:00.000Z" }],
    }),
    sampleSiteEntry("beta-flow", "Beta Flow", {
      description: "Automate a release workflow.",
      tags: ["flow", "release"],
      category: "engineering",
      author: { github: "bob" },
      authors: [{ github: "bob", name: "Bob Builder" }],
      versions: [{ version: "1.0.0", publishedAt: "2026-03-01T00:00:00.000Z" }],
    }),
    sampleSiteEntry("gamma-research-brief", "Gamma Research Brief", {
      description: "Secondary research brief for teams.",
      tags: ["research"],
      category: "research",
      versions: [{ version: "1.0.0", publishedAt: "2026-01-01T00:00:00.000Z" }],
    }),
    sampleSiteEntry("delta-unmeasured", "Delta Unmeasured", {
      description: "A workflow that has no measured download counts yet.",
      author: { github: "dave" },
      authors: [{ github: "dave", name: "Dave" }],
      versions: [{ version: "1.0.0", publishedAt: "2026-04-01T00:00:00.000Z" }],
    }),
    sampleSiteEntry("zh-gate", "同频门禁", {
      description: "把团队标准编译为可复核的闭环。",
      tags: ["研究", "团队标准"],
      category: "productivity",
      language: "zh",
      versions: [{ version: "1.0.0", publishedAt: "2025-12-01T00:00:00.000Z" }],
    }),
  ];
  const original = JSON.stringify(sample);
  const stats = {
    schema: 1,
    generatedAt: "2026-12-23T00:00:00.000Z",
    source: "github-release-assets",
    assetTag: "catalog-bundles",
    workflows: {
      "alpha-research-brief": { downloads: 5, versions: { "1.0.1": 5 } },
      "beta-flow": { downloads: 5, versions: { "1.0.0": 5 } },
      "gamma-research-brief": { downloads: 12, versions: { "1.0.0": 12 } },
      "zh-gate": { downloads: 0, versions: { "1.0.0": 0 } },
    },
  };
  const merged = hubSearch.mergeHubDownloads(sample, stats);
  assert.equal(JSON.stringify(sample), original, "mergeHubDownloads must not mutate its input");
  assert.deepEqual(
    Object.fromEntries(merged.map((entry) => [entry.id, hubSearch.entryDownloadCount(entry)])),
    { "alpha-research-brief": 5, "beta-flow": 5, "gamma-research-brief": 12, "delta-unmeasured": null, "zh-gate": 0 },
    "missing stats stay null (never zero) while a measured zero stays 0",
  );
  assert.equal(sample[0].downloads, undefined, "source entries must not gain downloads");
  const rank = (query = "", sort = "hot") => hubSearch.rankHubWorkflows(merged, { query, sort }).map((entry) => entry.id);
  const beforeRank = JSON.stringify(merged);
  assert.deepEqual(rank("", "hot"), ["gamma-research-brief", "beta-flow", "alpha-research-brief", "zh-gate", "delta-unmeasured"]);
  assert.deepEqual(rank("", "newest"), ["delta-unmeasured", "beta-flow", "alpha-research-brief", "gamma-research-brief", "zh-gate"]);
  assert.deepEqual(rank("", "relevance"), rank("", "hot"), "relevance with an empty query behaves like hot");
  assert.deepEqual(rank("", "name"), [...merged].sort((a, b) => a.name.localeCompare(b.name)).map((entry) => entry.id));
  assert.equal(JSON.stringify(merged), beforeRank, "ranking must not mutate entries");

  const sortedIds = (ids) => [...ids].sort();
  assert.deepEqual(sortedIds(rank("reserch", "relevance")), ["alpha-research-brief", "gamma-research-brief"], "typo 'reserch' finds Research");
  const flwo = rank("flwo", "relevance");
  assert.ok(flwo.length > 0, "typo 'flwo' should find Flow");
  assert.equal(flwo[0], "beta-flow", "exact Flow in the name should outrank looser matches");
  assert.deepEqual(sortedIds(rank("research brief", "relevance")), ["alpha-research-brief", "gamma-research-brief"], "multi-token queries are AND");
  assert.deepEqual(rank("闭环", "relevance"), ["zh-gate"], "CJK description search");
  assert.deepEqual(rank("研究", "relevance"), ["zh-gate"], "CJK tag search");
  assert.deepEqual(rank("bob", "relevance"), ["beta-flow"], "author search");
  assert.deepEqual(rank("productivity", "relevance"), ["zh-gate"], "category search");
  assert.deepEqual(rank("zh", "relevance"), ["zh-gate"], "language search");
  assert.equal(JSON.stringify(merged), beforeRank, "fuzzy ranking must not mutate entries");

  assert.equal(hubSearch.formatHubDownloads(0), "0");
  assert.equal(hubSearch.formatHubDownloads(12), "12");
  assert.equal(hubSearch.formatHubDownloads(1234), "1.2k");
  assert.equal(hubSearch.formatHubDownloads(5000), "5k");
  assert.equal(hubSearch.formatHubDownloads(null), "");
  assert.equal(hubSearch.formatHubDownloadsExact(0), "0");
  assert.equal(hubSearch.formatHubDownloadsExact(1234), "1,234");
  assert.equal(hubSearch.formatHubDownloadsExact(5000), "5,000");
  assert.equal(hubSearch.entryDownloadCount({ downloads: 0 }), 0);
  assert.equal(hubSearch.entryDownloadCount({ downloads: null }), null);
  assert.equal(hubSearch.entryDownloadCount({}), null);

  assert.equal(hubSearch.suggestedHubSort("reserch", "hot", false), "relevance");
  assert.equal(hubSearch.suggestedHubSort("reserch", "relevance", false), "relevance");
  assert.equal(hubSearch.suggestedHubSort("reserch", "newest", false), "newest", "a non-hot sort is not overridden while typing");
  assert.equal(hubSearch.suggestedHubSort("", "relevance", false), "hot", "clearing an auto-relevance query returns to hot");
  assert.equal(hubSearch.suggestedHubSort("", "newest", false), "newest", "explicit newest is not reset when clearing");
  assert.equal(hubSearch.suggestedHubSort("reserch", "hot", true), "hot", "a pinned hot sort survives typing");
  assert.equal(hubSearch.suggestedHubSort("", "relevance", true), "relevance", "a pinned relevance is not auto-reset");
});

test("fuzzy search finds typo-matched and CJK entries in the published catalog", async () => {
  const index = JSON.parse(await readFile(path.join(REPO_ROOT, "index.json"), "utf8"));
  // Mirror what the site does with raw index entries: expose authors as an
  // array (the module reads entry.authors), and leave language blank when the
  // index does not carry it.
  const entries = index.workflows.map((raw) => ({
    ...raw,
    authors: raw.author ? [{ github: raw.author.github ?? "", name: raw.author.name ?? "" }] : [],
    language: raw.language ?? "",
  }));
  const search = (query, sort = "relevance") => hubSearch.rankHubWorkflows(entries, { query, sort }).map((entry) => entry.id);

  const research = search("reserch");
  assert.ok(research.length >= 5, `typo 'reserch' should find the Research workflows, got ${research.length}`);
  assert.ok(research.includes("source-backed-research-brief"));
  assert.ok(research.includes("dsf-autonomous-research-loop"));

  const flow = search("flwo");
  assert.ok(flow.length > 0, "typo 'flwo' should find Flow/workflow workflows in the published catalog");
  assert.ok(
    flow.some((id) => ["dsf-autonomous-research-loop", "dsf-publication-standard", "meeting-to-action-brief"].includes(id)),
    `typo 'flwo' matched ${JSON.stringify(flow)}`,
  );

  assert.deepEqual(search("闭环"), ["dsf-3"], "CJK description search finds dsf-3");
  assert.ok(search("门禁").includes("dsf-3"), "CJK name/tag search finds dsf-3");

  const multi = search("research brief");
  assert.ok(multi.includes("source-backed-research-brief"), "multi-token query finds the Source-Backed Research Brief");
  assert.ok(!multi.includes("meeting-to-action-brief"), "multi-token queries must require every token");
  assert.ok(search("kanghelyu").length > 0, "author handle search works");
  assert.ok(search("productivity").includes("dsf-3"), "category search works");
  assert.ok(search("dsf-exact-rational-instrument").includes("dsf-exact-rational-instrument"), "ID search works");
});

test("site/index.html wires the hub-search module, sort control, fuzzy search and download badges", async () => {
  const html = await readFile(SITE_INDEX, "utf8");
  assert.match(html, /<script type="module">/, "the catalog script must be an ES module");
  const importMatch = html.match(/import\s*\{([\s\S]*?)\}\s*from\s*['"]\.\/hub-search\.js['"]\s*;/);
  assert.ok(importMatch, "site/index.html must import the relative ./hub-search.js module");
  const imported = importMatch[1].split(",").map((name) => name.trim()).filter(Boolean);
  for (const symbol of [
    "HUB_SORT_OPTIONS",
    "entryDownloadCount",
    "formatHubDownloads",
    "formatHubDownloadsExact",
    "mergeHubDownloads",
    "rankHubWorkflows",
    "suggestedHubSort",
  ]) {
    assert.ok(imported.includes(symbol), `site/index.html should import ${symbol} from ./hub-search.js`);
  }

  const selectMatch = html.match(/<select id="sort-filter"[^>]*>[\s\S]*?<\/select>/);
  assert.ok(selectMatch, "a #sort-filter select must exist");
  assert.match(selectMatch[0].slice(0, selectMatch[0].indexOf(">") + 1), /aria-label="Sort workflows"/, "sort select needs an accessible label");
  assert.match(selectMatch[0].slice(0, selectMatch[0].indexOf(">") + 1), /\bdisabled\b/, "sort select starts disabled until the catalog loads");
  const options = [...selectMatch[0].matchAll(/<option value="([^"]+)"([^>]*)>([^<]+)<\/option>/g)].map((match) => ({
    value: match[1],
    selected: /\bselected\b/.test(match[2]),
    label: match[3].trim(),
  }));
  assert.deepEqual(options.map((option) => option.value), ["hot", "newest", "relevance", "name"], "sort options must be Hot, Newest, Relevance, Name in that order");
  assert.deepEqual(options.filter((option) => option.selected).map((option) => option.value), ["hot"], "Hot is the default sort");
  assert.match(options[0].label, /Hot/i);
  assert.match(options[1].label, /Newest/i);
  assert.match(options[2].label, /Relevance/i);
  assert.match(options[3].label, /Name/i);

  assert.match(html, /<input id="search"[^>]*type="search"[^>]*aria-label="Search workflows"/);
  assert.match(html, /id="result-count"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /id="downloads-note"[^>]*\bhidden\b/, "the downloads-unavailable note starts hidden");

  for (const fragment of [
    "rankHubWorkflows(",
    "mergeHubDownloads(",
    "suggestedHubSort(",
    "entryDownloadCount(",
    "formatHubDownloadsExact(",
    "formatHubDownloads(",
    "badge-downloads",
    "detail-downloads",
    "downloadsStatus",
    "Download counts unavailable",
    "Search is fuzzy",
    "measured from GitHub release asset downloads",
    "RAW_BASE + '/stats.json'",
    "MIRROR_BASE + '/stats.json'",
    "SITE_BASE + '/stats.json'",
    "url: 'stats.json'",
    "const SITE_BASE = 'https://kanghelyu.org/deepseek-flow-hub'",
    "/releases/download/catalog-bundles",
    "releaseAssetUrl(entry.id, release.version)",
    "Download package JSON",
  ]) {
    assert.ok(html.includes(fragment), `site/index.html should contain ${JSON.stringify(fragment)}`);
  }
  assert.match(html, /Nothing matched <strong>' \+ esc\(query\)/, "the fuzzy-search empty state must escape the query");
  assert.doesNotMatch(html, /<script[^>]+src=["'][^"']*hub-search/, "hub-search.js must be loaded as an ES module, not a classic script");
});

test("build-site stages index.html, hub-search.js, catalog packages and optional stats.json byte-for-byte", async () => {
  const out = await mkdtemp(path.join(REPO_ROOT, "_site-test-"));
  tempRoots.push(out);
  const hadStatsBefore = await pathExists(STATS_FILE);
  const result = runCli(BUILD_SITE, ["--out", out]);
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, `build-site failed:\n${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /Staged GitHub Pages artifact at/);
  assert.match(result.stdout, /hub-search\.js \(ES module\)/);

  const indexHtml = await readFile(SITE_INDEX);
  assert.deepEqual(await readFile(path.join(out, "index.html")), indexHtml, "staged index.html must match site/index.html");
  assert.match(indexHtml.toString("utf8"), /from\s*['"]\.\/hub-search\.js['"]/, "the deployed page must load ./hub-search.js relatively");
  const moduleBytes = await readFile(SITE_HUB_SEARCH);
  assert.deepEqual(await readFile(path.join(out, "hub-search.js")), moduleBytes, "staged hub-search.js must be byte-identical");
  assert.equal(sha256Hex(moduleBytes), HUB_SEARCH_SHA256);
  const indexRaw = await readFile(path.join(REPO_ROOT, "index.json"));
  assert.deepEqual(await readFile(path.join(out, "index.json")), indexRaw, "staged index.json must be byte-identical");
  assert.equal(await readFile(path.join(out, ".nojekyll"), "utf8"), "");

  const index = JSON.parse(indexRaw.toString("utf8"));
  let releaseCount = 0;
  for (const entry of index.workflows) {
    for (const release of entry.versions) {
      releaseCount += 1;
      assert.deepEqual(
        await readFile(path.join(out, release.path)),
        await readFile(path.join(REPO_ROOT, release.path)),
        `staged release must match its source: ${release.path}`,
      );
    }
  }
  assert.ok(releaseCount > 0 && releaseCount === index.workflows.length, "every indexed workflow should have one release");

  const stagedStatsPath = path.join(out, "stats.json");
  const hasStagedStats = await pathExists(stagedStatsPath);
  if (hasStagedStats) {
    const statsSource = await readFile(STATS_FILE);
    assert.deepEqual(await readFile(stagedStatsPath), statsSource, "staged stats.json must match stats.json byte-for-byte");
    assert.match(result.stdout, /stats\.json/);
    assert.doesNotMatch(result.stderr, /WARN build-site: stats\.json is absent/);
  } else if (!hadStatsBefore && !(await pathExists(STATS_FILE))) {
    assert.match(result.stderr, /WARN build-site: stats\.json is absent; staging without download counts/);
    assert.match(result.stdout, /stats\.json: not published yet/);
  } else if (hadStatsBefore) {
    assert.fail("stats.json existed before the build but was not staged");
  }

  const expectedTop = [".nojekyll", "hub-search.js", "index.html", "index.json", "workflows"];
  if (hasStagedStats) expectedTop.push("stats.json");
  assert.deepEqual((await readdir(out)).sort(), expectedTop.sort(), "the staged artifact should contain only the expected top-level entries");
});

test("build-site handles absent, valid and invalid stats.json with clear messages", async () => {
  const { root, script } = await makeSiteBuildFixture();
  const run = (out) => runCli(script, ["--out", out], { cwd: root });
  const statsPath = path.join(root, "stats.json");
  const out = path.join(root, "_out");

  // Absent: warn, continue staging, and never invent a stats.json.
  let result = run(out);
  assert.equal(result.status, 0, `build-site without stats.json failed:\n${result.stdout}\n${result.stderr}`);
  assert.match(result.stderr, /WARN build-site: stats\.json is absent; staging without download counts/);
  assert.match(result.stdout, /staged|Staged GitHub Pages artifact/);
  assert.match(result.stdout, /index\.html, hub-search\.js \(ES module\), index\.json/);
  assert.match(result.stdout, /stats\.json: not published yet/);
  assert.equal(await pathExists(path.join(out, "stats.json")), false, "no stats.json should be staged when the repository has none");
  assert.deepEqual(await readFile(path.join(out, "hub-search.js")), await readFile(path.join(root, "site", "hub-search.js")));

  // Valid: copied byte-for-byte, verified, and listed in the summary.
  const validStats = Buffer.from(
    JSON.stringify(
      {
        schema: 1,
        generatedAt: "2026-12-23T00:00:00.000Z",
        source: "github-release-assets",
        assetTag: "catalog-bundles",
        workflows: { "source-backed-research-brief": { downloads: 42, versions: { "1.0.1": 42 } } },
        totals: { downloads: 42 },
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );
  await writeFile(statsPath, validStats);
  result = run(out);
  assert.equal(result.status, 0, `build-site with stats.json failed:\n${result.stdout}\n${result.stderr}`);
  assert.deepEqual(await readFile(path.join(out, "stats.json")), validStats, "staged stats.json must match its source byte-for-byte");
  assert.match(result.stdout, /index\.html, hub-search\.js \(ES module\), stats\.json, index\.json/);
  assert.doesNotMatch(result.stderr, /WARN build-site/);
  assert.doesNotMatch(result.stdout, /not published yet/);

  // Invalid: fail closed with a clear error, before touching any previous output.
  const invalidCases = [
    { name: "invalid JSON", body: "{ not json", pattern: /stats\.json is not valid JSON/ },
    { name: "wrong schema", body: JSON.stringify({ schema: 2, workflows: {} }), pattern: /stats\.json must declare schema 1 \(found 2\)/ },
    { name: "missing workflows", body: JSON.stringify({ schema: 1 }), pattern: /stats\.json must contain a workflows object/ },
    { name: "non-object JSON", body: JSON.stringify([1, 2, 3]), pattern: /stats\.json must be a JSON object with schema 1 and a workflows object/ },
  ];
  for (const [position, invalid] of invalidCases.entries()) {
    await writeFile(statsPath, invalid.body, "utf8");
    const invalidOut = path.join(root, `_out-invalid-${position}`);
    const failed = run(invalidOut);
    assert.equal(failed.status, 1, `${invalid.name} should fail build-site (stdout: ${failed.stdout})`);
    assert.match(failed.stderr, /FAIL build-site: /, `${invalid.name} needs a clear build-site failure message`);
    assert.match(failed.stderr, invalid.pattern, `${invalid.name} message mismatch: ${failed.stderr}`);
    assert.equal(await pathExists(path.join(invalidOut, "stats.json")), false, `${invalid.name} must not publish stats.json`);
    assert.equal(await pathExists(path.join(invalidOut, "index.html")), false, `${invalid.name} must not publish a partial site`);
  }
  assert.deepEqual(await readFile(path.join(out, "stats.json")), validStats, "a failed build must not disturb the last valid staged output");
  assert.deepEqual(await readFile(path.join(out, "index.html")), await readFile(path.join(root, "site", "index.html")));
});

test("build-site keeps protected source paths and unsafe arguments blocked", async () => {
  const { root, script } = await makeSiteBuildFixture();
  const before = {
    readme: await readFile(path.join(root, "README.md")),
    index: await readFile(path.join(root, "index.json")),
    hubSearch: await readFile(path.join(root, "site", "hub-search.js")),
    siteIndex: await readFile(path.join(root, "site", "index.html")),
  };
  const run = (args) => runCli(script, args, { cwd: root });

  const help = run(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: node scripts\/build-site\.mjs \[--out <dir>\]/);

  const cases = [
    { args: ["--bogus"], pattern: /FAIL build-site: unknown argument: --bogus/ },
    { args: ["--out"], pattern: /FAIL build-site: --out requires a directory/ },
    { args: ["--out", "site/_site-test"], pattern: /refusing to write inside protected source directory "site\/"/ },
    { args: ["--out", "workflows/_site-test"], pattern: /refusing to write inside protected source directory "workflows\/"/ },
    { args: ["--out", "."], pattern: /refusing to use the repository root as the output directory/ },
    { args: ["--out", ".."], pattern: /refusing to use an ancestor of the repository as the output directory/ },
    { args: ["--out", "README.md"], pattern: /refusing to replace repository file "README\.md"/ },
    { args: ["--out", "index.json"], pattern: /refusing to replace repository file "index\.json"/ },
  ];
  for (const { args, pattern } of cases) {
    const result = run(args);
    assert.equal(result.status, 1, `build-site ${args.join(" ")} should be refused:\n${result.stdout}${result.stderr}`);
    assert.match(result.stderr, pattern);
  }
  assert.deepEqual(await readFile(path.join(root, "README.md")), before.readme);
  assert.deepEqual(await readFile(path.join(root, "index.json")), before.index);
  assert.deepEqual(await readFile(path.join(root, "site", "hub-search.js")), before.hubSearch);
  assert.deepEqual(await readFile(path.join(root, "site", "index.html")), before.siteIndex);
  assert.equal(await pathExists(path.join(root, "site", "_site-test")), false, "nothing may be created inside site/");
  assert.equal(await pathExists(path.join(root, "workflows", "_site-test")), false, "nothing may be created inside workflows/");
});

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

let failed = 0;
const started = Date.now();
for (const [index, entry] of tests.entries()) {
  try {
    await entry.fn();
    console.log(`ok ${String(index + 1).padStart(2, "0")} - ${entry.name}`);
  } catch (error) {
    failed += 1;
    console.error(`not ok ${String(index + 1).padStart(2, "0")} - ${entry.name}`);
    console.error(error?.stack ?? String(error));
  }
}
await Promise.all(tempRoots.map((root) => rm(root, { recursive: true, force: true })));

const seconds = ((Date.now() - started) / 1000).toFixed(1);
if (failed > 0) {
  console.error(`\nFAIL: ${failed} of ${tests.length} tests failed (${seconds}s)`);
  process.exitCode = 1;
} else {
  console.log(`\nPASS: ${tests.length} tests passed (${seconds}s)`);
}
