# DeepSeek Flow Hub

The public workflow catalog for [DeepSeek Flow Studio](https://github.com/kanghelyu/dsh-deepseek-flow).

- **Browse:** <https://kanghelyu.org/deepseek-flow-hub/> (GitHub Pages custom domain; `kanghelyu.github.io/deepseek-flow-hub` redirects there)
- **Protocol:** `deepseek-flow-workflow/1` · index schema `1` · plugin `v0.12.0` or newer for download counts, sorting and fuzzy search (older `v0.11.x` plugins can still browse and install from `index.json`)
- **Machine-readable index:** [`index.json`](./index.json) · raw: <https://raw.githubusercontent.com/kanghelyu/deepseek-flow-hub/main/index.json> · mirror: <https://cdn.jsdelivr.net/gh/kanghelyu/deepseek-flow-hub@main/index.json>
- **Download counts:** [`stats.json`](https://kanghelyu.org/deepseek-flow-hub/stats.json) · measured from GitHub release-asset downloads (schema `1`) by the Pages workflow and published with the site; a workflow without a measurement shows no badge rather than `0`

DeepSeek Flow Hub lists reviewed, installable workflow skills for DeepSeek Flow. Every release in the catalog is a self-contained JSON package produced by the plugin, reviewed by a maintainer, and verified for protocol conformance, size, SHA-256, and index consistency before it can be installed.

## What is in the catalog

The index currently lists **24 workflows / 24 releases**: three seed workflows at `1.0.1` and 21 community workflow packages at `1.0.0` imported from the maintainer's own DeepSeek Flow library. Each is a real, multi-step DeepSeek Flow workflow with a `WORKFLOW.md`, per-step `STEP.md` documents, explicit evidence gates, and a package README. All 24 are published under `MITNC-1.0` (MIT + NO CLAUDE). Workflows with helper scripts or reference files ship them as checksum-verified, embedded helper bundles; the step prompts explain how to restore them under the installed workflow root. The earlier `1.0.0` seeds were withdrawn from the current index during the license migration so that every listed release matches the catalog's metadata; their original bytes remain available in Git history under the licenses they were published with.

| Workflow | ID | Category | License | What it does |
| --- | --- | --- | --- | --- |
| **DSF-同频门禁 · 上下文极简主义 等 3 条** | `dsf-3` | productivity | MITNC-1.0 | 把同频门禁、上下文极简主义等 3 条团队标准编译为可复核的 DSF 闭环：执行自检、独立复核、失败修正并重验，最多 3 轮反馈。 |
| **DSF-ACP Agent Auth Diagnosis** | `dsf-acp-agent-auth-diagnosis` | engineering | MITNC-1.0 | Diagnose ACP subagent connection failures in editors and IDEs: use host logs and an ACP JSON-RPC probe to separate startup, protocol, and authentication layers, then apply and verify a login or environment-token fix. |
| **DSF-ARL Critical Audit** | `dsf-arl-critical-audit` | research | MITNC-1.0 | Run eight evidence gates over an autonomous-research-loop result: preflight Lean channels, verify proof integrity, statement fidelity, falsification teeth, and honest write-ups before calling a result verified. |
| **DSF-ARL Window Watchdog** | `dsf-arl-window-watchdog` | automation | MITNC-1.0 | Watchdog a self-driving WorkBuddy/IDE research window: re-measure alive versus stalled with a 90-second probe, reply okay only when genuinely working, and take over the whole stack when stopped. |
| **DSF-Autonomous Research Loop** | `dsf-autonomous-research-loop` | research | MITNC-1.0 | Advance or audit a mathematical research project through one precise question, independently reviewed evidence, replay, and a usable paper, following the project's local ARL contract. |
| **DSF-Exact-Rational Instrument** | `dsf-exact-rational-instrument` | research | MITNC-1.0 | Decide an extremum, partition, or locus over a declared finite or rational domain with exact arithmetic: calibrate at least four known data, eliminate false positives, and deliver a proof-per-datum record. |
| **DSF-Explainer Film** | `dsf-explainer-film` | education | MITNC-1.0 | Turn one question into an evidence-backed explainer film through the local Video Studio engine: brief, script, voice, render, captions, and QC gates. One idea per scene; no invented facts or numbers. |
| **DSF-HWDash Panel Dev** | `dsf-hwdash-panel-dev` | engineering | MITNC-1.0 | Develop or optimize the local GTK4 hardware panel hw-dash: back up before edits, implement hardware and UI changes, and prove them with four selftests plus a headless snapshot. |
| **DSF-Lean Kernel Evidence** | `dsf-lean-kernel-evidence` | research | MITNC-1.0 | Verify that a Lean 4 / Mathlib formalization proves what it claims: authoritative kernel counters, native_decide axiom coverage, statement fidelity, census teeth, and carrier recipes. |
| **DSF-Linux GPU Burn-in Power** | `dsf-linux-gpu-burn-in-power` | engineering | MITNC-1.0 | Run a validated NVIDIA GPU burn-in on Linux with FP32 and FP16 stress, 1 Hz telemetry, RAPL CPU power, stepped load, optional dual burn, and a self-contained HTML report. |
| **DSF-LWP Protocol** | `dsf-lwp-protocol` | research | MITNC-1.0 | Run a lightweight research unit under the LWP protocol: freeze a reading-checkable criterion as Q.md plus SHA-256 in STATE, separate producer and attacker, recompute as lead, and close one terminal verdict. |
| **DSF-LWP Research Unit** | `dsf-lwp-research-unit` | research | MITNC-1.0 | Enter the lightweight research unit (LWP): freeze a reading-checkable criterion before any claim, load the canonical LWP protocol, and pass four pre-flight checks before dispatch. |
| **DSF-MITNC License** | `dsf-mitnc-license` | general | MITNC-1.0 | 为用户自己的开源项目应用 MITNC-1.0（MIT + NO CLAUDE）协议：写入规范 LICENSE、统一 README 与包元数据并逐项核验；不改第三方或上游代码的许可。 |
| **DSF-NM Netplan Link-Local Ethernet** | `dsf-nm-netplan-link-local-ethernet` | engineering | MITNC-1.0 | Diagnose and fix Ubuntu netplan + NetworkManager Ethernet showing a question mark or 169.254.x.x: collect the five-step evidence chain, repair the netplan source, apply, and verify connectivity. |
| **DSF-No-Root Linux App Install** | `dsf-no-root-linux-app-install` | engineering | MITNC-1.0 | Install Linux desktop apps and benchmarks without root when apt/dpkg is blocked or system paths are read-only: probe, use portable or .deb payloads in $HOME, resolve sonames, integrate, and verify. |
| **DSF-Product Film** | `dsf-product-film` | writing | MITNC-1.0 | Turn a product request into an evidence-backed product film through the local Video Studio engine: one claim, real product footage, narration, subtitles, render, and QC gates before delivery. |
| **DSF-Publication Standard** | `dsf-publication-standard` | research | MITNC-1.0 | Apply the standing order for publishable-products campaigns: the author's sentence verbatim, four-output workspace shape, ten hard rules, ordered work, liveness handshake, and author-only decisions. |
| **DSF-Source Context Packets** | `dsf-source-context-packets` | research | MITNC-1.0 | Build compact, verbatim, source-linked context packets from long documents, archives, logs, or handoffs: select the narrowest evidence, preserve exact text and SHA-256, and verify load-bearing facts. |
| **DSF-Standing Order** | `dsf-standing-order` | research | MITNC-1.0 | Load before freezing any masa-selection criterion: admission gate, author's sentence verbatim, four outputs, one records root, ten hard rules, liveness first, and author-only decisions. |
| **DSF-Ubuntu Electron AppArmor Userns Fix** | `dsf-ubuntu-electron-apparmor-userns-fix` | engineering | MITNC-1.0 | Fix manually installed Electron/Chromium apps on Ubuntu 24.04+ that fail to launch because AppArmor restricts unprivileged user namespaces: diagnose from logs, add the official userns profile, verify, and roll back safely. |
| **DSF-VSCode Fork Close Confirm** | `dsf-vscode-fork-close-confirm` | engineering | MITNC-1.0 | Add close confirmation to VS Code forks and Electron apps: prefer the native window.confirmBeforeClose setting, and only when unavailable use a backed-up, equal-length asar byte patch verified by hash. |
| **Meeting-to-Action Brief** | `meeting-to-action-brief` | writing | MITNC-1.0 | Turn meeting notes or a transcript into a traceable decision log, owner-assigned action items, and a concise follow-up brief. |
| **Release Readiness Review** | `release-readiness-review` | engineering | MITNC-1.0 | Run a structured go/no-go release review: collect evidence, assess blockers, and record the decision with owners and conditions. |
| **Source-Backed Research Brief** | `source-backed-research-brief` | research | MITNC-1.0 | Turn a research question into a cited brief with an evidence log, an explicit sufficiency gate, and honest uncertainty. |

The website lists every workflow in `index.json`, with fuzzy search across names, IDs, tags, categories, descriptions, authors and languages (typos and CJK text included); **Hot** (measured downloads, unmeasured last), **Newest published**, **Relevance** and **Name** sorting; measured download badges (exact count in the tooltip, real `0` shown as `0`, hidden until measured); category and language filters; release details, README rendering, version history, checksums, and copyable install instructions. The detail view's **Download package JSON** button points at the counted `catalog-bundles` release asset; the adjacent GitHub raw and jsDelivr links are uncounted fallbacks. If `stats.json` cannot be loaded, the page says download counts are unavailable and still lists every workflow.

## Install (opt-in, inside DeepSeek Flow Studio)

The website is a **read-only catalog**. It cannot install anything in your browser, and it never asks for credentials or repository access.

1. Open **DeepSeek Flow Studio** with the plugin (`kanghelyu/dsh-deepseek-flow`) at `v0.12.0` or newer for download counts, sorting and fuzzy search (older `v0.11.x` plugins can still browse and install from `index.json`).
2. Go to **Workflow Hub**. The plugin reads `index.json` from `raw.githubusercontent.com` and falls back to the jsDelivr mirror.
3. Find a workflow with fuzzy search (name, ID, tags, description, author, category or language), sort by Hot (downloads), Newest published, Relevance or Name, check its measured download count, choose a release, and review what it does.
4. Install it into your current Session. The plugin downloads the package referenced by the merged index, verifies its byte size and SHA-256, validates the protocol, and checks the package metadata against the index before installing.

Installation is always a deliberate action inside Studio. Nothing is uploaded, updated, or installed in the background, and only releases listed in a merged `index.json` are installable.

## Publish a workflow

Publishing is **manual and review-gated**. You upload from DeepSeek Flow Studio; the plugin prepares a pull request adding:

- `workflows/<workflow-id>/<version>.json` — the release package, and
- an updated `index.json` entry pointing at that exact path, byte size, SHA-256, and release metadata.

Opening the PR does **not** publish the workflow. A merged PR is what makes a release public and installable. Maintainers review every submission before merging; there is no auto-merge, bot approval bypass, or automatic publication of drafts. See [CONTRIBUTING.md](./CONTRIBUTING.md) and [REVIEW_POLICY.md](./REVIEW_POLICY.md).

Before uploading, the plugin strips local paths and session data from the workflow and exports only portable content (workflow graph, node prompts and step documents, `WORKFLOW.md`, README). Do not put secrets, tokens, customer data, or private transcripts into a workflow or its README.

## Download counts

Download counts are **real measurements**, never seeded or inferred. Every indexed release is mirrored byte-for-byte as `<id>_<version>.json` on the GitHub prerelease tag `catalog-bundles` in this repository. `scripts/release-assets.mjs --sync --stats stats.json` creates and uploads any missing release assets, then folds GitHub's cumulative per-asset download counts into a `stats.json` build artifact:

- `workflows.<id>.downloads` — total downloads across that workflow's release assets, with `versions.<version>` per release;
- `missingAssets` — releases whose asset has not been published yet;
- `totals` — workflows, assets, downloads and missing-asset counts.

GitHub reports downloads per release asset, so a workflow without stats is **not measured** (no badge, never `0`); an asset downloaded zero times is measured and shows `0`. GitHub's counters lag by up to about 30 minutes; the Pages workflow runs at :07 and :37, on pushes, and by manual dispatch. `.github/workflows/pages.yml` validates the catalog, runs the asset sync to produce `stats.json`, and uploads it as the `catalog-stats` artifact. The deploy job downloads that artifact into the repository root, builds the site, and deploys Pages. **`stats.json` is never committed to `main`**: the branch is protected (pull request + required `validate` check), so the workflow does not push to it; the deployed file at `https://kanghelyu.org/deepseek-flow-hub/stats.json` is the published statistics document.

`scripts/build-site.mjs` stages `stats.json` next to the site when it exists and warns (still building) when it does not; an invalid `stats.json` fails the build. The website reads same-origin `./stats.json` first, then the canonical Pages URL, and falls back to raw.githubusercontent.com and jsDelivr; the plugin's hub panel reads the canonical Pages `stats.json` first for the official catalog. Website downloads use the counted release asset URL (`releases/download/catalog-bundles/<id>_<version>.json`); README and preview fetches always use the uncounted raw/mirror copies, so merely viewing a workflow never inflates its count.

## Repository layout

```text
index.json                   public catalog index (schema 1); only merged entries are installable
stats.json                   NOT tracked on main: build artifact of the Pages workflow (schema 1), published at the Pages site root
workflows/<id>/<version>.json  published release packages (1 MiB limit per package)
site/                        static catalog website deployed to GitHub Pages
site/hub-search.js           vendored byte-identical from the plugin's src/client/hub-search.js (fuzzy search, ranking, download formatting); never edit by hand
scripts/validate.mjs         protocol + repository validator (CI gate)
scripts/build-index.mjs      deterministic index builder / --check drift gate
scripts/build-site.mjs       stages site/ (index.html + hub-search.js), index.json, packages and optional stats.json into _site for Pages
scripts/release-assets.mjs   --sync mirrors release assets to the catalog-bundles tag and folds download counts into stats.json
scripts/test.mjs             dependency-free test suite (mutation fixtures + site/build checks)
scripts/lib/catalog.mjs      repository validation and index build logic
scripts/lib/release-stats.mjs  release asset naming/planning and stats aggregation
scripts/test-release-stats.mjs  download-pipeline tests (also registered in scripts/test.mjs)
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
node scripts/test.mjs              # protocol/tooling tests against throwaway copies + release stats + site checks
node scripts/test-release-stats.mjs  # download-pipeline tests standalone (also run by scripts/test.mjs)
node scripts/build-index.mjs --check   # fail if index.json is stale or misformatted
node scripts/build-site.mjs        # stage the static site into _site/ (warns until a stats.json exists locally; the workflow supplies it)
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

The hub also vendors the plugin's `src/client/hub-search.js` byte-for-byte as `site/hub-search.js`; `scripts/build-site.mjs` stages it next to `index.html` so the Pages site can import it as a relative ES module. Never edit `site/hub-search.js` by hand: change the canonical module in the plugin, re-copy it here, and update the pinned SHA-256 in `scripts/test.mjs`. The same ranking, fuzzy-search and download-formatting logic powers the plugin's hub panel and this website.

## License

Repository code, documentation, and site content are licensed under **MITNC-1.0 (MIT + NO CLAUDE)**; see [LICENSE](./LICENSE). This is a source-available license, not an OSI-approved open-source license. Workflow packages are licensed individually by their authors; the catalog accepts `MITNC-1.0` (the default in the plugin's publish form), `MIT`, `Apache-2.0`, and `CC-BY-4.0`, with the corresponding texts in [LICENSES](./LICENSES). Seed workflows © 2026 kanghelyu under `MITNC-1.0`. Third-party components retain their own licenses; see [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
