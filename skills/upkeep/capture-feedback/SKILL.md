---
name: capture-feedback
description: Conversational QA on-ramp — PM or user reports problems; routes to synthesis input notes or tracker bug filing with HITL. No pre-existing spec required.
---

# Capture Feedback

Conversational intake for bugs, friction, and opportunities (PRD §6.3, maps from AI Hero `/qa`).

## English persistence

The user may chat in any language. Tracker issue bodies and synthesis input notes must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` first:

- `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`
- `{{vocabulary.user_target}}`, `{{vocabulary.spec_document_name}}`
- `issue_tracker.provider`

Never hardcode static terms like "PRD" or "Feature". Use config vocabulary throughout.

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/bootstrap` or `/setup-product` when the gate fails.

**No pre-existing spec is required** — this skill can run during upkeep or ad-hoc QA.

## Process

1. Run `runPreconditionGate()` from `cli/lib/gate.js`.
2. Frame the session with `buildCaptureFeedbackBrief()`.
3. For each problem the user raises:
   - Listen and ask **at most 2-3** clarifying questions (expected vs actual, reproduction, consistency).
   - Explore the codebase in the background for domain language and feature boundaries (PRD §12.2).
   - Build durable user-facing text with `buildFeedbackItemUserFacingBody()` — behaviors, not code.
   - Classify the outcome with `classifyFeedbackRoute()`:
     - **Reproducible defect** → tracker bug (when connected)
     - **Opportunity, UX friction, or open question** → synthesis input
4. Accumulate structured notes with `buildSynthesisInputNotes()` for v2 `/synthesis` (do not run synthesis in v1.1).
5. Before creating tracker issues, present `buildTrackerBugHitlPlan()` and wait for explicit `[Y]`.
6. On approval for Jira or Linear, call `writeTrackerFeedbackBugs({ approved: true, ... })` to create bugs via CLI-injected credentials.
7. Continue until the user is done; recommend `/handoff` (`nextSkill: "/handoff"`).

## Codebase exploration boundary (PRD §12.2)

Use codebase context to learn domain terms and feature limits. **Never** put file paths, line numbers, module names, or function calls in user-facing or tracker-facing text. Use `stripImplementationInternals()` when sanitizing.

Read repo root `CONTEXT.md` (Matt glossary) for engineering terms, but write all Product Hero output under `.product-hero/` in English.

## Routing outcomes

| Signal | Route | Output |
|---|---|---|
| Reproducible bug with clear steps | `tracker-bug` | HITL consent table → create issue on connected tracker |
| Feature idea, UX pain, vague signal | `synthesis-input` | Structured notes for future `/synthesis` |
| md-only tracker (`provider: "none"`) | `synthesis-input` | All items become synthesis notes |

## Implementation helpers

When scripting or automating feedback capture, use the package library (do not duplicate logic):

- `cli/lib/capture-feedback.js` — `buildCaptureFeedbackBrief()`, `classifyFeedbackRoute()`, `stripImplementationInternals()`, `buildFeedbackItemUserFacingBody()`, `buildSynthesisInputNotes()`, `buildTrackerBugHitlPlan()`, `runCaptureFeedback()`, `writeTrackerFeedbackBugs()`
- `cli/lib/jira.js` — `defaultCreateJiraIssue()`, `defaultUpdateJiraIssue()`, `defaultTransitionJiraIssue()`, `buildJiraMutationHitlPlan()`
- `cli/lib/linear.js` — `defaultCreateLinearIssue()`, `defaultUpdateLinearIssue()`, `defaultTransitionLinearIssue()`, `buildLinearMutationHitlPlan()`
- `cli/lib/gate.js` — `runPreconditionGate()`
- `cli/lib/interpolate.js` — `interpolate()` for config templates

`runCaptureFeedback()` returns `{ items, synthesisNotes, trackerHitlPlan, requiresHitl, nextSkill }`.

## Tracker boundary

Present the HITL consent table before creating any tracker issue. **Never create tracker issues** without explicit `[Y]`. In md-only mode, skip tracker creation and emit synthesis notes only.

For **Jira** (`provider: jira`), use MCP for reads and HITL-gated writes. See `docs/agents/jira-mcp.md` and `npx product-hero jira-setup`.
For **Linear** (`provider: linear`), use MCP for reads and HITL-gated writes. See `docs/agents/linear-mcp.md` and `npx product-hero linear-setup`.

## Side effects

- Writes: none by default (notes and issue drafts in chat)
- Reads: config, `context/`, codebase, optional specs/roadmap, Matt root `CONTEXT.md`
- Tracker writes: only after HITL `[Y]`
- Never writes: specs, roadmap, Matt paths (`docs/agents/`, root `CONTEXT.md`, `.scratch/`), synthesis personas (v2)
