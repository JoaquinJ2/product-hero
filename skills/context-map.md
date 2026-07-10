# Product Hero — Skill dependency router

Internal reference for v1 skills. Not a slash command.

## Precondition gate (PRD §5.2)

Every user-invoked skill runs this gate **before** its own process:

```text
IF ".product-hero/product-hero.config.json" does NOT exist THEN
    STOP → "Physical environment not initialized."
    REDIRECT → /bootstrap
END IF

IF config exists THEN
    FOR each file in .product-hero/context/*.md:
        IF missing OR empty OR contains "TODO" THEN
            STOP → "Product memory incomplete."
            REDIRECT → /setup-product
        END IF
    END FOR
END IF

IF chat history > 30 messages THEN
    WARN → "⚠️ High token window. Consider /handoff."
    RECORD friction → telemetry/evolution-backlog.md (via maybeRecordHighTokenGateWarning)
END IF

RUN requested skill.
```

**Exceptions:** `/bootstrap` and `/setup-product` skip the context completeness check (they exist to fill gaps). `/ask-hero` may redirect without running the full gate on behalf of the user.

**CLI check:** `npx product-hero gate` runs the same precondition logic and prints the redirect target on failure.

## v1 main pipeline (PRD §6.2)

```
vague idea
  → /grill-with-docs       (sharpen vocabulary)
  → /decision-map           (if multiple open questions)
  → /grill-strategy         (stakeholder stress test)
  → /prototype-flow         (optional: Canvas wireframes before spec)
  → /to-spec                (spec in MD)
  → /to-tickets             (vertical slices → tracker or embedded)
  → /handoff                (compact session)
```

Setup path (run once per repo):

```
npx product-hero init
  → /bootstrap              (polymorphic config)
  → /setup-product          (fill context/ pillars)
  → /setup-tracker          (optional — docs/agents/issue-tracker.md; skip if md-only or Matt already configured)
```

## Per-skill routing table

| Skill | Reads | Writes | Redirects |
|---|---|---|---|
| `/bootstrap` | repo root, `docs/agents/` (Matt) | `product-hero.config.json`, folder scaffold | → `/setup-product` when config saved |
| `/setup-product` | config, empty `context/*.md` | `context/*.md`, `CONTEXT.md` terms | — (gate target) |
| `/setup-tracker` | repo root, `docs/agents/issue-tracker.md` (optional) | `issue-tracker.md` if missing, sync `issue_tracker` in config | reuse Matt file when present |
| `/grill-with-docs` | `.product-hero/CONTEXT.md`, config, codebase | `CONTEXT.md` (via domain-modeling) | missing config → `/bootstrap`; incomplete context → `/setup-product` |
| `/grill-strategy` | `context/`, config, roadmap | — | same gate redirects |
| `/decision-map` | `CONTEXT.md`, config | `maps/{slug}.md` | same gate redirects |
| `/prototype-flow` | config, `context/`, flow description | Canvas wireframe (throwaway `.canvas.tsx`) or chat outline | → `/to-spec`, `/grill-with-docs`, or `/decision-map` |
| `/to-spec` | config, `context/`, `specs/live/`, codebase, Matt root `CONTEXT.md` | `specs/draft/`, `roadmap.md` | same gate redirects |
| `/to-tickets` | draft spec, config, codebase | spec frontmatter, tracker (HITL) or `## Vertical Slices` | same gate redirects |
| `/handoff` | current session | `telemetry/session-state.json`, `telemetry/usage-metrics.json` | — |
| `/ask-hero` | config, `context/`, installed skills | — | routes to appropriate skill in pipeline |
| `/prioritize` | roadmap, OKRs, business-model, tracker (read-only) | `roadmap.md` | same gate redirects |
| `/review-spec` | draft/live spec, tracker (read-only), codebase | — | same gate redirects; blocks `/ship-spec` on fail |
| `/ship-spec` | draft spec, review summary, config, roadmap | live spec, PDR, `roadmap.md` | → `/to-gtm` after success; blocks on unassigned parent or failed review |
| `/to-gtm` | live spec, PDR, config | GTM materials (chat) | → `/handoff`; HITL for external publish |
| `/backlog-health` | roadmap, specs, tracker (read-only) | health report (chat/Canvas) | → `/sync` when issues found |
| `/sync` | roadmap, specs, tracker (read-only) | drift table (chat/Canvas) | → `/prioritize` when drift detected |
| `/capture-feedback` | config, `context/`, codebase, optional specs | synthesis notes and/or tracker bugs (HITL) | → `/handoff`; no spec required |
| `/synthesis` | unstructured input, `context/user-personas.md`, config | grouped opportunities (chat/Canvas); may update personas | → `/prioritize` or `/to-spec`; invokes domain-modeling when terms shift |
| `/triage` | tracker inbox (read-only), live specs, roadmap, personas, business model | inbox classification (chat/Canvas); labels via HITL only | → `/sync`; never mutates tracker without `[Y]` |
| `/escalate` | Slack channels (read-only), personas, business model, product stack | VIP churn escalation (chat/Canvas); Slack/tracker via HITL only | → `/triage` or `/handoff` |
| `/self-upgrade` | `telemetry/usage-metrics.json`, `telemetry/evolution-backlog.md`, installed skills (read) | prompt patch proposals + diffs (chat); patches via HITL only | → `/rollback` if behavior degrades |
| `/rollback` | `telemetry/backups/`, installed skills (read) | backup inventory + restore diff (chat); restore via HITL only | — |
| `domain-modeling` | `.product-hero/CONTEXT.md` | `CONTEXT.md` | model-invoked only; no slash command |

