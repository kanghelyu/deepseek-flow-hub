#!/usr/bin/env node
// Sync the catalog bundles to the counted GitHub release and refresh stats.json.
//
//   node scripts/release-assets.mjs --sync --stats stats.json
//       Ensure the `catalog-bundles` prerelease exists, upload any bundle asset
//       that is missing there, then write stats.json from the release counters.
//
//   node scripts/release-assets.mjs --stats stats.json
//       Refresh stats.json from the existing release assets (no uploads).
//
//   node scripts/release-assets.mjs --sync --dry-run
//       Print what would be created/uploaded; never calls a mutating gh command.
//
// Needs the GitHub CLI (`gh`) authenticated with `contents: write` for the
// target repository. In GitHub Actions, GITHUB_TOKEN with `contents: write`
// works. `--repo` defaults to $GITHUB_REPOSITORY or kanghelyu/deepseek-flow-hub.
//
// Why release assets: GitHub exposes a cumulative `download_count` for each
// release asset through both the REST API and `gh release view --json assets`,
// and those downloads are public and unauthenticated to read. Each workflow
// version is mirrored as `<id>_<version>.json` with the exact bytes of
// `workflows/<id>/<version>.json`; the plugin and the website fetch their
// bundles from this release so real downloads are counted.

import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  RELEASE_NOTES,
  RELEASE_TAG,
  RELEASE_TITLE,
  buildStats,
  parseReleaseAssetName,
  planReleaseAssets,
  statsText
} from "./lib/release-stats.mjs";
import { stableStringify } from "./vendor/hub-protocol.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_REPO = "kanghelyu/deepseek-flow-hub";
const USAGE = `Usage: node scripts/release-assets.mjs [--sync] [--stats <path>] [--repo <owner/name>] [--tag <name>] [--dry-run]

  --sync          create the release if missing and upload missing bundle assets
  --stats <path>  write download statistics to <path> (for example stats.json)
  --repo <slug>   GitHub repository (default: $GITHUB_REPOSITORY or ${DEFAULT_REPO})
  --tag <name>    release tag that stores the bundle assets (default: ${RELEASE_TAG})
  --dry-run       show what would happen without mutating GitHub or writing files
  -h, --help      show this help`;

class CliError extends Error {}

function parseArgs(argv) {
  const options = {
    sync: false,
    dryRun: false,
    help: false,
    stats: null,
    repo: process.env.GITHUB_REPOSITORY || DEFAULT_REPO,
    tag: RELEASE_TAG
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--sync") options.sync = true;
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--stats" || arg === "--repo" || arg === "--tag") {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith("-")) throw new CliError(`${arg} requires a value.`);
      options[arg.slice(2)] = value;
      index += 1;
    } else if (arg.startsWith("--stats=") || arg.startsWith("--repo=") || arg.startsWith("--tag=")) {
      const [name, ...rest] = arg.slice(2).split("=");
      const value = rest.join("=");
      if (!value) throw new CliError(`--${name} requires a value.`);
      options[name] = value;
    } else {
      throw new CliError(`Unknown argument: ${arg}`);
    }
  }
  if (!/^[^/\s]+\/[^/\s]+$/.test(options.repo)) throw new CliError(`--repo must look like owner/name, got ${JSON.stringify(options.repo)}.`);
  if (!options.tag.trim()) throw new CliError("--tag must not be empty.");
  return options;
}

