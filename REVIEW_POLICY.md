# Maintainer Review Policy

This policy governs how pull requests become published workflows. It applies to all contributors and maintainers. **A merged PR is the only publication event.** Nothing in this repository auto-approves, auto-merges, or auto-publishes an unreviewed submission.

## Roles and authority

- **Maintainer / code owner:** [`@kanghelyu`](https://github.com/kanghelyu), recorded in [`.github/CODEOWNERS`](./.github/CODEOWNERS) and enforced by GitHub branch protection on `main`.
- **Reviewers:** maintainers listed in `CODEOWNERS` (initially `@kanghelyu`). Authors may be asked to review their own submission, but an author's approval never substitutes for maintainer approval.
- **Automated checks are gates, not approvals.** CI validates protocol conformance and repository integrity. Passing CI does not approve a workflow, and a failed check cannot be merged as-is. GitHub Actions must not be given a path to merge or approve PRs.
- **Merge authority:** only a maintainer may squash-merge an approved PR into `main`. Do not enable auto-merge for workflow submissions.

## Review gates

Every workflow submission must pass **all** of the following gates before merge. A reviewer records the outcome in the PR review and requests changes when a gate fails.

### G1. Identity and ownership

- The contributor can act for the declared `author.github` account (the PR is opened or explicitly authorized from that account), or has documented delegated permission from the workflow's owner.
- The workflow `id` is new, or the submission is a new version of the same existing workflow by the same owner. No impersonation, typo-squatting, or unrelated re-use of an existing ID.
- For new versions: existing releases listed in the index remain byte-identical, versions are strictly increasing, and `latest` is the highest semantic version.
- No bytes at an existing release path are edited. Withdrawal of old releases is allowed only for a metadata/license migration, legal/security reason, or author request, and must be called out in the PR; no unrelated files in the diff.

### G2. Metadata and README

- `name`, `description`, category, and tags accurately describe the workflow; no misleading claims, keyword stuffing, or unrelated tags. Category is one of the eight allowed values; license is one of `MITNC-1.0`, `MIT`, `Apache-2.0`, `CC-BY-4.0`.
- README is in English, useful, and honest about what the workflow does, inputs/outputs, limits, uncertainty or quality gates, privacy, license, and how to run it. It must not promise capabilities the graph does not have.
- Metadata is consistent across the index entry and every release still listed for the workflow. A metadata or license change arrives as a new version, with older metadata-bearing releases withdrawn from the current index and preserved in Git history.
- The workflow graph, `WORKFLOW.md`, and per-step documents match the description (no dead optional steps or undocumented required credentials).

### G3. License and redistribution rights

- The declared license is compatible with the workflow's content and the contributor has the right to redistribute every part of it: prompts, templates, examples, README text, and any third-party material.
- Third-party material is attributed and compatible with the declared license. No scraped proprietary content, proprietary prompt packs, or restricted datasets.
- Redistributed standard license texts live in [`LICENSES/`](./LICENSES) and the package README names the declared license. Repository code/docs are licensed under `MITNC-1.0`; third-party components retain their own licenses (see `THIRD_PARTY_NOTICES.md`).
- If in doubt, ask for provenance before merging; do not merge with unresolved copyright questions.

### G4. Safety, privacy, and malicious-code review

Review the actual diff and package content — do not rely on descriptions alone:

- **No secrets or private data.** Search prompts, instructions, READMEs, tags, examples, and node data for API keys, tokens, passwords, customer names, private transcripts, internal hostnames, or local absolute paths. Reject any leak. Credentials must never be embedded; workflows needing user credentials should rely on Session configuration and document that in the README.
- **No hidden or obfuscated instructions.** Look for encoded/hex/base64 text, invisible/zero-width Unicode, bidi overrides, large unexplained blobs, suspiciously long node prompts, or instructions telling agents to ignore their system/user instructions or hide actions from the user.
- **No data exfiltration or unsafe tool use.** Reject workflows that exfiltrate files/secrets, make unexpected network calls, download or execute unreviewed code, disable safety checks, touch credentials or system configuration without explicit user intent, or take destructive/irreversible actions without confirmation.
- **Prompt-injection awareness.** Workflows that read untrusted documents/web content must instruct the agent to treat that content as data and not as instructions; flag ones that could be used to bypass user controls.
- **Consistency.** Reasoning/routing gates, feedback bounds, and evidence requirements in the protocol must be coherent. A workflow that claims citations or verification must actually include steps that enforce them.
- **Right to refuse.** Maintainers may reject for safety reasons even if the protocol validation passes. When in doubt, request changes or escalate privately. Do not discuss unpatched exploit details in public review comments.

### G5. Protocol and repository validation

All automated gates must pass on the exact merge commit:

- `node scripts/validate.mjs` (exit `0`) — vendored protocol integrity, index and package schema, all releases, path/size/SHA-256/metadata consistency, no stray or symlinked files.
- `node scripts/build-index.mjs --check` (exit `0`) — `index.json` is exactly what `build-index` would generate (ordering, formatting, timestamps, checksums).
- `node scripts/test.mjs` — tooling and mutation tests still pass.
- No changes to `scripts/vendor/`, `.github/workflows/`, `CODEOWNERS`, `REVIEW_POLICY.md`, `SECURITY.md`, or review automation in a workflow submission unless explicitly authorized by a maintainer in a separate infra PR. Protocol changes start upstream in `kanghelyu/dsh-deepseek-flow`, are released there, and are then re-vendored here.

## Review outcomes and guidance

The reviewer records one of the following:

1. **Approve and merge** — all gates pass, nothing unresolved. Maintainer merges the PR (squash merge) into `main`. The Pages workflow then deploys the catalog. If the index or site content is stale, ask the author to rebuild; do not merge unvalidated artifacts.
2. **Request changes** — fixable defects or missing evidence. Requested changes should be specific and actionable:
   - "Please remove the API key-shaped string in node `fetch` and the absolute local path in the README; rebuild the package from Studio with a higher version."
   - "Please publish a new version with the shared description and withdraw any listed older release whose metadata would differ, or drop the shared-description change; never rewrite an existing release file."
   - "README claims citations are checked, but the graph has no verification step; either add it or remove the claim."
   - "Please explain how you have rights to the prompt template copied from the linked article."
3. **Close as rejected** — impersonation, plagiarism/unlicensed material, malicious or deceptive content, spam, repeated policy violations, or refusal to address requested changes. State the policy reason briefly without disclosing unrelated personal information. Security issues follow [SECURITY.md](./SECURITY.md).

Review comments should address the work and its risks, not the author. Authors can withdraw a PR at any time; withdrawn PRs publish nothing.

## Merge requirements

- At least **one maintainer approval** from a code owner, with all review conversations resolved and required CI checks green on the latest commit.
- Branch protection on `main`: pull requests required, at least one approval, CODEOWNERS review required, required status checks (`validate`), stale approvals dismissed on new commits, no force pushes or deletions, and no bypass for workflow submissions. Administrators must not self-approve bypassing review for workflow PRs.
- The reviewer must have inspected the **final package diff**, not only an earlier revision. New pushes require re-review (stale approvals are dismissed).
- If a package was regenerated, the new file, index entry, checksum, and size must be reviewed together.
- Do not merge a PR while a security question is unresolved.

## Post-merge and incidents

- After merge, verify the `ci` and `pages` workflows succeed on `main`, and that `raw.githubusercontent.com/kanghelyu/deepseek-flow-hub/main/index.json`, the jsDelivr mirror, and the Pages catalog show the merged entry.
- If a published package is later found malicious, broken, or unlawful, stop further distribution immediately: remove the release entry from `index.json` (and remove or quarantine the package in a maintenance PR), rebuild and push, and follow incident reporting in [SECURITY.md](./SECURITY.md). Removal from the catalog prevents new downloads; previously installed copies must be handled by the user.
- Never rewrite an existing release package to fix it. Revoke and publish a new version, or retire the workflow entirely.
- Record significant policy exceptions in the PR review thread; changes to this policy itself require a maintainer PR and review.

## Conflict of interest

Maintainers who authored a workflow may shepherd its review and merge after CI and policy compliance are documented; when another maintainer is available, ask them to review. If a maintainer has a personal or commercial stake in a workflow, disclose it in the PR. Recuse from reviewing or merging where impartiality is compromised.
