# Product Hero

Stateful PM agent meta-framework for AI-assisted product management. Product Hero separates two layers:

- **Skills package** — installable executable prompts (this repo), distributed via `npx skills add`
- **Project state** — per-repo business data in `.product-hero/` (specs, context, roadmap, decisions), initialized via the CLI

Delivery units flow through `/ph-to-spec` → `/ph-to-tickets` → `/ph-ship-spec`. All persisted artifacts are written in English.

## Install

```bash
npx skills add JoaquinJ2/product-hero -y
npx product-hero init
```

## Local development

```bash
node cli/bin/product-hero.js --help
node cli/bin/product-hero.js --version
```

## Documentation

See [docs/PRD.md](docs/PRD.md) for the full product requirements and architecture.
