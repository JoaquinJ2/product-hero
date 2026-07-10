---
name: ph-triage
description: Classify tracker inbox items against live specs and PM context. Elevate VIPs and apply triage labels via HITL only.
---

# Triage

Read the tracker inbox, classify items against live specs and roadmap context, and elevate VIP-related work (PRD §6.4). Classify tracker inbox items for Product Hero delivery work.

## English persistence

The user may chat in any language. Inbox summaries, classification notes, and proposed label changes must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` first:

- `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`
- `{{vocabulary.user_target}}`, `{{vocabulary.spec_document_name}}`
- `issue_tracker.provider`, `client_tiers.tier_1_vip` (legacy: `vip_context.tier_1_vip`)

Never hardcode static terms like "PRD" or "Feature". Use config vocabulary throughout.

## Issue tracker

Read inbox items per `docs/agents/issue-tracker.md`. GitHub first via `gh`; Jira/Linear via MCP helpers documented there. **Never mutate labels without HITL `[Y]`.**

## Triage labels

Map canonical roles to tracker label strings via `docs/agents/triage-labels.md`. Use `loadTriageLabelMap()` — do not invent label names.

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/ph-bootstrap` or `/ph-setup-product` when the gate fails.

Requires a connected tracker (`issue_tracker.provider != none`).

## Process

1. Run `runPreconditionGate()` from `cli/lib/gate.js`.
2. Frame the session with `buildTriageBrief()`.
3. Fetch inbox items read-only with `buildTrackerInboxReadPlan()` (GitHub: `gh issue list ...`).
4. Normalize items with `normalizeGithubInboxItems()` and bucket oldest first:
   - **unlabeled**
   - **needs-triage**
   - **needs-info with activity** (needs-info + comments)
5. Load PM context with `loadTriageContext()` — live specs, roadmap, personas, business model, VIP accounts.
6. Classify each item with `crossReferenceInboxItem()` / `buildTriageClassificationRows()`:
   - **spec-covered** — matches `specs/live/` and/or roadmap tracker ref
   - **unassigned** — no live spec match
   - **VIP elevated** — persona, business-model, or `tier_1_vip` signal
7. Present summary via `buildTriageInboxSummaryMarkdown()`.
8. Prefer **Cursor Canvas** when multiple items are in scope (`shouldPreferCanvasForTriage()` + `formatTriageOutput()`); otherwise markdown.
9. Propose label changes with `buildTriageLabelHitlPlan()`; apply only after explicit `[Y]` via `recordTriageLabelMutations()` and tracker commands from the plan.
10. Recommend `/ph-sync` to verify roadmap ↔ spec ↔ tracker alignment after triage.

## Canvas vs chat-only

| Situation | Output |
|---|---|
| 3+ inbox items classified | Canvas-preferred inbox summary table |
| 1–2 items or quick review | Markdown summary in chat |

## Implementation helpers

- `cli/lib/triage.js` — `getTriageVocabulary()`, `loadTriageLabelMap()`, `buildTriageBrief()`, `buildTrackerInboxReadPlan()`, `normalizeGithubInboxItems()`, `bucketInboxItems()`, `loadTriageContext()`, `detectVipSignals()`, `crossReferenceInboxItem()`, `buildTriageClassificationRows()`, `buildTriageInboxSummaryMarkdown()`, `shouldPreferCanvasForTriage()`, `formatTriageOutput()`, `buildTriageLabelHitlPlan()`, `buildGithubLabelCommands()`, `recordTriageLabelMutations()`, `runTriage()`
- `cli/lib/jira.js` / `cli/lib/linear.js` — `buildJiraReadPlan()` / `buildLinearReadPlan()` for non-GitHub inbox reads
- `cli/lib/reconciliation.js` — `loadReconciliationContext()` for spec/roadmap cross-reference
- `cli/lib/gate.js` — `runPreconditionGate()`

`runTriage()` returns `{ readPlan, buckets, rows, summary, output, vipCount, unassignedCount, nextSkill: "/ph-sync" }`.

## HITL boundary

Present the consent table before adding or removing any tracker label. **Never apply triage labels** without explicit `[Y]`.

## Side effects

- Writes: none by default (classification in chat / Canvas)
- Tracker writes: triage labels only after HITL `[Y]`, per issue-tracker conventions
- Reads: config, `context/user-personas.md`, `context/business-model.md`, `roadmap.md`, `specs/live/`, tracker inbox (read-only), `docs/agents/triage-labels.md`
- Never writes: specs, roadmap, engineering-owned paths (`docs/agents/` except reading), root `CONTEXT.md`, `.scratch/`, external tracker (without HITL)
