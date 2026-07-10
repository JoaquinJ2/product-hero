# Product Hero — Skill dependency router

Internal reference for v1 skills. Not a slash command.

## Precondition gate (PRD §5.2)

Every user-invoked skill runs this gate **before** its own process:

```text
IF ".product-hero/product-hero.config.json" does NOT exist THEN
    STOP → "Physical environment not initialized."
    REDIRECT → /ph-bootstrap
END IF

IF config exists THEN
    FOR each file in .product-hero/context/*.md:
        IF missing OR empty OR contains "TODO" THEN
            STOP → "Product memory incomplete."
            REDIRECT → /ph-setup-product
        END IF
    END FOR
END IF

IF chat history > 30 messages THEN
    WARN → "⚠️ High token window. Consider /ph-handoff."
    RECORD friction → telemetry/evolution-backlog.md (via maybeRecordHighTokenGateWarning)
END IF

RUN requested skill.
```

**Exceptions:** `/ph-bootstrap` and `/ph-setup-product` skip the context completeness check (they exist to fill gaps). `/ph` may redirect without running the full gate on behalf of the user.

**CLI check:** `npx product-hero gate` runs the same precondition logic and prints the redirect target on failure.

## v1 main pipeline (PRD §6.2)

```
vague idea
  → /ph-grill-docs       (sharpen vocabulary)
  → /ph-decision-map           (if multiple open questions)
  → /ph-grill-strategy         (stakeholder stress test)
  → /ph-prototype-flow         (optional: Canvas wireframes before spec)
  → /ph-to-spec                (spec in MD)
  → /ph-to-tickets             (vertical slices → tracker or embedded)
  → /ph-handoff                (compact session)
```

Setup path (run once per repo):

```
npx product-hero init
  → /ph-bootstrap              (polymorphic config)
  → /ph-setup-product          (fill context/ pillars)
  → /ph-setup-tracker          (optional — scaffold docs/agents/ when missing; skip if md-only)
```

## Per-skill routing table

| Skill | Reads | Writes | Redirects |
|---|---|---|---|
| `/ph-bootstrap` | repo root, `docs/agents/` (optional) | `product-hero.config.json`, folder scaffold | → `/ph-setup-product` when config saved |
| `/ph-setup-product` | config, empty `context/*.md` | `context/*.md`, `CONTEXT.md` terms | — (gate target) |
| `/ph-setup-tracker` | repo root, `docs/agents/` (optional) | `issue-tracker.md`, `triage-labels.md`, `domain-pm.md` if missing; sync `issue_tracker` in config | reuse existing agent docs when present |
| `/ph-grill-docs` | `.product-hero/CONTEXT.md`, config, codebase | `CONTEXT.md` (via domain-modeling) | missing config → `/ph-bootstrap`; incomplete context → `/ph-setup-product` |
| `/ph-grill-strategy` | `context/`, config, roadmap | — | same gate redirects |
| `/ph-decision-map` | `CONTEXT.md`, config | `maps/{slug}.md` | same gate redirects |
| `/ph-prototype-flow` | config, `context/`, flow description | Canvas wireframe (throwaway `.canvas.tsx`) or chat outline | → `/ph-to-spec`, `/ph-grill-docs`, or `/ph-decision-map` |
| `/ph-to-spec` | config, `context/`, `specs/live/`, codebase, optional root `CONTEXT.md` | `specs/draft/`, `roadmap.md` | same gate redirects |
| `/ph-to-tickets` | draft spec, config, codebase, `docs/agents/` | spec frontmatter, tracker (HITL) or `## Vertical Slices` | same gate redirects |
| `/ph-review-spec` | draft/live spec, tracker (read-only), codebase | — | PM verifies **dev delivery** against spec; blocks `/ph-ship-spec` on fail |
| `/ph-handoff` | current session | `telemetry/session-state.json`, `telemetry/usage-metrics.json` | — |
| `/ph` | config, `context/`, installed skills | — | routes to appropriate skill in pipeline |
| `/ph-prioritize` | roadmap, OKRs, business-model, tracker (read-only) | `roadmap.md` | same gate redirects |
| `/ph-ship-spec` | draft spec, review summary, config, roadmap | live spec, PDR, `roadmap.md` | → `/ph-to-gtm` after success; blocks on unassigned parent or failed review |
| `/ph-to-gtm` | live spec, PDR, config | GTM materials (chat) | → `/ph-handoff`; HITL for external publish |
| `/ph-backlog-health` | roadmap, specs, tracker (read-only) | health report (chat/Canvas) | → `/ph-sync` when issues found |
| `/ph-sync` | roadmap, specs, tracker (read-only) | drift table (chat/Canvas) | → `/ph-prioritize` when drift detected |
| `/ph-capture-feedback` | config, `context/`, codebase, optional specs | ph-synthesis notes and/or tracker bugs (HITL) | → `/ph-handoff`; no spec required |
| `/ph-synthesis` | unstructured input, `context/user-personas.md`, config | grouped opportunities (chat/Canvas); may update personas | → `/ph-prioritize` or `/ph-to-spec`; invokes domain-modeling when terms shift |
| `/ph-triage` | tracker inbox (read-only), live specs, roadmap, personas, business model | inbox classification (chat/Canvas); labels via HITL only | → `/ph-sync`; never mutates tracker without `[Y]` |
| `/ph-escalate` | Slack channels (read-only), personas, business model, product stack | VIP churn escalation (chat/Canvas); Slack/tracker via HITL only | → `/ph-triage` or `/ph-handoff` |
| `/ph-self-upgrade` | `telemetry/usage-metrics.json`, `telemetry/evolution-backlog.md`, installed skills (read) | prompt patch proposals + diffs (chat); patches via HITL only | → `/ph-rollback` if behavior degrades |
| `/ph-rollback` | `telemetry/backups/`, installed skills (read) | backup inventory + restore diff (chat); restore via HITL only | — |
| `ph-domain-modeling` | `.product-hero/CONTEXT.md` | `CONTEXT.md` | model-invoked only; no slash command |

