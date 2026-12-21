# Contributing to DeepSeek Flow Hub

Thank you for sharing a workflow. This repository is a **reviewed catalog**, not an open package dump: a merged pull request is what makes a release public and installable. Opening or updating a PR never publishes anything by itself.

## Before you upload

1. **Build and test the workflow in DeepSeek Flow Studio** with the plugin (`kanghelyu/dsh-deepseek-flow`) at `v0.11.1` or newer. Make sure it runs end to end on a representative input and produces a useful result.
2. **Remove anything private.** Do not include secrets, API keys, tokens, passwords, customer data, private transcripts, internal URLs, or local file paths in node prompts, step instructions, `WORKFLOW.md`, the README, tags, or examples. The plugin strips local paths and session data when packaging (`sanitizePortableFlow`); it cannot know what you typed into prompt text. You are responsible for what you submit.
3. **Choose a license you can grant.** Allowed licenses are `MITNC-1.0`, `MIT`, `Apache-2.0`, and `CC-BY-4.0`; `MITNC-1.0` (MIT + NO CLAUDE) is the default in the publish form. Do not submit material you do not own or cannot redistribute (third-party skill text, scraped content, proprietary templates, or copied prompts without a compatible license). You must own the GitHub identity you publish under.
4. **Pick metadata carefully.** Workflow `id` is permanent and lower-kebab-case (2–48 characters). `name` (2–80 characters) and a single-line `description` (10–280 characters) are shown on cards and in Studio. Choose one category from `general`, `research`, `engineering`, `writing`, `data`, `automation`, `education`, `productivity`, and 1–8 lowercase kebab tags.
5. **Write an English README** of 20–20,000 characters describing what the workflow does, when to use it, inputs/outputs, steps, evidence or quality rules, limits/uncertainty, privacy and safety, license, and how to run it. Seed examples are in [`scripts/seeds/readmes`](./scripts/seeds/readmes).

## How to publish (manual upload from Studio)

Publishing starts **only from DeepSeek Flow Studio**, never from this website or from a background process.

1. In Studio, open the workflow and use the **manual upload** action in **Workflow Hub**. For a new workflow, confirm the export summary: ID, name, version, description, category, tags, license, README, and the declared `minPluginVersion` (`0.11.1` for the current hub release).
2. Studio prepares a package and opens a pull request against `kanghelyu/deepseek-flow-hub` under your authenticated GitHub account. The PR adds:
   - `workflows/<id>/<version>.json` — the strict UTF-8 JSON package;
   - an update to `index.json` — either a new workflow entry or an added release under an existing entry.
3. Wait for checks to run. **CI validation must pass** (`node scripts/validate.mjs`, `node scripts/build-index.mjs --check`, `node scripts/test.mjs`). The PR check runs with no repository secrets. Draft PRs and branches are not served to clients.
4. A maintainer reviews the submission against [REVIEW_POLICY.md](./REVIEW_POLICY.md). You may be asked to make changes. Maintainers may also close a PR that does not meet policy.
5. **Only when a maintainer merges the PR** does the new release appear on `main`, get included in the deployed catalog, and become installable through the hub index. Pushing an unmerged branch or editing a package outside a merged PR does not publish it. There is no auto-merge, no bot approval bypass, and no automatic publication of drafts.

Do not open PRs with hand-edited package JSON when you can use the exporter; if you must fix a defect in a submission before review, keep the package and `index.json` consistent by regenerating/re-uploading from Studio. Never edit a previously published release in place.

## Ownership and release rules

