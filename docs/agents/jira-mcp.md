# Issue tracker: Jira (MCP)

When `issue_tracker.provider` is `jira`, Product Hero skills read and write Jira through MCP (reads) and HITL-gated writes.

## Setup

Run in your repo:

```bash
npx product-hero jira-setup
npx product-hero jira-check
```

`jira-setup` prints connection steps and required env var **names** (no secret values).  
`jira-check` verifies credentials are present without printing them.

## Credentials (LLM-blind)

Store credentials in `.product-hero/.env` (copy from `.env.example`):

- `JIRA_BASE_URL`
- `JIRA_EMAIL`
- `JIRA_API_TOKEN`

Set `issue_tracker.workspace_id` in `product-hero.config.json` to your Jira **project key** (e.g. `ACME`).

The CLI injects credentials at runtime. **The agent must never read or write `.env`.**

## Read operations (MCP)

Skills that reconcile or review tracker state use read-only MCP fetches:

| Skill | What to read |
|---|---|
| `/to-tickets` | Parent issue, project context |
| `/prioritize` | Open issues for prioritization context |
| `/sync`, `/backlog-health` | Open issues in `workspace_id` project |
| `/review-spec` | Issues linked in `tracker_refs` |
| `/capture-feedback` | Existing bugs for deduplication (optional) |

Fetch: summary, status, sprint, parent link, acceptance criteria.

## Write operations (HITL required)

Before creating or updating Jira issues or transitioning status, present the global consent table and wait for `[Y]`.

| Skill | Write action |
|---|---|
| `/to-tickets` | Create vertical slice issues; update spec `tracker_refs` |
| `/capture-feedback` | Create bug issues from feedback session |

Updates and status transitions also require HITL. Use `buildJiraMutationHitlPlan()` then `defaultUpdateJiraIssue()` / `defaultTransitionJiraIssue()` from the CLI after `[Y]`.

All ticket titles and bodies must be in English.

## Tracker refs

Use `jira:ACME-142` in spec frontmatter (`tracker_refs`, `tracker_parent`) and roadmap metadata.

## When a skill says "fetch the relevant ticket"

Use Jira MCP to read the issue by key. Do not use REST from the agent session — credentials are CLI-injected only.
