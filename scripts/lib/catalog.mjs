// Shared catalog validation and index-building logic for deepseek-flow-hub.
//
// The protocol itself is NOT reimplemented here. Every package and the index
// are checked with the byte-identical vendored protocol from the plugin
// (`scripts/vendor/hub-protocol.js`). This file adds repository-level
// invariants on top: canonical timestamps, deterministic ordering, vendored
// file integrity, exact paths, and package <-> index metadata consistency for
// every release (not only the latest one).

import { createHash } from "node:crypto";
import { lstat, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  HUB_INDEX_SCHEMA,
  HUB_LIMITS,
  HUB_PROTOCOL,
  HUB_REPOSITORY,
  buildHubIndex,
  compareSemver,
  stableStringify,
  validateHubIndex,
  validateWorkflowPackage,
} from "../vendor/hub-protocol.js";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const PROTOCOL_SOURCE = Object.freeze({
  repository: HUB_REPOSITORY,
  protocol: HUB_PROTOCOL,
  schema: HUB_INDEX_SCHEMA,
});

const SHA256_RE = /^[a-f0-9]{64}$/;
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VERSION_RE = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const PACKAGE_REL_RE = /^workflows\/([^/]+)\/([^/]+)\.json$/;
const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** Entry fields that must match the package metadata in every release. */
const SHARED_METADATA_FIELDS = ["id", "name", "description", "author.github", "author.name", "license", "category", "tags"];
/** Release fields that must match each package. */
const RELEASE_FIELDS = ["version", "publishedAt", "minPluginVersion"];

const HUB_LINKS = Object.freeze({
  validate: "node scripts/validate.mjs",
  build: "node scripts/build-index.mjs",
});

