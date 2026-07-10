---
name: ph-escalate
description: Monitor Slack support channels for VIP churn risk. Score urgency against PM context and escalate via HITL only.
---

# Escalate

Monitor Slack and support channels for VIP churn risk signals (PRD §6.4). Cross-reference `context/business-model.md`, `context/product-stack.md`, and `context/user-personas.md` to score urgency. Post alerts and create tracker items only after HITL.

## English persistence

The user may chat in any language. Escalation summaries, alert drafts, and tracker titles must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` first:

- `{{core_entities.delivery_unit}}`, `{{vocabulary.user_target}}`
- `client_tiers.tier_1_vip` (legacy: `vip_context.tier_1_vip`)
- `slack_monitoring.support_channels`, `slack_monitoring.alert_channel`
- `issue_tracker.provider` (optional tracker issue on high urgency)

Never hardcode static product terms. Use config vocabulary throughout.

## Slack MCP

Read and write Slack per `docs/agents/slack-mcp.md`. Credentials live in `.product-hero/.env` — **never read or write `.env` in the agent session.**

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/ph-bootstrap` or `/ph-setup-product` when the gate fails.

Requires `slack_monitoring` channels configured (or explicit channel list from the user).

## Process

1. Run `runPreconditionGate()` from `cli/lib/gate.js`.
2. Frame the session with `buildEscalateBrief()`.
3. Fetch support-channel messages read-only with `buildSlackEscalationReadPlan()` / Slack MCP.
4. Normalize payloads with `normalizeSlackMessages()`.
5. Load PM context with `loadEscalationContext()` — personas, business model, product stack, VIP accounts.
6. Score each signal with `scoreEscalationSignal()` / `buildEscalationClassificationRows()`:
   - **VIP elevated** — `tier_1_vip`, persona, or enterprise keyword match
   - **Churn signals** — cancel, renewal risk, competitor, outage language
   - **Product-stack signals** — integration/platform keywords from `product-stack.md`
   - **Urgency** — low / medium / high / critical
7. Present summary via `buildEscalationSummaryMarkdown()`.
8. Prefer **Cursor Canvas** when multiple signals are in scope (`shouldPreferCanvasForEscalate()` + `formatEscalateOutput()`); otherwise markdown.
9. Propose escalations with `buildEscalationHitlPlan()` — Slack alert post and optional tracker issue; apply only after explicit `[Y]` via `recordEscalationMutations()`.
10. Recommend `/ph-triage` for high-urgency VIP churn with a connected tracker, otherwise `/ph-handoff`.

## Canvas vs chat-only

| Situation | Output |
|---|---|
| 3+ signals classified | Canvas-preferred escalation table |
| 1–2 signals or quick review | Markdown summary in chat |

## Implementation helpers

- `cli/lib/escalate.js` — `getEscalateVocabulary()`, `getTier1VipAccounts()`, `buildEscalateBrief()`, `loadEscalationContext()`, `normalizeSlackMessages()`, `scoreEscalationSignal()`, `buildEscalationClassificationRows()`, `buildEscalationSummaryMarkdown()`, `shouldPreferCanvasForEscalate()`, `formatEscalateOutput()`, `buildSlackEscalationReadPlan()`, `buildEscalationHitlPlan()`, `buildEscalationTrackerCommands()`, `recordEscalationMutations()`, `resolveEscalationFollowUpSkill()`, `runEscalate()`
- `cli/lib/slack.js` — `loadSlackEnv()`, `buildSlackReadPlan()`, `buildSlackPostMcpCommand()` (CLI-only credential loading)
- `cli/lib/gate.js` — `runPreconditionGate()`

`runEscalate()` returns `{ readPlan, rows, summary, output, highUrgencyCount, vipCount, nextSkill, alertChannel }`.

## HITL boundary

Present the consent table before posting to Slack or creating tracker items. **Never mutate Slack, tracker, or engineering-owned paths** without explicit `[Y]`.

## Side effects

- Writes: none by default (classification in chat / Canvas)
- Slack writes: alert posts only after HITL `[Y]`, per `docs/agents/slack-mcp.md`
- Tracker writes: optional escalation issues only after HITL `[Y]`
- Reads: config, `context/user-personas.md`, `context/business-model.md`, `context/product-stack.md`, Slack channels (read-only via MCP), `docs/agents/slack-mcp.md`
- Never writes: specs, roadmap, engineering-owned paths (`docs/agents/` except reading), root `CONTEXT.md`, `.scratch/`, external tracker or Slack (without HITL)
