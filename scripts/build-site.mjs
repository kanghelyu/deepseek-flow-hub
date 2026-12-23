#!/usr/bin/env node
/**
 * Stage the static catalog site for GitHub Pages.
 *
 * GitHub Pages publishes an artifact, not the repository root. The browser
 * page lives in `site/index.html` while the catalog data lives at the
 * repository root, so this script assembles one self-contained directory:
 *
 *   _site/index.html
 *   _site/hub-search.js           (ES module imported by index.html)
 *   _site/stats.json              (optional; download stats once published)
 *   _site/index.json
 *   _site/workflows/<id>/<version>.json
 *   _site/.nojekyll
 *
 * The deployed page reads `index.json` from its own origin first, then falls
 * back to raw.githubusercontent.com and jsDelivr, so the relative path works
 * under the project Pages base path.
 * `site/hub-search.js` is a byte-identical vendored copy of the plugin's
 * `src/client/hub-search.js` and must be shipped next to `index.html` so the
 * relative module import resolves on Pages. `stats.json` is optional until the
 * download-stats workflow publishes its first run; when present it must be a
 * schema 1 document and is staged byte-for-byte.
 *
 * Usage:
 *   node scripts/build-site.mjs [--out <dir>]
 *
 * Exit codes: 0 = staged, 1 = failure.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, lstat, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const SITE_SRC = path.join(REPO_ROOT, 'site', 'index.html');
const HUB_SEARCH_SRC = path.join(REPO_ROOT, 'site', 'hub-search.js');
const STATS_SRC = path.join(REPO_ROOT, 'stats.json');
const INDEX_SRC = path.join(REPO_ROOT, 'index.json');
const WORKFLOWS_SRC = path.join(REPO_ROOT, 'workflows');
const PROTECTED_DIRS = ['site', 'workflows', 'scripts', 'test', '.github', '.git', 'LICENSES'];
const PLACEHOLDER = /__APP_SCRIPT__|\/\/ __[A-Z_]+__/;
const RELEASE_PATH = /^workflows\/[A-Za-z0-9._+-]+\/[A-Za-z0-9._+-]+\.json$/;

function fail(message) {
  console.error(`FAIL build-site: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  let out = path.join(REPO_ROOT, '_site');
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/build-site.mjs [--out <dir>]');
      process.exit(0);
    }
    if (arg === '--out') {
      if (!argv[i + 1]) fail('--out requires a directory');
      out = path.resolve(process.cwd(), argv[++i]);
      continue;
    }
    fail(`unknown argument: ${arg}`);
  }
  return { out };
}

function isSameOrInside(child, parent) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function assertSafeOutDir(out) {
  const relativeToRepo = path.relative(REPO_ROOT, out);
  if (relativeToRepo === '') fail('refusing to use the repository root as the output directory');
  if (relativeToRepo.startsWith('..') || path.isAbsolute(relativeToRepo)) {
    // Outside the working tree is allowed, but never an ancestor of it.
    if (isSameOrInside(REPO_ROOT, out)) fail('refusing to use an ancestor of the repository as the output directory');
    if (path.dirname(out) === out) fail('refusing to use a filesystem root as the output directory');
    return;
  }
  for (const protectedName of PROTECTED_DIRS) {
    const protectedPath = path.join(REPO_ROOT, protectedName);
    if (isSameOrInside(out, protectedPath)) {
      fail(`refusing to write inside protected source directory "${protectedName}/"`);
    }
    if (isSameOrInside(protectedPath, out)) {
      fail(`refusing to replace source directory "${protectedName}/"`);
    }
  }
  if (['index.json', 'LICENSE', '.gitignore', 'README.md', 'PROTOCOL.md'].includes(relativeToRepo)) {
    fail(`refusing to replace repository file "${relativeToRepo}"`);
  }
}

async function assertNoSymlinks(directory, relativeBase) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    const relative = `${relativeBase}/${entry.name}`;
    if (entry.isSymbolicLink()) fail(`symlinks are not allowed in the published catalog: ${relative}`);
    if (entry.isDirectory()) await assertNoSymlinks(full, relative);
  }
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function main() {
  const { out } = parseArgs(process.argv.slice(2));
  assertSafeOutDir(out);

  // ---- Read and sanity-check inputs before touching the output directory.
  let siteHtml;
  try {
    siteHtml = await readFile(SITE_SRC, 'utf8');
  } catch {
    fail('site/index.html is missing');
  }
  if (!/^<!doctype html>/i.test(siteHtml) || !/<\/html>\s*$/i.test(siteHtml)) {
    fail('site/index.html does not look like a complete HTML document');
  }
  const placeholder = siteHtml.match(PLACEHOLDER);
  if (placeholder) fail(`site/index.html still contains an unresolved placeholder (${placeholder[0]})`);
  if (!siteHtml.includes('<meta charset="utf-8">')) fail('site/index.html must declare <meta charset="utf-8">');
  if (!/<script\s+type="module">/.test(siteHtml) || !/from\s+['"]\.\/hub-search\.js['"]/.test(siteHtml)) {
    fail('site/index.html must import ./hub-search.js from a module script');
  }

  let hubSearchBytes;
  try {
    hubSearchBytes = await readFile(HUB_SEARCH_SRC);
  } catch {
    fail('site/hub-search.js is missing');
  }
  if (!hubSearchBytes.length) fail('site/hub-search.js is empty');

  let indexText;
  try {
    indexText = await readFile(INDEX_SRC, 'utf8');
  } catch {
    fail('index.json is missing');
  }
  let index;
  try {
    index = JSON.parse(indexText);
  } catch (err) {
    fail(`index.json is not valid JSON: ${err.message}`);
  }
  if (!index || index.schema !== 1 || !Array.isArray(index.workflows)) fail('index.json is not a schema 1 catalog');
  if (!index.workflows.length) fail('index.json lists no workflows; refusing to deploy an empty catalog without an explicit source check');

  // stats.json is optional until the download-stats workflow publishes its
  // first run: absent means the site ships without download badges. When it is
  // present it must be a usable schema 1 document so a broken pipeline run
  // fails the deploy instead of shipping unreadable stats.
  let statsBytes = null;
  let statsPresent = false;
  const statsFileStat = await stat(STATS_SRC).catch(() => null);
  if (statsFileStat) {
    if (!statsFileStat.isFile()) fail('stats.json is not a regular file');
    try {
      statsBytes = await readFile(STATS_SRC);
    } catch {
      fail('stats.json could not be read');
    }
    let statsDoc;
    try {
      statsDoc = JSON.parse(statsBytes.toString('utf8'));
    } catch (err) {
      fail(`stats.json is not valid JSON: ${err.message}`);
    }
    if (!statsDoc || typeof statsDoc !== 'object' || Array.isArray(statsDoc)) {
      fail('stats.json must be a JSON object with schema 1 and a workflows object');
    }
    if (statsDoc.schema !== 1) fail(`stats.json must declare schema 1 (found ${JSON.stringify(statsDoc.schema)})`);
    if (!statsDoc.workflows || typeof statsDoc.workflows !== 'object' || Array.isArray(statsDoc.workflows)) {
      fail('stats.json must contain a workflows object');
    }
    statsPresent = true;
  } else {
    console.warn('WARN build-site: stats.json is absent; staging without download counts (publish stats.json to show them).');
  }

  const stats = await stat(WORKFLOWS_SRC).catch(() => null);
  if (!stats || !stats.isDirectory()) fail('workflows/ directory is missing');
  await assertNoSymlinks(WORKFLOWS_SRC, 'workflows');

  // Every release path in the index must exist as a real file before staging,
  // so a deploy never publishes a card whose download link would 404.
  let releaseCount = 0;
  for (const entry of index.workflows) {
    for (const release of entry.versions || []) {
      if (typeof release.path !== 'string' || !RELEASE_PATH.test(release.path)) {
        fail(`index.json lists an invalid release path: ${String(release.path)}`);
      }
      const source = path.join(REPO_ROOT, ...release.path.split('/'));
      if (!isSameOrInside(source, WORKFLOWS_SRC)) fail(`index.json release path escapes workflows/: ${release.path}`);
      const fileStat = await lstat(source).catch(() => null);
      if (!fileStat || !fileStat.isFile()) fail(`index.json release file is missing: ${release.path}`);
      releaseCount += 1;
    }
  }

  // ---- Stage the artifact. Only the validated staging directory is removed.
  if (existsSync(out)) await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await writeFile(path.join(out, 'index.html'), siteHtml, 'utf8');
  await writeFile(path.join(out, 'hub-search.js'), hubSearchBytes);
  if (statsPresent) await writeFile(path.join(out, 'stats.json'), statsBytes);
  await writeFile(path.join(out, 'index.json'), indexText, 'utf8');
  await cp(WORKFLOWS_SRC, path.join(out, 'workflows'), {
    recursive: true,
    filter: (source) => path.basename(source) !== '.DS_Store'
  });
  await writeFile(path.join(out, '.nojekyll'), '', 'utf8');

  // ---- Verify the staged copy byte-for-byte against its sources.
  const checks = [
    ['index.html', SITE_SRC],
    ['hub-search.js', HUB_SEARCH_SRC],
    ['index.json', INDEX_SRC]
  ];
  if (statsPresent) checks.push(['stats.json', STATS_SRC]);
  for (const [name, source] of checks) {
    const [staged, original] = await Promise.all([readFile(path.join(out, name)), readFile(source)]);
    if (!staged.equals(original)) fail(`staged ${name} does not match its source`);
  }
  for (const entry of index.workflows) {
    for (const release of entry.versions || []) {
      const original = await readFile(path.join(REPO_ROOT, ...release.path.split('/')));
      const staged = await readFile(path.join(out, ...release.path.split('/')));
      if (!staged.equals(original)) fail(`staged release differs from source: ${release.path}`);
      if (sha256(staged) !== release.checksum) fail(`release checksum differs from index.json: ${release.path}`);
    }
  }
  let stagedFiles = 0;
  let stagedBytes = 0;
  async function count(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await count(full);
      else if (entry.isFile()) { stagedFiles += 1; stagedBytes += (await stat(full)).size; }
    }
  }
  await count(out);
  console.log(`Staged GitHub Pages artifact at ${path.relative(process.cwd(), out) || '.'}`);
  console.log(`  workflows: ${index.workflows.length}, releases: ${releaseCount}, files: ${stagedFiles}, bytes: ${stagedBytes}`);
  console.log('  index.html, hub-search.js (ES module), ' + (statsPresent ? 'stats.json, ' : '') + 'index.json, workflows/, .nojekyll');
  if (!statsPresent) console.log('  stats.json: not published yet — download counts stay hidden until the stats workflow publishes it');
  console.log('  Next: upload this directory as the GitHub Pages artifact.');
}

main().catch((err) => fail(err && err.stack ? err.stack : String(err)));
