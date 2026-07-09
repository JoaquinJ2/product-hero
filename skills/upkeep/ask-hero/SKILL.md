---
name: ask-hero
description: Router skill — translates user intent into the right Product Hero v1 pipeline command without auto-executing skills.
---

# Ask Hero

Help the user find the right skill for their current need.

## English persistence

The user may chat in any language. Any artifacts written as a result of routing must be in English.

## Config first

Read `.product-hero/product-hero.config.json` to tailor recommendations to `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`, and `{{vocabulary.spec_document_name}}`.

## Preconditions

Light gate via `resolveAskHeroRouting()`:

- Missing `.product-hero/` or config → recommend `npx product-hero init` then redirect to `/bootstrap`
- Bootstrapped config but incomplete `context/` → redirect to `/setup-product`
- Otherwise map intent to the v1 pipeline

See `skills/context-map.md` for the full dependency router.

## v1 main pipeline (PRD §6.2)

```
vague idea
  → /grill-with-docs       (sharpen vocabulary)
  → /decision-map           (if multiple open questions)
  → /grill-strategy         (stakeholder stress test)
  → /to-spec                (spec in MD)
  → /to-tickets             (vertical slices → tracker or embedded)
  → /handoff                (compact session)
```

Use `buildV1PipelineSummary()` when explaining where the user is in the flow.

## Process

1. Understand what the user wants (discover, shape, spec, tickets, upkeep, resume).
2. Check initialization state with `resolveAskHeroRouting()`.
3. If `telemetry/session-state.json` exists, mention resumable context from the prior `/handoff`.
4. Map intent to a recommended skill with `routeUserIntent()` / `buildRoutingRecommendation()`.
5. Explain why that skill fits using config vocabulary.
6. **Ask for confirmation before running any recommended skill.** `/ask-hero` never auto-executes other skills.
7. Optionally consult `~/.product-hero/global-registry.json` via `loadGlobalSkillRegistry()` for globally installed skills not present in the active project (for example v1.1 skills like `/prioritize`).

## Intent routing

| User need | Recommended skill |
|---|---|
| Not initialized | `npx product-hero init` + `/bootstrap` |
| Empty context pillars | `/setup-product` |
| Vague idea / domain fuzziness | `/grill-with-docs` |
| Multiple open strategic questions | `/decision-map` |
| Stakeholder / ROI / debt / frustration validation | `/grill-strategy` |
| Ready to document | `/to-spec` |
| Ready to break down | `/to-tickets` |
| End of session | `/handoff` |

## Implementation helpers

When scripting or automating routing, use the package library (do not duplicate logic):

- `cli/lib/ask-hero.js` — `V1_MAIN_PIPELINE`, `routeUserIntent()`, `resolveAskHeroRouting()`, `buildRoutingRecommendation()`, `buildV1PipelineSummary()`, `loadGlobalSkillRegistry()`, `findGlobalSkillsNotInProject()`
- `cli/lib/gate.js` — `runPreconditionGate()` for bootstrap/setup-product redirects
- `cli/lib/handoff.js` — `readSessionState()` when resuming a prior session
- `cli/lib/interpolate.js` — `interpolate()` for `{{core_entities.*}}` and `{{vocabulary.*}}` in recommendations

All routing helpers return `requiresConfirmation: true`.

## Side effects

- Writes: none (router only)
- Reads: config, `context/`, `skills/context-map.md`, `telemetry/session-state.json` if present, optional `~/.product-hero/global-registry.json`
- Never writes: Matt paths, specs, tracker, or other skills' artifacts
