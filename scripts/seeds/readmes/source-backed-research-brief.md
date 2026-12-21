# Source-Backed Research Brief

Turn a research question into a concise, cited brief that shows its work.

This workflow is a structured research pipeline for DeepSeek Flow. It frames the question, builds a source log, extracts claim-level evidence, pauses at an evidence-sufficiency gate, and only then drafts and verifies the brief. When the evidence is not there, the workflow routes through a gap-closing step instead of quietly filling the hole with confident prose.

- **Workflow ID:** `source-backed-research-brief`
- **Category:** `research`
- **License:** MITNC-1.0
- **Minimum DeepSeek Flow version:** `0.11.1`
- **Skill:** `DSF-Source-Backed Research Brief`

## When to use it

- You need an evidence-backed briefing on a defined question, not a stream of links.
- You have a folder of documents, a reading list, or tool access to sources, and need the argument separated from the evidence.
- You want a clear view of where the sources disagree, what remains uncertain, and what would change the conclusion.
- You are preparing for a decision, a literature scan, or a technical evaluation and want an audit trail for every factual claim.

It is a poor fit for open-ended brainstorming, creative writing, or questions with no checkable factual content.

## What you get

1. **A scoped brief plan** stating the question, audience, assumptions, and key claims to investigate.
2. **A source log** with stable IDs (`S1`, `S2`, ...), publication details, access locations, and retrieval status.
3. **A claim-level evidence table** recording what each source supports, contradicts, or qualifies, including the exact location and the limits of the evidence.
4. **An explicit sufficiency decision** (pass or fix) with its reason.
5. **A gap-closing pass** when the evidence is insufficient: better sources, narrower claims, or clearly labeled unresolved limitations.
6. **A cited brief** with a bottom line, findings, conflicts, limitations, and a full source list.
7. **A verification note** from an independent audit step listing the claims checked, corrections made, and uncertainties that remain.

## Workflow at a glance

| Step | Type | Purpose |
| --- | --- | --- |
| Frame the brief | Agent | Define the question, audience, scope, and claims to investigate. |
| Assemble the source log | Agent | Retrieve and register candidate sources; mark inaccessible ones as gaps. |
| Extract claim-level evidence | Agent | Map claims to passages, source IDs, and support strength. |
| Evidence sufficient? | Condition (`ifElse`) | Route to drafting only when key claims are supported and conflicts are addressed. |
| Close evidence gaps | Agent | Address missing or conflicting evidence; narrow claims that cannot be supported. |
| Draft the cited brief | Agent | Write the audience-facing brief using only logged evidence. |
| Verify claims and citations | Agent | Audit every factual claim and citation against the evidence log, then finalize. |

The graph has three paths: the main path runs from **Extract claim-level evidence** to **Evidence sufficient?**, then to **Draft the cited brief**; the gap-closing path runs from **Evidence sufficient?** through **Close evidence gaps** and rejoins at drafting. Both paths end at **Verify claims and citations**.

## The evidence standard

- **No source, no claim.** Every factual statement in the brief must map to a retrieved source in the log. Popular memory, plausible inference, and model priors are not evidence.
- **No invented citations.** URLs, DOIs, authors, dates, page numbers, and quotations must come from material the workflow actually retrieved. An unverified reference is recorded as a gap, not as a citation.
- **Claim strength follows evidence strength.** A single secondary source does not become a settled consensus. Correlational evidence does not become causation.
- **Conflicts are findings.** When strong sources disagree, the brief says so and explains the basis for any judgment.
- **Uncertainty stays visible.** The final section, "What would change the conclusion", names the specific evidence that would move the answer.

## Inputs to provide

- The research question and the decision or purpose it informs.
- Intended audience and desired length or format constraints.
- Any sources, folders, or retrieval tools the workflow should use, including access limits.
- Scope boundaries: time period, geography, populations, definitions, and explicitly excluded topics.
- Whether you want a short executive summary or a fuller technical brief.

## Running it

1. Open DeepSeek Flow Studio and go to **Workflow Hub**.
2. Find **Source-Backed Research Brief**, preview the package, and install version `1.0.1` into your Session.
3. Start the workflow with your question and inputs. Follow the active step through `flow_progress`; the workflow returns the current `STEP.md` for each step.
4. At **Evidence sufficient?**, the gate routes to drafting only on a pass. A fix result triggers **Close evidence gaps** first.
5. After the final verification step, report the run outcome and evaluate it with `flow_rsi`. A useful benchmark is whether every factual claim maps to a retrieved source and the gate records a clear reason.

## Limitations

- The workflow cannot retrieve sources it has no tools or access to. In that case it must record explicit gaps, not fabricate support.
- It supports research synthesis; it is not peer review, legal advice, medical advice, or a substitute for domain expertise.
- Evidence quality is only as good as the sources you can access. The workflow records source type and limitations, but you remain responsible for judging whether a source is fit for your purpose.
- Long research tasks may need more than one run. Treat the brief as a reviewed draft and verify high-stakes claims yourself.

## Privacy and safety

Only supply sources and inputs you are permitted to share with the models and tools in your Session. Do not paste credentials, secrets, or personal data that is not needed for the research question. The published package contains only the workflow definition, its embedded `WORKFLOW.md`, step instructions and document bindings, and this readme; DeepSeek Flow strips Session-local paths, IDs, and other runtime fields before a package is built. Uploading remains a manual, opt-in action.

## License

MIT + NO CLAUDE License (MITNC-1.0, SPDX: `LicenseRef-MITNC-1.0`). Copyright (c) 2026 kanghelyu. The workflow definition may be used, adapted, and redistributed under MIT-style terms, except that Anthropic, its affiliates, and Claude or other Anthropic-operated automated systems are excluded from all rights; see the repository `LICENSES/MITNC-1.0.txt` for the full text. Retrieved sources remain subject to their own licenses and terms.
