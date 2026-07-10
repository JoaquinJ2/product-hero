---
name: ph-to-tickets
description: Create vertical slices from a draft spec — embedded in spec for md-only mode, or in issue tracker with HITL when connected.
---

# To Tickets

Break a draft spec into executable vertical slices (tracer bullets).

## English persistence

The user may chat in any language. Slice titles, descriptions, acceptance criteria, and spec updates must be written in English.

## Config first

Read `.product-hero/product-hero.config.json`. Behavior depends on `issue_tracker.provider` and `sync_mode`.

## Issue tracker (Matt approach)

When `issue_tracker.provider` is not `none`, read and write tickets per `docs/agents/issue-tracker.md` (same convention as Matt `/to-issues`). Run `/ph-setup-tracker` if missing; it reuses Matt's file when already present.

Use connected MCP servers or CLI tools documented there. GitHub repos use `gh`; Jira/Linear use their MCP when available.

## Preconditions

Run the standard gate in `skills/context-map.md`. **Requires an existing draft spec** for the target `{{core_entities.delivery_unit}}` — run `/ph-to-spec` first if missing. Redirect to `/ph-bootstrap` or `/ph-setup-product` when the gate fails.

## Process

1. Read the target draft spec, config, `docs/agents/issue-tracker.md`, and relevant codebase areas.
2. **md-only** (`provider: none`): write `## Vertical Slices` section inside the draft spec with slice titles, scope, and acceptance criteria. Each slice must be a **vertical tracer bullet** (end-to-end through all integration layers), not a horizontal layer task.
3. **Tracker connected**: draft vertical slices, present HITL consent table (`prepareTrackerVerticalSlices()`), wait for `[Y]`.
4. On approval:
   - **GitHub**: `writeTrackerVerticalSlices({ approved: true })` creates issues via `gh` and updates spec frontmatter.
   - **Jira / Linear / other**: create issues per `docs/agents/issue-tracker.md`, collect refs, then `applyTrackerRefsToSpec({ approved: true, trackerRefs: [...] })`.
5. Ensure slices cut through all layers end-to-end (vertical, not horizontal).
6. Never store local ticket copies when tracker is connected — refs in frontmatter only.
7. Suggest `/ph-handoff` after slices are created.

## md-only embedded format

Insert `## Vertical Slices` before `## Out of Scope` in the draft spec:

```markdown
## Vertical Slices
<!-- md-only mode only. Removed after tracker migration -->
### Slice 1: Basic SSO redirect
**Blocked by:** None

End-to-end: login button → IdP redirect → session cookie → protected route access.

- [ ] Given an unauthenticated user, when they click Sign in with SSO, then they are redirected to the IdP.
```

Re-running `/ph-to-tickets` replaces the existing `## Vertical Slices` section in place.

## Tracker migration path

When `issue_tracker.provider` changes from `none` to a connected tracker:

1. Read embedded slices from `## Vertical Slices` in the draft spec.
2. Present HITL consent table; on approval, create tracker issues per `docs/agents/issue-tracker.md`.
3. Call `applyTrackerRefsToSpec()` with returned refs; write `tracker_refs` / `tracker_parent` into spec YAML frontmatter.
4. Remove the `## Vertical Slices` section from the spec body.
5. Future `/ph-to-tickets` runs use tracker mode only — no local ticket files.

## Implementation helpers

- `cli/lib/ph-to-tickets.js` — `findDraftSpec()`, `requireDraftSpec()`, `buildVerticalSlicesSection()`, `embedVerticalSlicesInSpec()`, `writeEmbeddedVerticalSlices()`, `prepareTrackerVerticalSlices()`, `writeTrackerVerticalSlices()` (GitHub), `applyTrackerRefsToSpec()` (all providers after MCP/gh create)
- `cli/lib/issue-tracker.js` — `buildTrackerWriteBrief()`, `buildTrackerReadPlan()`
- `cli/lib/ph-to-spec.js` — `parseSpecFrontmatter()` when reading draft specs
- `cli/lib/glossary.js` — `assertProductHeroWritePath()` before any write under `.product-hero/`

## Side effects

- Writes: draft spec MD; tracker (HITL only, via issue-tracker conventions)
- Reads: draft spec, config, `docs/agents/issue-tracker.md`, codebase
- Never writes: separate local ticket files, `specs/live/`, Matt paths (`docs/agents/`)
