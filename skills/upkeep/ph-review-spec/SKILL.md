---
name: ph-review-spec
description: Spec-axis gate before ship — compare implementation and tracker ACs against the authoritative spec MD. Blocks /ph-ship-spec when unresolved deviations exist.
---

# Review Spec

Answer the Spec-axis question: does what was built match the authoritative `{{vocabulary.spec_document_name}}` and tracker acceptance criteria? **Prerequisite for `/ph-ship-spec`.**

Maps to post-delivery PM verification: compare **what engineering shipped** against the authoritative spec and tracker ACs. Read-only unless the user explicitly approves tracker updates via HITL. Product Hero does not implement code — this skill runs after dev delivery.

## English persistence

The user may chat in any language. The spec review report and any persisted notes must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` first:

- `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`
- `{{vocabulary.spec_document_name}}`
- `issue_tracker.provider` — `none` (embedded vertical slices) or connected (read `tracker_refs` issues)

Never hardcode static terms like "PRD" or "Feature". Use config vocabulary throughout.

## Preconditions

Run the standard gate in `skills/context-map.md`. **Requires a draft or live spec** for the target `{{core_entities.delivery_unit}}` — run `/ph-to-spec` first if missing. Redirect to `/ph-bootstrap` or `/ph-setup-product` when the gate fails.

## Process

1. Run `runPreconditionGate()` from `cli/lib/gate.js`.
2. Load review context with `loadReviewSpecContext()` — resolves draft spec first, then live; collects spec ACs, embedded slice ACs, and `tracker_refs`.
3. Frame the review with `buildReviewSpecBrief()` — compare codebase + tracker ACs against the authoritative spec MD.
4. When tracker is connected, use `buildTrackerAcReadPlan()` to fetch issue bodies read-only (`gh issue view`, Jira/Linear MCP). **Never mutate tracker issues** without explicit HITL.
5. Inspect the relevant codebase areas for each acceptance criterion.
6. Record findings per criterion: `matched`, `gap` (not implemented), or `deviation` (implemented differently). Include evidence from code or tests.
7. Build the report with `buildSpecReviewReport()` and present it in chat.
8. Gate ship:
   - **PASS** — all criteria matched (or deviations explicitly resolved) → recommend `/ph-ship-spec`.
   - **FAIL** — gaps or unresolved deviations → **refuse `/ph-ship-spec`**, direct user to fix implementation or update spec via `/ph-to-spec`, then re-run `/ph-review-spec`.

## Finding statuses

| Status | Meaning |
|---|---|
| `matched` | Implementation satisfies the criterion |
| `gap` | Criterion in spec/tracker but not implemented |
| `deviation` | Implementation exists but differs from spec; blocks ship until resolved or spec updated |

## Implementation helpers

When scripting or automating the review, use the package library (do not duplicate logic):

- `cli/lib/review-spec.js` — `loadReviewSpecContext()`, `collectAcceptanceCriteria()`, `buildReviewSpecBrief()`, `buildSpecReviewReport()`, `buildTrackerAcReadPlan()`, `summarizeSpecReview()`, `assertShipAllowed()`, `suggestNextSkillAfterReview()`, `buildShipBlockedMessage()`
- `cli/lib/to-spec.js` — `parseSpecFrontmatter()`, `findLiveSpec()` when resolving spec targets
- `cli/lib/to-tickets.js` — `findDraftSpec()`, `parseEmbeddedVerticalSlices()` for md-only mode
- `cli/lib/gate.js` — `runPreconditionGate()` before review
- `cli/lib/interpolate.js` — `interpolate()` for `{{core_entities.*}}` and `{{vocabulary.*}}` templates

`suggestNextSkillAfterReview()` returns `/ph-ship-spec` on pass, `null` when ship is blocked.

## Ship gate

`/ph-review-spec` is a **hard prerequisite** for `/ph-ship-spec` (PRD §10 v1.1). When `summarizeSpecReview()` reports `canShip: false`, do not proceed to ship. Use `assertShipAllowed()` to enforce the gate programmatically.

## Side effects

- Writes: none (read-only review; report shown in chat)
- Reads: draft/live spec MD, config, codebase, tracker issues (read-only)
- Never writes: specs, tracker, `CONTEXT.md`, `context/`, roadmap, engineering-owned paths (`docs/agents/`, root `CONTEXT.md`, `.scratch/`), external tracker (without HITL)
