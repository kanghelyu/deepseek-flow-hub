#!/usr/bin/env node
// Deterministic index builder for the DeepSeek Flow Workflow Hub.
// Exit codes: 0 = success, 1 = catalog/build errors or --check mismatch, 2 = usage or internal error.

import path from "node:path";

import {
  REPO_ROOT,
  explainIndexDiff,
  formatIssues,
  parseCliArgs,
  planIndexBuild,
  validateRepository,
  writePlannedIndex,
} from "./lib/catalog.mjs";

const HELP = `Build or check index.json from the published package files under workflows/.

Usage:
  node scripts/build-index.mjs [--root <dir>] [--generated-at <iso>]
  node scripts/build-index.mjs --check [--root <dir>]

Options:
  --root <dir>          Repository root (default: this repository).
  --generated-at <iso>  Explicit canonical UTC timestamp for the index. Must not precede any
                        release publishedAt. Defaults: preserve the existing generatedAt when
                        the catalog entries are unchanged; use the newest release publishedAt
                        for a first build; use the current time when entries change.
  --check               Do not write. Validate the repository and fail if index.json differs
                        from what build-index would generate (including formatting and order).
  --help                Show this help.

What a build does:
  - reads every regular file under workflows/ (symlinks and stray files are errors)
  - parses each package as strict UTF-8 JSON and validates it with the vendored protocol
  - requires files to be at workflows/<id>/<version>.json matching the package's own id/version
  - computes byte size and SHA-256 from the exact file bytes
  - requires all releases of a workflow to share name/description/author/license/category/tags
  - writes index.json atomically as 2-space stableStringify JSON with a trailing LF

Exit codes: 0 success; 1 errors or stale index; 2 usage or internal error.`;

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2), {
    valueFlags: ["--root", "--generated-at"],
    booleanFlags: ["--check", "--help"],
  });
  if (parsed.error) {
    process.stderr.write(`build-index: ${parsed.error}\nTry \`node scripts/build-index.mjs --help\`.\n`);
    process.exitCode = 2;
    return;
  }
  const { options } = parsed;
  if (options.help) {
    process.stdout.write(`${HELP}\n`);
    return;
  }
  const root = options.root ? path.resolve(options.root) : REPO_ROOT;
  const generatedAt = options["generated-at"];

  if (options.check) {
    // Validate the repository as committed first, so --check explains real
    // protocol/checksum problems instead of only reporting a stale index.
    const validation = await validateRepository(root);
    if (!validation.ok) {
      process.stderr.write(`FAIL  Cannot check index.json: repository validation reported ${validation.errors.length} error(s).\n\n${formatIssues(validation.errors, validation.warnings)}\n\nFix these files and rerun \`node scripts/validate.mjs\`.\n`);
      process.exitCode = 1;
      return;
    }
    const plan = await planIndexBuild(root, { generatedAt });
    if (plan.errors.length > 0) {
      process.stderr.write(`FAIL  Cannot compute expected index.json (${plan.errors.length} error(s)).\n\n${formatIssues(plan.errors, [])}\n`);
      process.exitCode = 1;
      return;
    }
    const existingBytes = plan.existing.bytes;
    if (existingBytes && existingBytes.equals(Buffer.from(plan.text, "utf8"))) {
      process.stdout.write(`PASS  index.json matches packages and canonical formatting (${validation.stats.workflows} workflows, ${validation.stats.releases} releases, generatedAt ${plan.index.generatedAt}).\n`);
      return;
    }
    process.stderr.write("FAIL  index.json is out of date with the package files.\n\n");
    for (const line of explainIndexDiff(plan, plan.existing.text)) process.stderr.write(`  ${line}\n`);
    process.stderr.write("\nRun `node scripts/build-index.mjs` and commit the updated index.json.\n");
    process.exitCode = 1;
    return;
  }

  const plan = await planIndexBuild(root, { generatedAt });
  if (plan.errors.length > 0) {
    process.stderr.write(`FAIL  index.json was not written: found ${plan.errors.length} error(s).\n\n${formatIssues(plan.errors, [])}\n`);
    process.exitCode = 1;
    return;
  }
  await writePlannedIndex(root, plan);
  // Validate the committed state end-to-end (vendor integrity, exact paths, limits, ...).
  const validation = await validateRepository(root);
  if (!validation.ok) {
    process.stderr.write(`index.json was written, but repository validation still reports ${validation.errors.length} error(s):\n\n${formatIssues(validation.errors, validation.warnings)}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`PASS  Wrote index.json: ${validation.stats.workflows} workflows, ${validation.stats.releases} releases, generatedAt ${plan.index.generatedAt}.\n`);
  for (const warning of validation.warnings) process.stdout.write(`  warning [${warning.code}] ${warning.path}: ${warning.message}\n`);
}

try {
  await main();
} catch (error) {
  process.stderr.write(`build-index: internal error: ${error?.stack ?? error}\n`);
  process.exitCode = 2;
}
