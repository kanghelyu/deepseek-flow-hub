# Release Readiness Review

A structured go/no-go review that collects evidence before it records an opinion.

This workflow turns a release candidate into a reviewable readiness pack. It defines the release under review, gathers evidence for each readiness area, assesses blockers and risks, and passes through a hard gate before any recommendation is written. When blockers remain, the workflow routes through a remediation-planning step instead of producing a premature "go".

- **Workflow ID:** `release-readiness-review`
- **Category:** `engineering`
- **License:** MITNC-1.0
- **Minimum DeepSeek Flow version:** `0.11.1`
- **Skill:** `DSF-Release Readiness Review`

## When to use it

- You are preparing a production release and need a consistent readiness review.
- You need a go/no-go record that shows which evidence was checked and which gaps remain.
- You want open risks, rollback triggers, and release conditions written down with owners and dates.
- You are coordinating a release across engineering, QA, security, support, or operations.

The workflow is decision support, not an approval authority. The accountable release owner and your organization's change-management process make the final call.

## What you get

1. **A release card** describing the candidate: version, artifact or commit, planned window, owner, affected users, platforms, bundled changes, and exclusions.
2. **A readiness evidence table** covering build and CI, test evidence, security and dependencies, data and compatibility, configuration and documentation, observability, rollback and recovery, and support readiness. Each area is marked `PASS`, `FAIL`, `GAP`, or `N/A` with a concrete evidence pointer and owner.
3. **A risk and blocker register** with severity, impact, mitigation, owner, target date, and an explicit release-blocking judgment.
4. **A gate decision** that permits a recommendation only when no unresolved release-blocking item remains.
5. **A remediation plan** on the hold path: actions, owners, dates, verification evidence required, and re-review triggers.
6. **A go/no-go decision record** with the recommendation, rationale, conditions, rollback triggers, and approvals needed.
7. **An audit note** confirming that every checklist area has evidence or an explicit gap and that the recommendation matches the gate outcome.

## Workflow at a glance

| Step | Type | Purpose |
| --- | --- | --- |
| Define the release under review | Agent | Fix the scope, artifact identity, owner, window, and exclusions. |
| Collect readiness evidence | Agent | Gather concrete evidence for every readiness area; missing evidence is a gap. |
| Assess open risks and blockers | Agent | Classify each risk and decide whether it is release-blocking. |
| Blockers cleared? | Condition (`ifElse`) | Pass only when zero unresolved release-blocking items remain and required evidence is present. |
| Plan remediation for HOLD | Agent | On the hold path, assign concrete actions, owners, dates, and re-verification criteria. |
| Record go/no-go recommendation | Agent | Write the decision record from the gate outcome and the evidence. |
| Audit the readiness pack | Agent | Check consistency, evidence coverage, and absence of unsupported claims; finalize. |

The graph has two paths. On a pass, **Blockers cleared?** goes directly to **Record go/no-go recommendation**. On a hold, it routes through **Plan remediation for HOLD** first. Both paths converge at the recommendation and finish at **Audit the readiness pack**.

## Readiness areas

- **Build and CI:** candidate artifact, reproducible build, required checks green.
- **Test evidence:** unit, integration, end-to-end, performance, and manual acceptance results, with pass/fail counts and links.
- **Security and dependencies:** vulnerability review, dependency/license changes, threat-model impact, secrets handling.
- **Data and compatibility:** schema migrations, backfills, API/contract changes, backward compatibility, data integrity.
- **Configuration and documentation:** flags, environment variables, release notes, runbooks, user-facing docs.
- **Observability and support:** metrics, logs, alerts, dashboards, on-call brief, support macros.
- **Rollback and recovery:** tested rollback or forward-fix path, backups, feature-flag kill switch, restore steps.
- **Open risks and known issues:** severity, exposure, mitigation, and whether each item blocks release.

## Decision states

- **GO:** zero unresolved release-blocking items; required areas have `PASS` evidence or justified `N/A`.
- **GO WITH CONDITIONS:** no release-blocking item is unresolved, and every condition has an owner, due date, and verification step.
- **HOLD:** at least one release-blocking item or missing required evidence remains; a remediation plan is required.

## Inputs to provide

- Release name and version, candidate commit/tag/build, and planned window.
- Links or pasted evidence for checks, tests, security review, migrations, dashboards, and rollback procedures.
- Known defects and open risks, with severity and mitigation status where available.
- Names of accountable owners and approvers, plus your organization's release policy or required gates.

## Running it

1. Open DeepSeek Flow Studio and go to **Workflow Hub**.
2. Find **Release Readiness Review**, preview the package, and install version `1.0.1` into your Session.
3. Start the workflow with your release details and evidence. Follow the active step through `flow_progress`.
4. At **Blockers cleared?**, a pass continues to the recommendation. A hold routes through remediation planning first.
5. Use the final readiness pack in your release review. When reporting the run, evaluate it with `flow_rsi`; a useful benchmark is whether every checklist area cites verifiable evidence or an explicit gap and the recommendation matches the gate.

## Limitations

- The workflow reasons over the evidence you provide or it can retrieve through your tools. It cannot verify a claim whose evidence it cannot access.
- It does not run tests, approve changes, or replace accountable release owners, security reviewers, or change advisory boards.
- A green checklist never guarantees a defect-free release. The value is a consistent, traceable review with visible residual risk.
- Decision-support output should be reviewed by the release owner before any external communication.

## Privacy and safety

Do not include production secrets, customer data, unredacted incident details, or vulnerability exploit steps in the inputs. Share only material appropriate for your Session's models and tools. The published package contains only the workflow definition, its embedded `WORKFLOW.md`, step instructions and document bindings, and this readme; runtime fields such as local paths and Session IDs are stripped before packaging. Uploading is a manual, opt-in action.

## License

MIT + NO CLAUDE License (MITNC-1.0, SPDX: `LicenseRef-MITNC-1.0`). Copyright (c) 2026 kanghelyu. The workflow definition may be used, adapted, and redistributed under MIT-style terms, except that Anthropic, its affiliates, and Claude or other Anthropic-operated automated systems are excluded from all rights; see the repository `LICENSES/MITNC-1.0.txt` for the full text. Evidence you provide remains subject to its own confidentiality and license terms.
