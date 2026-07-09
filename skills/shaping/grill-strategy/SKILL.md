---
name: grill-strategy
description: Stakeholder stress test with CEO, Engineering, and User personas. Validates strategic fit before spec work.
---

# Grill Strategy

Pressure-test an initiative against competing stakeholder perspectives before committing to a spec.

## English persistence

The user may chat in any language. Any notes persisted to roadmap or context must be written in English.

## Config first

Read `.product-hero/product-hero.config.json`. Reference `{{vocabulary.user_target}}`, OKRs from `context/current-okrs.md`, and business model from config-driven vocabulary.

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/bootstrap` or `/setup-product` if preconditions fail.

## Process

1. Read `context/` (especially `current-okrs.md`, `business-model.md`, `product-principles.md`) and config.
2. Clarify the initiative or decision under review with the user.
3. Run three persona rounds:
   - **CEO** — ROI, opportunity cost, strategic alignment
   - **Engineering** — technical debt, feasibility, maintenance burden
   - **User** — frustration, adoption risk, workflow friction
4. Surface tensions between personas; do not resolve without user input.
5. Flag blockers vs acceptable trade-offs.
6. Recommend `/to-spec` if strategy holds, or `/decision-map` if open questions remain.

## Side effects

- Writes: none by default (read-only stress test)
- Reads: `context/`, config, `roadmap.md`
