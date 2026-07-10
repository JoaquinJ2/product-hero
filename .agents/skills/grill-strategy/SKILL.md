---
name: ph-grill-strategy
description: Stakeholder stress test with CEO, Engineering, and User personas. Validates strategic fit before spec work — not domain vocabulary.
---

# Grill Strategy

Pressure-test an initiative against competing stakeholder perspectives before committing to a `{{vocabulary.spec_document_name}}`.

## Differentiation from `/ph-grill-docs`

| | `/ph-grill-docs` | `/ph-grill-strategy` |
|---|---|---|
| **Goal** | Sharpen domain vocabulary and entity boundaries | Validate strategic fit across stakeholders |
| **Questions** | "What is a `{{core_entities.delivery_unit}}` here?" | "Should we build this now given ROI, debt, and user pain?" |
| **Writes** | `.product-hero/CONTEXT.md` via `domain-modeling` | None — read-only stress test |
| **Output** | Canonical glossary terms | Actionable critique for `/ph-to-spec` or `/ph-decision-map` |

Do **not** invoke `domain-modeling` during `/ph-grill-strategy`. Vocabulary work belongs in `/ph-grill-docs`.

## English persistence

The user may chat in any language. Any feedback rendered for the user or carried into `/ph-to-spec` must be written in English.

## Config first

Read `.product-hero/product-hero.config.json`. Reference `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`, `{{vocabulary.user_target}}`, and `{{vocabulary.spec_document_name}}` when framing questions and summaries.

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/ph-bootstrap` or `/ph-setup-product` if preconditions fail.

## Process

1. Read `context/` (especially `current-okrs.md`, `business-model.md`, `product-principles.md`, `user-personas.md`, `product-stack.md`), `roadmap.md`, and config.
2. Clarify the initiative or decision under review with the user.
3. Run three persona rounds in order:
   - **CEO** — ROI, opportunity cost, strategic alignment with OKRs
   - **Engineering** — technical debt, feasibility, maintenance burden
   - **User** — frustration, adoption risk, workflow friction for the `{{vocabulary.user_target}}`
4. Surface tensions between personas; do not resolve without user input.
5. Flag blockers vs acceptable trade-offs.
6. Produce a structured stress-test summary with **Spec inputs for `/ph-to-spec`** (problem statement seed, out-of-scope seed, acceptance criteria seeds).
7. Recommend `/ph-to-spec` if strategy holds, or `/ph-decision-map` if blockers or unresolved strategic questions remain.

## Output format

Use `buildStrategyFeedbackDocument()` to shape the final critique. The report includes:

- Initiative summary
- One section per persona (`CEO (ROI)`, `Engineering (technical debt)`, `User ({{vocabulary.user_target}} frustration)`)
- Cross-persona tensions, blockers, and acceptable trade-offs
- Spec input seeds for `/ph-to-spec`
- Recommended next step (`/ph-to-spec` or `/ph-decision-map`)

Present the report in chat. Do **not** persist it to disk unless the user explicitly asks.

## Implementation helpers

When scripting or automating the stress test, use the package library (do not duplicate logic):

- `cli/lib/ph-grill-strategy.js` — `STRATEGY_PERSONAS`, `loadStrategyContext()`, `buildStrategyStressTestPlan()`, `buildPersonaInterviewBrief()`, `buildStrategyFeedbackDocument()`, `summarizeStrategyFeedback()`, `suggestNextSkill()`
- `cli/lib/gate.js` — `runPreconditionGate()` before starting the interview
- `cli/lib/interpolate.js` — `interpolate()` for `{{core_entities.*}}` and `{{vocabulary.*}}` templates

`suggestNextSkill()` returns `/ph-to-spec` when no blockers remain, otherwise `/ph-decision-map`.

## Side effects

- Writes: none (read-only stress test)
- Reads: `context/`, config, `roadmap.md`
- Never writes: `CONTEXT.md`, `specs/`, `maps/`, `docs/agents/`, root `CONTEXT.md`, `.scratch/`, external tracker
