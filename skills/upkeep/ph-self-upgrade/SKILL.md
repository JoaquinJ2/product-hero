---
name: ph-self-upgrade
description: Analyze telemetry friction and propose HITL-gated SKILL.md prompt patches with timestamped backups.
---

# Self-upgrade

Analyze `telemetry/usage-metrics.json` and `telemetry/evolution-backlog.md`, cluster friction patterns, and propose targeted `SKILL.md` prompt patches (PRD §6.4). Write timestamped backups to `telemetry/backups/` before any change.

## English persistence

The user may chat in any language. Proposal summaries, diff descriptions, and appended prompt text must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` for vocabulary (`{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`).

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/ph-bootstrap` or `/ph-setup-product` when the gate fails.

Requires initialized telemetry files (`usage-metrics.json`, `evolution-backlog.md`) — created by `product-hero init` or `product-hero track`.

## Process

1. Run `runPreconditionGate()` from `cli/lib/gate.js`.
2. Frame the session with `buildSelfUpgradeBrief()`.
3. Load telemetry with `loadSelfUpgradeTelemetry()`.
4. Cluster friction with `clusterFrictionPatterns()` — warned/failed usage metrics plus evolution-backlog signals.
5. Build proposals with `buildPromptImprovementProposals()` — one patch per affected installed `SKILL.md`.
6. Present `buildSelfUpgradeSummaryMarkdown()` and per-patch diffs via `buildPromptPatchDiff()`.
7. Present HITL consent table with `buildSelfUpgradeHitlPlan()`.
8. On explicit `[Y]` only: `recordSelfUpgradeMutations()` — backs up to `telemetry/backups/{timestamp}/` then `applyPromptPatches()`.
9. If the user reports degraded behavior after upgrade, recommend `/ph-rollback`.

## Installed skills root

Patches apply to the **installed** skills directory (package `skills/` tree in this repo, or the path where `npx skills add` installed Product Hero skills in the user's project). Pass `skillsRoot` to CLI helpers — never patch `docs/agents/`, root `CONTEXT.md`, or `.scratch/`.

## Implementation helpers

- `cli/lib/glossary.js` — `assertSkillWritePath()` (shared skill write guard)
- `cli/lib/self-upgrade.js` — `getSelfUpgradeVocabulary()`, `parseEvolutionBacklogEntries()`, `loadSelfUpgradeTelemetry()`, `clusterFrictionPatterns()`, `resolveSkillRelativePath()`, `buildPromptImprovementProposals()`, `buildPromptPatchDiff()`, `buildSelfUpgradeSummaryMarkdown()`, `writeSkillBackups()`, `buildSelfUpgradeHitlPlan()`, `applyPromptPatches()`, `recordSelfUpgradeMutations()`, `buildSelfUpgradeBrief()`, `runSelfUpgrade()` (re-exports `assertSkillWritePath` from glossary)
- `cli/lib/telemetry.js` — `readUsageMetrics()`, `readEvolutionBacklog()`

`runSelfUpgrade()` returns `{ telemetry, clusters, proposals, summary, hitlPlan, nextSkillOnDegradation: "/ph-rollback", backupRequiredBeforeApply: true }`.

## HITL boundary

Present the consent table and diff summary before patching any `SKILL.md`. **Never apply prompt patches** without explicit `[Y]`. Always write `telemetry/backups/` first.

## Side effects

- Writes (after `[Y]` only): installed `SKILL.md` files, `telemetry/backups/{timestamp}/` (+ `manifest.json`)
- Writes (default): none — analysis and proposals in chat only
- Reads: `telemetry/usage-metrics.json`, `telemetry/evolution-backlog.md`, installed skill prompts
- Never writes: specs, roadmap, tracker, engineering-owned paths (`docs/agents/`, root `CONTEXT.md`, `.scratch/`), `.product-hero/` except `telemetry/backups/`

## Degraded behavior

If a self-upgrade patch causes worse skill behavior, recommend `/ph-rollback` to restore from the latest `telemetry/backups/` snapshot.
