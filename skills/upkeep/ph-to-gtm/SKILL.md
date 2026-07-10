---
name: ph-to-gtm
description: Generate go-to-market materials from a live spec — public changelog, sales brief, and marketing copy. Typically invoked after /ph-ship-spec.
---

# To GTM

Generate customer-facing launch materials from the **live** `{{vocabulary.spec_document_name}}` and linked PDR context.

## English persistence

The user may chat in any language. Changelog entries, sales briefs, and marketing copy must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` first:

- `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`
- `{{vocabulary.spec_document_name}}`, `{{vocabulary.user_target}}`

Never hardcode static terms like "PRD" or "Feature". Use config vocabulary throughout generated copy.

## Preconditions

Run the standard gate in `skills/context-map.md`. Requires a **live spec** for the target `{{core_entities.delivery_unit}}` — run `/ph-ship-spec` first if the spec is still in draft. Redirect to `/ph-bootstrap` or `/ph-setup-product` when the gate fails.

Can run **standalone** after ship or when **chained from `/ph-ship-spec`** (pass `pdrRelativePath` and `shipDate` from the ship result).

## Process

1. Run `runPreconditionGate()` from `cli/lib/gate.js`.
2. Load context with `loadGtmContext()` — live spec, optional PDR, extracted source material (`readOnly: true`).
3. Frame generation with `buildGtmBrief()`.
4. Build materials with `buildGtmMaterialsDocument()`:
   - **Public changelog** — what's new and why it matters (`buildChangelogEntry()`)
   - **Sales brief** — problem, solution, value, talk track (`buildSalesBrief()`)
   - **Marketing copy** — headline, body, proof points, CTA (`buildMarketingCopy()`)
5. Present the full document in chat for copy-paste into customer-facing channels.
6. When publishing externally, present `buildExternalPublishHitlPlan()` and wait for explicit `[Y]` before mutating changelog sites, CRM, email, or social channels.
7. Recommend `/ph-handoff` to close the session (`nextSkill: "/ph-handoff"`).

## Output format

```markdown
# Go-to-market materials: login-sso

## Public changelog
### Enterprise SSO
...

## Sales brief
...

## Marketing copy
...
```

Materials are **read-only** toward specs and roadmap unless the user explicitly requests edits via HITL.

## Implementation helpers

When scripting or automating GTM generation, use the package library (do not duplicate logic):

- `cli/lib/to-gtm.js` — `loadGtmContext()`, `extractGtmSourceMaterial()`, `buildGtmBrief()`, `buildGtmMaterialsDocument()`, `buildChangelogEntry()`, `buildSalesBrief()`, `buildMarketingCopy()`, `buildExternalPublishHitlPlan()`, `parseGtmMaterialsDocument()`, `assertLiveSpecReady()`, `findPdrForDeliveryUnit()`
- `cli/lib/to-spec.js` — `findLiveSpec()`, `parseSpecFrontmatter()`
- `cli/lib/gate.js` — `runPreconditionGate()` before generation
- `cli/lib/interpolate.js` — `interpolate()` for `{{core_entities.*}}` and `{{vocabulary.*}}` templates

`buildGtmMaterialsDocument()` returns chat-ready copy with `nextSkill: "/ph-handoff"`.

## External publish boundary

`/ph-to-gtm` generates drafts only. Use `buildExternalPublishHitlPlan()` before posting to release notes, sales enablement tools, or marketing channels. **Never publish externally** without explicit HITL consent.

## Side effects

- Writes: none (GTM materials presented in chat for copy-paste)
- Reads: live spec, PDR, config, optional roadmap context
- Never writes: specs, roadmap, PDR, tracker, engineering-owned paths (`docs/agents/`, root `CONTEXT.md`, `.scratch/`), external channels (without HITL)