## Optional engineering context (PRD §12)

Product Hero is **standalone for PM work**. Engineering agent docs are optional neighbors:

| Path | Product Hero access |
|---|---|
| Repo root `CONTEXT.md` | Read-only — technical glossary |
| `docs/agents/domain.md` | Read-only if present |
| `docs/agents/issue-tracker.md` | Read + write only via `/ph-setup-tracker` when **missing**; never overwrite |
| `docs/agents/triage-labels.md` | Scaffold when missing; never overwrite |
| `docs/agents/domain-pm.md` | Scaffold when missing; never overwrite |
| Codebase | Read for shaping and ticket seams |

Product Hero **owns** `.product-hero/` only. Never overwrite existing `docs/agents/` files.

If `docs/agents/issue-tracker.md` exists, `/ph-bootstrap` or `/ph-setup-tracker` may import provider/workspace into `product-hero.config.json` without duplicating agent docs.

## Config interpolation

All skills read `.product-hero/product-hero.config.json` first. Use `{{vocabulary.spec_document_name}}`, `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`, etc. Never hardcode "PRD", "Feature", or "Epic".

## English persistence (PRD §5.4)

Chat in any language; all persisted artifacts in English. See each `SKILL.md` and `.cursor/rules/product-hero.mdc`.

## Telemetry (PRD §9.4, v2)

Initialized by `product-hero init` and backfilled by `product-hero track` when missing:

| File | Purpose | Writers |
|---|---|---|
| `telemetry/session-state.json` | `/ph-handoff` session snapshot | `/ph-handoff` |
| `telemetry/usage-metrics.json` | Structured skill usage rows for `/ph-self-upgrade` | `/ph-handoff`, precondition gate warnings |
| `telemetry/evolution-backlog.md` | Append-only friction signals | gate warnings (`maybeRecordHighTokenGateWarning`) |
| `telemetry/backups/` | Timestamped `SKILL.md` snapshots before `/ph-self-upgrade` patches | `/ph-self-upgrade` (on `[Y]`); read by `/ph-rollback` |

**CLI helpers:** `cli/lib/telemetry.js` — `ensureTelemetryFiles()`, `appendUsageMetric()`, `appendEvolutionBacklogEntry()`, `recordHandoffUsageMetric()`, `maybeRecordHighTokenGateWarning()`, `validateUsageMetrics()`. `cli/lib/self-upgrade.js` — `loadSelfUpgradeTelemetry()`, `clusterFrictionPatterns()`, `writeSkillBackups()`, `recordSelfUpgradeMutations()`. `cli/lib/rollback.js` — `listAvailableBackups()`, `buildRestoreDiffPreview()`, `recordRollbackRestore()`.

All telemetry writes stay under `.product-hero/telemetry/` only.
