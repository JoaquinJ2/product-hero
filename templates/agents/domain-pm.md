# PM domain context

Product Hero maintains PM vocabulary in **`.product-hero/CONTEXT.md`**.

## Boundaries

| File | Owner | Product Hero access |
|---|---|---|
| `.product-hero/CONTEXT.md` | Product Hero | Read + write (via `/ph-grill-docs`, `ph-domain-modeling`) |
| Repo root `CONTEXT.md` | Engineering (optional) | Read-only — technical terms and code seams |
| `docs/agents/domain-pm.md` | Product Hero setup | This file — conventions only |
| `docs/agents/domain.md` | Engineering (optional) | Read-only if present |

Product Hero **never overwrites** engineering-owned agent docs. When both PM and engineering stacks share a repo, reuse existing files when present.

## When shaping specs

- Read root `CONTEXT.md` and codebase for technical accuracy.
- Write product terms, personas, and glossary updates only under `.product-hero/`.
- Map chat terminology to English canonical terms before persisting.
