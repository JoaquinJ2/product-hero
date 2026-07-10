---
name: ph-to-spec
description: Generate or iterate a polymorphic spec in specs/draft/. Uses live specs as baseline when they exist.
---

# To Spec

Write or iterate a `{{vocabulary.spec_document_name}}` for a `{{core_entities.delivery_unit}}` in draft specs folder.

## English persistence

The user may chat in any language. The full spec body and frontmatter values must be written in English.

## Config first

Read `.product-hero/product-hero.config.json`. Paths from `folder_mapping.delivery_specs_draft` and `folder_mapping.delivery_specs_live`. Never hardcode "PRD".

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/ph-bootstrap` or `/ph-setup-product` if preconditions fail.

## Process

1. Read config, all `context/*.md`, and `.product-hero/CONTEXT.md`.
2. Read optional root `CONTEXT.md` and explore codebase for technical constraints (read only).
3. Determine `parent_unit` and `delivery_unit` slugs; use `_unassigned/` bucket only when parent is genuinely unclear.
4. If a live spec exists for this unit, enter **iteration mode** — read live as baseline, write changes to draft only (never mutate `specs/live/`).
5. Invoke **domain-modeling** (`skills/ph-domain-modeling/SKILL.md`) for any new terms introduced in the spec; update `.product-hero/CONTEXT.md` inline.
6. Write spec to `{folder_mapping.delivery_specs_draft}/{parent_unit}/{delivery-unit}.md` with YAML frontmatter (`delivery_unit`, `parent_unit`, optional `tracker_refs`).
7. Promote entry in `roadmap.md` from Next → Now when the delivery unit was queued in Next.
8. Suggest `/ph-to-tickets` for vertical slices.

## Iteration mode

When `detectSpecAuthoringMode()` reports `iterate`:

- Load the live spec as baseline context for the interview.
- Apply requested changes to the draft copy only.
- Keep `status: draft` in frontmatter until `/ph-ship-spec` promotes to live.

## Tracker boundary

Specs are **always** local MD. Never publish spec body, problem statements, or acceptance criteria to Jira/Linear/GitHub. Tracker refs belong in frontmatter only and are populated later by `/ph-to-tickets` (HITL).

## Implementation helpers

When scripting or automating spec authoring, use the package library (do not duplicate logic):

- `cli/lib/to-spec.js` — `resolveDraftSpecPath()`, `detectSpecAuthoringMode()`, `buildSpecDocument()`, `promoteRoadmapNextToNow()`, `writeDraftSpec()`
- `cli/lib/glossary.js` — `assertProductHeroWritePath()` before any write under `.product-hero/`
- `cli/lib/interpolate.js` — `interpolate()` for `{{vocabulary.*}}` templates after config is loaded

`writeDraftSpec()` returns `{ nextSkill: "/ph-to-tickets", mode, draftRelativePath, roadmapUpdated }`.

## Side effects

- Writes: `{folder_mapping.delivery_specs_draft}/`, `roadmap.md`, optionally `.product-hero/CONTEXT.md`
- Reads: config, `context/`, `{folder_mapping.delivery_specs_live}/`, codebase, Matt `CONTEXT.md`
- Never writes: `{folder_mapping.delivery_specs_live}/`, `docs/agents/`, root `CONTEXT.md`, `.scratch/`, external tracker
