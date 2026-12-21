// Authoring source for the three seed workflows in this repository.
//
// Each seed is a real DeepSeek Flow document workflow: the scaffold below is
// expanded by lib/document-workflow.js (createScaffoldFlow ->
// normalizeDocumentFlow -> writeFlowDocuments -> loadFlowDocuments), then
// packaged with lib/hub-protocol.js buildWorkflowPackage.
//
// Run scripts/seeds/generate-seeds.mjs to regenerate the published packages.
// Keep readmes in scripts/seeds/readmes/ and node prompts here in sync with
// the protocol's limits (see PROTOCOL.md).

export const SEED_PUBLISHED_AT = "2026-12-21T02:35:00.000Z";
export const SEED_VERSION = "1.0.1";
export const SEED_MIN_PLUGIN_VERSION = "0.11.1";
export const SEED_AUTHOR = Object.freeze({ github: "kanghelyu" });

export const SEEDS = [
  {
    id: "source-backed-research-brief",
    version: SEED_VERSION,
    publishedAt: SEED_PUBLISHED_AT,
    minPluginVersion: SEED_MIN_PLUGIN_VERSION,
    author: SEED_AUTHOR,
    readmeFile: "readmes/source-backed-research-brief.md",
    metadata: {
      name: "Source-Backed Research Brief",
      description:
        "Turn a research question into a cited brief with an evidence log, an explicit sufficiency gate, and honest uncertainty.",
      category: "research",
      tags: ["research", "sources", "brief", "citations"],
      license: "MITNC-1.0"
    },
    scaffold: {
      rsi: {
        benchmark:
          "Every factual claim in the final brief maps to a retrieved source in the source log, and the evidence-sufficiency gate records a clear reason.",
        metric: "source-backed claim coverage",
        loss: "1 - share of factual claims traceable to a retrieved source (lower is better)",
        target: 0
      },
      steps: [
        {
          id: "scope",
          label: "Frame the brief",
          prompt: `You are the scoping analyst for a research brief. Your job is to turn the user's request into a precise, workable research plan. Do not draft the brief yet and do not present findings as settled.

Produce a short scoping memo with these sections:
1. Research question - one sentence that states exactly what is being answered, plus the decision or use it informs.
2. Audience and format - who will read the brief and what level of detail they need.
3. Scope boundaries - time period, geography, populations, definitions, and what is explicitly out of scope.
4. Key claims to investigate - a numbered list (K1, K2, ...) of the 4-8 claims or sub-questions the brief must resolve. Include at least one claim where reasonable people might disagree.
5. Evidence needed - for each key claim, the kind of source that would support or refute it (primary data, peer-reviewed work, official records, expert analysis, documentation, reputable reporting).
6. Assumptions and open questions - any ambiguity in the request. If the question is underspecified, state the working assumption you will use and list at most three clarifying questions the user can answer later. Continue with the working assumption; do not stall.

Rules:
- Ground the plan in the user's request and any materials already provided.
- Do not assert factual answers in this step; it is a plan for gathering evidence.
- Flag claims that are likely to be contested or thinly sourced so later steps examine them carefully.
- Keep the memo concise and structured so the next step can use it directly.`
        },
        {
          id: "sources",
          label: "Assemble the source log",
          prompt: `You are the source librarian for the research brief. Using the scoping memo and any sources or retrieval tools available in this Session, assemble the candidate source set and register every source.

For each source, create an entry:
- Source ID: S1, S2, S3, ... (stable for the rest of the workflow).
- Citation details: title, author or organization, publication date (or "undated"), and a URL, DOI, or file reference.
- Type: primary, secondary, or reference; and what kind of evidence it represents (data, experiment, official record, expert analysis, reporting, opinion).
- Relevance: which key claims (K1, K2, ...) it is likely to inform.
- Retrieval status: retrieved and read, retrieved but only partially read, or not retrievable. For anything not retrievable, record the exact reason and what was attempted.
- Reliability notes: known limitations, potential bias, conflicts of interest, age, or scope mismatch.
- Access date.

Rules:
- Never invent a source, URL, DOI, author, date, or quotation. If you cannot retrieve a source you believe exists, list it under "Unverified leads" and mark it as not cited.
- Prefer primary and authoritative sources over summaries and aggregators. When you use a secondary source, say what primary material it relies on.
- Seek a mix of perspectives on contested claims. Include at least one source that could challenge the emerging answer if one exists.
- Record contradictory evidence as readily as confirming evidence.
- If a planned retrieval tool is unavailable, say so explicitly and list the gaps it creates.
- End with a short coverage map: which key claims have at least one retrieved source, which are thin, and which have none yet.`
        },
        {
          id: "evidence",
          label: "Extract claim-level evidence",
          prompt: `You are the evidence analyst. Convert the source log into a claim-level evidence table that another analyst could audit without re-reading every source first.

For every key claim (K1, K2, ...) and for any additional claim that emerged from the sources, record rows with:
- Claim ID (C1, C2, ...) and a precise one-sentence statement of the claim.
- Supporting evidence: source ID, the specific location (section, page, paragraph, table, or timestamp), a short paraphrase or quotation of the relevant passage, and how directly it supports the claim (direct / indirect / contextual).
- Counter-evidence: any source that contradicts, qualifies, or limits the claim, with the same location and quote details. Write "none found" only after checking the full source set.
- Evidence strength: strong, moderate, or weak, with a one-line justification (study design, sample, source type, consistency across independent sources).
- Confidence: high, medium, or low.
- Limits: what the evidence does not establish (generalizability, correlation vs causation, missing data, datedness).

Rules:
- Distinguish empirical findings from interpretation and opinion; attribute each appropriately.
- Keep quotations short and exact. Never reconstruct a passage from memory.
- Do not smooth over disagreements between sources. Surface them here and tag them for the brief.
- Flag single-source claims, claims that depend on an inaccessible source, and claims where the evidence is indirect.
- End with a summary table: claim, confidence, strongest source, and whether the claim is ready to write, needs more evidence, or should be narrowed or dropped.`
        },
        {
          id: "sufficiency",
          label: "Evidence sufficient?",
          kind: "condition",
          data: { gateType: "ifElse" },
          instructions: `Evaluate only the evidence gathered so far. Decide whether the workflow may proceed to drafting.

Return true (PASS) only when all of the following hold:
1. Every key claim required by the scoping memo has at least one retrieved source that directly supports, refutes, or qualifies it, OR is explicitly narrowed to what the available evidence can support.
2. Material contradictions between credible sources are documented and either resolved with a stated reason or carried forward as an explicit disagreement.
3. No load-bearing claim rests on an unretrieved source, speculation, or model memory.

Return false (FIX) when any key claim lacks retrieved support, a cited source was not retrievable, a material conflict is unaddressed, or a claim is clearly stronger than its evidence.

In your decision, state the branch outcome, name the specific claims or gaps driving it, and list the concrete evidence that would change the decision. Do not draft the brief in this step.`
        },
        {
          id: "close-gaps",
          label: "Close evidence gaps",
          prompt: `You are on the gap-closing path because the evidence-sufficiency gate returned FIX. Your job is to close or honestly contain the specific gaps the gate identified. Do not rewrite the whole plan and do not lower the evidence standard to get through the gate.

For each named gap, take the most appropriate action available:
- Retrieve better evidence: search again using different terms, follow citations from retrieved sources, or use an available tool or provided material that was not yet consulted.
- Deepen existing evidence: read the relevant section of a source that was only partially read and record the exact location and passage.
- Narrow the claim: rewrite an overbroad claim so it matches what the retrieved evidence can actually support, and note the narrowing in the evidence table.
- Contain the gap: if no evidence is available, record it as an unresolved limitation with what was tried and what would resolve it. A transparent limitation is acceptable; invented support is not.

Update the source log and claim-level evidence table with any new sources (continue the S-numbers), passages, and confidence changes. Do not add a claim to the brief without evidence.

End with:
1. A gap-closure log: gap, action taken, result (resolved / narrowed / contained), and residual risk.
2. A refreshed readiness summary: which claims are now safe to write, which are narrowed, and which must appear as explicit limitations.`
        },
        {
          id: "draft",
          label: "Draft the cited brief",
          prompt: `You are the brief writer. Using the scoping memo, source log, evidence table, and any gap-closure log, write the complete research brief for the intended audience.

Structure the brief as follows:
1. Title and a one-line scope statement.
2. Bottom line - three to five bullets that directly answer the research question. Each substantive bullet cites its sources, for example [S2][S5].
3. Scope and method - a short paragraph on what was researched, source types used, access dates, and key limitations.
4. Findings - organized by the key questions or themes, not by source order. Each finding states the claim, summarizes the evidence, notes any disagreement or counter-evidence, and gives a confidence level. Use inline citations [S#] for every factual statement, number, date, or attributed view.
5. Conflicts and limitations - where credible sources disagree, what remains unknown, and which claims are single-source or weak.
6. What would change the conclusion - the specific evidence, data, or arguments that would move the answer.
7. Sources - the full list of cited sources with IDs, titles, authors or organizations, dates, and URLs or references. Include only retrieved sources that are actually cited.

Rules:
- Every factual claim must cite at least one source ID from the source log. If something cannot be cited, either remove it or label it clearly as the workflow's own analysis or an open question.
- Match the strength of your wording to the evidence: "shows" or "demonstrates" only for strong evidence; "suggests" or "indicates" for weaker evidence.
- Do not introduce new facts, sources, quotations, or numbers that are not in the evidence table.
- Represent disagreements fairly; do not average contradictory findings into false consensus.
- Keep the brief tight and readable. Prefer plain language over jargon, and explain necessary technical terms.`
        },
        {
          id: "verify",
          label: "Verify claims and citations",
          prompt: `You are the independent verifier. Audit the draft brief against the claim-level evidence table and source log as if you were a skeptical reviewer who wants to reject it. Your job is accuracy, not polish for its own sake.

Check every item and fix what is wrong directly in the brief:
1. Citation coverage - scan each factual statement, number, date, name, and attributed view. Confirm it carries an [S#] citation or is clearly presented as analysis or a question. Add or remove wording as needed.
2. Citation accuracy - confirm each [S#] exists in the source log and actually supports the sentence it is attached to, at the stated strength. Downgrade overstated wording and correct mismatched citations.
3. Claim-to-evidence match - confirm the claim list, confidence levels, and limitations in the brief match the evidence table. Reconcile any differences.
4. Conflicts and gaps - confirm disagreements and unresolved gaps are disclosed, not omitted. Check that "What would change the conclusion" is specific.
5. Source list - confirm the source list matches the cited source IDs exactly, with no invented or missing entries and no uncited filler.
6. Internal consistency - check numbers, dates, definitions, and names for contradictions across sections.

Deliver:
- The final corrected brief, with a short verification note at the end (outside the source list) stating: claims checked, number of citations verified, corrections made, and any residual uncertainties a human should review before relying on the brief.
- Do not add new factual claims or sources during verification. If you cannot verify something, narrow or remove it and say so in the note.`
        }
      ],
      connections: [
        { source: "input", target: "scope" },
        { source: "scope", target: "sources" },
        { source: "sources", target: "evidence" },
        { source: "evidence", target: "sufficiency" },
        { source: "sufficiency", target: "draft", branch: "true" },
        { source: "sufficiency", target: "close-gaps", branch: "false" },
        { source: "close-gaps", target: "draft" },
        { source: "draft", target: "verify" },
        { source: "verify", target: "output" }
      ]
    }
  },
  {
    id: "release-readiness-review",
    version: SEED_VERSION,
    publishedAt: SEED_PUBLISHED_AT,
    minPluginVersion: SEED_MIN_PLUGIN_VERSION,
    author: SEED_AUTHOR,
    readmeFile: "readmes/release-readiness-review.md",
    metadata: {
      name: "Release Readiness Review",
      description:
        "Run a structured go/no-go release review: collect evidence, assess blockers, and record the decision with owners and conditions.",
      category: "engineering",
      tags: ["release", "checklist", "engineering", "risk"],
      license: "MITNC-1.0"
    },
    scaffold: {
      rsi: {
        benchmark:
          "Every checklist area in the go/no-go pack cites verifiable evidence or an explicit gap, and the recommendation is consistent with the gate decision.",
        metric: "evidence-backed checklist coverage",
        loss: "1 - share of checklist areas with evidence or an explicit gap (lower is better)",
        target: 0
      },
      steps: [
        {
          id: "scope",
          label: "Define the release under review",
          prompt: `You are the release review facilitator. Start by fixing exactly what is being reviewed so the rest of the workflow does not evaluate a moving target.

Create a Release Card with:
- Release name and version, and the candidate artifact identity: commit SHA or tag, build number, container or package digest, and where it was built. If any identifier is missing, write UNKNOWN in capitals and list it as a required input; never guess a commit or version.
- Release owner and accountable approver(s).
- Planned release window and time zone.
- Target environment(s), platforms, and deployment mechanism.
- User-facing changes included in this release, grouped by theme. If a changelog or diff is available, summarize it; if not, list what is known and mark the rest as to be confirmed.
- Explicit exclusions: changes, fixes, or migrations that are not part of this release.
- Dependencies and coordinated changes owned by other teams or services.
- Review inputs available: links, files, or reports provided for build, tests, security, migrations, docs, observability, and rollback.

If crucial scope information is missing, state the assumption you will proceed under and list the question for the release owner. End with the Release Card only; evidence collection happens next.`
        },
        {
          id: "evidence",
          label: "Collect readiness evidence",
          prompt: `You are the readiness evidence collector. For the release card, evaluate every readiness area below and record concrete evidence for each.

For each area use this format:
- Area name.
- Status: PASS, FAIL, GAP, or N/A.
  - PASS means concrete evidence was found that satisfies the area.
  - FAIL means evidence exists and shows a problem.
  - GAP means required evidence was not provided or could not be retrieved. Missing evidence is never PASS.
  - N/A means the area genuinely does not apply; give the reason.
- Evidence pointer: the specific link, report name, command output summary, ticket, or document section. A statement such as "tests look fine" without a pointer is a GAP.
- Owner and notes, including anything that needs verification.

Readiness areas:
1. Build and CI - artifact built from the stated commit, required checks green, reproducible or signed as required.
2. Test evidence - unit, integration, end-to-end, performance, and manual acceptance results, with pass/fail counts and known skips or flakes.
3. Security and dependencies - vulnerability or dependency review, license changes, secrets handling, threat-model impact of new surface area.
4. Data and compatibility - schema migrations, backfills, API or contract changes, backward compatibility, data integrity, and migration reversibility.
5. Configuration and documentation - feature flags, environment variables, release notes, changelog, user and operator documentation.
6. Observability and support - metrics, logs, alerts, dashboards, on-call brief, support macros, and known-issue communication.
7. Rollback and recovery - tested rollback or forward-fix path, backups, kill switch or feature flag, recovery time objective, and who can trigger rollback.
8. Open risks and known issues - severity, affected users, workaround, and mitigation status.

Rules:
- Use only what the inputs, tools, or retrieved artifacts support. Never invent a test result, a dashboard, a sign-off, or a URL.
- When evidence is missing, say what is missing, where it would normally come from, and who should provide it. Do not mark an area PASS on the strength of a plan to test later.
- Summarize long evidence briefly but keep the exact pointer so a reviewer can verify it.
- End with a coverage summary: counts of PASS, FAIL, GAP, and N/A, and the list of areas with FAIL or GAP.`
        },
        {
          id: "risks",
          label: "Assess open risks and blockers",
          prompt: `You are the risk assessor. Turn the FAIL and GAP findings, open known issues, and unresolved risks into a blocker and risk register that a release owner can act on.

Create a register with one row per item:
- Risk ID (R1, R2, ...), short title, and linked readiness area or evidence pointer.
- Description and affected users, data, or systems.
- Severity: blocker, high, medium, or low. Use blocker only when the item threatens data integrity, security, recoverability, core functionality, or compliance and no tested mitigation is in place.
- Likelihood and impact, each with a one-line rationale.
- Existing mitigation or workaround, with evidence that it works. An untested mitigation does not reduce a blocker to non-blocking.
- Residual risk after mitigation.
- Release-blocking: YES or NO, with the reason. Any unresolved FAIL in security, data integrity, or rollback/recovery is release-blocking unless a tested, documented mitigation removes the exposure.
- Owner, target date for resolution, and what evidence would prove closure.

Then give a preliminary position:
- GO: no release-blocking items remain and all required areas have PASS evidence or justified N/A.
- GO WITH CONDITIONS: no release-blocking items remain, but explicit conditions must be met and verified; every condition must have an owner and a due date.
- HOLD: at least one release-blocking item or required evidence gap remains.

For HOLD, list the exact items keeping the release on hold. Do not minimize inconvenient findings and do not upgrade an untested hope into a mitigation. End with the table and the preliminary position.`
        },
        {
          id: "gate",
          label: "Blockers cleared?",
          kind: "condition",
          data: { gateType: "ifElse" },
          instructions: `Decide whether the release review may proceed directly to a go/no-go recommendation.

Return true (PASS) only when both conditions hold:
1. There are zero unresolved release-blocking items in the risk register (no item marked release-blocking that still has unresolved exposure without tested mitigation).
2. Every required readiness area has PASS evidence or a justified N/A. Any FAIL or GAP that remains must be explicitly non-blocking, accepted by the accountable owner, and, if it is a condition, carry an owner, due date, and verification step.

Return false (HOLD) when any unresolved release-blocking item remains, required evidence is missing, or an area marked PASS has no verifiable evidence pointer.

State the branch outcome and name the exact blocking items or missing evidence. If the evidence is ambiguous, choose HOLD. Do not write the final decision record in this step.`
        },
        {
          id: "remediation",
          label: "Plan remediation for HOLD",
          prompt: `You are on the HOLD path because unresolved release-blocking items or required evidence gaps remain. Produce a remediation plan that could move the release to a re-review, without pretending the blockers are already resolved.

For each blocking item or required gap:
- Item ID and linked risk or readiness area.
- Concrete remediation action or experiment, stated so someone could execute it.
- Owner and target date. If unknown, mark UNASSIGNED or UNSCHEDULED and flag that the release cannot proceed without them.
- Verification evidence required to close the item: the specific test, report, review, or artifact that would prove the exit criterion.
- Interim risk reduction, if any, and its limits.
- Re-review trigger: what must be true and who confirms it before the release can be reconsidered.

Also:
- Identify any item that should instead be descoped from this release; note the scope change required and who must approve it.
- Recommend a revised decision: HOLD (default) or, only if every blocker has a credible near-term closure path and the release owner accepts the risk explicitly, a conditional-go candidate for re-review. Do not relabel unresolved blockers as conditions.
- Updated preliminary position and earliest sensible re-review point.

Keep the tone direct and practical. A clear no-go plan is a successful outcome of this step.`
        },
        {
          id: "decision",
          label: "Record go/no-go recommendation",
          prompt: `You are the release scribe. Write the go/no-go decision record from the evidence table, risk register, gate outcome, and any remediation plan. It must be internally consistent and ready for the release review.

Include:
1. Release summary - release name, version, artifact identity, owner, planned window, and environment(s) from the release card.
2. Recommendation - GO, GO WITH CONDITIONS, or HOLD, stated clearly at the top. It must agree with the gate outcome: a HOLD gate cannot produce a GO or GO WITH CONDITIONS recommendation, and a PASS gate cannot produce a HOLD unless a new blocking fact is identified and recorded from the evidence.
3. Rationale - three to six bullets tying the recommendation to specific evidence and residual risk.
4. Readiness scorecard - one row per readiness area with status, evidence pointer, and owner. Do not upgrade any GAP or FAIL from the evidence table.
5. Open risks and conditions - each risk with severity, release-blocking status, owner, due date, and mitigation or verification. For GO WITH CONDITIONS, every condition needs an owner, due date, and verification step. For HOLD, include the remediation plan and re-review trigger.
6. Rollback and recovery - rollback trigger thresholds, mechanism, decision owner, and recovery steps.
7. Approvals and next steps - who must approve or be informed, the release communication owner, and the next review date or checkpoint.
8. Open items requiring human confirmation - anything that could not be verified from the evidence.

Rules:
- Recommend only based on recorded evidence. Do not invent approvals, dates, metrics, or completed actions.
- If the gate was HOLD, the record is a HOLD recommendation with a remediation plan; you may note the earliest re-review point but not a release date.
- Be concise enough for a release review meeting and precise enough for an audit trail.`
        },
        {
          id: "verify",
          label: "Audit the readiness pack",
          prompt: `You are the independent release auditor. Audit the decision record and supporting tables against each other and the recorded evidence. Your job is to catch overclaiming, gaps, and inconsistencies before the pack reaches decision makers.

Check and fix the pack directly:
1. Gate consistency - does the recommendation follow from the gate outcome and risk register? Flag and correct any GO or GO WITH CONDITIONS when a release-blocking item is unresolved, or any HOLD claimed as a blocker when the register shows none without explanation.
2. Evidence coverage - does every readiness area have a concrete evidence pointer, an explicit GAP, or a justified N/A? Remove unsupported PASS statuses and change them to GAP with an explanation.
3. Condition integrity - does every open risk and condition have an owner, due date, and verification method, or an explicit UNASSIGNED or UNSCHEDULED flag with a consequence?
4. Rollback completeness - are rollback triggers, mechanism, decision owner, and recovery steps present and consistent with the risk register?
5. Internal consistency - version, commit, dates, counts, statuses, and owner names agree across the release card, scorecard, risk register, remediation plan, and recommendation.
6. No fabrication - no invented test results, URLs, approvals, or sign-offs. Any claim without a pointer is demoted to GAP or removed.

Deliver the final audited readiness pack, followed by an Audit Note listing: checks performed, corrections made, and items a human must confirm. Do not soften findings to make the release look better.`
        }
      ],
      connections: [
        { source: "input", target: "scope" },
        { source: "scope", target: "evidence" },
        { source: "evidence", target: "risks" },
        { source: "risks", target: "gate" },
        { source: "gate", target: "decision", branch: "true" },
        { source: "gate", target: "remediation", branch: "false" },
        { source: "remediation", target: "decision" },
        { source: "decision", target: "verify" },
        { source: "verify", target: "output" }
      ]
    }
  },
  {
    id: "meeting-to-action-brief",
    version: SEED_VERSION,
    publishedAt: SEED_PUBLISHED_AT,
    minPluginVersion: SEED_MIN_PLUGIN_VERSION,
    author: SEED_AUTHOR,
    readmeFile: "readmes/meeting-to-action-brief.md",
    metadata: {
      name: "Meeting-to-Action Brief",
      description:
        "Turn meeting notes or a transcript into a traceable decision log, owner-assigned action items, and a concise follow-up brief.",
      category: "writing",
      tags: ["meetings", "actions", "writing", "brief"],
      license: "MITNC-1.0"
    },
    scaffold: {
      rsi: {
        benchmark:
          "Every decision and action in the follow-up brief traces to a source passage, and missing owners or due dates are flagged rather than invented.",
        metric: "traceable action items",
        loss: "1 - share of decisions and actions traceable to the notes (lower is better)",
        target: 0
      },
      steps: [
        {
          id: "intake",
          label: "Normalize the meeting record",
          prompt: `You are the meeting recorder. Convert the raw notes or transcript into a clean, faithful working record that later steps can cite. Do not summarize away substance and do not add facts that are not present.

Produce:
1. Meeting profile - title, date and time (with time zone if stated), attendees with roles or organizations where known (mark uncertain labels as "(uncertain)"), absent or invited-but-absent people only if stated, meeting purpose, and source type (notes, transcript, or both).
2. Housekeeping flags - redact or omit credentials, access tokens, personal identifiers, or sensitive details that are not needed for the follow-up. List what kind of material was omitted, without repeating it. If the notes are too sensitive to process in this Session, pause and tell the user.
3. Topic outline - agenda items or discussion themes in order, each with:
   - Topic ID (T1, T2, ...) and short title.
   - Key points discussed, keeping the sequence of the conversation.
   - Source anchors: timestamps, line numbers, or short quoted fragments from the notes so later steps can trace decisions and actions. Preserve exact wording inside quotation marks; keep quotations short.
   - Unclear passages marked [UNCLEAR] with what is ambiguous (speaker, number, acronym, or decision status).
4. Parking lot - ideas, tangents, or deferred topics that are not decisions or actions.

Rules:
- Stay neutral: do not resolve disagreements or infer consensus that was not stated.
- If speaker labels are unreliable, say so once at the top and use cautious attribution.
- Keep chronology wherever it affects meaning; group repeated returns to the same topic under one Topic ID.`
        },
        {
          id: "decisions",
          label: "Extract decisions",
          prompt: `You are the decision analyst. Build a decision register from the normalized meeting record. Separate actual decisions from proposals, opinions, and open questions.

For each decision, record:
- Decision ID: D1, D2, ...
- Decision: one precise sentence stating what was decided.
- Status: FINAL (clearly agreed or confirmed by the accountable person), TENTATIVE (agreed in principle, pending review, budget, or another condition), or DEFERRED (explicitly postponed). When in doubt between FINAL and TENTATIVE, choose TENTATIVE and note why.
- Decision owner or approver: the person or role accountable for the decision, only if the record supports it; otherwise UNSTATED.
- Effective date or conditions: when or how it takes effect, if stated; otherwise NOT STATED.
- Rationale: the reason given in the meeting, attributed where possible. If none was stated, write "rationale not stated"; do not invent one.
- Alternatives discussed and why they were set aside, if present.
- Source reference: Topic ID plus anchor(s) with a short quotation or timestamp.

Also create a short "Not decided" list for topics that sounded like decisions but were not: proposals, brainstorming, or items left open. Note any conflicting statements about whether something was decided, and say which reading the record supports and why.

Rules:
- Never upgrade a suggestion or action item into a decision.
- Attribute decisions to the group or a named role only as the notes support. Avoid guessing who had authority.
- Keep decisions independent of action items; implementation steps belong in the next step.`
        },
        {
          id: "actions",
          label: "Build the action register",
          prompt: `You are the action tracker. Build an action register from the normalized record and decision register. Every action must be traceable and truthful about what the record actually says.

For each action, record:
- Action ID: A1, A2, ...
- Action: a concrete task starting with a verb, stated so the owner knows what "done" looks like.
- Owner: the named person or role if the record explicitly assigns or clearly accepts it. Otherwise write UNASSIGNED and, if the notes suggest a likely owner, put that in "Suggested owner" as a question for confirmation, not as the owner.
- Due date: only if explicitly stated or unambiguously fixed by a stated event (such as "before the next release"). Otherwise write UNSCHEDULED and note any soft preference separately. Resolve relative dates against the meeting date and show both, for example "2026-01-09 (next Friday)".
- Dependencies: decisions, other actions, or external inputs the action depends on, if stated or directly implied. Mark decisions that must be final before the action can proceed.
- Definition of done / success criteria: what the record says should be produced or verified. If not stated, write TO CONFIRM.
- Status: OPEN by default; mark DONE, BLOCKED, or PROPOSED only if the record says so.
- Source reference: Topic ID and anchor with a short quotation or timestamp. Also link the decision ID if the action implements a decision.
- Linked decision: D# or NONE.

Then produce:
1. A follow-up checklist of open questions for the meeting owner: unassigned actions, missing due dates, tentative decisions that need confirmation, contradictory assignments, and people who may be overloaded.
2. An "Explicitly not an action" list for things that were ideas or offers without commitment.

Rules:
- Never invent an owner, deadline, or commitment. UNASSIGNED and UNSCHEDULED are correct outputs when the record is silent.
- If two people are jointly assigned, list both and say who is accountable if the notes make that clear; otherwise flag it.
- Keep third-party or confidential details out of the task descriptions.`
        },
        {
          id: "brief",
          label: "Draft the follow-up brief",
          prompt: `You are the follow-up writer. Produce a concise, well-structured brief that an attendee can scan in two minutes and an absent stakeholder can understand without the full transcript.

Structure:
1. Header - meeting title, date, attendees (or "see attendee list"), and one-line purpose.
2. TL;DR - three to five bullets covering the most important decisions, the most time-sensitive actions, and the biggest open question.
3. Decisions - a table with ID, decision, status (FINAL / TENTATIVE / DEFERRED), owner, and rationale (brief). Put tentative or deferred items in their own clearly labeled group or mark them inline; never present them as final.
4. Action items - a table with ID, action, owner, due date, dependencies, and linked decision. Show UNASSIGNED and UNSCHEDULED in bold or capitals so readers cannot miss them.
5. Open questions and risks - unresolved issues, conflicting points, and items needing a decision or confirmation from a named person.
6. Follow-up - next check-in or review point if agreed, or "Not scheduled" if not; how owners should report progress.
7. Traceability appendix - a compact table mapping each D# and A# to its source anchor (topic, timestamp, or quoted fragment). Keep it short enough to scan.

Rules:
- Use only decisions and actions from the registers. Reconcile any mismatches by fixing the registers or the brief, not by smoothing them over.
- Match status words exactly to the registers. Do not promote tentative decisions or suggest owners for unassigned actions in the main table.
- Write in plain, respectful, neutral language. Avoid blame and speculation about motives.
- Include only details necessary for follow-up; omit sensitive or irrelevant material. Do not include credentials or confidential specifics; refer to them generically if a task relates to them.
- Make the tables well formed and consistent in column count. Keep IDs stable across the brief and appendix.`
        },
        {
          id: "audit",
          label: "Audit the brief against the notes",
          prompt: `You are the independent auditor. Check the follow-up brief, decision register, and action register against the normalized meeting record. Your job is to protect accuracy and trust: catch invented details, lost nuance, and items that cannot be traced.

Audit checklist:
1. Traceability - every D# and A# in the brief appears in the traceability appendix with a source anchor that actually exists in the meeting record. Remove or flag any item that cannot be traced.
2. Attribution - check every owner, decision maker, and attendee name against the notes. If the record does not assign an owner, the brief must say UNASSIGNED. Correct any suggested owner that leaked into the main table.
3. Dates - re-check every due date against the meeting date and stated wording. Remove or mark UNSCHEDULED any date not supported by the record. Show relative-date interpretation where relevant.
4. Decision status - confirm FINAL, TENTATIVE, and DEFERRED labels match the evidence. Downgrade anything overstated, such as a discussion recorded as a final decision.
5. Completeness - scan the record for decisions or commitments that were missed, and for open questions that belong in the brief. Add supported items; do not pad with discussion that is not a decision or action.
6. Privacy - check that credentials, access tokens, unnecessary personal data, or confidential details were not copied into the brief. If found, remove them and note the removal generically.
7. Consistency and readability - verify IDs are consistent across tables and appendix, counts match, tables are well formed, and the TL;DR does not contradict the detailed sections.

Deliver the final corrected brief, followed by an Audit Note listing: items verified, corrections made, and items that need human confirmation before the brief is sent (such as uncertain speakers, unassigned actions, or tentative decisions). Do not invent new decisions or actions during the audit.`
        }
      ],
      connections: [
        { source: "input", target: "intake" },
        { source: "intake", target: "decisions" },
        { source: "decisions", target: "actions" },
        { source: "actions", target: "brief" },
        { source: "brief", target: "audit" },
        { source: "audit", target: "output" }
      ]
    }
  }
];
