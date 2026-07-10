# Slack (MCP)

When `slack_monitoring` is configured in `product-hero.config.json`, Product Hero skills read and write Slack through MCP. Reads are default; writes require HITL.

## Setup

1. Add optional monitoring config to `.product-hero/product-hero.config.json`:

```json
"slack_monitoring": {
  "enabled": true,
  "support_channels": ["#vip-support", "#customer-success"],
  "alert_channel": "#product-alerts"
}
```

2. Copy env var **names** from `.product-hero/.env.example` into `.product-hero/.env` and set values locally.

3. Connect the Slack MCP server in Cursor per your workspace MCP settings.

## Credentials (LLM-blind)

Store credentials in `.product-hero/.env`:

- `SLACK_BOT_TOKEN` (required)
- `SLACK_TEAM_ID` (optional workspace hint)

The CLI injects credentials at runtime. **The agent must never read or write `.env`.**

## Read operations (MCP)

| Skill | What to read |
|---|---|
| `/ph-escalate` | Recent messages and thread replies in `slack_monitoring.support_channels` |

Use MCP read tools only. Typical window: last 48 hours of support-channel activity.

Fetch: channel, message text, author, permalink, thread context, timestamps.

## Write operations (HITL required)

Before posting alert messages or creating tracker items from Slack signals, present the global consent table and wait for `[Y]`.

| Skill | Write action |
|---|---|
| `/ph-escalate` | Post VIP churn alert to `slack_monitoring.alert_channel` |
| `/ph-escalate` | Create tracker issue for high-urgency VIP churn (when tracker connected) |

Use `buildEscalationHitlPlan()` then `recordEscalationMutations()` from the CLI after `[Y]`. The CLI returns MCP/tracker commands — the agent does not call Slack REST directly.

All alert text and tracker titles must be in English.

## Scoring context

`/ph-escalate` cross-references each signal against:

- `context/business-model.md` — churn and renewal language
- `context/product-stack.md` — integration and platform keywords
- `context/user-personas.md` — VIP persona signals
- `client_tiers.tier_1_vip` — named strategic accounts

## Follow-up skills

- High-urgency VIP churn with a connected tracker → `/ph-triage`
- Monitoring-only session or low urgency → `/ph-handoff`

## When a skill says "read Slack support channels"

Use Slack MCP read tools documented above. Do not use the Web API from the agent session — credentials are CLI-injected only.
