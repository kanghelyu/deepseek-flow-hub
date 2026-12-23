// Download statistics pipeline for the DeepSeek Flow Hub.
//
// Every workflow version listed in index.json is mirrored as an asset on the
// `catalog-bundles` GitHub release (`<id>_<version>.json`, identical bytes to
// `workflows/<id>/<version>.json`). GitHub reports a cumulative download count
// per release asset, and `scripts/release-assets.mjs` folds those counters into
// `stats.json`. This module holds the pure planning/aggregation logic so the
// CLI and the tooling tests share one implementation.

import { createHash } from "node:crypto";

import {
  HUB_REPOSITORY,
  compareSemver,
  isValidHubId,
  isValidSemver,
  stableStringify
} from "../vendor/hub-protocol.js";

export const RELEASE_TAG = "catalog-bundles";
export const RELEASE_TITLE = "Catalog download bundles";
export const RELEASE_NOTES = [
  "Release assets for the DeepSeek Flow Hub catalog.",
  "",
  "Every `workflows/<id>/<version>.json` bundle in `index.json` is mirrored here as `<id>_<version>.json`.",
  "GitHub counts downloads of these assets; `scripts/release-assets.mjs` folds those counts into `stats.json`.",
  "Do not edit, re-upload or delete these assets by hand: `--clobber` resets a counter, and manual uploads are not tracked.",
  "Run `node scripts/release-assets.mjs --sync --stats stats.json` instead."
].join("\n");
export const STATS_SCHEMA = 1;
export const STATS_SOURCE = "github-release-assets";
export const STATS_FILE = "stats.json";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** Release asset name for one workflow version: `<id>_<version>.json`. */
export function releaseAssetName(id, version) {
  if (!isValidHubId(id) || !isValidSemver(version)) return null;
  return `${id}_${version}.json`;
}

/** Inverse of releaseAssetName; null for anything that is not a bundle asset. */
export function parseReleaseAssetName(name) {
  if (typeof name !== "string" || !name.endsWith(".json")) return null;
  const stem = name.slice(0, -".json".length);
  const separator = stem.indexOf("_");
  if (separator <= 0 || separator !== stem.lastIndexOf("_")) return null;
  const id = stem.slice(0, separator);
  const version = stem.slice(separator + 1);
  if (!isValidHubId(id) || !isValidSemver(version)) return null;
  return { id, version };
}

function unsafeBundlePath(path) {
  return typeof path !== "string" || path === "" || path.startsWith("/") || path.includes("\\") || path.split("/").some((part) => part === ".." || part === "." || part === "");
}

/**
 * Match every index release to its local bundle bytes and verify the copy
 * against the checksum and size recorded in index.json.
 *
 * `bundles` may be a Map or a plain object keyed by release path. Returns
 * `{ assets, issues }`; `assets` entries add `name` and `bytes`.
 */
export function planReleaseAssets(index, bundles) {
  const assets = [];
  const issues = [];
  const lookup = (releasePath) => (bundles instanceof Map ? bundles.get(releasePath) : bundles?.[releasePath]);
  for (const entry of Array.isArray(index?.workflows) ? index.workflows : []) {
    for (const release of Array.isArray(entry?.versions) ? entry.versions : []) {
      const name = releaseAssetName(entry?.id, release?.version);
      if (!name) {
        issues.push(`invalid release identity: ${String(entry?.id)}@${String(release?.version)}`);
        continue;
      }
      if (unsafeBundlePath(release.path)) {
        issues.push(`${name}: unsafe bundle path ${JSON.stringify(release.path)}`);
        continue;
      }
      const raw = lookup(release.path);
      if (raw === undefined || raw === null) {
        issues.push(`${name}: missing bundle ${release.path}`);
        continue;
      }
      const bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
      if (bytes.length !== release.size) {
        issues.push(`${name}: bundle size ${bytes.length} does not match index size ${release.size}`);
        continue;
      }
      if (sha256(bytes) !== release.checksum) {
        issues.push(`${name}: bundle SHA-256 does not match index checksum`);
        continue;
      }
      assets.push({ id: entry.id, version: release.version, name, path: release.path, checksum: release.checksum, size: release.size, bytes });
    }
  }
  return { assets, issues };
}

function downloadCountOf(asset) {
  const count = asset?.downloadCount ?? asset?.download_count;
  return count;
}

/**
 * Fold GitHub release asset counters into the `stats.json` document.
 *
 * `releaseAssets` is the `assets` array from `gh release view --json assets`
 * (camelCase `downloadCount`) or the REST API (snake_case `download_count`).
 * Unknown assets (for example the release probe file) are ignored. Assets that
 * index.json references but the release does not have are reported in
 * `missingAssets` instead of being silently reported as zero downloads.
 */
export function buildStats(index, releaseAssets, options = {}) {
  if (!Array.isArray(releaseAssets)) throw new Error("releaseAssets must be an array.");
  const generatedAt = new Date(options.generatedAt ?? Date.now()).toISOString();
  const repository = options.repository ?? HUB_REPOSITORY;
  const tag = options.tag ?? RELEASE_TAG;
  const counts = new Map();
  for (const asset of releaseAssets) {
    if (!asset || typeof asset.name !== "string") continue;
    const count = downloadCountOf(asset);
    if (!Number.isInteger(count) || count < 0) throw new Error(`Release asset ${JSON.stringify(asset.name)} has an invalid download count: ${String(count)}`);
    counts.set(asset.name, count);
  }
  const workflows = {};
  const missingAssets = [];
  let totalDownloads = 0;
  let matchedAssets = 0;
  for (const entry of Array.isArray(index?.workflows) ? index.workflows : []) {
    const versions = {};
    let downloads = 0;
    let measured = false;
    const releases = [...(Array.isArray(entry?.versions) ? entry.versions : [])].sort((left, right) => compareSemver(left.version, right.version));
    for (const release of releases) {
      const name = releaseAssetName(entry?.id, release?.version);
      if (!name) throw new Error(`Invalid release identity in index: ${String(entry?.id)}@${String(release?.version)}`);
      if (!counts.has(name)) {
        missingAssets.push(name);
        continue;
      }
      const count = counts.get(name);
      versions[release.version] = count;
      downloads += count;
      matchedAssets += 1;
      measured = true;
    }
    if (measured) {
      workflows[entry.id] = { downloads, versions };
      totalDownloads += downloads;
    }
  }
  missingAssets.sort();
  return {
    schema: STATS_SCHEMA,
    generatedAt,
    source: STATS_SOURCE,
    repository,
    assetTag: tag,
    workflows,
    totals: {
      workflows: Object.keys(workflows).length,
      assets: matchedAssets,
      downloads: totalDownloads,
      missingAssets: missingAssets.length
    },
    missingAssets
  };
}

/** Canonical on-disk form of stats.json (deterministic key order + newline). */
export function statsText(stats) {
  return `${stableStringify(stats, 2)}\n`;
}