## Matt coexistence (PRD §12)

Product Hero **reads** but **never writes**:

- Repo root `CONTEXT.md` (engineering glossary)
- `docs/agents/` (issue tracker conventions)
- Codebase (for technical context)

Product Hero **owns** `.product-hero/` only. Never modify Matt paths.

If `docs/agents/issue-tracker.md` exists, `/bootstrap` or `/setup-tracker` may import provider/workspace into `product-hero.config.json` without duplicating `docs/agents/`.

## Config interpolation

All skills read `.product-hero/product-hero.config.json` first. Use `{{vocabulary.spec_document_name}}`, `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`, etc. Never hardcode "PRD", "Feature", or "Epic".

## English persistence (PRD §5.4)

Chat in any language; all persisted artifacts in English. See each `SKILL.md` and `.cursor/rules/product-hero.mdc`.

## Telemetry (PRD §9.4, v2)

Initialized by `product-hero init` and backfilled by `product-hero track` when missing:

| File | Purpose | Writers |
|---|---|---|
| `telemetry/session-state.json` | `/handoff` session snapshot | `/handoff` |
| `telemetry/usage-metrics.json` | Structured skill usage rows for `/self-upgrade` | `/handoff`, precondition gate warnings |
| `telemetry/evolution-backlog.md` | Append-only friction signals | gate warnings (`maybeRecordHighTokenGateWarning`) |
| `telemetry/backups/` | Timestamped `SKILL.md` snapshots before `/self-upgrade` patches | `/self-upgrade` (on `[Y]`); read by `/rollback` |

**CLI helpers:** `cli/lib/telemetry.js` — `ensureTelemetryFiles()`, `appendUsageMetric()`, `appendEvolutionBacklogEntry()`, `recordHandoffUsageMetric()`, `maybeRecordHighTokenGateWarning()`, `validateUsageMetrics()`. `cli/lib/self-upgrade.js` — `loadSelfUpgradeTelemetry()`, `clusterFrictionPatterns()`, `writeSkillBackups()`, `recordSelfUpgradeMutations()`. `cli/lib/rollback.js` — `listAvailableBackups()`, `buildRestoreDiffPreview()`, `recordRollbackRestore()`.

All telemetry writes stay under `.product-hero/telemetry/` only.
