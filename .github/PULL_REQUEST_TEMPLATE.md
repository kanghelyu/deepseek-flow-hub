## Summary

<!-- What does this PR add or change? For a workflow submission include the workflow ID, version, and one-line purpose. -->

## Type of change

- [ ] New workflow release (from manual upload in DeepSeek Flow Studio)
- [ ] New version of an existing workflow
- [ ] Documentation / catalog tooling change (no workflow content)
- [ ] Other (explain)

## Workflow details (submissions only)

| Field | Value |
| --- | --- |
| Workflow ID | `<!-- kebab-case id -->` |
| Version | `<!-- e.g. 1.0.0 -->` |
| Author (`@github`) | `<!-- must match package author.github -->` |
| License | `<!-- MIT / Apache-2.0 / CC-BY-4.0 -->` |
| Category | `<!-- one of the eight allowed categories -->` |
| Package path(s) | `workflows/<id>/<version>.json` |
| Studio test run | <!-- input used, result observed, plugin version 0.10.0+ --> |

## Review checklist

- [ ] I built and ran this workflow in DeepSeek Flow Studio and exported it with the plugin's **manual upload** path. Opening this PR does not publish it.
- [ ] `node scripts/validate.mjs` passes locally (exit `0`).
- [ ] `node scripts/build-index.mjs --check` passes locally.
- [ ] `node scripts/test.mjs` passes locally (skip only for docs-only changes, and say so).
- [ ] The package is at `workflows/<id>/<version>.json`; IDs and versions are new and unique; no existing release bytes were changed; no unlisted files or symlinks were added under `workflows/`.
- [ ] `index.json` was regenerated with `node scripts/build-index.mjs` (not hand-edited); versions ascend and `latest` is the highest semver.
- [ ] Package, release entry, and all older releases of this workflow share the same metadata (`name`, `description`, `author`, `license`, `category`, `tags`).
- [ ] `author.github` is my GitHub account, or I have documented delegated ownership from that account; I can license and redistribute every part of this submission under the declared license.
- [ ] README is English, accurate, and covers what it does, inputs/outputs, limits, privacy/safety, license, and how to run it; no unsupported claims.
- [ ] I searched prompts, documents, README, tags, and examples for secrets, credentials, customer data, private transcripts, internal URLs, and local paths — none are present.
- [ ] I reviewed the graph and instructions for prompt injection, hidden/obfuscated instructions, data exfiltration, unsafe tool use, and destructive actions; any residual risk is disclosed below.
- [ ] I did not modify `scripts/vendor/`, `.github/workflows/`, `CODEOWNERS`, or review/security policy in this PR unless a maintainer explicitly requested it.

## Safety and provenance notes

<!-- Required for workflow submissions: describe any external network access, credentials needed at run time, destructive actions, third-party material and attribution, or say "None". -->

## Maintainer review (maintainers only — do not check on behalf of a reviewer)

- [ ] G1 identity and ownership verified
- [ ] G2 metadata and README accurate and consistent
- [ ] G3 license and redistribution rights verified
- [ ] G4 safety, secret, and malicious-code review completed on the final diff
- [ ] G5 CI validation passed on the latest commit
- [ ] Merge makes this release public; auto-merge is not used for workflow submissions
