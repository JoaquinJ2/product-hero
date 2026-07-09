# Issue tracker: Linear (MCP)

When `issue_tracker.provider` is `linear`, Product Hero skills read and write Linear through MCP (reads) and HITL-gated writes.

## Setup

Run in your repo:

```bash
npx product-hero linear-setup
npx product-hero linear-check
```

`linear-setup` prints connection steps and required env var **names** (no secret values).  
`linear-check` verifies credentials are present without printing them.

## Credentials (LLM-blind)

Store credentials in `.product-hero/.env` (copy from `.env.example`):

- `LINEAR_API_KEY`

Set `issue_tracker.workspace_id` in `product-hero.config.json` to your Linear **team key** (e.g. `ENG`) or team UUID.

The CLI injects credentials at runtime. **The agent must never read or write `.env`.**

## Read operations (MCP)

Skills that reconcile or review tracker state use read-only MCP fetches:

| Skill | What to read |
|---|---|
| `/to-tickets` | Parent issue, team/project context |
| `/prioritize` | Open issues for prioritization context |
| `/sync`, `/backlog-health` | Open issues in `workspace_id` team/project |
| `/review-spec` | Issues linked in `tracker_refs` |
| `/capture-feedback` | Existing bugs for deduplication (optional) |

Fetch: title, status, cycle, parent link, acceptance criteria.

## Write operations (HITL required)

Before creating or updating Linear issues or changing workflow state, present the global consent table and wait for `[Y]`.

| Skill | Write action |
|---|---|
| `/to-tickets` | Create vertical slice issues; update spec `tracker_refs` |
| `/capture-feedback` | Create bug issues from feedback session |

Updates and workflow transitions also require HITL. Use `buildLinearMutationHitlPlan()` then `defaultUpdateLinearIssue()` / `defaultTransitionLinearIssue()` from the CLI after `[Y]`.

All ticket titles and bodies must be in English.

## Tracker refs

Use `linear:LIN-456` in spec frontmatter (`tracker_refs`, `tracker_parent`) and roadmap metadata.

## When a skill says "fetch the relevant ticket"

Use Linear MCP to read the issue by identifier. Do not use GraphQL from the agent session — credentials are CLI-injected only.
