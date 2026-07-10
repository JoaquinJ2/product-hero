---
name: ph-setup-tracker
description: Configure where tickets live — scaffold docs/agents/issue-tracker.md, triage-labels.md, and domain-pm.md when missing. Reuses existing agent docs when present.
---

# Setup Tracker

Scaffold **where tickets live** for Product Hero (`/ph-to-tickets`, `/ph-capture-feedback`, `/ph-sync`, etc.) under `docs/agents/`.

Product Hero is **standalone** — no engineering skill setup is required. When engineering agent docs already exist in the repo, reuse them read-only; never overwrite.

## English persistence

The user may chat in any language. `docs/agents/*` and config updates must be written in English.

## Preconditions

Requires `npx product-hero init` and `/ph-bootstrap` (`.product-hero/product-hero.config.json` exists). Skip the context gate.

## Process

### 1. Explore

Run `readTrackerSetupState()` and `readAgentDocsState()` from `cli/lib/setup-tracker.js`.

Also check:

- `git remote -v` — GitHub, GitLab, or other?
- `docs/agents/issue-tracker.md`, `triage-labels.md`, `domain-pm.md` — already there?
- `AGENTS.md` / `CLAUDE.md` — existing Issue tracker section?

Optional: `npx product-hero matt-info` when engineering docs may already exist (read-only import).

### 2. Reuse if already configured

**If agent docs already exist:**

- Do **not** overwrite or recreate them.
- Tell the user which files were reused.
- Sync `issue_tracker` in `.product-hero/product-hero.config.json` from `issue-tracker.md` using `buildIssueTrackerConfig()`.
- Run `npx product-hero validate`. Done.

### 3. Interview (only when missing)

If `issue-tracker.md` is missing, walk the user through **one decision at a time**:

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

Show draft agent docs before writing. Present HITL consent table; wait for `[Y]`.

**Templates** (`cli/lib/setup-tracker.js`):

| File | Template |
|---|---|
| `issue-tracker.md` | `templates/agents/issue-tracker-{provider}.md` |
| `triage-labels.md` | `templates/agents/triage-labels.md` |
| `domain-pm.md` | `templates/agents/domain-pm.md` |

Then:

1. Create `docs/agents/` if needed.
2. Call `writeMissingAgentDocs(repoRoot, { provider, workspaceId, approved: true })` — writes only missing files.
3. Update `.product-hero/product-hero.config.json` → `issue_tracker` via `buildIssueTrackerConfig()`.
4. **Optional:** If `AGENTS.md` or `CLAUDE.md` exists and has no Issue tracker line, add a one-liner under `## Agent skills` pointing to `docs/agents/issue-tracker.md` (use `defaultAgentsIssueTrackerSummary()`).
5. Run `npx product-hero validate`.

### 5. Done

Tell the user:

- Product Hero skills will read/write tickets per `docs/agents/issue-tracker.md`.
- Triage labels are defined in `docs/agents/triage-labels.md`.
- PM domain boundaries are in `docs/agents/domain-pm.md`.
- They can edit any `docs/agents/` file directly anytime.

Suggest `/ph-to-spec` or `/ph-to-tickets` next when a tracker is connected.

## Implementation helpers

- `cli/lib/setup-tracker.js` — `readTrackerSetupState()`, `readAgentDocsState()`, `loadTrackerTemplate()`, `loadStaticAgentTemplate()`, `writeMissingAgentDocs()`, `buildIssueTrackerConfig()`, `defaultAgentsIssueTrackerSummary()`
- `cli/lib/matt-import.js` — `readMattIssueTracker()` (optional read-only import)
- `cli/lib/bootstrap.js` — merge updated `issue_tracker` into config

## Side effects

- Writes: `docs/agents/issue-tracker.md`, `triage-labels.md`, `domain-pm.md` (only when missing, HITL)
- Reads: repo root, existing `docs/agents/`, config
- Never overwrites: existing `docs/agents/` files, root `CONTEXT.md`, `.product-hero/CONTEXT.md` glossary