function gh(args, { allowFailure = false } = {}) {
  const result = spawnSync("gh", args, { encoding: "utf8", env: process.env, windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
  if (result.error) {
    if (result.error.code === "ENOENT") throw new CliError("GitHub CLI (gh) is not installed or not on PATH.");
    throw result.error;
  }
  const status = result.status ?? 1;
  const stdout = (result.stdout ?? "").trim();
  const stderr = (result.stderr ?? "").trim();
  if (status !== 0 && !allowFailure) {
    throw new CliError(`gh ${args.slice(0, 3).join(" ")} failed (exit ${status}): ${stderr || stdout || "no output"}`);
  }
  return { status, stdout, stderr };
}

function readRelease(repo, tag) {
  const result = gh(["release", "view", tag, "--repo", repo, "--json", "assets,isDraft,isPrerelease,tagName"], { allowFailure: true });
  if (result.status !== 0) {
    const text = `${result.stderr} ${result.stdout}`;
    if (/not found|HTTP 404|could not be found|no release/i.test(text)) return null;
    throw new CliError(`Could not read release ${tag} in ${repo}: ${result.stderr || result.stdout}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(result.stdout || "{}");
  } catch {
    throw new CliError(`gh returned invalid JSON for release ${tag}.`);
  }
  return { ...parsed, assets: Array.isArray(parsed.assets) ? parsed.assets : [] };
}

async function readLocalBundles(index) {
  const bundles = new Map();
  const rootPrefix = ROOT + path.sep;
  for (const entry of Array.isArray(index?.workflows) ? index.workflows : []) {
    for (const release of Array.isArray(entry?.versions) ? entry.versions : []) {
      const releasePath = release?.path;
      if (typeof releasePath !== "string" || releasePath.startsWith("/") || releasePath.includes("\\") || releasePath.split("/").some((part) => part === ".." || part === "." || part === "")) continue;
      const absolute = path.resolve(ROOT, releasePath);
      if (!absolute.startsWith(rootPrefix)) continue;
      try {
        bundles.set(releasePath, await readFile(absolute));
      } catch (error) {
        if (error?.code !== "ENOENT") throw error;
      }
    }
  }
  return bundles;
}

function sameStatsExceptGeneratedAt(previous, next) {
  try {
    return stableStringify({ ...previous, generatedAt: null }, 0) === stableStringify({ ...next, generatedAt: null }, 0);
  } catch {
    return false;
  }
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`FAIL release-assets: ${error.message}\n\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    console.log(USAGE);
    return;
  }
  const log = (message) => console.log(message);

  // 1. Local batches: verify every index release against its bundle bytes.
  const index = JSON.parse(await readFile(path.join(ROOT, "index.json"), "utf8"));
  const bundles = await readLocalBundles(index);
  const { assets, issues } = planReleaseAssets(index, bundles);
  if (issues.length > 0) throw new CliError(`index.json and workflows/ disagree:\n- ${issues.join("\n- ")}`);
  if (assets.length === 0) throw new CliError("index.json lists no workflow releases to publish.");

  // 2. Compare with the release. `--sync` creates it and uploads what is missing.
  let release = readRelease(options.repo, options.tag);
  if (options.sync) {
    if (!release) {
      if (options.dryRun) {
        log(`[dry-run] would create prerelease ${options.tag} in ${options.repo} ("${RELEASE_TITLE}")`);
        release = { assets: [] };
      } else {
        gh(["release", "create", options.tag, "--repo", options.repo, "--prerelease", "--title", RELEASE_TITLE, "--notes", RELEASE_NOTES]);
        release = readRelease(options.repo, options.tag);
        if (!release) throw new CliError(`Release ${options.tag} was created but could not be read back.`);
        log(`Created prerelease ${options.tag} in ${options.repo}.`);
      }
    }
  }

  const existingNames = new Set((release?.assets ?? []).map((asset) => asset.name));
  const expectedNames = new Set(assets.map((asset) => asset.name));
  const missing = assets.filter((asset) => !existingNames.has(asset.name));
  const orphanBundles = (release?.assets ?? []).map((asset) => asset.name).filter((name) => parseReleaseAssetName(name) && !expectedNames.has(name));
  const untracked = (release?.assets ?? []).map((asset) => asset.name).filter((name) => !parseReleaseAssetName(name) && !expectedNames.has(name));
  log(`${options.sync ? "Sync" : "Check"} ${options.repo}@${options.tag}: ${assets.length - missing.length}/${assets.length} bundle asset(s) present, ${missing.length} missing.`);
  if (untracked.length > 0) log(`Ignoring ${untracked.length} untracked release asset(s): ${untracked.join(", ")}`);
  if (orphanBundles.length > 0) log(`Ignoring ${orphanBundles.length} bundle asset(s) no longer listed in index.json: ${orphanBundles.join(", ")}`);

  if (options.dryRun) {
    if (missing.length > 0) log(`[dry-run] would upload ${missing.length} asset(s): ${missing.map((asset) => asset.name).join(", ")}`);
  } else if (missing.length > 0 && options.sync) {
    const directory = await mkdtemp(path.join(tmpdir(), "hub-release-assets-"));
    try {
      const files = [];
      for (const asset of missing) {
        const file = path.join(directory, asset.name);
        await writeFile(file, asset.bytes);
        files.push(file);
      }
      log(`Uploading ${files.length} bundle asset(s) to ${options.tag}...`);
      gh(["release", "upload", options.tag, ...files, "--repo", options.repo]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
    release = readRelease(options.repo, options.tag);
    if (!release) throw new CliError(`Release ${options.tag} disappeared after upload.`);
    let finalNames = new Set(release.assets.map((asset) => asset.name));
    if (assets.some((asset) => !finalNames.has(asset.name))) {
      // Asset listings can lag a moment behind a fresh upload.
      await new Promise((resolveWait) => setTimeout(resolveWait, 2000));
      release = readRelease(options.repo, options.tag);
      if (!release) throw new CliError(`Release ${options.tag} disappeared after upload.`);
      finalNames = new Set(release.assets.map((asset) => asset.name));
    }
  }

  const releaseAssets = release?.assets ?? [];
  const presentNames = new Set(releaseAssets.map((asset) => asset.name));
  const stillMissing = assets.filter((asset) => !presentNames.has(asset.name));
  if (!options.dryRun && stillMissing.length > 0) {
    throw new CliError(`Release ${options.tag} is missing ${stillMissing.length} bundle asset(s): ${stillMissing.map((asset) => asset.name).join(", ")}${options.sync ? "" : ". Run with --sync first."}`);
  }
  if (!options.stats) return;

  // 3. Fold counters into stats.json. Keep the previous generatedAt when only
  //    time passed, so a quiet refresh produces no commit and no deploy.
  const target = path.resolve(process.cwd(), options.stats);
  let previousText = null;
  let previous = null;
  try {
    previousText = await readFile(target, "utf8");
    previous = JSON.parse(previousText);
  } catch {
    // First run or unreadable file: write a fresh document.
  }
  let stats = buildStats(index, releaseAssets, { generatedAt: new Date().toISOString(), repository: options.repo, tag: options.tag });
  if (previous && typeof previous.generatedAt === "string" && sameStatsExceptGeneratedAt(previous, stats)) {
    stats = { ...stats, generatedAt: previous.generatedAt };
  }
  const text = statsText(stats);
  if (options.dryRun) {
    log(`[dry-run] would write ${options.stats}: ${stats.totals.workflows} workflow(s), ${stats.totals.assets} asset(s), ${stats.totals.downloads} download(s).`);
    return;
  }
  const changed = previousText !== text;
  if (changed) {
    await mkdir(path.dirname(target), { recursive: true });
    const temporary = `${target}.${process.pid}.tmp`;
    await writeFile(temporary, text, "utf8");
    await rename(temporary, target);
  }
  log(`${changed ? "Updated" : "Unchanged"} ${path.relative(process.cwd(), target) || target}: ${stats.totals.workflows} workflow(s), ${stats.totals.assets} asset(s), ${stats.totals.downloads} download(s), ${stats.totals.missingAssets} missing.`);
}

main().catch((error) => {
  console.error(`FAIL release-assets: ${error instanceof CliError ? error.message : error?.stack ?? String(error)}`);
  process.exitCode = 1;
});
