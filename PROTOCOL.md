# DeepSeek Flow Workflow Hub Protocol v1

Status: **stable v1** · Protocol id: `deepseek-flow-workflow/1` · Index schema: `1`  
Authoritative implementation: [`scripts/vendor/hub-protocol.js`](./scripts/vendor/hub-protocol.js) (a byte-identical copy of the DeepSeek Flow plugin's `lib/hub-protocol.js`, plus `lib/flow-validation.js` and its supporting modules).  
Client/plugin: [`kanghelyu/dsh-deepseek-flow`](https://github.com/kanghelyu/dsh-deepseek-flow), plugin `v0.11.1` or newer.

This document explains protocol v1 for workflow authors and reviewers. If this document and the vendored code ever disagree, the vendored code is authoritative and the document is fixed in the same pull request.

## 1. Overview

A **workflow** is a reusable DeepSeek Flow skill identified by a stable, lower-kebab-case `id` (for example `source-backed-research-brief`). Each published release of a workflow is an immutable, self-contained **package** file at:

```text
workflows/<id>/<version>.json
```

The root [`index.json`](./index.json) lists every public workflow and every published release, with the release path, exact byte size, SHA-256 checksum, publication timestamp, and minimum plugin version. There is no other source of truth: a package file that is not referenced by the merged `index.json` is not installable, and `scripts/validate.mjs` rejects unlisted files under `workflows/`.

Clients fetch `index.json` from raw GitHub on `main`:

```text
https://raw.githubusercontent.com/kanghelyu/deepseek-flow-hub/main/index.json
```

with a jsDelivr mirror:

```text
https://cdn.jsdelivr.net/gh/kanghelyu/deepseek-flow-hub@main/index.json
```

and then download the release package at the relative path listed in the index from the same two bases. A merged pull request is the publication event.

## 2. Limits

| Limit | Value |
| --- | --- |
| Protocol id | `deepseek-flow-workflow/1` |
| Index schema | `1` |
| Package file size | 1,048,576 bytes (1 MiB) |
| `index.json` size | 2,097,152 bytes (2 MiB) |
| Workflow `id` | 2–48 characters, `^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$` |
| `name` | 2–80 trimmed single-line characters |
| `description` (short summary) | 10–280 trimmed single-line characters |
| `readme` | 20–20,000 characters |
| `flow.workflowContent` and node `prompt`/`instructions` | 1–80,000 characters |
| Tags | 1–8 tags, each 1–24 characters, lowercase `^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$`, unique |
| Nodes | 2–64 |
| Edges | 0–160 |
| `minPluginVersion` | Strict `MAJOR.MINOR.PATCH`; hub seeds use `0.11.1` |

Text lengths are counted in Unicode code points, not UTF-16 units. Control characters (`U+0000–U+0008`, `U+000B`, `U+000C`, `U+000E–U+001F`, `U+007F`) are rejected in fields where the validator checks text. All timestamps are ISO-8601 UTC strings with millisecond precision, produced by `Date.prototype.toISOString()` (for example `2026-12-20T15:00:00.000Z`).

## 3. Package format

A package is strict UTF-8 JSON with exactly these top-level fields:

| Field | Type | Rules |
| --- | --- | --- |
| `protocol` | string | Must be `deepseek-flow-workflow/1`. |
| `id` | string | Workflow id matching the path segment and `flow.id`. |
| `name` | string | Display name; must equal `flow.name`. |
| `version` | string | Strict `MAJOR.MINOR.PATCH`; matches the filename and `index.json`. |
| `description` | string | Short single-line summary; must equal `flow.description`. |
| `author` | object | `{ "github": "<login>", "name"?: "<display name>" }`; GitHub login must be valid; display name optional and single-line. |
| `license` | string | One of `MITNC-1.0`, `MIT`, `Apache-2.0`, `CC-BY-4.0`. `MITNC-1.0` is the MIT + NO CLAUDE License (`LicenseRef-MITNC-1.0`), a source-available license that excludes Anthropic, its affiliates, and Claude or other Anthropic-operated automated systems. It is the plugin's default choice for new uploads. |
| `category` | string | One of `general`, `research`, `engineering`, `writing`, `data`, `automation`, `education`, `productivity`. |
| `tags` | string[] | 1–8 unique lowercase kebab tags. |
| `publishedAt` | string | Canonical UTC timestamp; exactly `new Date(publishedAt).toISOString()`. |
| `minPluginVersion` | string | Strict semver; the oldest plugin release expected to install the package (seeds: `0.11.1`). |
| `readme` | string | Markdown README shown before installation, 20–20,000 characters. |
| `flow` | object | Portable workflow definition (below). |

Unknown top-level fields are rejected. Packages are produced by the plugin (`buildWorkflowPackage`) or the seed generator; hand-editing protocol fields is not supported.

### 3.1 `flow` object

Allowed fields: `id`, `name`, `description`, `language`, `rsi`, `nodes`, `edges`, `inputs`, `outputs`, `order`, `docs`, `workflowDoc`, `workflowContent`, `skillName`, `skillDisplayName`, `skillDescription`.

Local-only fields are **forbidden** in a published package: `docRoot`, `sessionId`, `revision`, `originalRevision`, `revisionSource`, `documentBase`, `skillPath`, `createdAt`, `updatedAt`, `workflowStructureSignature`. The plugin's `sanitizePortableFlow`/`buildWorkflowPackage` strips them, and the validator rejects a package that contains them.

Consistency requirements:

- `flow.id === package.id`, `flow.name === package.name`, `flow.description === package.description`, `flow.skillName === package.id`.
- `flow.skillDisplayName` is a single-line name starting with `DSF-` (for example `DSF-Source-Backed Research Brief`), at most 120 characters. `flow.skillDescription`, when present, is a single-line summary.
- `flow.language` is `en` or `zh`.
- `flow.workflowContent` holds the text of the workflow entry document (`WORKFLOW.md`), 1–80,000 characters.
- `flow.workflowDoc` is a safe relative Markdown path (POSIX separators, ends in `.md`, no leading `/`, no `\`, no `:`, no `<` `>` `"` `|` `?` `*`, no empty/`.`/`..` segments, each segment ≤ 120 characters, no trailing dot/space, and no Windows reserved device name such as `CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, or `LPT1`–`LPT9`, with or without an extension).
- `flow.docs` binds **every node id** to a distinct safe relative Markdown path (its `STEP.md`). Paths must be unique case-insensitively, must not reuse `workflowDoc` or `SKILL.md`, and there must be no binding for an unknown node. In protocol v1 the complete per-step document content travels inside each node's `data` (`data.instructions` for `input`/`output`/`condition` nodes, `data.prompt` for `agent`/`mapAgent` nodes); `flow.docs` carries the stable paths that `loadFlowDocuments`/`writeFlowDocuments` bind inside the workflow workspace, and `flow.workflowContent` carries the `WORKFLOW.md` text. The validator enforces both the `docs` path rules and the per-node text limit on `data.prompt`/`data.instructions`. The README is the human-facing description; `WORKFLOW.md` and the step documents are the executable instructions.

Protocol v1 has no separate package-files field. A workflow that needs helper scripts or reference files must carry them inside its ordinary prompt text and stay within the node-prompt and package limits. The recommended pattern used by the community packages is a gzip + base64 helper bundle in an early bootstrap step, with per-file SHA-256 verification, a safe relative path check, and instructions to restore files under the installed workflow's document root. Bundles must contain only portable helper content, must not embed personal paths or secrets, and are never downloaded or executed automatically by the plugin.

Node objects:

- `kind` is one of `input`, `agent`, `mapAgent`, `condition`, `merge`, `output`.
- `id` is a non-empty string; ids must be unique; `__proto__` is reserved.
- `position`, when present, is `{ x, y }` with finite numbers.
- `data`, when present, is a plain JSON object; node `data.prompt` and `data.instructions` are strings of at most 80,000 characters.

Edges carry unique ids, valid `source`/`target` node ids, a single connection per ordered pair, and optional branch metadata for `condition` gates. The vendored `validateFlow` (from `flow-validation.js`, using `condition-gates.js`, `graph-analysis.js`, and `logic-semantics.js`) additionally enforces:

- at least one `input` and one `output` node; declared `inputs`/`outputs` arrays reference existing nodes;
- condition nodes use a supported gate type and branch rules (`ifElse`, `and`, `or`, `not`, `nand`, `nor`, `xor`, `xnor`); branch handles are only allowed on condition edges, and each branch is used at most once per gate;
- logic gates have valid configuration, and feedback is only allowed on bounded, explicitly configured retry edges (`maxIterations`, `exitCondition`);
- ordinary execution edges form a DAG; feedback edges are analysed separately; unreachable nodes and dangling edges are rejected;
- `order`, when present, lists every node exactly once.

### 3.2 `readme`

The README is Markdown, 20–20,000 characters, and is displayed on the catalog site (sanitized, no raw HTML/scripts) and in the plugin's review UI. It should explain what the workflow does, its steps and evidence rules, inputs, outputs, limits and privacy, license, and how to run it. Generated seed READMEs are in [`scripts/seeds/readmes`](./scripts/seeds/readmes).

## 4. `index.json` format

The index is strict UTF-8 JSON with exactly:

```json
{
  "schema": 1,
  "generatedAt": "2026-12-20T15:00:00.000Z",
  "workflows": [
    {
      "id": "example-workflow",
      "name": "Example Workflow",
      "description": "A single-line summary shown on cards and in Studio.",
      "author": { "github": "kanghelyu" },
      "license": "MITNC-1.0",
      "category": "research",
      "tags": ["example", "sources"],
      "latest": "1.1.0",
      "versions": [
        {
          "version": "1.0.0",
          "path": "workflows/example-workflow/1.0.0.json",
          "checksum": "<64 lowercase hex SHA-256 of the exact file bytes>",
          "size": 26221,
          "publishedAt": "2026-12-20T15:00:00.000Z",
          "minPluginVersion": "0.11.1"
        },
        {
          "version": "1.1.0",
          "path": "workflows/example-workflow/1.1.0.json",
          "checksum": "<64 lowercase hex SHA-256 of the exact file bytes>",
          "size": 27102,
          "publishedAt": "2026-12-21T09:30:00.000Z",
          "minPluginVersion": "0.11.1"
        }
      ]
    }
  ]
}
```

Protocol-level rules (`validateHubIndex`):

- Only `schema`, `generatedAt`, `workflows` at the root; `schema` is `1`; `generatedAt` parses as an ISO timestamp.
- Each workflow entry has only `id`, `name`, `description`, `author`, `license`, `category`, `tags`, `latest`, `versions`; identity fields follow the same rules as a package.
- `versions` is non-empty. Each release has only `version`, `path`, `checksum`, `size`, `publishedAt`, `minPluginVersion`.
- `path` must be a safe relative path of the form `workflows/<id>/<version>.json`, unique case-insensitively. Package paths must not contain `\`, `:`, `?`, `#`, control characters, empty segments, `.` or `..`, and must not start with `/`.
- `checksum` is 64 lowercase hex characters; `size` is a positive integer no greater than 1 MiB.
- Versions within a workflow are unique; `latest` must be strict semantic versioning and equal the highest published version by semantic-version comparison.
- Duplicate workflow ids and duplicate package paths are rejected.

### 4.1 Download counts (`stats.json`)

`index.json` carries no counters. Measured downloads are published separately as `stats.json` at the site root — <https://kanghelyu.org/deepseek-flow-hub/stats.json> (UTF-8 JSON, schema `1`) — regenerated by the Pages workflow from the counted release assets. The document is a Pages build artifact: `main` is protected and the workflow never commits it to the repository.

```json
{
  "schema": 1,
  "generatedAt": "2026-12-23T08:00:00.000Z",
  "source": "github-release-assets",
  "repository": "kanghelyu/deepseek-flow-hub",
  "assetTag": "catalog-bundles",
  "workflows": {
    "example-workflow": {
      "downloads": 1280,
      "versions": { "1.0.0": 1200, "1.1.0": 80 }
    }
  },
  "totals": { "workflows": 1, "assets": 2, "downloads": 1280, "missingAssets": 0 },
  "missingAssets": []
}
```

- Every release listed in `index.json` is mirrored byte-for-byte as `<id>_<version>.json` on the `catalog-bundles` GitHub prerelease. GitHub's cumulative per-asset `download_count` is the only source of download numbers; `scripts/release-assets.mjs --sync --stats stats.json` creates/uploads missing mirrors and folds the counters. `versions` counts are ordered by semantic version, `workflows[id].downloads` is their sum, and `totals` covers the whole document.
- A workflow appears in `workflows` only when at least one of its assets was measured. An indexed asset that is absent from the release is listed in `missingAssets` and is **not measured**, never zero. Unknown assets such as the release probe file are ignored.
- Counts are cumulative, public, and only as fresh as the last workflow run (the schedule runs twice per hour, and GitHub updates counters with a short delay).
- Clients must treat download counts as advisory display metadata: they may be absent, stale, or `null`, and they never participate in integrity or compatibility checks. The plugin and the site overlay a `downloads` field (`number | null`) onto catalog entries in memory; `index.json` is never modified for statistics.

## 5. Hub repository invariants

On top of the protocol, [`scripts/validate.mjs`](./scripts/validate.mjs) and CI enforce the catalog's repository rules:

1. **Vendor integrity.** Every file under `scripts/vendor/` must match `scripts/vendor/manifest.json` by exact byte length and SHA-256; no unlisted files are allowed. The vendored modules are byte-identical copies of the plugin's `lib/hub-protocol.js`, `lib/flow-validation.js`, `lib/condition-gates.js`, `lib/graph-analysis.js`, and `lib/logic-semantics.js`.
2. **Strict parsing and canonical timestamps.** `index.json` and packages are strict UTF-8 JSON. `index.generatedAt` and every `publishedAt` are canonical UTC ISO timestamps (`toISOString()` form). `generatedAt` is not older than any release's `publishedAt`.
3. **Deterministic ordering.** Workflows are sorted by `id` (`localeCompare`), versions ascend by semantic version, and paths are exactly `workflows/<id>/<version>.json`.
4. **All releases are verified.** Every version listed in the index is read from disk and checked: file existence, regular file (no symlinks), byte size ≤ 1 MiB, exact size and SHA-256 against the index entry, strict UTF-8/JSON parse, `validateWorkflowPackage` including `validateFlow`, and metadata equal to the index.
5. **Package ↔ index consistency.** Entry metadata (`id`, `name`, `description`, `author`, `license`, `category`, `tags`) must equal the package fields, and each release entry (`version`, `publishedAt`, `minPluginVersion`) must equal the package fields. Because entry metadata is shared, every release listed in the current index must carry the current name/description/author/license/category/tags. If metadata or the license changes, publish a new version and withdraw superseded releases from the current index; never rewrite bytes at an existing release path. Withdrawn bytes remain available in Git history under their original license.
6. **No stray files.** Every regular file under `workflows/` must be referenced by the index; symlinks and non-regular files are rejected. Case-only path differences are rejected even on case-insensitive filesystems.
7. **No duplicate ids or versions.** Rejected both by protocol validation and by the repository validator.
8. **Safe repo paths.** Index paths cannot be absolute, contain `\`, `:`, `?`, `#`, control characters, empty segments, `.` or `..`, or escape the repository root. Markdown document paths inside packages additionally reject `<` `>` `"` `|` `?` `*` and Windows reserved device names. `scripts/build-index.mjs` refuses to write outside the repository and never follows symlinks.
9. **Download statistics are derived, never authoritative.** `stats.json` and the `catalog-bundles` release assets are generated from `index.json` and the release counters; the authoritative bundles remain `workflows/<id>/<version>.json`. Release assets are exact byte mirrors named `<id>_<version>.json`; an asset that is missing, unreferenced, or no longer listed in the index changes no catalog entry. Re-uploading or editing a release asset resets its counter, so maintainers do not touch these assets by hand.

`node scripts/build-index.mjs` deterministically rebuilds `index.json` from the packages on disk: it reads every regular file under `workflows/`, validates each package, requires canonical paths, computes size and SHA-256 from exact bytes, refuses releases whose metadata drifted, and writes 2-space `stableStringify` JSON with a trailing newline. `--check` fails instead of writing if the index is stale or non-canonical.

## 6. Install verification (client side)

When a user chooses a release in DeepSeek Flow Studio's Workflow Hub, the client:

1. Loads the merged `index.json` (raw GitHub `main`, falling back to the jsDelivr mirror).
2. Loads the optional `stats.json` published with the Pages site (<https://kanghelyu.org/deepseek-flow-hub/stats.json>; for custom registries, from the catalog base; then cached copy) to display measured download counts. Stats failures never block browsing or installing.
3. Downloads the package: first from the counted release asset `<id>_<version>.json` on the `catalog-bundles` release when the catalog is the official repository, otherwise — and whenever that asset is unavailable or fails verification — from the release's `path` on the catalog base. Both routes carry the same bytes.
4. Verifies the package byte size and SHA-256 against the index entry.
5. Validates the package against the same protocol rules (`validateWorkflowPackage`, including `validateFlow`), including the 1 MiB limit.
6. Checks the package metadata against the index entry and release metadata.
7. Reconstructs the workflow documents in a Session workspace and only then offers the installed workflow.

The site in `site/` only presents the catalog. It never installs, never posts to GitHub, and never handles tokens. Its search, sort and download badges come from the same `index.json` + optional `stats.json` overlay (`site/hub-search.js`, a byte-identical copy of the plugin's `src/client/hub-search.js`). Its **Download package JSON** button links to the counted release asset `<id>_<version>.json` on the `catalog-bundles` release (the raw and jsDelivr links beside it are uncounted fallbacks); reading a workflow's README in the browser uses the uncounted copy. Installation is always opt-in inside Studio.

## 7. Trust boundary and security

- **Merged index = allowlist.** Only releases listed in a merged `index.json` are installable. Uploading via PR does not publish anything.
- **Merging is human review.** Maintainers review identity/ownership, metadata, license, safety, and validation before merge. No automation approves or merges pull requests.
- **No secrets in packages.** Local paths and session data are stripped; authors must not include credentials, tokens, private customer data, or personal transcripts in prompts, documents, READMEs, or examples.
- **Checksums and validation are integrity and conformance checks, not a security audit.** Review and the rules in [REVIEW_POLICY.md](./REVIEW_POLICY.md) remain the gate.
- **Report vulnerabilities privately.** Follow [SECURITY.md](./SECURITY.md); do not include exploit details or leaked secrets in a public issue or PR.

## 8. Versioning and evolution

- Packages use strict semantic versioning. Published releases are immutable: never edit bytes at an existing release path. Fix a defect, or change metadata/license, by publishing a new version and updating `latest`. If a metadata change would make a listed older release disagree with the shared catalog entry, withdraw that older release from the current index rather than rewriting it.
- Versions must be unique per workflow and listed ascending. `latest` must be valid strict semver and equal the highest semantic version.
- The protocol is versioned by `protocol` in each package and `schema` in `index.json`. Adding fields, changing limits, or altering validation semantics requires a new protocol/schema version introduced upstream in the plugin and re-vendored here; v1 readers reject unknown fields.
- `minPluginVersion` lets a release declare the oldest plugin expected to run it. This hub's current seed releases (`1.0.1`) declare `0.11.1`; the withdrawn `1.0.0` seeds declared `0.11.0` and remain in Git history.
- Download statistics (`stats.json`) and the counted `catalog-bundles` release are an additive, optional overlay outside `index.json`: they do not change the schema or `minPluginVersion`. Plugin `0.12.0` or newer displays counts and the Hot / Newest / Relevance / Name sorts and fuzzy search; older plugins keep working against the same index and simply ignore the overlay.

## 9. Examples and reference

- Live catalog: [`index.json`](./index.json)
- Seed packages: [`workflows/meeting-to-action-brief/1.0.1.json`](./workflows/meeting-to-action-brief/1.0.1.json), [`workflows/release-readiness-review/1.0.1.json`](./workflows/release-readiness-review/1.0.1.json), [`workflows/source-backed-research-brief/1.0.1.json`](./workflows/source-backed-research-brief/1.0.1.json)
- Seed definitions and provenance: [`scripts/seeds/seed-flows.mjs`](./scripts/seeds/seed-flows.mjs), [`scripts/seeds/generate-seeds.mjs`](./scripts/seeds/generate-seeds.mjs)
- Validator CLI: `node scripts/validate.mjs [--root <dir>] [--json]` — exit `0` valid, `1` catalog/protocol errors, `2` usage/internal error.
- Index builder CLI: `node scripts/build-index.mjs [--check] [--root <dir>] [--generated-at <iso>]` — exit `0` success, `1` build errors/stale index, `2` usage/internal error.
- Download statistics: [`stats.json`](https://kanghelyu.org/deepseek-flow-hub/stats.json) · mirror assets on the [`catalog-bundles`](https://github.com/kanghelyu/deepseek-flow-hub/releases/tag/catalog-bundles) release · `node scripts/release-assets.mjs --sync --stats stats.json` (add `--dry-run` to inspect without mutating).
