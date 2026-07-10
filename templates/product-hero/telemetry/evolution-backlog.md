---
schema_version: "1.0"
updated: null
---

# Evolution backlog

Append-only friction signals for `/ph-self-upgrade`. All entry content in English.

## Entry schema

Each signal is a level-2 heading (`## {timestamp} — {slug}`) followed by bullet fields:

- **signal**: friction category (e.g. `gate-warning`, `user-reported`)
- **skill**: originating skill or subsystem
- **summary**: one-line English description
- Additional metadata as bullet fields with snake_case keys

---
