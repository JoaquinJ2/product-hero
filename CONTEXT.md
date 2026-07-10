# AI Product Hero

Local stateful PM agent meta-framework. Operates on Markdown files in `.product-hero/` and adapts terminology to any business via `product-hero.config.json`.

> **Language policy:** All persisted artifacts (this file, specs, context, roadmap) are written in English. The user may chat in any language.

## Language

**Parent Unit**:
Groups related delivery units — client/contract in agency, epic/initiative in SaaS.
_Avoid_: Epic (when business is not SaaS), Project (ambiguous), Client (use only when `business_type` = agency)

**Delivery Unit**:
The minimum unit that goes through the full cycle: `/ph-to-spec` → `/ph-to-tickets` → `/ph-ship-spec`. Each has its own spec and, on close, its own PDR.
_Avoid_: Feature (when business is not SaaS), Ticket, Story

**PDR (Product Decision Record)**:
Immutable record of the strategic *why* behind a close. Always linked to exactly one delivery unit.
_Avoid_: ADR (product decision, not technical architecture), Changelog

**Spec**:
Formal description of a delivery unit's behavior. Concrete name defined by `vocabulary.spec_document_name` (PRD, PSD, etc.).
_Avoid_: PRD (as a fixed term in prompts — polymorphic)

**Draft Spec**:
Spec in progress, written or iterated by `/ph-to-spec`. Lives in `folder_mapping.delivery_specs_draft`. Does not represent production behavior.
_Avoid_: WIP spec, Temporary spec

**Live Spec**:
Consolidated spec describing real production behavior. Promoted from draft by `/ph-ship-spec`. Lives in `folder_mapping.delivery_specs_live`.
_Avoid_: Production doc, Wiki entry

**Spec lifecycle**:
`draft` (design/dev) → `live` (production) + immutable PDR. Only `/ph-ship-spec` executes `draft → live` promotion.

**Unassigned bucket**:
`_unassigned/` folder inside `delivery_specs_draft` for delivery units without a clear parent. `/ph-to-spec` may write there temporarily. `/ph-ship-spec` blocks if parent is not assigned. `/ph-backlog-health` flags items staying >48h without parent.
_Avoid_: Orphan folder, Inbox

**Roadmap**:
Strategic ordered backlog view in `.product-hero/roadmap.md`. Sections: Now / Next / Later / Shipped. Priority index — not source of truth for behavior (that is the live spec).
_Avoid_: Backlog (when referring to issue tracker), Kanban

**Tracker Ref**:
Optional link between a local artifact and its issue tracker counterpart (`jira: PROJ-123`, `linear: LIN-456`). Lives in spec frontmatter or roadmap entry.
_Avoid_: External ID, Remote key

**Sync Mode**:
Issue tracker operation mode in config: `md-only` (no tracker), `hybrid` (MD + tracker coexist), `tracker-execution` (MD for context/specs; tracker owns execution state).
_Avoid_: Offline mode, Online mode

**Reconciliation**:
Bidirectional comparison between local MD artifacts and issue tracker. Detects drift: misaligned priority, tickets without spec, specs without ticket, contradictory states. Never mutates without HITL.
_Avoid_: Sync, Auto-sync

**Priority authority**:
In hybrid mode: strategic priority (Now/Next/Later) is owned by MD (`roadmap.md`); execution status (To Do/In Progress/Done) is owned by tracker. Configurable via `issue_tracker.priority_authority` and `issue_tracker.status_authority`.
_Avoid_: Source of truth (use the specific axis)

**Spec authority**:
Specification documents (PRD/PSD) always live in MD (`specs/draft/`, `specs/live/`). Source of truth for *what* and *why*. Never published to tracker as main body.
_Avoid_: External wiki, Confluence doc

**Ticket authority**:
When `issue_tracker.provider != none`: tickets live exclusively in the tracker (Jira/Linear/GitHub). `.product-hero/` stores no local ticket copies. Spec MD only keeps `tracker_ref` / `tracker_parent` in frontmatter.
_Avoid_: Local issues, Story files (when tracker is connected)

**Vertical slice**:
Minimum executable work unit cutting through all layers end-to-end (tracer bullet). Created by `/ph-to-tickets` directly in tracker. Inspired by AI Hero `/to-issues`.
_Avoid_: Horizontal slice, Generic sub-task

**Embedded slices**:
In `md-only` mode (`provider: none`), `/ph-to-tickets` writes vertical slices as `## Vertical Slices` section inside draft spec. No separate ticket files. On tracker connect, `/ph-to-tickets` migrates slices to tracker and replaces section with `tracker_refs` in frontmatter.
_Avoid_: Local issues, Scratch folder (for tickets)

**Skills package**:
Installable executable prompts via `npx skills add JoaquinJ2/product-hero`. Lives in `.cursor/skills/` (or global). Not part of project state. All `SKILL.md` files written in English.
_Avoid_: Skills folder inside .product-hero

**Project state**:
Per-repo business data in `.product-hero/` — config, context, specs, decisions, roadmap, telemetry. Zero prompts. Initialized with `npx product-hero init`. All persisted content in English.
_Avoid_: Monolith, Dot-folder with skills

**English persistence**:
User may chat in any language; all persisted artifacts (specs, context, roadmap, tracker payloads, telemetry) are written in English.
_Avoid_: Multilingual artifacts, Locale-specific storage

**Matt coexistence**:
Product Hero reads Matt's root `CONTEXT.md`, `docs/agents/`, and codebase but never writes there. Matt never writes to `.product-hero/`.
_Avoid_: Shared state, Merged context

## Release tiers

**v1**: bootstrap, setup-product, grill-strategy, grill-with-docs, decision-map, to-spec, to-tickets, handoff, ask-hero + Cursor Rule HITL.

**v1.1**: prioritize, ship-spec, to-gtm, backlog-health, sync, review-spec, capture-feedback.

**v2**: synthesis, triage, escalate, prototype-flow, self-upgrade, rollback.
