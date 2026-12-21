# DeepSeek Flow Hub

The public workflow catalog for [DeepSeek Flow Studio](https://github.com/kanghelyu/dsh-deepseek-flow).

- **Browse:** <https://kanghelyu.github.io/deepseek-flow-hub/>
- **Protocol:** `deepseek-flow-workflow/1` · index schema `1` · plugin `v0.11.1` or newer
- **Machine-readable index:** [`index.json`](./index.json) · raw: <https://raw.githubusercontent.com/kanghelyu/deepseek-flow-hub/main/index.json> · mirror: <https://cdn.jsdelivr.net/gh/kanghelyu/deepseek-flow-hub@main/index.json>

DeepSeek Flow Hub lists reviewed, installable workflow skills for DeepSeek Flow. Every release in the catalog is a self-contained JSON package produced by the plugin, reviewed by a maintainer, and verified for protocol conformance, size, SHA-256, and index consistency before it can be installed.

## What is in the catalog

Three seed workflows ship in the index at `1.0.1`. Each is a real, multi-step DeepSeek Flow workflow generated from the plugin's document-workflow pipeline, with a `WORKFLOW.md`, per-step `STEP.md` documents, explicit evidence gates, and an English README. All three are published under `MITNC-1.0` (MIT + NO CLAUDE). The earlier `1.0.0` seeds were withdrawn from the current index during the license migration so that every listed release matches the catalog's metadata; their original bytes remain available in Git history under the licenses they were published with.

| Workflow | ID | Category | License | What it does |
| --- | --- | --- | --- | --- |
| **Meeting-to-Action Brief** | `meeting-to-action-brief` | Writing | MITNC-1.0 | Turns meeting notes or a transcript into a traceable decision log, owner-assigned action items, and a follow-up brief — without inventing decisions. |
| **Release Readiness Review** | `release-readiness-review` | Engineering | MITNC-1.0 | Collects delivery evidence, separates blockers from risks, and records a go / conditional-go / no-go decision with owners and conditions. |
| **Source-Backed Research Brief** | `source-backed-research-brief` | Research | MITNC-1.0 | Frames a research question, builds an evidence log, pauses at an explicit sufficiency gate, and drafts a cited brief or routes to gap-closing. |

The website lists every workflow in `index.json`, with search, category and language filters, release details, README rendering, version history, checksums, and copyable install instructions.

## Install (opt-in, inside DeepSeek Flow Studio)

The website is a **read-only catalog**. It cannot install anything in your browser, and it never asks for credentials or repository access.

1. Open **DeepSeek Flow Studio** with the plugin (`kanghelyu/dsh-deepseek-flow`) at `v0.11.1` or newer.
2. Go to **Workflow Hub**. The plugin reads `index.json` from `raw.githubusercontent.com` and falls back to the jsDelivr mirror.
3. Find the workflow by name, ID, and `@kanghelyu`, choose a release, and review what it does.
4. Install it into your current Session. The plugin downloads the package referenced by the merged index, verifies its byte size and SHA-256, validates the protocol, and checks the package metadata against the index before installing.

Installation is always a deliberate action inside Studio. Nothing is uploaded, updated, or installed in the background, and only releases listed in a merged `index.json` are installable.

## Publish a workflow

Publishing is **manual and review-gated**. You upload from DeepSeek Flow Studio; the plugin prepares a pull request adding:

- `workflows/<workflow-id>/<version>.json` — the release package, and
- an updated `index.json` entry pointing at that exact path, byte size, SHA-256, and release metadata.

Opening the PR does **not** publish the workflow. A merged PR is what makes a release public and installable. Maintainers review every submission before merging; there is no auto-merge, bot approval bypass, or automatic publication of drafts. See [CONTRIBUTING.md](./CONTRIBUTING.md) and [REVIEW_POLICY.md](./REVIEW_POLICY.md).

Before uploading, the plugin strips local paths and session data from the workflow and exports only portable content (workflow graph, node prompts and step documents, `WORKFLOW.md`, README). Do not put secrets, tokens, customer data, or private transcripts into a workflow or its README.

## Repository layout

```text
index.json                   public catalog index (schema 1); only merged entries are installable
workflows/<id>/<version>.json  published release packages (1 MiB limit per package)
site/                        static catalog website deployed to GitHub Pages
scripts/validate.mjs         protocol + repository validator (CI gate)
scripts/build-index.mjs      deterministic index builder / --check drift gate
scripts/build-site.mjs       stages index.json, packages, and site/ into _site for Pages
scripts/test.mjs             dependency-free test suite (mutation fixtures)
scripts/lib/catalog.mjs      repository validation and index build logic
scripts/vendor/              byte-identical copies of the plugin's protocol modules
scripts/seeds/               seed workflow definitions, READMEs, and provenance generator
PROTOCOL.md                  human-readable protocol v1
CONTRIBUTING.md              publishing, ownership, version and PR rules
REVIEW_POLICY.md             maintainer review gates and decision guidance
SECURITY.md                  security reporting and package safety rules
LICENSES/                    redistributed license texts for catalog licenses
```

## Verify locally

Requires Node.js 22 or newer (CI uses Node 22; the repository has **no npm dependencies**).

```powershell
node scripts/validate.mjs          # validate index, vendor hashes, every release
node scripts/test.mjs              # protocol/tooling tests against throwaway copies
node scripts/build-index.mjs --check   # fail if index.json is stale or misformatted
node scripts/build-site.mjs        # stage the static site into _site/
```

`scripts/validate.mjs` exits `0` when valid, `1` for catalog/protocol errors, and `2` for usage or internal errors. It checks the vendored protocol copy, strict UTF-8 JSON, index schema and ordering, paths, all releases (not only the latest), package size and SHA-256, package-versus-index metadata, duplicate IDs/versions, and that no unlisted files sit under `workflows/`.

## Protocol and governance

- [PROTOCOL.md](./PROTOCOL.md) — complete v1 format: limits, fields, validation rules, index invariants, and trust boundaries.
- [CONTRIBUTING.md](./CONTRIBUTING.md) — how uploads work, ownership and version rules, and the PR checklist.
- [REVIEW_POLICY.md](./REVIEW_POLICY.md) — maintainer review gates, request-changes/reject guidance, and merge policy.
- [SECURITY.md](./SECURITY.md) — how to report a vulnerability or a malicious package; never open a public issue for an unpatched exploit.
- [scripts/vendor/SOURCE.md](./scripts/vendor/SOURCE.md) — exactly which plugin files are vendored and their hashes.

## Relationship to the plugin

This repository is the catalog and public protocol surface. The client-side implementation lives in [kanghelyu/dsh-deepseek-flow](https://github.com/kanghelyu/dsh-deepseek-flow) at `lib/hub-protocol.js` (with `lib/flow-validation.js` and supporting modules). The hub vendors those modules byte-for-byte under `scripts/vendor/`; maintainers never edit them here. A protocol change starts upstream in the plugin and is re-vendored here, as described in [scripts/vendor/SOURCE.md](./scripts/vendor/SOURCE.md).

## License

Repository code, documentation, and site content are licensed under **MITNC-1.0 (MIT + NO CLAUDE)**; see [LICENSE](./LICENSE). This is a source-available license, not an OSI-approved open-source license. Workflow packages are licensed individually by their authors; the catalog accepts `MITNC-1.0` (the default in the plugin's publish form), `MIT`, `Apache-2.0`, and `CC-BY-4.0`, with the corresponding texts in [LICENSES](./LICENSES). Seed workflows © 2026 kanghelyu under `MITNC-1.0`. Third-party components retain their own licenses; see [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
