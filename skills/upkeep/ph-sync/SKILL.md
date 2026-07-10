---
name: ph-sync
description: Explicit drift table across roadmap, specs, and tracker. Read-only reconciliation with Canvas-preferred output.
---

# Sync

Compare three layers (PRD §3.7): `roadmap.md` strategic priority, spec MD (`tracker_refs`), and issue tracker execution state.

## English persistence

The user may chat in any language. Drift tables and summaries must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` first:

- `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`
- `issue_tracker.sync_mode`, `priority_authority`, `status_authority`, `provider`

Respect authority split (PRD §3.4):

- Strategic priority (Now/Next/Later) → `priority_authority` (default: `md` / roadmap)
- Execution status → `status_authority` (default: `tracker`)

Never hardcode static terms like "PRD" or "Feature". Use config vocabulary throughout.

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/ph-bootstrap` or `/ph-setup-product` when the gate fails.

## Process

1. Run `runPreconditionGate()` from `cli/lib/gate.js`.
2. Load reconciliation context with `loadReconciliationContext()`.
3. When tracker is connected, fetch issue state read-only via `buildTrackerReconciliationReadPlan()` — follow `docs/agents/issue-tracker.md` (GitHub `gh`, Jira MCP, Linear MCP, etc.).
4. Build rows with `buildDriftTableRows()` — one row per `{{core_entities.delivery_unit}}` with roadmap section, spec path, tracker refs, tracker status, and drift flags.
5. Render with `buildSyncDriftTableMarkdown()` / `runSync()`.
6. Prefer **Cursor Canvas** for the drift matrix when available (`shouldPreferCanvas()` + `buildCanvasRenderHint()`); fall back to markdown table otherwise.
7. If drift is detected, recommend `/ph-prioritize` or targeted fixes (never auto-mutate).

## Drift flags

| Flag | Meaning |
|---|---|
| `aligned` | No drift detected for this row |
| `missing-spec` | In roadmap but no spec file |
| `orphan-spec` | Spec exists but not in roadmap |
| `embedded-slices` | Embedded vertical slices while tracker is connected |
| `missing-tracker-refs` | Hybrid mode spec without `tracker_refs` or slices |
| `unassigned-parent` | Spec still under `_unassigned/` |

## Implementation helpers

When scripting or automating sync, use the package library (do not duplicate logic):

- `cli/lib/sync.js` — `runSync()`, `buildSyncBrief()`
- `cli/lib/reconciliation.js` — `loadReconciliationContext()`, `buildDriftTableRows()`, `hasReconciliationDrift()`, `buildSyncDriftTableMarkdown()`, `buildCanvasRenderHint()`, `formatReconciliationOutput()`, `buildTrackerReconciliationReadPlan()`
- `cli/lib/gate.js` — `runPreconditionGate()`
- `cli/lib/interpolate.js` — `interpolate()` for config templates

`runSync()` returns `{ rows, table, output, driftDetected, nextSkill }`.

## Read-only boundary

**Never mutate** roadmap, specs, or tracker without explicit HITL `[Y]`. Present the drift table for human resolution.

## Side effects

- Writes: none (drift table in chat / Canvas)
- Reads: `roadmap.md`, `specs/draft/`, `specs/live/`, tracker (read-only)
- Never writes: specs, roadmap, tracker, engineering-owned paths (`docs/agents/`, root `CONTEXT.md`, `.scratch/`), external tracker (without HITL)