- **Author identity.** Package `author.github` must be the GitHub account uploading the workflow, and the contributor must be able to merge or authorize the PR from that account. The initial maintainer account is [`@kanghelyu`](https://github.com/kanghelyu). To claim an existing workflow, open a PR from the declared author account or explain the delegated ownership in the PR. Impersonation or submitting someone else's work is grounds for rejection.
- **One workflow ID = one permanent identity.** `id`, `author`, `license`, and category define the workflow. Do not reuse an existing ID for unrelated content. Do not rename an existing workflow ID; publish a new ID and mark the old one retired instead (retirement policy is set by maintainers).
- **New workflows** start at `1.0.0` unless maintainers agree on an earlier version. Current seed releases use `1.0.1`; the community packages use `1.0.0`, and every listed release declares `minPluginVersion` `0.11.1`.
- **New releases of an existing workflow** use a strictly higher semantic version (for example `1.0.1` or `1.1.0`). Versions are unique and listed in ascending semver order; `latest` is the highest version. Do not reuse, delete, or rewrite published versions. A fix is a new package file at a new version path.
- **Metadata consistency across listed versions.** Every release listed in the current index shares the catalog entry's `name`, `description`, `author`, `license`, `category`, and `tags`; the validator requires each listed package to match those current values. If metadata or the license changes, publish a new version and withdraw the superseded releases from the index in the same PR, then rebuild `index.json`. Call out the migration for review. Never rewrite the bytes at an existing release path: withdrawn files remain in Git history under their original license.
- **License changes** for an existing workflow require maintainer approval, a new package version, and withdrawal of older versions that carry the previous license metadata (as with other shared metadata).
- **Immutability.** Never change a merged package's bytes, checksum, size, `publishedAt`, or `minPluginVersion`. `index.json` is generated from the package files; run `node scripts/build-index.mjs` after adding or editing packages and commit the result.
- **Removal / revocation.** Only maintainers remove releases or workflows from the index (for legal, security, or author-request reasons). Removal from the index prevents new installs; it cannot recall copies already installed.

## Pull request checklist

Copy the checklist from the PR template. Before requesting review:

- [ ] I built and ran the workflow in DeepSeek Flow Studio, and the package was produced by the plugin's manual upload/export path.
- [ ] `node scripts/validate.mjs` passes locally (exit `0`).
- [ ] `node scripts/build-index.mjs --check` passes locally.
- [ ] `node scripts/test.mjs` passes locally (not required for README-only docs PRs).
- [ ] If the workflow needs helper files, they are embedded in prompt text (for example a checksum-verified gzip/base64 bundle), contain no personal paths or secrets, and the bootstrap step restores them under the installed workflow root. Protocol v1 has no separate files field.
- [ ] The package is at `workflows/<id>/<version>.json`, matches its own `id`/`version`, and has no unlisted or stray files under `workflows/`.
- [ ] All versions in `index.json` are verified, sorted ascending, and `latest` is the highest; `index.json` was regenerated with `build-index` rather than hand-edited.
- [ ] Metadata matches between the package, the index entry, and every release still listed for the same workflow.
- [ ] `author.github` is my GitHub account (or delegated ownership is explained in the PR), and I have the right to license and redistribute all submitted content under the declared license.
- [ ] README is English, complete, and accurate about capabilities, limits, cost/latency tradeoffs, and privacy; no inflated or unsupported claims.
- [ ] No secrets, credentials, customer data, private transcripts, internal URLs, or local paths appear in prompts, documents, README, tags, or examples.
- [ ] I reviewed the workflow graph and instructions for prompt injection, unsafe tool use, destructive actions, or bypassing user confirmation; any risky behavior is disclosed and necessary.
- [ ] This PR does not modify vendored protocol files (`scripts/vendor/`), CI, review policy, or CODEOWNERS unless a maintainer requested it. Protocol changes go upstream to the plugin first.
- [ ] I understand that opening or updating this PR does not publish anything; only a maintainer merge makes it public.

## What not to submit

- Payloads that steal data, exfiltrate secrets, download and run unreviewed code, or hide instructions in Unicode, images, or encoded text.
- Workflows whose only purpose is spam, SEO, harassment, or misleading claims.
- Workflows that require private credentials baked into the package. If a workflow needs a user-supplied API key at run time, document it in the README and reference the Session's existing configuration; do not include a key.
- Non-package files under `workflows/`, symlinks, oversized packages (> 1 MiB), or hand-encoded checksums. `index.json` is always generated from exact package bytes.
- Edits to `scripts/vendor/` or `.github/workflows/` in a workflow PR. Report problems privately per [SECURITY.md](./SECURITY.md) when appropriate.

## Repository development

```powershell
node scripts/validate.mjs
node scripts/test.mjs
node scripts/build-index.mjs --check
node scripts/build-site.mjs
```

Site preview: `scripts/build-site.mjs` stages `site/index.html`, `index.json`, and `workflows/` into `_site/`. The page fetches the catalog from its own site root (`./index.json` and `./workflows/...`), so serve `_site` under the `/deepseek-flow-hub/` base path to mirror GitHub Pages (for example, place `_site` in a directory named `deepseek-flow-hub` under a local static server root and open `http://127.0.0.1:<port>/deepseek-flow-hub/`).

CI runs the validation, index drift check, and tests on pull requests and pushes to `main`. The Pages workflow deploys only from `main` after the validation job succeeds. Maintainer review requirements are described in [REVIEW_POLICY.md](./REVIEW_POLICY.md) and enforced with branch protection and [`.github/CODEOWNERS`](./.github/CODEOWNERS).

## Code of conduct

Be direct, specific, and respectful. Review comments address the submission and its risks, not the person. Maintainers may edit a PR title or ask for a smaller, focused change. Harassment or deliberate policy evasion leads to rejection and blocking.
