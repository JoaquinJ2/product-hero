---
name: ph-prototype-flow
description: Explore user flows and wireframes in Cursor Canvas before committing to a formal spec. Throwaway PM prototype, not production code.
---

# Prototype Flow

Explore screen sequences and wireframes for a `{{core_entities.delivery_unit}}` before writing a formal `{{vocabulary.spec_document_name}}` (PRD §6.4). Adapt Matt `/prototype` for PM context.

## English persistence

The user may chat in any language. All prototype screen labels, button copy, and wireframe text must be written in English.

## Config first

Read `.product-hero/product-hero.config.json` first:

- `{{core_entities.delivery_unit}}`, `{{core_entities.parent_unit}}`
- `{{vocabulary.user_target}}`, `{{vocabulary.spec_document_name}}`

Never hardcode static terms like "PRD" or "Feature". Use config vocabulary throughout.

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/ph-bootstrap` or `/ph-setup-product` when the gate fails.

## Process

1. Run `runPreconditionGate()` from `cli/lib/gate.js`.
2. Frame the session with `buildPrototypeFlowBrief()`.
3. Capture the flow the PM wants to explore (screen sequence, actors, key states).
4. Parse the description with `parseFlowInput()` and `buildFlowPrototypePlan()`.
5. Choose output mode using `buildCanvasVsChatGuidance()` and `shouldPreferCanvasForFlow()`:
   - **Canvas** — multi-screen flows, navigation exploration, layout questions (preferred when ≥2 screens).
   - **Chat-only** — single screen, copy tweaks, or lightweight outline.
6. When Canvas is preferred, create a throwaway `.canvas.tsx` wireframe per the Cursor Canvas skill (`canvases/` directory, `cursor/canvas` imports only). Use `buildCanvasArtifactSpec()` for filename and English label guidance.
7. When Canvas is not appropriate, present `buildChatOnlyFlowOutline()` in chat.
8. Review open questions with the PM; do not resolve strategic forks silently.
9. Recommend the next skill with `suggestNextSkill()`:
   - `/ph-grill-docs` when vocabulary or entity boundaries are still fuzzy
   - `/ph-decision-map` when multiple strategic questions remain open
   - `/ph-to-spec` when the flow is ready to formalize

## Canvas vs chat-only

| Situation | Output |
|---|---|
| Two or more screens, navigation, layout | Cursor Canvas (`.canvas.tsx`) |
| Single screen or copy-only tweak | Chat markdown via `buildChatOnlyFlowOutline()` |
| Canvas unavailable | Fall back to markdown outline |

Canvas artifacts are **throwaway** — never commit production feature code to the repo as part of this skill.

## Implementation helpers

- `cli/lib/prototype-flow.js` — `getPrototypeFlowVocabulary()`, `buildPrototypeFlowBrief()`, `parseFlowInput()`, `buildFlowPrototypePlan()`, `shouldPreferCanvasForFlow()`, `buildCanvasVsChatGuidance()`, `buildCanvasArtifactSpec()`, `buildCanvasRenderHint()`, `buildChatOnlyFlowOutline()`, `formatPrototypeOutput()`, `suggestNextSkill()`, `runPrototypeFlow()`
- `cli/lib/gate.js` — `runPreconditionGate()`
- `cli/lib/interpolate.js` — `interpolate()` for config templates

`runPrototypeFlow()` returns `{ plan, guidance, preferCanvas, output, canvasSpec, nextSkill }`.

## Side effects

- Writes: Cursor Canvas file in workspace `canvases/` only (throwaway wireframe)
- Reads: config, `context/` (especially `user-personas.md`), optional roadmap/spec context
- Never writes: `specs/`, `roadmap.md`, `maps/`, engineering-owned paths (`docs/agents/`, root `CONTEXT.md`, `.scratch/`) without separate explicit HITL
