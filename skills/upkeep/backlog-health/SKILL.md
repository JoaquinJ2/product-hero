---
name: backlog-health
description: Linter report for backlog health — duplicates, orphans, spec↔tracker drift, and stale _unassigned/ items. Read-only.
---

# Backlog Health

Lint `roadmap.md`, specs, and tracker state for structural backlog issues (PRD §3.7).

## English persistence

The user may chat in any language. Health reports must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` first:

- `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`
- `issue_tracker.sync_mode`, `priority_authority`, `status_authority`, `provider`

Never hardcode static terms like "PRD" or "Feature". Use config vocabulary throughout.

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/bootstrap` or `/setup-product` when the gate fails.

## Process

1. Run `runPreconditionGate()` from `cli/lib/gate.js`.
2. Load reconciliation context with `loadReconciliationContext()` — roadmap, draft/live specs (`readOnly: true`).
3. When tracker is connected, use `buildTrackerReconciliationReadPlan()` to fetch open issues read-only (GitHub `gh`, Jira MCP, Linear MCP — see `docs/agents/jira-mcp.md` and `docs/agents/linear-mcp.md`).
4. Run `runBacklogHealthChecks()` to flag:
   - **Duplicates** — repeated `{{core_entities.delivery_unit}}` slugs in `roadmap.md`
   - **Orphan specs** — spec files not listed in roadmap
   - **Orphan tickets** — tracker refs with no matching spec `tracker_refs`
   - **Spec ↔ tracker drift** — embedded slices when tracker connected, missing `tracker_refs` in hybrid mode, or refs in md-only mode
   - **Stale `_unassigned/`** — items in `specs/draft/_unassigned/` older than 48h (PRD §3.3)
   - **Missing specs** — roadmap items without draft/live spec
5. Build report with `buildBacklogHealthReport()` / `runBacklogHealth()`.
6. Prefer **Cursor Canvas** when available (`shouldPreferCanvas()`); otherwise present markdown via `formatReconciliationOutput()`.
7. If issues remain, recommend `/sync` for the full drift table; if healthy, stop.

## Implementation helpers

When scripting or automating backlog health, use the package library (do not duplicate logic):

- `cli/lib/backlog-health.js` — `runBacklogHealth()`, `buildBacklogHealthBrief()`
- `cli/lib/reconciliation.js` — `loadReconciliationContext()`, `runBacklogHealthChecks()`, `buildBacklogHealthReport()`, `buildCanvasRenderHint()`, `formatReconciliationOutput()`, `buildTrackerReconciliationReadPlan()`
- `cli/lib/gate.js` — `runPreconditionGate()`
- `cli/lib/interpolate.js` — `interpolate()` for config templates

`runBacklogHealth()` returns `{ issues, report, output, healthy, nextSkill }`.

## Read-only boundary

**Never mutate** `roadmap.md`, specs, or tracker without explicit HITL `[Y]`. This skill only reports issues.

## Side effects

- Writes: none (report in chat / Canvas)
- Reads: `roadmap.md`, `specs/draft/`, `specs/live/`, tracker (read-only)
- Never writes: specs, roadmap, tracker, Matt paths (`docs/agents/`, root `CONTEXT.md`, `.scratch/`), external tracker (without HITL)
