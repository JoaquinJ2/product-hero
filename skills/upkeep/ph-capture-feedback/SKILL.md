---
name: ph-capture-feedback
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

## Issue tracker

When connected, read and write bugs per `docs/agents/issue-tracker.md`. Use MCP or CLI tools documented there after HITL `[Y]`.

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/ph-bootstrap` or `/ph-setup-product` when the gate fails.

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
4. Accumulate structured notes with `buildSynthesisInputNotes()` for v2 `/ph-synthesis` (do not run synthesis in v1.1).
5. Before creating tracker issues, present `buildTrackerBugHitlPlan()` and wait for explicit `[Y]`.
6. On approval, create bugs per `docs/agents/issue-tracker.md`, then record returned tracker refs in the session handoff.
7. Continue until the user is done; recommend `/ph-handoff` (`nextSkill: "/ph-handoff"`).

## Codebase exploration boundary (PRD §12.2)

Use codebase context to learn domain terms and feature limits. **Never** put file paths, line numbers, module names, or function calls in user-facing or tracker-facing text. Use `stripImplementationInternals()` when sanitizing.

Read repo root `CONTEXT.md` (engineering glossary) for engineering terms, but write all Product Hero output under `.product-hero/` in English.

## Routing outcomes

| Signal | Route | Output |
|---|---|---|
| Reproducible bug with clear steps | `tracker-bug` | HITL consent table → create issue per issue-tracker.md |
| Feature idea, UX pain, vague signal | `synthesis-input` | Structured notes for future `/ph-synthesis` |
| md-only tracker (`provider: "none"`) | `synthesis-input` | All items become synthesis notes |

## Implementation helpers

- `cli/lib/capture-feedback.js` — `buildCaptureFeedbackBrief()`, `classifyFeedbackRoute()`, `stripImplementationInternals()`, `buildFeedbackItemUserFacingBody()`, `buildSynthesisInputNotes()`, `buildTrackerBugHitlPlan()`, `runCaptureFeedback()`
- `cli/lib/issue-tracker.js` — `buildTrackerWriteBrief()`, `buildTrackerReadPlan()`
- `cli/lib/gate.js` — `runPreconditionGate()`
- `cli/lib/interpolate.js` — `interpolate()` for config templates

`runCaptureFeedback()` returns `{ items, synthesisNotes, trackerHitlPlan, requiresHitl, nextSkill }`.

## Tracker boundary

Present the HITL consent table before creating any tracker issue. **Never create tracker issues** without explicit `[Y]`. In md-only mode, skip tracker creation and emit synthesis notes only.

## Side effects

- Writes: none by default (notes and issue drafts in chat)
- Reads: config, `context/`, `docs/agents/issue-tracker.md`, codebase, optional specs/roadmap, optional root `CONTEXT.md`
- Tracker writes: only after HITL `[Y]`, via issue-tracker conventions
- Never writes: specs, roadmap, engineering-owned paths (`docs/agents/`, root `CONTEXT.md`, `.scratch/`)
