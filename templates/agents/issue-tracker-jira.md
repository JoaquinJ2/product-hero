# Issue tracker: Jira

Issues for this repo live in Jira. Use the **Atlassian MCP** server when it is connected in your editor; otherwise use the Jira REST API with credentials you manage outside the agent session.

Set `issue_tracker.workspace_id` in `.product-hero/product-hero.config.json` to your Jira **project key** (e.g. `ACME`).

## Conventions

- **Create an issue**: Atlassian MCP `createJiraIssue` (after HITL `[Y]`). Parent/epic via `parent` when applicable.
- **Read an issue**: Atlassian MCP `getJiraIssue` by key (e.g. `ACME-142`).
- **Search issues**: Atlassian MCP `searchJiraIssuesUsingJql` scoped to project `{{workspace_id}}`.
- **Update / transition**: Atlassian MCP `editJiraIssue` / `transitionJiraIssue` only after HITL `[Y]`.

All ticket titles, descriptions, and acceptance criteria must be in English.

## Tracker refs

Use `jira:ACME-142` in spec frontmatter (`tracker_refs`, `tracker_parent`) and roadmap metadata.

## When a skill says "publish to the issue tracker"

Create a Jira issue in the configured project. Present the HITL consent table first; wait for `[Y]`.

## When a skill says "fetch the relevant ticket"

Read the issue by key via Atlassian MCP. Do not read credential files.
