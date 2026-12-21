# Meeting-to-Action Brief

Turn raw meeting notes or a transcript into a follow-up brief people can act on.

This workflow separates what was decided from what was merely discussed. It normalizes the meeting record, extracts a decision register, builds an action register with truthful owners and dates, drafts a concise follow-up brief, and audits every item back to the source. Missing owners, missing deadlines, and tentative agreements are flagged instead of invented.

- **Workflow ID:** `meeting-to-action-brief`
- **Category:** `writing`
- **License:** MITNC-1.0
- **Minimum DeepSeek Flow version:** `0.11.1`
- **Skill:** `DSF-Meeting-to-Action Brief`

## When to use it

- You have notes, a chat log, or a transcript from a project meeting, review, workshop, or decision session.
- You need a follow-up that distinguishes decisions from discussion and assigns clear next steps.
- You want unassigned actions and missing deadlines made visible so the group can close them.
- You need traceability for decisions and actions without re-reading the full transcript.

It is not a minute-taking service for legal or formal governance proceedings, and it should not be used to record sensitive discussions in tools that are not approved for that information.

## What you get

1. **A normalized meeting profile:** title, date, attendees, purpose, agenda topics, and a cleaned topic outline with unclear passages marked `[UNCLEAR]`.
2. **A decision register:** each decision with status (`FINAL`, `TENTATIVE`, or `DEFERRED`), rationale, decision owner, effective date or conditions, and a source reference.
3. **An action register:** each action with owner (`UNASSIGNED` when not stated), due date (`UNSCHEDULED` when not stated), dependencies, definition of done, status, and a source reference.
4. **A follow-up brief:** TL;DR, decisions, action items, open questions and risks, next check-in, and a traceability appendix.
5. **An audit note:** items verified against the notes, corrections made, and items a human must confirm.

## Workflow at a glance

| Step | Type | Purpose |
| --- | --- | --- |
| Normalize the meeting record | Agent | Capture meeting metadata and a faithful topic outline; mark unclear passages. |
| Extract decisions | Agent | Build the decision register and separate decisions from proposals and discussion. |
| Build the action register | Agent | Extract actions with owners, dates, dependencies, and definitions of done without inventing missing details. |
| Draft the follow-up brief | Agent | Write a concise brief for attendees and absent stakeholders. |
| Audit the brief against the notes | Agent | Verify traceability, attribution, and privacy; correct the brief and deliver it with an audit note. |

All five steps are agent steps and run in sequence from input to output.

## Truthfulness rules

- **Traceable or it does not ship.** Every decision and action carries a source reference such as a timestamp, agenda item, or quoted note fragment.
- **No invented owners or dates.** If the notes do not assign an owner, the register says `UNASSIGNED`. If no deadline is stated, it says `UNSCHEDULED`.
- **Tentative stays tentative.** A proposal, idea, or "we should probably" is not recorded as a final decision.
- **Rationale is quoted or marked absent.** If the notes do not explain why a decision was made, the register says "rationale not stated".
- **Unclear stays unclear.** Garbled transcript passages are marked `[UNCLEAR]` rather than silently reconstructed.
- **Sensitive details are left out.** Credentials, secrets, and unnecessary personal data are not repeated in the brief. The audit step checks for accidental inclusion.

## Inputs to provide

- The meeting notes or transcript, plus the meeting title, date, and attendee list if not already included.
- The intended audience and any desired level of detail.
- Any known corrections to speaker labels or names.
- If the source is long, confirm whether to process the full record or named agenda items.

## Running it

1. Open DeepSeek Flow Studio and go to **Workflow Hub**.
2. Find **Meeting-to-Action Brief**, preview the package, and install version `1.0.1` into your Session.
3. Start the workflow with the meeting record and context. Follow each active step through `flow_progress`.
4. Review the final brief, especially `UNASSIGNED` owners, `UNSCHEDULED` dates, and items marked for human confirmation.
5. After delivery, report the run outcome and evaluate it with `flow_rsi`. A useful benchmark is whether every decision and action traces to a source passage and missing owners or dates are flagged rather than invented.

## Limitations

- Speaker attribution from transcripts can be wrong. Confirm identities before sending the brief to a wider audience.
- The workflow cannot know commitments made outside the provided record. Items not in the notes are out of scope.
- It does not send invitations, update task trackers, or schedule follow-ups; it produces the reviewed brief and registers for you to share.
- Follow your organization's rules for recording meetings and sharing notes.

## Privacy and safety

Meeting records can contain personal, confidential, or regulated information. Only provide records you are authorized to process in your Session, and remove credentials, access tokens, and unnecessary personal data before running the workflow. The published package contains only the workflow definition, its embedded `WORKFLOW.md`, step instructions and document bindings, and this readme; runtime fields such as local paths and Session IDs are stripped before packaging. Uploading is manual and opt-in.

## License

MIT + NO CLAUDE License (MITNC-1.0, SPDX: `LicenseRef-MITNC-1.0`). Copyright (c) 2026 kanghelyu. You may use, adapt, and redistribute this workflow under MIT-style terms, except that Anthropic, its affiliates, and Claude or other Anthropic-operated automated systems are excluded from all rights; see the repository `LICENSES/MITNC-1.0.txt` for the full text. Meeting content you process remains subject to its own confidentiality and privacy obligations.
