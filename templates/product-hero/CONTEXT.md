# Product Glossary

Domain vocabulary for this project. Terms are defined during `/ph-bootstrap` and sharpened by `/ph-grill-docs`.

> **Language policy:** All persisted artifacts are written in English. The user may chat in any language.

## Core entities

**Parent Unit**:
TODO — groups related delivery units (e.g. client/contract in agency, epic/initiative in SaaS).
_Avoid_: Epic (when business is not SaaS), Project (ambiguous)

**Delivery Unit**:
TODO — minimum unit through the full cycle: `/ph-to-spec` → `/ph-to-tickets` → `/ph-ship-spec`.
_Avoid_: Feature (when business is not SaaS), Ticket, Story

**PDR (Product Decision Record)**:
Immutable record of the strategic *why* behind a close. Linked to exactly one delivery unit.
_Avoid_: ADR, Changelog

## Spec lifecycle

**Spec**:
Formal description of a delivery unit's behavior. Name from `vocabulary.spec_document_name` in config.
_Avoid_: PRD (as a fixed term — use config vocabulary)

**Draft Spec**:
Spec in progress in `specs/draft/`. Does not represent production behavior.

**Live Spec**:
Consolidated spec in `specs/live/` describing real production behavior.

## Operations

**Roadmap**:
Strategic index in `roadmap.md` — Now / Next / Later / Shipped. Not source of truth for behavior.

**Tracker Ref**:
Optional link to issue tracker (`jira: PROJ-123`, `linear: LIN-456`, `github: #42`).

**Vertical slice**:
Minimum executable work unit cutting through all layers end-to-end. Created by `/ph-to-tickets`.

**English persistence**:
User may chat in any language; all persisted artifacts are written in English.
