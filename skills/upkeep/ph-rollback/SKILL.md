---
name: ph-rollback
description: Restore degraded skill prompts from telemetry/backups with HITL-gated preview and diff.
---

# Rollback

When `/ph-self-upgrade` degrades skill behavior, restore a prior prompt from `telemetry/backups/` (PRD §6.4). List backups, preview diff against the current installed skill, and restore only after HITL.

## English persistence

The user may chat in any language. Backup listings, diff previews, and confirmation messages must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` for vocabulary (`{{core_entities.delivery_unit}}`).

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/ph-bootstrap` or `/ph-setup-product` when the gate fails.

Requires at least one backup under `telemetry/backups/` (from `/ph-self-upgrade` or a seeded snapshot).

## Process

1. Run `runPreconditionGate()` from `cli/lib/gate.js`.
2. Frame the session with `buildRollbackBrief()`.
3. List backups with `listAvailableBackups()` and present `buildBackupListMarkdown()`.
4. User selects a `timestamp` and `skillRelativePath`.
5. Load backup and current content; preview with `buildRestoreDiffPreview()`.
6. Present HITL consent table via `buildRollbackHitlPlan()`.
7. On explicit `[Y]` only: `recordRollbackRestore()` copies backup → installed skill file.
8. Confirm restored content matches the selected backup snapshot.

## Installed skills root

Restores apply to the **installed** skills directory (package `skills/` tree or the path where Product Hero skills are installed). Pass `skillsRoot` to CLI helpers — never restore into `docs/agents/`, root `CONTEXT.md`, or `.scratch/`.

## Implementation helpers

- `cli/lib/rollback.js` — `deriveSkillName()`, `readBackupManifest()`, `listAvailableBackups()`, `summarizeBackup()`, `buildBackupListMarkdown()`, `readBackupSkillContent()`, `readCurrentSkillContent()`, `buildRestoreDiffPreview()`, `buildRollbackHitlPlan()`, `restoreSkillFromBackup()`, `recordRollbackRestore()`, `buildRollbackBrief()`, `runRollback()`
- `cli/lib/glossary.js` — `assertSkillWritePath()` (shared skill write guard)

`runRollback()` without selection returns `{ backups, listing, requiresSelection: true }`. With `timestamp` + `skillRelativePath`, returns `{ diffPreview, hitlPlan, requiresSelection: false }`.

## HITL boundary

Present the consent table and diff preview before restoring any `SKILL.md`. **Never restore skill files** without explicit `[Y]`.

## Side effects

- Writes (after `[Y]` only): installed `SKILL.md` files (restored from backup)
- Writes (default): none — listing and diff preview in chat only
- Reads: `telemetry/backups/{timestamp}/`, installed skill prompts, `manifest.json`
- Never writes: specs, roadmap, tracker, engineering-owned paths (`docs/agents/`, root `CONTEXT.md`, `.scratch/`), `telemetry/backups/` contents
