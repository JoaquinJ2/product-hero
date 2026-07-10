# Issue tracker: Linear

Issues for this repo live in Linear. Use the **Linear MCP** server when it is connected in your editor.

Set `issue_tracker.workspace_id` in `.product-hero/product-hero.config.json` to your Linear **team key** (e.g. `ENG`) or team UUID.

## Conventions

- **Create an issue**: Linear MCP create-issue tool (after HITL `[Y]`).
- **Read an issue**: Linear MCP fetch by identifier (e.g. `LIN-456`).
- **List open issues**: Linear MCP list/search scoped to the configured team.
- **Update / transition**: Linear MCP update tools only after HITL `[Y]`.

All ticket titles, descriptions, and acceptance criteria must be in English.

## Tracker refs

Use `linear:LIN-456` in spec frontmatter (`tracker_refs`, `tracker_parent`) and roadmap metadata.

## When a skill says "publish to the issue tracker"

Create a Linear issue in the configured team. Present the HITL consent table first; wait for `[Y]`.

## When a skill says "fetch the relevant ticket"

Read the issue by identifier via Linear MCP.