export function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function isCanonicalIso(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

export function canonicalIndexText(index) {
  return `${stableStringify(index, 2)}\n`;
}

function display(value) {
  const text = JSON.stringify(value);
  return text === undefined ? "(missing)" : text;
}

function getPath(value, dotted) {
  return dotted.split(".").reduce((current, key) => (current === null || current === undefined ? undefined : current[key]), value);
}

async function lstatOrNull(target) {
  try {
    return await lstat(target);
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") return null;
    throw error;
  }
}

/** Recursively list every non-directory entry under `root/relDir`. Never follows symlinks. */
async function walkTree(root, relDir) {
  const entries = [];
  const visit = async (rel) => {
    let dirents;
    try {
      dirents = await readdir(path.join(root, rel), { withFileTypes: true });
    } catch (error) {
      entries.push({ path: rel, kind: "unreadable", error });
      return;
    }
    dirents.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
    for (const dirent of dirents) {
      const childRel = `${rel}/${dirent.name}`;
      const info = await lstat(path.join(root, childRel));
      if (info.isSymbolicLink()) entries.push({ path: childRel, kind: "symlink" });
      else if (info.isDirectory()) await visit(childRel);
      else if (info.isFile()) entries.push({ path: childRel, kind: "file", size: info.size });
      else entries.push({ path: childRel, kind: "special" });
    }
  };
  await visit(relDir);
  return entries;
}

/** Make a compact, stable issue record. */
function issue(code, at, message, hint) {
  return hint ? { code, path: at, message, hint } : { code, path: at, message };
}

// ---------------------------------------------------------------------------
// Vendored protocol integrity
// ---------------------------------------------------------------------------

async function validateVendor(root, add) {
  const vendorRel = "scripts/vendor";
  const vendorDir = path.join(root, "scripts", "vendor");
  const manifestRel = `${vendorRel}/manifest.json`;
  const manifestInfo = await lstatOrNull(path.join(root, manifestRel));
  if (!manifestInfo || manifestInfo.isSymbolicLink() || !manifestInfo.isFile()) {
    add(
      "VENDOR_MANIFEST_MISSING",
      manifestRel,
      "The vendored protocol manifest is missing.",
      "Restore scripts/vendor/ from the plugin's lib/ directory; see scripts/vendor/SOURCE.md.",
    );
    return;
  }
  let manifest;
  try {
    manifest = JSON.parse(UTF8.decode(await readFile(path.join(root, manifestRel))));
  } catch (error) {
    add("VENDOR_MANIFEST_INVALID", manifestRel, `Manifest is not valid UTF-8 JSON: ${error?.message ?? error}`);
    return;
  }
  if (manifest?.protocol !== HUB_PROTOCOL || manifest?.repository !== HUB_REPOSITORY) {
    add(
      "VENDOR_PROTOCOL_MISMATCH",
      manifestRel,
      `Manifest describes protocol ${display(manifest?.protocol)} for ${display(manifest?.repository)}, but this validator implements ${HUB_PROTOCOL} for ${HUB_REPOSITORY}.`,
      "Update the vendored protocol files, manifest.json and SOURCE.md together from the plugin's lib/ directory.",
    );
    return;
  }
  if (!manifest.files || typeof manifest.files !== "object" || Array.isArray(manifest.files) || Object.keys(manifest.files).length === 0) {
    add("VENDOR_MANIFEST_INVALID", manifestRel, 'Manifest has no "files" map.', "List every vendored file with its sha256 and byte length.");
    return;
  }
  const listed = new Set();
  for (const [name, expected] of Object.entries(manifest.files)) {
    if (!/^[a-z0-9][a-z0-9-]*\.js$/.test(name)) {
      add("VENDOR_MANIFEST_INVALID", manifestRel, `Unsupported vendored file name ${display(name)}.`, "Only flat lowercase .js file names are allowed under scripts/vendor/.");
      continue;
    }
    listed.add(name);
    const rel = `${vendorRel}/${name}`;
    const info = await lstatOrNull(path.join(root, rel));
    if (!info || info.isSymbolicLink() || !info.isFile()) {
      add("VENDOR_FILE_MISSING", rel, `Vendored file ${name} listed in manifest.json is missing or not a regular file.`, "Re-copy it byte-for-byte from the plugin's lib/ directory.");
      continue;
    }
    const bytes = await readFile(path.join(root, rel));
    if (!expected || typeof expected.sha256 !== "string" || !SHA256_RE.test(expected.sha256) || !Number.isInteger(expected.bytes)) {
      add("VENDOR_MANIFEST_INVALID", manifestRel, `Manifest entry for ${name} must contain a lowercase hex sha256 and an integer byte count.`);
      continue;
    }
    if (bytes.byteLength !== expected.bytes) {
      add("VENDOR_SIZE_MISMATCH", rel, `Manifest expects ${expected.bytes} bytes but ${rel} is ${bytes.byteLength} bytes.`, "Vendored protocol files must be byte-identical to the plugin's lib/ files; refresh vendor files, manifest.json and SOURCE.md together.");
    }
    const actual = sha256Hex(bytes);
    if (actual !== expected.sha256) {
      add("VENDOR_HASH_MISMATCH", rel, `Manifest expects SHA-256 ${expected.sha256} but ${rel} hashes to ${actual}.`, "Vendored protocol files must be byte-identical to the plugin's lib/ files; refresh vendor files, manifest.json and SOURCE.md together.");
    }
  }
  // Flag stray .js files next to the manifest so a half-finished vendor update cannot hide here.
  const dirents = await readdir(vendorDir, { withFileTypes: true });
  for (const dirent of dirents) {
    if (dirent.name.endsWith(".js") && !listed.has(dirent.name)) {
      add("VENDOR_UNLISTED_FILE", `${vendorRel}/${dirent.name}`, `${dirent.name} is not listed in scripts/vendor/manifest.json.`, "Remove the stray file or add it to the manifest and SOURCE.md.");
    }
  }
}

// ---------------------------------------------------------------------------
// Repository validation
// ---------------------------------------------------------------------------

/**
 * Validate the catalog repository rooted at `root`.
 * @returns {Promise<{ok: boolean, errors: object[], warnings: object[], stats: object}>}
 */
export async function validateRepository(root) {
  const rootAbs = path.resolve(root);
  const errors = [];
  const warnings = [];
  const add = (code, at, message, hint) => errors.push(issue(code, at, message, hint));
  const warn = (code, at, message) => warnings.push(issue(code, at, message));
  const stats = { workflows: 0, releases: 0, packagesVerified: 0, packageBytes: 0, indexBytes: 0 };
  const finish = () => ({ ok: errors.length === 0, errors, warnings, stats });

  await validateVendor(rootAbs, add);

  const indexRel = "index.json";
  const indexAbs = path.join(rootAbs, indexRel);
  const indexInfo = await lstatOrNull(indexAbs);
  if (!indexInfo) {
    add("INDEX_MISSING", indexRel, "index.json was not found at the repository root.", `Run \`${HUB_LINKS.build}\` to create it from the packages under workflows/.`);
    return finish();
  }
  if (indexInfo.isSymbolicLink() || !indexInfo.isFile()) {
    add("INDEX_NOT_A_FILE", indexRel, "index.json must be a regular file, not a symlink or directory.");
    return finish();
  }
  if (indexInfo.size > HUB_LIMITS.indexBytes) {
    add("INDEX_TOO_LARGE", indexRel, `index.json is ${indexInfo.size} bytes; the protocol limit is ${HUB_LIMITS.indexBytes} bytes (${HUB_LIMITS.indexBytes / (1024 * 1024)} MiB).`, "Remove releases or reduce metadata; do not raise the limit in vendored code.");
  }
  let indexBytes;
  try {
    indexBytes = await readFile(indexAbs);
  } catch (error) {
    add("INDEX_UNREADABLE", indexRel, `Could not read index.json: ${error?.message ?? error}`);
    return finish();
  }
  stats.indexBytes = indexBytes.byteLength;
  let indexText;
  try {
    indexText = UTF8.decode(indexBytes);
  } catch {
    add("INDEX_INVALID_ENTITIES", indexRel, "index.json is not valid UTF-8.");
    return finish();
  }
  let index;
  try {
    index = JSON.parse(indexText);
  } catch (error) {
    if (indexText.charCodeAt(0) === 0xfeff) {
      add(
        "INDEX_INVALID_JSON",
        indexRel,
        "index.json starts with a UTF-8 byte order mark (BOM), which JSON does not allow.",
        `Save index.json as UTF-8 without a BOM, then run \`${HUB_LINKS.build}\` to regenerate canonical bytes.`,
      );
    } else {
      add("INDEX_INVALID_JSON", indexRel, `index.json is not valid JSON: ${error?.message ?? error}`, `Regenerate it with \`${HUB_LINKS.build}\` after fixing the underlying parse problem.`);
    }
    return finish();
  }

  // Layer 1: the authoritative protocol.
  const protocolErrors = validateHubIndex(index);
  if (protocolErrors.length > 0) {
    for (const message of protocolErrors) add("INDEX_PROTOCOL", indexRel, message, "The vendored protocol in vendor/hub-protocol.js is authoritative for index and package shape.");
    return finish();
  }

  // Layer 2: repository invariants that go beyond the protocol.
  if (!isCanonicalIso(index.generatedAt)) {
    add("INDEX_TIMESTAMP", indexRel, `generatedAt ${display(index.generatedAt)} is not a canonical UTC ISO-8601 timestamp (expected e.g. "2026-12-20T15:00:00.000Z").`, `Run \`${HUB_LINKS.build}\` to write a canonical timestamp.`);
  }
  const ids = index.workflows.map((entry) => entry.id);
  const sortedIds = [...ids].sort((left, right) => left.localeCompare(right));
  if (ids.some((id, position) => id !== sortedIds[position])) {
    add("INDEX_ORDER", indexRel, `workflows must be sorted by id (localeCompare). Expected order: ${sortedIds.join(", ")}; found: ${ids.join(", ")}.`, `Run \`${HUB_LINKS.build}\` to sort the catalog deterministically.`);
  }
  stats.workflows = index.workflows.length;
  for (let entryPosition = 0; entryPosition < index.workflows.length; entryPosition += 1) {
    const entry = index.workflows[entryPosition];
    const entryWhere = `index.json workflows[${entryPosition}] (${entry.id})`;
    for (const release of entry.versions) stats.releases += 1;
    for (const release of entry.versions) {
      if (!isCanonicalIso(release.publishedAt)) {
        add("RELEASE_TIMESTAMP", `index.json workflows[${entryPosition}].versions (${entry.id}@${release.version})`, `publishedAt ${display(release.publishedAt)} is not a canonical UTC ISO-8601 timestamp.`, "Use the canonical timestamp produced by the plugin's package builder or build tooling.");
      }
      if (isCanonicalIso(index.generatedAt) && isCanonicalIso(release.publishedAt) && index.generatedAt < release.publishedAt) {
        add("INDEX_GENERATED_AT", indexRel, `generatedAt ${index.generatedAt} is older than ${entry.id}@${release.version} publishedAt ${release.publishedAt}.`, `Run \`${HUB_LINKS.build}\` to refresh index.json.`);
      }
      const expectedPath = `workflows/${entry.id}/${release.version}.json`;
      if (release.path !== expectedPath) {
        add("INDEX_PATH", entryWhere, `release ${release.version} path is ${display(release.path)}; expected exactly ${display(expectedPath)}.`, `Run \`${HUB_LINKS.build}\` to write canonical release paths.`);
      }
    }
    const versionOrder = [...entry.versions].sort((left, right) => compareSemver(left.version, right.version)).map((release) => release.version);
    if (entry.versions.some((release, position) => release.version !== versionOrder[position])) {
      add("INDEX_VERSION_ORDER", entryWhere, `versions must be listed in ascending semantic-version order. Expected: ${versionOrder.join(", ")}; found: ${entry.versions.map((release) => release.version).join(", ")}.`, `Run \`${HUB_LINKS.build}\` to rebuild the entry.`);
    }
  }

  // Layer 3: scan workflows/ without following symlinks.
  const workflowsRel = "workflows";
  const workflowsInfo = await lstatOrNull(path.join(rootAbs, workflowsRel));
  const files = new Map(); // exact repo-relative path -> byte size
  if (!workflowsInfo) {
    add("WORKFLOWS_DIR_MISSING", `${workflowsRel}/`, "The workflows/ directory is missing.", "Every published package lives at workflows/<id>/<version>.json.");
  } else if (workflowsInfo.isSymbolicLink() || !workflowsInfo.isDirectory()) {
    add("WORKFLOWS_DIR_INVALID", `${workflowsRel}/`, "workflows/ must be a real directory, not a symlink or file.");
  } else {
    for (const found of await walkTree(rootAbs, workflowsRel)) {
      if (found.kind === "symlink") {
        add("SYMLINK_NOT_ALLOWED", found.path, "Symlinks are not allowed under workflows/; publish the real package file instead.");
      } else if (found.kind === "file") {
        files.set(found.path, found.size);
      } else {
        add("UNEXPECTED_FILESYSTEM_ENTRY", found.path, "Only regular files are allowed under workflows/.");
      }
    }
  }

  const referenced = new Set();
  for (let entryPosition = 0; entryPosition < index.workflows.length; entryPosition += 1) {
    const entry = index.workflows[entryPosition];
    for (const release of entry.versions) {
      const expectedPath = `workflows/${entry.id}/${release.version}.json`;
      referenced.add(expectedPath);
      if (!files.has(expectedPath)) {
        // Distinguish a case mismatch from a truly missing file; this matters when a Linux runner reads a tree authored on Windows/macOS.
        const caseMatch = [...files.keys()].find((candidate) => candidate.toLowerCase() === expectedPath.toLowerCase());
        if (caseMatch && workflowsInfo && !workflowsInfo.isSymbolicLink()) {
          add("PACKAGE_PATH_CASE_MISMATCH", expectedPath, `index.json references ${expectedPath}, but the file on disk is ${caseMatch}. Package paths are case-sensitive.`, `Rename the file to exactly ${expectedPath} and rerun \`${HUB_LINKS.build}\`.`);
        } else if (workflowsInfo && !workflowsInfo.isSymbolicLink()) {
          add("PACKAGE_MISSING", expectedPath, `index.json lists ${entry.id}@${release.version}, but ${expectedPath} does not exist.`, "Add the package file, or remove the release from index.json with build-index after deleting the package.");
        }
        continue;
      }

      const abs = path.join(rootAbs, ...expectedPath.split("/"));
      let bytes;
      try {
        bytes = await readFile(abs);
      } catch (error) {
        add("PACKAGE_UNREADABLE", expectedPath, `Could not read package: ${error?.message ?? error}`);
        continue;
      }
      stats.packageBytes += bytes.byteLength;
      if (bytes.byteLength > HUB_LIMITS.packageBytes) {
        add("PACKAGE_TOO_LARGE", expectedPath, `Package is ${bytes.byteLength} bytes; the protocol limit is ${HUB_LIMITS.packageBytes} bytes (1 MiB).`);
      }
      if (bytes.byteLength !== release.size) {
        add("PACKAGE_SIZE_MISMATCH", expectedPath, `index.json lists size ${release.size} bytes, but the file is ${bytes.byteLength} bytes.`, `If the package change is intentional, run \`${HUB_LINKS.build}\` to recompute size and SHA-256; otherwise restore the file.`);
      }
      const actualChecksum = sha256Hex(bytes);
      if (actualChecksum !== release.checksum) {
        add("PACKAGE_CHECKSUM_MISMATCH", expectedPath, `index.json expects SHA-256 ${release.checksum}, but the file hashes to ${actualChecksum}.`, `If the package change is intentional, run \`${HUB_LINKS.build}\` to recompute size and SHA-256; otherwise restore the file.`);
      }

      let text;
      try {
        text = UTF8.decode(bytes);
      } catch {
        add("PACKAGE_INVALID_UTF8", expectedPath, "Package is not valid UTF-8.");
        continue;
      }
      let pkg;
      try {
        pkg = JSON.parse(text);
      } catch (error) {
        add("PACKAGE_INVALID_JSON", expectedPath, `Package is not valid JSON: ${error?.message ?? error}`);
        continue;
      }
      const packageErrors = validateWorkflowPackage(pkg);
      if (packageErrors.length > 0) {
        for (const message of packageErrors) {
          add("PACKAGE_PROTOCOL", expectedPath, `${entry.id}@${release.version}: ${message}`, "Packages must pass the vendored protocol validation; rebuild the package from DeepSeek Flow Studio instead of hand-editing protocol fields.");
        }
        continue;
      }
      stats.packagesVerified += 1;

      // Metadata consistency against the index entry (current catalog metadata) for EVERY release.
      for (const field of SHARED_METADATA_FIELDS) {
        const packageValue = getPath(pkg, field);
        const indexValue = getPath(entry, field);
        if (JSON.stringify(packageValue) !== JSON.stringify(indexValue)) {
          add("PACKAGE_INDEX_MISMATCH", expectedPath, `${field}: package has ${display(packageValue)} but index.json has ${display(indexValue)}.`, `Edit the package metadata and index together (run \`${HUB_LINKS.build}\` after fixing the package); old releases must also match the current catalog metadata.`);
        }
      }
      for (const field of RELEASE_FIELDS) {
        const packageValue = getPath(pkg, field);
        const indexValue = release[field];
        if (JSON.stringify(packageValue) !== JSON.stringify(indexValue)) {
          add("PACKAGE_INDEX_MISMATCH", expectedPath, `${field}: package has ${display(packageValue)} but index.json release ${release.version} has ${display(indexValue)}.`, "Recompute the release entry with build-index; do not point index.json at a release with different version, timestamp or minimum plugin version.");
        }
      }
    }
  }

  // Anything under workflows/ that the index does not reference is a stray or
  // an unlisted package: only releases listed in a merged index are installable.
  for (const rel of files.keys()) {
    if (!referenced.has(rel)) {
      add("UNLISTED_WORKFLOW_FILE", rel, `${rel} is not referenced by index.json.`, "Either publish it by adding the release and running build-index, or remove the stray file.");
    }
  }
  if (stats.workflows === 0) {
    warn("EMPTY_CATALOG", indexRel, "index.json contains no workflows yet.");
  }
  return finish();
}

// ---------------------------------------------------------------------------
// Index building
// ---------------------------------------------------------------------------

/**
 * Scan and validate every package under workflows/, then assemble the sorted
 * catalog entries. Fails on any package error, unexpected file, unsafe path,
 * path/id/version mismatch, or metadata drift between releases of one workflow.
 */
export async function collectCatalogEntries(root) {
  const rootAbs = path.resolve(root);
  const errors = [];
  const add = (code, at, message, hint) => errors.push(issue(code, at, message, hint));
  const packages = [];
  const stats = { workflows: 0, releases: 0, packageBytes: 0 };

  const workflowsRel = "workflows";
  const workflowsInfo = await lstatOrNull(path.join(rootAbs, workflowsRel));
  if (!workflowsInfo) {
    add("WORKFLOWS_DIR_MISSING", `${workflowsRel}/`, "The workflows/ directory is missing.", "Create workflows/<id>/<version>.json package files before building the index.");
    return { errors, entries: [], packages, stats };
  }
  if (workflowsInfo.isSymbolicLink() || !workflowsInfo.isDirectory()) {
    add("WORKFLOWS_DIR_INVALID", `${workflowsRel}/`, "workflows/ must be a real directory, not a symlink or file.");
    return { errors, entries: [], packages, stats };
  }

  for (const found of await walkTree(rootAbs, workflowsRel)) {
    if (found.kind !== "file") {
      add("UNSUPPORTED_WORKFLOW_ENTRY", found.path, found.kind === "symlink" ? "Symlinks are not allowed under workflows/." : "Only regular package files are allowed under workflows/.");
      continue;
    }
    const match = PACKAGE_REL_RE.exec(found.path);
    const pathId = match?.[1];
    const pathVersion = match?.[2];
    if (!match || !ID_RE.test(pathId) || !VERSION_RE.test(pathVersion)) {
      add("UNEXPECTED_WORKFLOW_FILE", found.path, "Unexpected file under workflows/. Package files must live at workflows/<id>/<version>.json, where <id> is lower-kebab-case and <version> is strict semver.", "Move or rename the file, or remove it. Only package files belong under workflows/.");
      continue;
    }
    if (found.size > HUB_LIMITS.packageBytes) {
      add("PACKAGE_TOO_LARGE", found.path, `Package is ${found.size} bytes; the protocol limit is ${HUB_LIMITS.packageBytes} bytes (1 MiB).`);
      continue;
    }
    let bytes;
    try {
      bytes = await readFile(path.join(rootAbs, ...found.path.split("/")));
    } catch (error) {
      add("PACKAGE_UNREADABLE", found.path, `Could not read package: ${error?.message ?? error}`);
      continue;
    }
    stats.packageBytes += bytes.byteLength;
    let pkg;
    try {
      pkg = JSON.parse(UTF8.decode(bytes));
    } catch (error) {
      add("PACKAGE_INVALID_JSON", found.path, `Package is not valid UTF-8 JSON: ${error?.message ?? error}`);
      continue;
    }
    const packageErrors = validateWorkflowPackage(pkg);
    if (packageErrors.length > 0) {
      for (const message of packageErrors) add("PACKAGE_PROTOCOL", found.path, `${pathId}@${pathVersion}: ${message}`);
      continue;
    }
    const canonicalPath = `workflows/${pkg.id}/${pkg.version}.json`;
    if (found.path !== canonicalPath) {
      add("PACKAGE_PATH_ID_MISMATCH", found.path, `Package identifies itself as ${pkg.id}@${pkg.version}, so its file must be ${canonicalPath}.`, "Move the package to its canonical path (or rebuild it with the intended id/version).");
      continue;
    }
    packages.push({ relPath: found.path, bytes, checksum: sha256Hex(bytes), size: bytes.byteLength, pkg });
  }

  // Group by workflow id. Every release of one workflow must share the same
  // catalog metadata, because index entries carry a single metadata block
  // (the plugin checks every downloaded release against it).
  const groups = new Map();
  for (const entry of packages) {
    if (!groups.has(entry.pkg.id)) groups.set(entry.pkg.id, []);
    groups.get(entry.pkg.id).push(entry);
  }
  const catalogEntries = [];
  for (const [id, group] of groups) {
    const ordered = [...group].sort((left, right) => compareSemver(left.pkg.version, right.pkg.version));
    const baseline = ordered[0];
    let consistent = true;
    for (const candidate of ordered.slice(1)) {
      for (const field of SHARED_METADATA_FIELDS) {
        const referenceValue = getPath(baseline.pkg, field);
        const candidateValue = getPath(candidate.pkg, field);
        if (JSON.stringify(referenceValue) !== JSON.stringify(candidateValue)) {
          consistent = false;
          add("METADATA_DRIFT", candidate.relPath, `${id}: metadata "${field}" differs between ${baseline.pkg.version} (${display(referenceValue)}) and ${candidate.pkg.version} (${display(candidateValue)}).`, "All releases of a workflow must use the same current name, description, author, license, category and tags; align the package metadata and rebuild the index.");
        }
      }
    }
    if (!consistent) continue;
    const latest = ordered[ordered.length - 1].pkg;
    catalogEntries.push({
      id,
      name: latest.name,
      description: latest.description,
      author: latest.author.name !== undefined ? { github: latest.author.github, name: latest.author.name } : { github: latest.author.github },
      license: latest.license,
      category: latest.category,
      tags: [...latest.tags],
      latest: latest.version,
      versions: ordered.map(({ pkg, relPath, checksum, size }) => ({
        version: pkg.version,
        path: relPath,
        checksum,
        size,
        publishedAt: pkg.publishedAt,
        minPluginVersion: pkg.minPluginVersion,
      })),
    });
  }
  catalogEntries.sort((left, right) => left.id.localeCompare(right.id));
  stats.workflows = catalogEntries.length;
  stats.releases = packages.length;
  return { errors, entries: catalogEntries, packages, stats };
}

async function readExistingIndex(root) {
  const abs = path.join(path.resolve(root), "index.json");
  try {
    const bytes = await readFile(abs);
    const text = UTF8.decode(bytes);
    const index = JSON.parse(text);
    return { exists: true, bytes, text, index, validShape: validateHubIndex(index).length === 0 };
  } catch (error) {
    if (error?.code === "ENOENT") return { exists: false };
    return { exists: false, error };
  }
}

function maxPublishedAt(entries) {
  let max = null;
  for (const entry of entries) for (const release of entry.versions) if (max === null || release.publishedAt > max) max = release.publishedAt;
  return max;
}

/**
 * Plan an index.json build without writing anything.
 * - `generatedAt` (optional): explicit canonical timestamp, must not precede any release.
 * - With an existing index whose entries are unchanged, generatedAt is preserved.
 * - When entries change after an existing valid index, the current time is used.
 * - A first build (no existing index) uses the newest release publishedAt so
 *   regenerating a fresh checkout from committed packages is deterministic.
 */
export async function planIndexBuild(root, { generatedAt: requestedGeneratedAt } = {}) {
  const errors = [];
  const add = (code, at, message, hint) => errors.push(issue(code, at, message, hint));
  const { errors: packageErrors, entries, stats } = await collectCatalogEntries(root);
  errors.push(...packageErrors);
  const existing = await readExistingIndex(root);
  const maxPublished = maxPublishedAt(entries);

  let generatedAt = null;
  if (requestedGeneratedAt !== undefined) {
    if (!isCanonicalIso(requestedGeneratedAt)) {
      add("BUILD_TIMESTAMP_INVALID", "--generated-at", `Expected a canonical UTC ISO-8601 timestamp such as 2026-12-20T15:00:00.000Z; got ${display(requestedGeneratedAt)}.`);
    } else if (maxPublished !== null && requestedGeneratedAt < maxPublished) {
      add("BUILD_TIMESTAMP_INVALID", "--generated-at", `generatedAt ${requestedGeneratedAt} must not be older than the newest release publishedAt ${maxPublished}.`);
    } else {
      generatedAt = requestedGeneratedAt;
    }
  } else if (errors.length === 0) {
    const previousGeneratedAt = isCanonicalIso(existing.index?.generatedAt) && existing.validShape ? existing.index.generatedAt : null;
    const previousFresh = previousGeneratedAt !== null && (maxPublished === null || previousGeneratedAt >= maxPublished);
    const entriesEqual = existing.validShape && existing.index.schema === HUB_INDEX_SCHEMA && stableStringify(existing.index.workflows) === stableStringify(entries);
    if (previousFresh && entriesEqual) {
      generatedAt = previousGeneratedAt;
    } else if (previousFresh && existing.exists) {
      // Entries changed under a valid existing index: record the actual generation time, never move backwards.
      const now = new Date().toISOString();
      generatedAt = now >= previousGeneratedAt ? now : previousGeneratedAt;
    } else {
      generatedAt = maxPublished ?? previousGeneratedAt ?? new Date().toISOString();
    }
  }

  if (errors.length > 0 || generatedAt === null) {
    return { errors, index: null, text: null, entries, stats, existing, maxPublished };
  }
  const index = buildHubIndex(entries, generatedAt);
  const indexErrors = validateHubIndex(index);
  for (const message of indexErrors) add("BUILD_INDEX_INVALID", "index.json", message);
  const text = canonicalIndexText(index);
  const byteLength = Buffer.byteLength(text, "utf8");
  if (byteLength > HUB_LIMITS.indexBytes) {
    add("INDEX_TOO_LARGE", "index.json", `The generated index would be ${byteLength} bytes; the protocol limit is ${HUB_LIMITS.indexBytes} bytes.`, "Reduce the catalog (for example, retire workflows) so the index fits.");
  }
  return { errors, index, text, entries, stats, existing, maxPublished };
}

/** Human-readable explanation of why index.json differs from the packages. */
export function explainIndexDiff(plan, existingRaw) {
  const lines = [];
  const existing = plan.existing.index;
  const expected = plan.index;
  if (!existing || typeof existing !== "object" || !Array.isArray(existing.workflows)) {
    lines.push("index.json could not be compared with the generated catalog.");
    return lines;
  }
  const oldById = new Map(existing.workflows.map((entry) => [entry?.id, entry]));
  const newById = new Map(expected.workflows.map((entry) => [entry.id, entry]));
  for (const id of newById.keys()) if (!oldById.has(id)) lines.push(`+ ${id}: present in packages but missing from index.json`);
  for (const id of oldById.keys()) if (!newById.has(id)) lines.push(`- ${id}: listed in index.json but has no package files`);
  for (const [id, next] of newById) {
    const previous = oldById.get(id);
    if (!previous) continue;
    if (stableStringify(previous) !== stableStringify(next)) {
      const details = [];
      if (JSON.stringify(previous.latest) !== JSON.stringify(next.latest)) details.push(`latest ${display(previous.latest)} -> ${display(next.latest)}`);
      if (JSON.stringify(previous.versions) !== JSON.stringify(next.versions)) details.push(`versions/checksums/sizes changed (${previous.versions?.length ?? 0} -> ${next.versions.length} release entries)`);
      for (const field of ["name", "description", "author", "license", "category", "tags"]) {
        if (JSON.stringify(previous[field]) !== JSON.stringify(next[field])) details.push(`metadata "${field}" differs`);
      }
      lines.push(`~ ${id}: ${details.length ? details.join("; ") : "entry differs"}`);
    }
  }
  if (lines.length === 0) {
    const canonicalExisting = existingRaw !== null && existingRaw !== undefined ? `${stableStringify(existing, 2)}\n` : "";
    if (existingRaw !== undefined && canonicalExisting === plan.text) {
      lines.push("index.json is semantically current and canonically formatted.");
    } else {
      lines.push("index.json is semantically current but not in canonical form (2-space stableStringify order with LF line endings and a trailing newline).");
    }
  } else {
    lines.push("Run `node scripts/build-index.mjs` to regenerate index.json from the packages.");
  }
  return lines;
}

/** Write index.json atomically from a successful plan. */
export async function writePlannedIndex(root, plan) {
  const target = path.join(path.resolve(root), "index.json");
  const temporary = `${target}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(temporary, plan.text, "utf8");
  await rename(temporary, target);
}

// ---------------------------------------------------------------------------
// CLI helpers shared by scripts/validate.mjs and scripts/build-index.mjs
// ---------------------------------------------------------------------------

/** Minimal strict flag parser: returns {options} or {error}. Unknown flags are errors. */
export function parseCliArgs(argv, { valueFlags = [], booleanFlags = [] } = {}) {
  const options = {};
  const acceptedValues = new Set(valueFlags);
  const acceptedBooleans = new Set(booleanFlags);
  for (let position = 0; position < argv.length; position += 1) {
    const arg = argv[position];
    if (!arg.startsWith("--")) return { error: `Unexpected argument ${display(arg)}.` };
    const equals = arg.indexOf("=");
    const name = equals === -1 ? arg : arg.slice(0, equals);
    if (acceptedBooleans.has(name)) {
      if (equals !== -1) return { error: `${name} does not take a value.` };
      options[name.slice(2)] = true;
    } else if (acceptedValues.has(name)) {
      const value = equals === -1 ? argv[++position] : arg.slice(equals + 1);
      if (value === undefined || value === "" || (equals === -1 && value.startsWith("--"))) return { error: `${name} requires a value.` };
      options[name.slice(2)] = value;
    } else {
      return { error: `Unknown option ${name}.` };
    }
  }
  return { options };
}

export function formatIssues(errors, warnings = []) {
  const lines = [];
  for (const warning of warnings) lines.push(`warning [${warning.code}] ${warning.path}: ${warning.message}`);
  errors.forEach((error, position) => {
    lines.push(`${position + 1}. [${error.code}] ${error.path}`);
    lines.push(`   ${error.message}`);
    if (error.hint) lines.push(`   -> ${error.hint}`);
  });
  return lines.join("\n");
}
