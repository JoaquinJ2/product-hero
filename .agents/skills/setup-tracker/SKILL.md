---
name: ph-setup-tracker
description: Configure where tickets live for this repo — Matt-compatible docs/agents/issue-tracker.md. Reuses Matt setup when present; creates it when missing.
---

# Setup Tracker

Scaffold **where tickets live** for Product Hero (`/ph-to-tickets`, `/ph-capture-feedback`, `/ph-sync`, etc.) using the same convention as Matt `/to-issues`: `docs/agents/issue-tracker.md`.

Product Hero and Matt **share this file**. Whoever creates it first wins; the other stack only reads it and syncs `.product-hero/product-hero.config.json`.

## English persistence

The user may chat in any language. `docs/agents/issue-tracker.md` and config updates must be written in English.

## Preconditions

Requires `npx product-hero init` and `/ph-bootstrap` (`.product-hero/product-hero.config.json` exists). Skip the context gate.

## Process

### 1. Explore

Run `readTrackerSetupState()` from `cli/lib/ph-setup-tracker.js` and `npx product-hero matt-info`.

Also check:

- `git remote -v` — GitHub, GitLab, or other?
- `docs/agents/issue-tracker.md` — already there? (Matt or prior run)
- `AGENTS.md` / `CLAUDE.md` — existing `## Agent skills` / Issue tracker section?

### 2. Reuse if already configured

**If `docs/agents/issue-tracker.md` exists:**

- Do **not** overwrite or recreate it.
- Tell the user: "Tracker conventions already configured (Matt-compatible)."
- Sync `issue_tracker` in `.product-hero/product-hero.config.json` from the file heading (`# Issue tracker: GitHub`, etc.) using `buildIssueTrackerConfig()`.
- Run `npx product-hero validate`. Done.

This is the **Matt coexistence** path — zero collision.

### 3. Interview (only when missing)

If no `issue-tracker.md`, walk the user through **one decision at a time** (Matt Section A style):

> The issue tracker is where executable tickets live. Product Hero publishes vertical slices there after HITL. Pick where you actually track delivery work.

Options:

- **GitHub** — `gh` CLI (default when `git remote` is GitHub)
- **GitLab** — `glab` CLI
- **Jira** — Atlassian MCP when connected in the editor
- **Linear** — Linear MCP when connected
- **Local markdown** — `.scratch/<feature>/` (solo / no remote)
- **Other** — freeform workflow; write custom `issue-tracker.md` prose

For **GitHub** or **GitLab** only, ask:

- **External PRs/MRs as request surface?** yes / no (default: no). Record in the template's triage-surface section.

For **Jira** or **Linear**, ask for **project key** or **team key** → `issue_tracker.workspace_id` in config.

For **md-only PM** (no external tracker): set `issue_tracker.provider: "none"` in config and **skip writing** `issue-tracker.md`. Redirect to `/ph-to-spec`.

### 4. Confirm and write

Show draft `docs/agents/issue-tracker.md` before writing.

**Templates** (`loadTrackerTemplate()` from `cli/lib/ph-setup-tracker.js`):

| Provider | Template |
|---|---|
| github | `templates/agents/issue-tracker-github.md` |
| gitlab | `templates/agents/issue-tracker-gitlab.md` |
| jira | `templates/agents/issue-tracker-jira.md` |
| linear | `templates/agents/issue-tracker-linear.md` |
| local | `templates/agents/issue-tracker-local.md` |

Then:

1. Create `docs/agents/` if needed.
2. Write `docs/agents/issue-tracker.md`.
3. Update `.product-hero/product-hero.config.json` → `issue_tracker` via `buildIssueTrackerConfig()`.
4. **Optional:** If `AGENTS.md` or `CLAUDE.md` exists and has no Issue tracker line, add a one-liner under `## Agent skills` pointing to `docs/agents/issue-tracker.md` (use `defaultAgentsIssueTrackerSummary()`). Do not create `AGENTS.md` when `CLAUDE.md` exists, or vice versa — same rule as Matt.
5. Run `npx product-hero validate`.

### 5. Done

Tell the user:

- Product Hero skills will read/write tickets per `issue-tracker.md`.
- If they later install Matt engineering skills, **the same file is reused** — no second setup.
- They can edit `docs/agents/issue-tracker.md` directly anytime.

Suggest `/ph-to-spec` or `/ph-to-tickets` next when a tracker is connected.

## Matt vs Product Hero only

| Situation | What runs |
|---|---|
| Matt already ran `/setup-matt-pocock-skills` | `/ph-setup-tracker` syncs config only |
| PM only, want Jira/GitHub/etc. | `/ph-setup-tracker` creates `issue-tracker.md` |
| PM only, no external tracker | Skip this skill; `provider: none` in `/ph-bootstrap` |
| Full stack later | Install Matt skills; they read the same `issue-tracker.md` |

## Implementation helpers

- `cli/lib/ph-setup-tracker.js` — `readTrackerSetupState()`, `loadTrackerTemplate()`, `buildIssueTrackerConfig()`, `defaultAgentsIssueTrackerSummary()`
- `cli/lib/matt-import.js` — `readMattIssueTracker()` (shared detection/parser)
- `cli/lib/ph-bootstrap.js` — merge updated `issue_tracker` into config and `writeBootstrapArtifacts()` if needed

## Side effects

- Writes: `docs/agents/issue-tracker.md` (only when missing), `.product-hero/product-hero.config.json`
- Reads: repo root, existing `docs/agents/`, config
- Never writes: root `CONTEXT.md`, `.product-hero/CONTEXT.md` glossary, Matt `triage-labels.md` / `domain.md` (engineering-only unless user asks)
