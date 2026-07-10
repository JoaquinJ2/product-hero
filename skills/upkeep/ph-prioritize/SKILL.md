---
name: ph-prioritize
description: Score and reorder roadmap Now/Next/Later items using RICE (SaaS) or MoSCoW (Agency). Sole writer of strategic order in roadmap.md.
---

# Prioritize

Re-score and reorder `{{core_entities.delivery_unit}}` items in `.product-hero/roadmap.md` using the configured prioritization framework. `/ph-prioritize` is the **sole writer** of strategic order in the roadmap.

## English persistence

The user may chat in any language. `roadmap.md` and any prioritization matrix shown in chat must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` first:

- `prioritization_framework` — `rice` (SaaS default) or `moscow` (Agency default)
- `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`
- `issue_tracker.provider` — when not `none`, read tracker state for context only

Never hardcode static terms like "PRD" or "Feature". Use config vocabulary throughout.

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/ph-bootstrap` or `/ph-setup-product` if preconditions fail.

## Process

1. Run `runPreconditionGate()` from `cli/lib/gate.js`.
2. Load context with `loadPrioritizeContext()` — `roadmap.md`, `context/current-okrs.md`, `context/business-model.md`, and resolved framework.
3. When `issue_tracker.provider != none`, build a read-only tracker plan with `buildTrackerReadPlan()` and fetch open issues for execution context. **Never mutate the tracker** — no creates, updates, labels, or closes without explicit HITL.
4. Frame scoring with `buildPrioritizationBrief()`:
   - **RICE (SaaS):** estimate Reach, Impact, Confidence, Effort per item; anchor Reach/Impact to OKRs and business model.
   - **MoSCoW (Agency):** classify each item as Must, Should, Could, or Won't; align Must/Should tiers to current OKRs.
5. Present a prioritization matrix in chat via `buildPrioritizationMatrix()` for user review before rewriting.
6. Apply scores and reorder Now/Next/Later with `applyPrioritizationToRoadmap()`, then persist with `writePrioritizedRoadmap()`.
7. Recommend `/ph-sync` to check drift between roadmap, specs, and tracker.

## Roadmap entry format

```markdown
- [login-sso] parent: acme-corp | RICE: 780 | spec: specs/draft/acme-corp/login-sso.md | github: 142
- [client-portal] parent: globex | MoSCoW: Must | source: synthesis-2026-07-09
```

- Insert or replace `RICE: <score>` or `MoSCoW: <priority>` on each scored line.
- Reorder entries within Now, Next, and Later by score (highest RICE first; Must before Should before Could).
- Do **not** re-score or reorder Shipped items.

## Implementation helpers

When scripting or automating prioritization, use the package library (do not duplicate logic):

- `cli/lib/prioritize.js` — `resolvePrioritizationFramework()`, `loadPrioritizeContext()`, `buildPrioritizationBrief()`, `buildPrioritizationMatrix()`, `calculateRiceScore()`, `applyPrioritizationToRoadmap()`, `buildTrackerReadPlan()`, `writePrioritizedRoadmap()`
- `cli/lib/gate.js` — `runPreconditionGate()` before scoring
- `cli/lib/interpolate.js` — `interpolate()` for `{{core_entities.*}}` and `{{vocabulary.*}}` templates
- `cli/lib/glossary.js` — `assertProductHeroWritePath()` before writing `roadmap.md`

`writePrioritizedRoadmap()` returns `{ roadmapRelativePath, nextSkill: "/ph-sync" }`.

## Tracker boundary

When a tracker is connected, `/ph-prioritize` reads issue titles, labels, and status to inform scoring. It does **not** change tracker priority, sprint, or status — strategic order lives in `roadmap.md` (`issue_tracker.priority_authority: md` in hybrid mode).

## Side effects

- Writes: `roadmap.md` only
- Reads: config, `roadmap.md`, `context/current-okrs.md`, `context/business-model.md`, connected tracker (read-only)
- Never writes: specs, `CONTEXT.md`, `context/`, external tracker, engineering-owned paths (`docs/agents/`, root `CONTEXT.md`, `.scratch/`)
