---
name: ph-decision-map
description: Create a decision map for complex initiatives. Resolves open questions ticket-by-ticket across sessions in maps/.
---

# Decision Map

Structure multi-question initiatives as a decision map before writing a full spec.

## English persistence

The user may chat in any language. All map content under `{folder_mapping.maps}/` must be written in English.

## Config first

Read `.product-hero/product-hero.config.json`. Use `{{core_entities.delivery_unit}}` and folder paths from `folder_mapping.maps`. Never hardcode map folder names.

## Preconditions

Run the standard gate in `skills/context-map.md`. Redirect to `/ph-bootstrap` or `/ph-setup-product` if preconditions fail.

## Process

1. Read `.product-hero/CONTEXT.md` and config.
2. Identify the initiative slug and list open decisions (unknowns, forks, dependencies).
3. Create or update `{folder_mapping.maps}/{slug}.md` with one section per open question ("ticket").
4. For each ticket: state the question, options, constraints, resolution status, and a concrete **next action** while open.
5. Invoke **domain-modeling** (`skills/ph-domain-modeling/SKILL.md`) when vocabulary decisions arise; update `.product-hero/CONTEXT.md` inline.
6. Work one ticket at a time; support handoff between sessions (`/ph-handoff`).
7. When all tickets are resolved, recommend `/ph-grill-strategy` or `/ph-to-spec`.

## Map format

Each map file includes YAML frontmatter (`initiative`, `status`, `open_tickets`, `resolved_tickets`, `updated`), a **Session handoff** summary, and one `## {ticket-id}: {title}` section per decision ticket.

Ticket sections follow the PRD appendix B shape:

- `Blocked by`, `Status` (`open` | `resolved`), `Type`
- `### Question`, `### Answer` (`(pending)` while open), `### Next action` (concrete step while open; `—` when resolved)

Use `buildDecisionMapDocument()` for new maps and `updateDecisionTicket()` when closing a ticket across sessions.

## Multi-session handoff

- Keep the **Session handoff** block current: last focus, resume instruction, open/resolved counts, and next action.
- Unresolved tickets stay `Status: open` with an explicit next action so `/ph-handoff` can reference them in `telemetry/session-state.json`.
- When resuming, read the existing map first; do not recreate tickets that already exist.

## Tracker boundary

Decision maps are **always** local MD under `.product-hero/`. Never publish map content or decision tickets to Jira/Linear/GitHub. External tracker work happens later via `/ph-to-tickets` (HITL) after a spec exists.

## Implementation helpers

When scripting or automating decision mapping, use the package library (do not duplicate logic):

- `cli/lib/ph-decision-map.js` — `resolveMapPath()`, `buildDecisionMapDocument()`, `parseDecisionTickets()`, `summarizeDecisionMap()`, `buildHandoffSummary()`, `writeDecisionMap()`, `updateDecisionTicket()`, `suggestNextSkill()`
- `cli/lib/glossary.js` — `assertProductHeroWritePath()` before any write under `.product-hero/`
- `cli/lib/gate.js` — `runPreconditionGate()` before starting a map session

`writeDecisionMap()` returns `{ mapRelativePath, openCount, resolvedCount, nextSkill }`. While open tickets remain, `nextSkill` is `/ph-handoff`; when complete, `/ph-grill-strategy`.

## Side effects

- Writes: `{folder_mapping.maps}/{slug}.md`, optionally `.product-hero/CONTEXT.md`
- Reads: `CONTEXT.md`, config, related specs if any
- Never writes: `{folder_mapping.delivery_specs_live}/`, `docs/agents/`, root `CONTEXT.md`, `.scratch/`, external tracker
