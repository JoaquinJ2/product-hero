---
name: ph-ship-spec
description: Promote draft spec to live, create immutable PDR, move roadmap Now to Shipped. Requires passing /ph-review-spec. Chains to /ph-to-gtm.
---

# Ship Spec

Close the delivery cycle: promote `specs/draft/` → `specs/live/`, create an immutable PDR in `decisions/`, update `roadmap.md`, then chain to `/ph-to-gtm`.

## English persistence

The user may chat in any language. PDRs, live specs, and roadmap updates must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` first:

- `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`, `{{core_entities.strategic_decision}}`
- `folder_mapping.delivery_specs_draft`, `delivery_specs_live`, `decisions`
- `issue_tracker.provider` — tracker status changes require HITL

Never hardcode static terms like "PRD" or "Feature". Use config vocabulary throughout.

## Preconditions

Run the standard gate in `skills/context-map.md`. Requires:

1. A **draft spec** for the target `{{core_entities.delivery_unit}}` (`/ph-to-spec` first if missing).
2. A **passing `/ph-review-spec`** — no gaps or unresolved deviations (`assertReviewGatePassed()`).
3. An **assigned parent** — not `specs/draft/_unassigned/` (PRD §3.3).

Redirect to `/ph-bootstrap` or `/ph-setup-product` when the gate fails.

## Process

1. Run `runPreconditionGate()` from `cli/lib/gate.js`.
2. Load the draft spec with `findDraftSpec()`; confirm parent is assigned via `assertParentAssigned()`.
3. Verify `/ph-review-spec` passed using `assertReviewGatePassed({ reviewSummary })` or `reviewFindings`.
4. Collect closure rationale from the user — why this `{{core_entities.delivery_unit}}` shipped.
5. Present `buildTrackerShipHitlPlan()` when tracker is connected. **Do not close or update tracker issues** without explicit `[Y]` HITL.
6. Run `shipSpec()` to:
   - Promote draft content to live (`status: live` in frontmatter)
   - Remove draft file from `specs/draft/`
   - Create `decisions/PDR-{NNN}.md` with closure rationale
   - Move roadmap entry from Now → Shipped with ship date and PDR link
7. Recommend `/ph-to-gtm` for launch materials (`nextSkill: "/ph-to-gtm"`).

## PDR format

Immutable record linked to exactly one `{{core_entities.delivery_unit}}`:

```markdown
# PDR-003: login-sso

Immutable {{core_entities.strategic_decision}} for this {{core_entities.delivery_unit}} close.

## Closure rationale
Why this delivery unit shipped...

## Linked artifacts
- Live spec: `specs/live/acme-corp/login-sso.md`
```

## Roadmap update

Moves the entry from **Now** to **Shipped**:

```markdown
- [login-sso] parent: acme-corp | shipped: 2026-07-09 | PDR: decisions/PDR-003.md | spec: specs/live/acme-corp/login-sso.md
```

## Implementation helpers

When scripting or automating ship, use the package library (do not duplicate logic):

- `cli/lib/ship-spec.js` — `shipSpec()`, `assertParentAssigned()`, `assertReviewGatePassed()`, `buildPdrDocument()`, `allocateNextPdrNumber()`, `promoteSpecContentToLive()`, `promoteRoadmapNowToShipped()`, `buildTrackerShipHitlPlan()`, `buildShipSpecBrief()`
- `cli/lib/review-spec.js` — `summarizeSpecReview()`, `assertShipAllowed()` for the review gate
- `cli/lib/to-tickets.js` — `findDraftSpec()` to locate the draft spec
- `cli/lib/gate.js` — `runPreconditionGate()` before ship
- `cli/lib/interpolate.js` — `interpolate()` for config templates
- `cli/lib/glossary.js` — `assertProductHeroWritePath()` before writes

`shipSpec()` returns `{ liveRelativePath, pdrRelativePath, pdrNumber, roadmapUpdated, trackerHitlPlan, nextSkill: "/ph-to-gtm" }`.

## Tracker boundary

When a tracker is connected, present the HITL consent table from `buildTrackerShipHitlPlan()` before closing issues. Ship promotion (spec, PDR, roadmap) proceeds locally; external tracker mutations wait for `[Y]`.

## Side effects

- Writes: `specs/live/`, `decisions/PDR-{NNN}.md`, `roadmap.md`; deletes draft from `specs/draft/`
- Reads: draft spec, live baseline (if any), config, roadmap, review summary
- Never writes: engineering-owned paths, root `CONTEXT.md`, `docs/agents/`, `.scratch/`, external tracker (without HITL)
