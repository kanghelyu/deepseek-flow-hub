# Security Policy

DeepSeek Flow Hub publishes workflow packages that users can install into DeepSeek Flow Studio. We take the integrity of the catalog, the review process, and the safety of users' Sessions seriously.

## Reporting a vulnerability

**Do not open a public issue or pull request for an unpatched vulnerability, and never paste secrets, tokens, or private data into a public issue, PR, or discussion.**

- **This repository (catalog, index, website, validation scripts, CI/Pages):** use GitHub's private vulnerability reporting on the **Security** tab of [`kanghelyu/deepseek-flow-hub`](https://github.com/kanghelyu/deepseek-flow-hub) — [Report a vulnerability](https://github.com/kanghelyu/deepseek-flow-hub/security/advisories/new). If private reporting is temporarily unavailable, open a minimal public issue that only asks the maintainer for a private channel; do not include exploit details or sensitive content.
- **DeepSeek Flow plugin / DeepSeek Flow Studio (client, installer, protocol implementation):** report through [`kanghelyu/dsh-deepseek-flow` security advisories](https://github.com/kanghelyu/dsh-deepseek-flow/security/advisories/new).
- **A published package that appears malicious, deceptive, or to contain leaked credentials:** report it privately the same way and include the workflow `id`, `version`, checksum, and why you believe it is a problem. Maintainers will treat it as an incident; do not download or run suspected packages to investigate further than necessary.
- **A leaked credential in a workflow or repository file:** rotate/revoke the credential first if it is yours, then report privately with the file path and workflow `id`/`version`. Do not repeat the secret in the report title or a public thread.

Include in your report: affected URL, repository path, workflow `id`/`version`/checksum if relevant, a clear description of impact, reproduction steps or proof-of-concept, and any suggested fix. Share only the minimum data needed.

Maintainers will acknowledge reports as soon as practical, investigate privately, and coordinate a fix and disclosure with the reporter. This is a community-maintained project; no bug bounty or guaranteed response time is offered. We aim to credit reporters who want credit after a fix is available.

## What is in scope

- **Catalog integrity:** bypassing validation to get unreviewed, mismatched, oversized, or path-traversal packages into the merged index; SHA-256/size confusion; duplicate IDs/versions or shadowing; metadata drift across releases.
- **Review-process bypass:** workflow submissions that modify CI, `CODEOWNERS`, `REVIEW_POLICY.md`, vendored protocol files, or scripts to auto-approve/merge/publish; symlink or case-sensitivity tricks; smuggling unlisted files under `workflows/`.
- **Website (`site/`):** cross-site scripting through package metadata, tags, README Markdown, or index fields; DOM clobbering; open redirects; mixed-content or dependency-supply-chain issues; `target="_blank"` reverse-tabnabbing. The catalog is intended to be static and dependency-free with inline CSS/JS; report any external runtime dependency added unexpectedly.
- **Workflow packages:** prompt injection aimed at bypassing user confirmation or exfiltrating data, embedded secrets or private data, hidden/obfuscated instructions, destructive or deceptive behavior, malicious links, or unlicensed redistribution. Note that maintainers review all packages, but review can miss issues; reports are valuable.
- **CI/Pages workflows:** pull-request code execution with write tokens or secrets, pages deployment from untrusted refs, injection through GitHub event fields, unpinned action supply-chain risk.
- **Client/plugin: see the plugin repository** for installer verification bypasses, checksum or protocol validation flaws, protocol confusion, workspace path traversal from package fields, or credential handling.

## Out of scope and good-faith research

- Testing against other people's accounts, credentials, repositories, or data; phishing; social engineering; denial-of-service against GitHub, jsDelivr, or Pages; dependency-version reports without a demonstrated impact on this repository.
- Findings that rely on a compromised maintainer account, a malicious browser extension, or an already-installed malicious workflow running with intended permissions — report those through the relevant channel above.
- Public disclosure of an unpatched issue, or accessing data that is not yours. Stop testing immediately if you encounter real user data or credentials and report it privately.
- Good-faith research that follows this policy will not be treated as hostile. Do not modify real published packages or `index.json` on `main`; use a fork or private report.

## Security model and safe use

- **Merged index is the allowlist.** Only releases listed in a merged `index.json` are installable. Pull requests, drafts, and gallery pages never install or publish automatically.
- **Review is human.** Maintainers review identity, ownership, metadata, license, safety, and validation before merging. CI validation proves protocol conformance and repository invariants, not safety. There is no auto-merge or bot approval bypass.
- **Installation is opt-in inside DeepSeek Flow Studio.** The website never installs workflows, asks for GitHub credentials, or handles tokens. It displays only the static catalog; installation happens from Studio → Workflow Hub.
- **Packages are data, handled with care.** The plugin verifies size and SHA-256, validates the package and flow, checks index consistency, and strips local/session-only fields when exporting. Workflows run with the capabilities and permissions granted to the Session; review README and step instructions before installing, and do not install workflows you do not trust.
- **No secrets in packages.** Authors must not include tokens, keys, passwords, customer data, private transcripts, or internal URLs. Use Session-configured credentials for authentication instead.
- **Integrity is not recall.** Removing a release from the index prevents new downloads, but copies already installed remain in users' workspaces. Publish a replacement version and advise affected users if a release is compromised.

Thank you for helping keep DeepSeek Flow Hub safe.
