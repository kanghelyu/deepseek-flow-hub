#!/usr/bin/env node
// Protocol + repository validator for the DeepSeek Flow Workflow Hub.
// Exit codes: 0 = valid, 1 = catalog/protocol errors, 2 = usage or internal error.

import path from "node:path";

import { REPO_ROOT, formatIssues, parseCliArgs, validateRepository } from "./lib/catalog.mjs";

const HELP = `Validate the DeepSeek Flow hub catalog (index.json and every package).

Usage:
  node scripts/validate.mjs [--root <dir>] [--json]

Options:
  --root <dir>   Repository root to validate (default: this repository).
  --json         Print the full result as JSON instead of a report.
  --help         Show this help.

Checks:
  - vendored protocol files in scripts/vendor/ match scripts/vendor/manifest.json (byte-identical to the plugin)
  - index.json parses as strict UTF-8 JSON and passes the vendored hub index protocol
  - index timestamps are canonical UTC, workflows are sorted by id, versions ascend, paths are exact
  - every listed release package exists, is a regular file, fits the 1 MiB limit, matches the index
    size/SHA-256, passes the vendored package/flow validation, and matches the index metadata
  - all releases are checked, not only the latest one
  - no symlinks and no files under workflows/ that index.json does not reference

Exit codes: 0 valid; 1 validation errors; 2 usage or internal error.`;

function reportHuman(result) {
  const lines = [];
  if (result.ok) {
    lines.push("PASS  DeepSeek Flow hub catalog is valid");
    lines.push(`  workflows: ${result.stats.workflows}`);
    lines.push(`  releases: ${result.stats.releases} (${result.stats.packagesVerified} packages passed protocol validation)`);
    lines.push(`  package bytes verified: ${result.stats.packageBytes}`);
    lines.push(`  index.json bytes: ${result.stats.indexBytes}`);
    for (const warning of result.warnings) lines.push(`  warning [${warning.code}] ${warning.path}: ${warning.message}`);
    return lines.join("\n");
  }
  lines.push(`FAIL  DeepSeek Flow hub catalog has ${result.errors.length} error(s)`);
  lines.push("");
  lines.push(formatIssues(result.errors, result.warnings));
  lines.push("");
  lines.push("Fix the reported files above and rerun `node scripts/validate.mjs`.");
  return lines.join("\n");
}

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2), { valueFlags: ["--root"], booleanFlags: ["--json", "--help"] });
  if (parsed.error) {
    process.stderr.write(`validate: ${parsed.error}\nTry \`node scripts/validate.mjs --help\`.\n`);
    process.exitCode = 2;
    return;
  }
  const { options } = parsed;
  if (options.help) {
    process.stdout.write(`${HELP}\n`);
    return;
  }
  const root = options.root ? path.resolve(options.root) : REPO_ROOT;
  const result = await validateRepository(root);
  if (options.json) {
    process.stdout.write(`${JSON.stringify({ root, ...result }, null, 2)}\n`);
  } else if (result.ok) {
    process.stdout.write(`${reportHuman(result)}\n`);
  } else {
    process.stderr.write(`${reportHuman(result)}\n`);
  }
  process.exitCode = result.ok ? 0 : 1;
}

try {
  await main();
} catch (error) {
  process.stderr.write(`validate: internal error: ${error?.stack ?? error}\n`);
  process.exitCode = 2;
}
