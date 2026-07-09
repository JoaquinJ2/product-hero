---
name: to-tickets
description: Create vertical slices from a draft spec — embedded in spec for md-only mode, or in issue tracker with HITL when connected.
---

# To Tickets

Break a draft spec into executable vertical slices (tracer bullets).

## English persistence

The user may chat in any language. Slice titles, descriptions, acceptance criteria, and spec updates must be written in English.

## Config first

Read `.product-hero/product-hero.config.json`. Behavior depends on `issue_tracker.provider` and `sync_mode`.

## Preconditions

Run the standard gate in `skills/context-map.md`. **Requires an existing draft spec** for the target `{{core_entities.delivery_unit}}` — run `/to-spec` first if missing. Redirect to `/bootstrap` or `/setup-product` when the gate fails.

## Process

1. Read the target draft spec, config, and relevant codebase areas.
2. **md-only** (`provider: none`): write `## Vertical Slices` section inside the draft spec with slice titles, scope, and acceptance criteria. Each slice must be a **vertical tracer bullet** (end-to-end through all integration layers), not a horizontal layer task (e.g. "database only" or "API only").
3. **Tracker connected**: draft vertical slices, then present HITL consent table before creating issues in Jira/Linear/GitHub.
4. On tracker write approval (`[Y]`), create tickets and update spec frontmatter with `tracker_refs` / `tracker_parent`.
5. Ensure slices cut through all layers end-to-end (vertical, not horizontal).
6. Never store local ticket copies when tracker is connected — refs in frontmatter only. In md-only mode, never create separate local ticket files — slices live only inside the draft spec.
7. Suggest `/handoff` after slices are created.

For **Jira** (`provider: jira`), run `npx product-hero jira-setup` once per repo. See `docs/agents/jira-mcp.md`.
For **Linear** (`provider: linear`), run `npx product-hero linear-setup` once per repo. See `docs/agents/linear-mcp.md`.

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

Re-running `/to-tickets` replaces the existing `## Vertical Slices` section in place.

## Tracker migration path

When `issue_tracker.provider` changes from `none` to a connected tracker:

1. Read embedded slices from `## Vertical Slices` in the draft spec.
2. Present HITL consent table; on approval, create tracker issues for each slice.
3. Write `tracker_refs` (and optional `tracker_parent`) into spec YAML frontmatter.
4. Remove the `## Vertical Slices` section and its md-only HTML comment from the spec body.
5. Future `/to-tickets` runs use tracker mode only — no local ticket files.

## Implementation helpers

When scripting or automating slice work, use the package library (do not duplicate logic):

- `cli/lib/to-tickets.js` — `findDraftSpec()`, `requireDraftSpec()`, `buildVerticalSlicesSection()`, `embedVerticalSlicesInSpec()`, `writeEmbeddedVerticalSlices()`
- **md-only:** `writeEmbeddedVerticalSlices()` returns `{ mode: "md-only", draftRelativePath, sliceCount, nextSkill: "/handoff" }`.
- **Tracker connected (GitHub):** `prepareTrackerVerticalSlices()` returns `{ mode: "tracker", status: "pending-consent", consentTable, consentRows, ... }` — present `consentTable` and wait for `[Y]` before any mutation.
- **Tracker connected (Jira):** same HITL flow; `writeTrackerVerticalSlices({ approved: true, createJiraIssue })` creates issues via CLI-injected credentials and writes `jira:KEY` refs. Reads use Jira MCP (see `docs/agents/jira-mcp.md`).
- **Tracker connected (Linear):** same HITL flow; `writeTrackerVerticalSlices({ approved: true, createLinearIssue })` creates issues via CLI-injected credentials and writes `linear:IDENTIFIER` refs. Reads use Linear MCP (see `docs/agents/linear-mcp.md`).
- **Tracker write (after `[Y]`):** `writeTrackerVerticalSlices({ approved: true, ... })` creates GitHub issues via `gh` or Jira issues via REST (CLI credentials), updates spec frontmatter with `tracker_refs` / `tracker_parent`, and removes any embedded `## Vertical Slices` section. Returns `{ mode: "tracker", trackerRefs, trackerParent, nextSkill: "/handoff" }`.
- **Migration helpers:** `parseEmbeddedVerticalSlices()`, `removeVerticalSlicesSection()`, `updateSpecTrackerFrontmatter()`, `buildHitlConsentTable()`, `buildGitHubIssueBody()`, `buildTrackerIssueBody()`
- **Jira helpers:** `cli/lib/jira.js` — `buildJiraReadPlan()`, `buildJiraIssueBody()`, `buildJiraWriteHitlPlan()`, `defaultCreateJiraIssue()`, `buildJiraMcpSetupGuide()`
- **Linear helpers:** `cli/lib/linear.js` — `buildLinearReadPlan()`, `buildLinearIssueBody()`, `buildLinearWriteHitlPlan()`, `defaultCreateLinearIssue()`, `buildLinearMcpSetupGuide()`
- `cli/lib/to-spec.js` — `parseSpecFrontmatter()` when reading draft specs
- `cli/lib/glossary.js` — `assertProductHeroWritePath()` before any write under `.product-hero/`

## Side effects

- Writes: draft spec MD; tracker (HITL only)
- Reads: draft spec, config, codebase
- Never writes: separate local ticket files, `specs/live/`, external tracker (without HITL)
