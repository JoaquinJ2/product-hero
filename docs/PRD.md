# Documento de Requisitos de Producto (PRD)

## Proyecto: AI Product Hero

**Autor:** JoaquinJ2 / Iniciativa AI Product Hero  
**Repositorio:** [github.com/JoaquinJ2/product-hero](https://github.com/JoaquinJ2/product-hero)  
**Destino de compilación:** Entornos de IA (Cursor, Claude Code, MCP)  
**Versión:** 2.1.0  
**Fecha:** Julio de 2026  
**Estado:** Aprobado tras sesión de grilling + domain modeling

---

## 1. Resumen ejecutivo

### 1.1 El problema

El ecosistema de skills de IA para desarrollo (AI Hero / mattpocock/skills) domina el flujo de construcción técnica — TDD, implementación, code review — pero deja un vacío en gestión de producto: descubrimiento, definición funcional, priorización frente a OKRs y documentación viva. Los PMs siguen atrapados en tareas administrativas manuales.

### 1.2 La solución

**AI Product Hero** es un meta-framework polimórfico que opera como **agente PM con estado**. No es una colección de prompts aislados: es un sistema operativo de producto que se acopla a editores de IA locales (Cursor).

Se inspira directamente en la arquitectura de AI Hero (paquete de skills instalable + estado por repo), pero invierte una decisión clave: **las specs viven siempre en Markdown local; los tickets viven en el issue tracker cuando existe conexión**.

### 1.3 Principios de diseño

| Principio | Descripción |
|---|---|
| **MD = cerebro** | Contexto, specs, decisiones y prioridad estratégica siempre en Markdown |
| **Tracker = manos** | Tickets, status, sprint y assignee en Jira/Linear/GitHub cuando hay conexión |
| **Lean por repo** | `.product-hero/` solo contiene lo necesario para contexto y velocidad |
| **HITL extremo** | Cero mutaciones externas sin consentimiento explícito `[Y]` |
| **Polimorfismo** | Terminología y rutas adaptables a agencia, SaaS, consultoría, etc. |
| **Inspiración Matt** | Main flow, vertical slices, grilling, decision maps, handoff |
| **English persistence** | El usuario habla en cualquier idioma; todo artefacto persistido se guarda en inglés |
| **Convivencia** | Coexiste con AI Hero (Matt) sin pisar sus rutas de escritura |

---

## 2. Arquitectura de dos capas

El PRD v1.1.0 mezclaba skills y estado en `.product-hero/`. La v2.0 los separa explícitamente, siguiendo el patrón de `mattpocock/skills`.

### 2.1 Capa 1 — Paquete de skills (código)

Repositorio npm/git: `JoaquinJ2/product-hero`.

```text
product-hero/                          # Repo del paquete
├── skills/
│   ├── setup/
│   │   ├── bootstrap/SKILL.md
│   │   └── setup-product/SKILL.md
│   ├── shaping/
│   │   ├── grill-with-docs/SKILL.md
│   │   ├── grill-strategy/SKILL.md
│   │   └── decision-map/SKILL.md
│   ├── main-flow/
│   │   ├── to-spec/SKILL.md
│   │   └── to-tickets/SKILL.md
│   ├── upkeep/
│   │   ├── handoff/SKILL.md
│   │   ├── ask-hero/SKILL.md
│   │   ├── prioritize/SKILL.md          # v1.1
│   │   ├── ship-spec/SKILL.md           # v1.1
│   │   ├── to-gtm/SKILL.md              # v1.1
│   │   ├── backlog-health/SKILL.md      # v1.1
│   │   ├── sync/SKILL.md                # v1.1
│   │   ├── review-spec/SKILL.md         # v1.1
│   │   ├── capture-feedback/SKILL.md    # v1.1
│   │   ├── synthesis/SKILL.md           # v2
│   │   ├── triage/SKILL.md              # v2
│   │   ├── escalate/SKILL.md            # v2
│   │   ├── prototype-flow/SKILL.md      # v2
│   │   ├── self-upgrade/SKILL.md        # v2
│   │   └── rollback/SKILL.md            # v2
│   ├── context-map.md                   # Router interno de dependencias
│   └── domain-modeling/                 # Capa model-invoked (no slash command)
├── cli/
│   └── bin/product-hero.js              # npx product-hero init
├── rules/
│   └── product-hero.mdc                 # Cursor Rule: HITL + guard rails globales
└── package.json
```

**Instalación:**

```bash
npx skills add JoaquinJ2/product-hero -y    # Instala skills en .cursor/skills/
npx product-hero init                        # Crea .product-hero/ en el repo activo
```

### 2.2 Capa 2 — Estado del proyecto (datos)

Vive en cada repo donde se usa Product Hero. **Cero prompts.**

```text
tu-proyecto/
├── .cursor/
│   ├── skills/product-hero/...            # Skills instaladas (symlink o copia)
│   └── rules/product-hero.mdc           # Guard rails HITL (instalada por init)
│
└── .product-hero/                       # SOLO estado del negocio
    ├── product-hero.config.json
    ├── .env                             # Ciego para el LLM — API keys
    ├── CONTEXT.md                       # Glosario de dominio del proyecto
    │
    ├── context/                         # Memoria estratégica a largo plazo
    │   ├── business-model.md
    │   ├── user-personas.md
    │   ├── product-principles.md
    │   ├── current-okrs.md
    │   └── product-stack.md
    │
    ├── specs/
    │   ├── draft/                       # Specs en progreso
    │   │   ├── {parent-unit}/
    │   │   │   └── {delivery-unit}.md
    │   │   └── _unassigned/             # Bucket temporal sin parent
    │   └── live/                        # Specs en producción
    │       └── {parent-unit}/
    │           └── {delivery-unit}.md
    │
    ├── decisions/                       # PDRs inmutables
    │   └── PDR-{NNN}.md
    │
    ├── maps/                            # Decision maps (iniciativas complejas)
    │   └── {slug}.md
    │
    ├── roadmap.md                       # Índice estratégico Now/Next/Later/Shipped
    │
    └── telemetry/
        ├── session-state.json           # Snapshot de /ph-handoff
        ├── usage-metrics.json           # Métricas de uso (v2)
        ├── evolution-backlog.md         # Fricciones detectadas (v2)
        └── backups/                     # Respaldos de prompts (v2)
```

---

## 3. Modelo de dominio

Vocabulario canónico. Definiciones completas en `.product-hero/CONTEXT.md`.

### 3.1 Jerarquía de entidades

```
parent_unit
  └── delivery_unit (1..n)
        └── PDR (1, al cerrar)
```

| Entidad | Agencia | SaaS |
|---|---|---|
| `parent_unit` | Cliente / Contrato | Épica / Initiative |
| `delivery_unit` | Página / Entregable | Feature |
| `PDR` | Por qué se cerró ese entregable | Por qué se cerró esa feature |

### 3.2 Ciclo de vida de una spec

```
draft (diseño/dev)  →  live (producción)  +  PDR inmutable
```

- `/ph-to-spec` escribe y itera en `specs/draft/`
- `/ph-ship-spec` promociona `draft → live` y crea el PDR
- Si la entidad ya existe en `live/`, `/ph-to-spec` entra en modo iteración (lee live como baseline)

### 3.3 Bucket `_unassigned/`

Delivery units sin parent claro pueden vivir temporalmente en `specs/draft/_unassigned/`.

- `/ph-ship-spec` **bloquea** si el parent no está asignado
- `/ph-backlog-health` flaggea items >48h sin parent

### 3.4 Autoridad de datos (tres capas)

| Capa | Fuente de verdad | Contenido |
|---|---|---|
| **Estrategia** | MD | `context/`, `roadmap.md`, `decisions/` |
| **Especificación** | MD | `specs/draft/`, `specs/live/` |
| **Ejecución** | Tracker (si conectado) | Status, assignee, sprint, tickets |

**Reglas de autoridad en modo hybrid:**

- Prioridad estratégica (Now/Next/Later) → manda `roadmap.md` (configurable)
- Estado de ejecución (To Do/In Progress/Done) → manda el tracker (configurable)
- Specs → siempre MD, nunca se publican al tracker como cuerpo principal
- Tickets → solo en tracker cuando `provider != none`; el MD solo guarda `tracker_refs`

### 3.5 Roadmap

Archivo fijo `.product-hero/roadmap.md`. Índice estratégico, no fuente de verdad del comportamiento.

```markdown
# Roadmap

## Now (en draft o desarrollo)
- [login-sso] parent: acme-corp | RICE: 780 | spec: specs/draft/acme-corp/login-sso.md | jira: ACME-142

## Next (priorizado, sin spec aún)
- [checkout-redesign] parent: acme-corp | RICE: 520 | source: synthesis-2026-07-09

## Later (ideas sin priorizar)
- ...

## Shipped (referencia)
- [onboarding-v2] shipped: 2026-06-15 | PDR: decisions/PDR-003.md
```

**Escritores:**

| Skill | Acción sobre roadmap |
|---|---|
| `/ph-prioritize` | Reordena y asigna scores (único escritor del orden) |
| `/ph-to-spec` | Promueve item de Next → Now |
| `/ph-ship-spec` | Mueve de Now → Shipped |

### 3.6 Tickets y vertical slices

Inspirado en `/to-issues` de AI Hero (tracer bullets).

**Con tracker conectado:** `/ph-to-tickets` crea vertical slices directamente en Jira/Linear/GitHub. Actualiza `tracker_refs` en el frontmatter del spec. Cero archivos de tickets locales.

**Sin tracker (`provider: none`):** `/ph-to-tickets` escribe sección `## Vertical Slices` embebida en el draft spec. Al conectar tracker después, migra slices al tracker y reemplaza la sección por `tracker_refs`.

**Frontmatter de spec (con tracker):**

```yaml
---
delivery_unit: login-sso
parent_unit: acme-corp
tracker_parent: jira:ACME-100
tracker_refs:
  - jira:ACME-142
  - jira:ACME-143
  - jira:ACME-144
---
```

### 3.7 Reconciliación

Skills `/ph-sync` y `/ph-backlog-health` comparan tres puntos:

1. `roadmap.md` — prioridad estratégica
2. `specs/draft/*.md` — requerimientos + tracker_refs
3. Issue tracker — tickets, status, sprint

Detectan drift (spec sin tickets, ticket sin spec, prioridad desalineada). **Nunca mutan sin HITL.**

Salida preferida: Canvas para matrices y tablas de drift (patrón Cursor).

---

## 4. Configuración polimórfica

### 4.1 Esquema `product-hero.config.json`

Las skills **prohibido** usar términos estáticos como "PRD" o "Feature". Consumen variables del config. Sintaxis de interpolación: `{{vocabulary.spec_document_name}}`, `{{core_entities.delivery_unit}}`, etc. Cada skill lee el config al inicio.

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "ProductHeroConfig",
  "type": "object",
  "properties": {
    "business_type": {
      "type": "string",
      "enum": ["agency", "saas", "consulting", "physical", "other"]
    },
    "domain": { "type": "string" },
    "core_entities": {
      "type": "object",
      "properties": {
        "parent_unit": { "type": "string" },
        "delivery_unit": { "type": "string" },
        "strategic_decision": { "type": "string" }
      },
      "required": ["parent_unit", "delivery_unit", "strategic_decision"]
    },
    "folder_mapping": {
      "type": "object",
      "properties": {
        "context": { "type": "string", "default": "context" },
        "delivery_specs_draft": { "type": "string", "default": "specs/draft" },
        "delivery_specs_live": { "type": "string", "default": "specs/live" },
        "decisions": { "type": "string", "default": "decisions" },
        "maps": { "type": "string", "default": "maps" }
      },
      "required": ["context", "delivery_specs_draft", "delivery_specs_live", "decisions", "maps"]
    },
    "vocabulary": {
      "type": "object",
      "properties": {
        "spec_document_name": { "type": "string" },
        "user_target": { "type": "string" }
      },
      "required": ["spec_document_name", "user_target"]
    },
    "issue_tracker": {
      "type": "object",
      "properties": {
        "provider": {
          "type": "string",
          "enum": ["none", "jira", "linear", "github"]
        },
        "sync_mode": {
          "type": "string",
          "enum": ["md-only", "hybrid", "tracker-execution"],
          "default": "md-only"
        },
        "priority_authority": {
          "type": "string",
          "enum": ["md", "tracker"],
          "default": "md"
        },
        "status_authority": {
          "type": "string",
          "enum": ["md", "tracker"],
          "default": "tracker"
        },
        "workspace_id": { "type": "string" }
      },
      "required": ["provider", "workspace_id"]
    },
    "client_tiers": {
      "type": "object",
      "properties": {
        "tier_1_vip": { "type": "array", "items": { "type": "string" } },
        "alert_threshold_mrr": { "type": "number" }
      },
      "required": ["tier_1_vip", "alert_threshold_mrr"]
    },
    "prioritization_framework": {
      "type": "string",
      "enum": ["rice", "moscow", "cost-benefit"],
      "description": "Auto-seleccionado por business_type si no se especifica: saas→rice, agency→moscow"
    }
  },
  "required": [
    "business_type",
    "domain",
    "core_entities",
    "folder_mapping",
    "vocabulary",
    "issue_tracker",
    "client_tiers"
  ]
}
```

### 4.2 `.env` — ciego para el LLM

API keys y tokens de Jira/Linear viven en `.product-hero/.env`. El CLI los inyecta en tiempo de ejecución. La IA nunca lee ni escribe este archivo.

---

## 5. Guard rails y orquestación

### 5.1 Cursor Rule (HITL global)

Instalada en `.cursor/rules/product-hero.mdc`. Aplica a todas las sesiones del proyecto.

**Protocolo de consentimiento expreso:**

Ante cualquier mutación externa (Jira, Linear, Slack, etc.), el agente detiene y presenta:

| Acción externa | ID ticket / elemento | Modificación propuesta | Razón estratégica |
|---|---|---|---|

```
⚠️ Esperando consentimiento expreso. Responde [Y] para confirmar y aplicar estos cambios en [Plataforma], o indica los ajustes necesarios.
```

### 5.2 Checklist de precondiciones

Cada skill ejecuta transparentemente antes de procesar:

```text
SI NO existe ".product-hero/product-hero.config.json" ENTONCES:
    Detener → "Entorno físico no inicializado."
    Desviar a /ph-bootstrap
FIN SI

SI existe config ENTONCES:
    Para cada archivo en context/ (*.md):
        SI no existe O vacío O contiene "TODO"/"Vacío" ENTONCES:
            Detener → "Memoria de producto incompleta."
            Desviar a /ph-setup-product
        FIN SI
    Fin Para
FIN SI

SI historial de chat > 30 mensajes ENTONCES:
    Advertir: "⚠️ Ventana de tokens alta. Se recomienda /ph-handoff."
FIN SI

Ejecutar skill solicitada.
```

### 5.3 Capa model-invoked: `domain-modeling`

No es un slash command. Skills que tocan vocabulario (`grill-with-docs`, `to-spec`, `decision-map`, `synthesis`) consultan y actualizan `.product-hero/CONTEXT.md` inline durante la ejecución.

### 5.4 Política de idioma: English persistence

El usuario puede conversar en **cualquier idioma** (español, alemán, inglés, portugués brasileño, etc.). El agente responde en el idioma del usuario durante el chat. Sin embargo, **todo contenido persistido se escribe exclusivamente en inglés**.

**Alcance — siempre en inglés:**

| Artefacto | Ejemplos |
|---|---|
| Skills (`SKILL.md`) | Instrucciones, templates, ejemplos en el paquete |
| Cursor Rule | `product-hero.mdc` |
| Estado del proyecto | `CONTEXT.md`, `context/*.md`, `specs/`, `decisions/`, `maps/`, `roadmap.md` |
| Frontmatter | Claves y valores de metadatos en specs |
| Salidas a tracker | Títulos, descripciones, ACs, comentarios (vía HITL) |
| Telemetría | `session-state.json`, `evolution-backlog.md` |
| Templates del CLI | Placeholders generados por `product-hero init` |

**Reglas de traducción al persistir:**

1. Antes de escribir cualquier archivo, traducir el contenido acordado al inglés.
2. Nombres propios (clientes, productos, marcas) se conservan tal cual.
3. Términos del glosario (`CONTEXT.md`) se definen en inglés; si el usuario usa otro idioma en chat, mapear al término canónico en inglés.
4. Si el usuario cita texto que debe quedar literal (cita de usuario, copy de marketing), marcarlo con `(verbatim)` y conservar el idioma original solo en ese fragmento.
5. Las skills incluyen esta directiva al inicio de su proceso de escritura.

**Ejemplo:**

```
Usuario (ES): "Queremos login con SSO para clientes enterprise"
→ Chat: respuesta en español
→ specs/draft/acme-corp/login-sso.md: escrito en inglés
→ Jira ACME-142: título y body en inglés
```

**Enforcement:** La Cursor Rule global (`product-hero.mdc`) refuerza esta política en todas las sesiones del proyecto.

---

## 6. Catálogo de skills por fase

### 6.1 Mapeo con AI Hero

| AI Hero (engineering) | Product Hero (PM) | Diferencia |
|---|---|---|
| `/setup-matt-pocock-skills` | `/ph-bootstrap` + `/ph-setup-product` | Config JSON polimórfico |
| `/ph-grill-docs` | `/ph-grill-docs` | Mismo patrón, dominio PM |
| `/grill-me` | `/ph-grill-strategy` | Stakeholders vs entrevista |
| `/ph-decision-mapping` | `/ph-decision-map` | Maps en `.product-hero/maps/` |
| `/to-prd` | `/ph-to-spec` | Escribe MD local, no tracker |
| `/to-issues` | `/ph-to-tickets` | Vertical slices → tracker o embebidos |
| `/ph-triage` | `/ph-triage` (v2) | Inbox del tracker + live specs |
| `/qa` | `/ph-capture-feedback` (v1.1) | Feedback conversacional → synthesis/Jira |
| `/code-review` (eje Spec) | `/ph-review-spec` (v1.1) | ¿Implementación cumple la spec? |
| `/ask-matt` | `/ph` | Router de flujos PM |
| `/ph-handoff` | `/ph-handoff` | Compacta a `telemetry/session-state.json` |
| `/implement` | *(no equivalente)* | Product Hero termina en `/ph-ship-spec` |
| `domain-modeling` | `domain-modeling` | Model-invoked, no slash command |

### 6.2 Fase v1 — Main flow PM

**Objetivo:** Un PM puede ir de idea a spec + tickets en una sesión.

| Skill | Tipo | Descripción |
|---|---|---|
| `/ph-bootstrap` | User-invoked | 3 preguntas (modelo de negocio, unidad de entrega, criterio de agrupación). Escribe config + carpetas. Invoca `/ph-setup-product`. |
| `/ph-setup-product` | User-invoked | Entrevista secuencial sobre 5 pilares: Finanzas, Arquetipos, Principios, OKRs, Product Stack. Rellena `context/`. |
| `/ph-grill-docs` | User-invoked | Entrevista relentosa que afila el modelo de dominio. Actualiza `CONTEXT.md` en vivo. |
| `/ph-decision-map` | User-invoked | Para iniciativas complejas: crea mapa de decisiones en `maps/`, resuelve ticket a ticket con handoff entre sesiones. |
| `/ph-grill-strategy` | User-invoked | Stress test con personalidades: CEO (ROI), Eng (deuda técnica), Usuario (frustración). |
| `/ph-to-spec` | User-invoked | Genera spec polimórfica en `specs/draft/`. Modo iteración si existe en `live/`. |
| `/ph-to-tickets` | User-invoked | Vertical slices → tracker (HITL) o embebidos en spec (md-only). |
| `/ph-handoff` | User-invoked | Comprime sesión a `telemetry/session-state.json`. |
| `/ph` | User-invoked | Router: traduce necesidad en pipeline de comandos. |
| `domain-modeling` | Model-invoked | Mantiene glosario en `CONTEXT.md`. |
| **Cursor Rule** | Infra | HITL + guard rails globales. |

**Flujo principal v1:**

```
idea vaga
  → /ph-grill-docs          (afilar vocabulario)
  → /ph-decision-map             (si hay preguntas abiertas múltiples)
  → /ph-grill-strategy           (validar con stakeholders)
  → /ph-to-spec                  (spec en MD)
  → /ph-to-tickets               (slices → Jira o embebidos)
  → /ph-handoff                  (limpiar sesión)
```

### 6.3 Fase v1.1 — Ciclo completo + upkeep

**Objetivo:** Cerrar el ciclo spec → producción → GTM + mantenimiento de backlog.

| Skill | Descripción |
|---|---|
| `/ph-prioritize` | RICE (SaaS) o MoSCoW (Agency) contra OKRs. Reescribe `roadmap.md`. Lee tracker si conectado. |
| `/ph-ship-spec` | Promociona `draft → live`. Crea PDR. Bloquea si parent unassigned. Invoca `/ph-to-gtm`. |
| `/ph-to-gtm` | Changelog público + Sales Brief + copys de marketing desde live spec. |
| `/ph-backlog-health` | Linter: duplicados, huérfanos, drift spec↔tracker, items en `_unassigned/` >48h. |
| `/ph-sync` | Diff explícito roadmap ↔ tracker ↔ specs. Tabla de drift. Canvas preferido. |
| `/ph-review-spec` | Eje Spec: ¿lo construido cumple la live spec y ACs del tracker? Pre-requisito de ship. |
| `/ph-capture-feedback` | On-ramp conversacional: PM reporta problemas → input para synthesis o bug en Jira (HITL). |

**Flujo extendido v1.1:**

```
[dev en Jira]
  → /ph-review-spec              (¿cumple la spec?)
  → /ph-ship-spec                (draft → live + PDR)
  → /ph-to-gtm                     (materiales de lanzamiento)

[upkeep periódico]
  → /ph-prioritize               (reordenar roadmap)
  → /ph-sync + /ph-backlog-health    (detectar drift)
  → /ph-capture-feedback           (feedback de usuarios/QA)
```

### 6.4 Fase v2 — Autonomía y conectividad

**Objetivo:** Integraciones MCP, telemetría y auto-mejora.

| Skill | Descripción |
|---|---|
| `/ph-synthesis` | Volcados desestructurados (transcripciones, notas) → oportunidades. Actualiza `user-personas.md`. |
| `/ph-triage` | Lee inbox del tracker. Clasifica contra live specs. Eleva VIPs. |
| `/ph-escalate` | Monitorea Slack/soporte. Alerta churn VIP cruzando `business-model.md` + `product-stack.md`. |
| `/ph-prototype-flow` | Prototipo de flujos/wireframes (Canvas) antes de `/ph-to-spec`. Adaptación de `/prototype`. |
| `/ph-self-upgrade` | Analiza telemetría. Propone parches de prompts con diff PR. Backup en `telemetry/backups/`. |
| `/ph-rollback` | Restaura prompt desde backup si `/ph-self-upgrade` corrompe comportamiento. |

---

## 7. Matriz de efectos secundarios

| Comando | Lecturas obligatorias | Salida principal | Efecto secundario | Archivos mutados |
|---|---|---|---|---|
| `/ph-grill-docs` | `.product-hero/CONTEXT.md` | Preguntas + recomendaciones | Actualiza glosario PM | `.product-hero/CONTEXT.md` |
| `/ph-decision-map` | CONTEXT.md, config | Mapa de decisiones | Crea/actualiza tickets del mapa | `maps/{slug}.md` |
| `/ph-grill-strategy` | context/, config | Stress test | — | — |
| `/ph-to-spec` | config, context/, specs/live/, codebase, Matt CONTEXT.md | Spec formal | Promueve en roadmap Next→Now | `specs/draft/`, `roadmap.md` |
| `/ph-to-tickets` | draft spec, config, codebase | Slices (tracker o embebidos) | Actualiza tracker_refs en frontmatter | spec MD, tracker (HITL) |
| `/ph-prioritize` | roadmap, OKRs, business-model, tracker | Matriz priorizada | Reescribe orden | `roadmap.md` |
| `/ph-ship-spec` | draft spec, live spec | Confirmación cierre | Promociona draft→live, crea PDR, invoca to-gtm | specs/, decisions/, roadmap.md |
| `/ph-sync` | roadmap, specs, tracker | Tabla de drift | — | — (solo lectura) |
| `/ph-backlog-health` | roadmap, specs, tracker | Reporte de salud | — | — (solo lectura) |
| `/ph-handoff` | sesión actual | Resumen compacto | Guarda estado | `telemetry/session-state.json` |
| `/ph-synthesis` | datos brutos, personas | Oportunidades agrupadas | Actualiza arquetipos | `context/user-personas.md` |
| `/ph-self-upgrade` | telemetría | PR diff de prompts | Backup + parche | `skills/` (paquete), `telemetry/backups/` |

---

## 8. Distribución e instalación

### 8.1 Instalación en un proyecto

```bash
# 1. Instalar skills
npx skills add JoaquinJ2/product-hero -y

# 2. Inicializar estado del proyecto
npx product-hero init

# 3. Configurar (interactivo)
# En Cursor: /ph-bootstrap
```

### 8.2 Qué hace `npx product-hero init`

1. Crea `.product-hero/` con scaffolding de carpetas
2. Copia templates de `context/*.md` con placeholders **en inglés**
3. Instala `.cursor/rules/product-hero.mdc` (incluye HITL + English persistence)
4. Crea `product-hero.config.json` vacío (o invoca bootstrap)
5. Crea `CONTEXT.md` con glosario base **en inglés**
6. Crea `roadmap.md` con secciones vacías **en inglés**
7. Añade `.product-hero/` a `.git/info/exclude` (modo local — no modifica `.gitignore`)

Ver §8.4 para modos `track` y `external`.

### 8.3 Registro global (opcional)

`~/.product-hero/global-registry.json` — índice de skills instaladas en la máquina. Consultado por `/ph` para recomendar skills globales no presentes en el proyecto activo.

### 8.4 Modos de almacenamiento Git

Por defecto, `.product-hero/` vive en el repo pero **no es commiteable** sin modificar `.gitignore` del proyecto. Se usa `.git/info/exclude` (local al clone, no se comparte con el equipo).

| Modo | Comando | Ubicación | Git |
|---|---|---|---|
| **Local (default)** | `product-hero init` | `.product-hero/` en repo | Excluido vía `.git/info/exclude` |
| **Tracked** | `product-hero track` | `.product-hero/` en repo | Commiteable; `.env` y `telemetry/` en `.gitignore` |
| **External** | `product-hero init --external` | `~/.product-hero/workspaces/<hash>/` | Nada en el repo |

**`product-hero init` (modo local — default):**

1. Crea `.product-hero/` con scaffolding
2. Añade `.product-hero/` a `.git/info/exclude` del clone activo
3. No modifica `.gitignore` del repo

**`product-hero track`:**

1. Elimina `.product-hero/` de `.git/info/exclude`
2. Opcionalmente añade a `.gitignore` del repo:
   ```gitignore
   .product-hero/.env
   .product-hero/telemetry/
   ```
3. El equipo puede commitear: `context/`, `specs/`, `roadmap.md`, `CONTEXT.md`, `decisions/`, `maps/`

**`product-hero init --external`:**

1. Estado en `~/.product-hero/workspaces/<sha256(absolute-path)>/`
2. Crea symlink `.product-hero` → workspace externo (también excluido en `.git/info/exclude`)
3. Útil cuando no se quiere ningún artefacto PM visible en el repo

---

## 9. Plan de implementación

### 9.1 Fase 0 — Scaffolding del repo (semana 1)

- [ ] Estructura del paquete npm (`package.json`, CLI `init`, `track`, `init --external`)
- [ ] Templates de `.product-hero/` en inglés (carpetas, context/, roadmap.md)
- [ ] `product-hero.config.json` schema + validación
- [ ] Cursor Rule: HITL + English persistence (`product-hero.mdc`)
- [ ] `CONTEXT.md` template (inglés)
- [ ] `context-map.md` interno (inglés)
- [ ] CLI: `.git/info/exclude` en init local; detección setup Matt
- [ ] Todas las `SKILL.md` del paquete escritas en inglés

### 9.2 Fase 1 — v1 skills (semanas 2–4)

- [ ] `/ph-bootstrap` + `/ph-setup-product`
- [ ] `/ph-grill-docs` + `domain-modeling` (model-invoked)
- [ ] `/ph-decision-map`
- [ ] `/ph-grill-strategy`
- [ ] `/ph-to-spec` (con modo iteración y frontmatter)
- [ ] `/ph-to-tickets` (modo embebido + modo tracker con HITL)
- [ ] `/ph-handoff`
- [ ] `/ph`
- [ ] Publicar en `JoaquinJ2/product-hero`
- [ ] Dogfood: usar Product Hero para construir Product Hero

### 9.3 Fase 2 — v1.1 skills (semanas 5–7)

- [ ] `/ph-prioritize` (RICE + MoSCoW)
- [ ] `/ph-review-spec`
- [ ] `/ph-ship-spec` + `/ph-to-gtm`
- [ ] `/ph-backlog-health` + `/ph-sync` (con Canvas)
- [ ] `/ph-capture-feedback`
- [ ] Integración Jira MCP (read + write con HITL)
- [ ] Integración Linear MCP

### 9.4 Fase 3 — v2 skills (semanas 8+)

- [ ] `/ph-synthesis`
- [ ] `/ph-triage`
- [ ] `/ph-escalate` (Slack MCP)
- [ ] `/ph-prototype-flow` (Canvas)
- [ ] Telemetría (`usage-metrics.json`, `evolution-backlog.md`)
- [ ] `/ph-self-upgrade` + `/ph-rollback`

---

## 10. Criterios de aceptación globales

### v1 — Done cuando:

1. Un usuario ejecuta `npx skills add` + `npx product-hero init` + `/ph-bootstrap` y obtiene un `.product-hero/` funcional
2. Puede llevar una idea desde grilling hasta spec + tickets (embebidos o en Jira) en un flujo continuo
3. `CONTEXT.md` se actualiza durante grilling sin intervención manual
4. Ninguna mutación externa ocurre sin bloque HITL `[Y]`
5. Las skills usan vocabulario del config, nunca términos estáticos
6. Todo artefacto persistido se guarda en inglés independientemente del idioma del chat
7. Coexiste con Matt sin escribir en sus rutas (`CONTEXT.md`, `docs/agents/`, `.scratch/`)
8. `product-hero init` excluye `.product-hero/` vía `.git/info/exclude` sin tocar `.gitignore`

### v1.1 — Done cuando:

1. Un ciclo completo draft → live + PDR + GTM funciona
2. `/ph-sync` detecta y reporta drift entre roadmap, specs y tracker
3. `/ph-review-spec` bloquea ship si hay desviaciones no resueltas

### v2 — Done cuando:

1. Integraciones MCP operativas (Jira, Linear, Slack)
2. Telemetría alimenta `/ph-self-upgrade` con propuestas de mejora
3. `/ph-rollback` restaura prompts corruptos

---

## 12. Convivencia con AI Hero (Matt) y lectura de código

Product Hero está diseñado para instalarse en repos existentes que ya usan `mattpocock/skills` sin conflictos.

### 12.1 Fronteras de lectura y escritura

| Recurso | Matt (AI Hero) | Product Hero |
|---|---|---|
| `CONTEXT.md` (raíz) | **Lee/Escribe** — glosario engineering | **Lee solo** — vocabulario técnico |
| `.product-hero/CONTEXT.md` | No toca | **Lee/Escribe** — glosario PM |
| `docs/agents/` | **Lee/Escribe** — config tracker | **Lee solo** — puede importar en bootstrap |
| `.scratch/` | **Lee/Escribe** — issues locales | No toca |
| `.product-hero/` | No toca | **Lee/Escribe** — todo el estado PM |
| Codebase | **Lee/Escribe** (implement) | **Lee solo** — contexto para specs |
| Issue tracker | **Lee/Escribe** (issues, PRDs) | **Lee/Escribe** (tickets via HITL) |

**Regla de oro:** cada framework solo escribe en sus propias rutas. La lectura cruzada está permitida y es deseable.

### 12.2 Lectura de código

Las skills de Product Hero **exploran el codebase** cuando necesitan contexto técnico, igual que las de Matt:

| Skill | Por qué lee código |
|---|---|
| `/ph-to-spec` | Entender estado actual, seams, limitaciones técnicas |
| `/ph-to-tickets` | Vertical slices realistas y alcanzables |
| `/ph-review-spec` | Comparar implementación vs spec |
| `/ph-capture-feedback` | Identificar límites del feature sin referenciar internals en tickets |
| `/ph-grill-docs` | Opcional — validar términos contra el código |
| `/ph-bootstrap` | Detectar setup existente de Matt |

Al leer código, Product Hero usa el vocabulario de `CONTEXT.md` (Matt) para nombrar conceptos técnicos en las specs, pero escribe el output en `.product-hero/` en inglés.

### 12.3 Detección e importación de setup Matt

`/ph-bootstrap` detecta si el repo ya tiene setup de Matt:

```text
SI existe docs/agents/issue-tracker.md ENTONCES:
    Ofrecer importar provider/workspace a product-hero.config.json
    NO duplicar ni modificar docs/agents/
FIN SI

SI existe CONTEXT.md en raíz ENTONCES:
    Informar: "Engineering glossary detected — will read, not write"
FIN SI
```

### 12.4 Flujo combinado Matt + Product Hero

```
[Product Hero]  /ph-grill-docs → /ph-to-spec → /ph-to-tickets
[AI Hero]                                      /to-issues → /implement → /code-review
```

Product Hero produce spec + tickets estratégicos. Matt recoge desde ahí para implementación técnica. Cada uno mantiene su estado.

### 12.5 Instalación conjunta

```bash
npx skills add mattpocock/skills -y
npx skills add JoaquinJ2/product-hero -y
npx product-hero init                    # Solo crea .product-hero/
# /setup-matt-pocock-skills              # Si no está hecho
# /ph-bootstrap                             # Product Hero — puede importar de Matt
```

---

## 11. Decisiones de arquitectura (ADR resumen)

| # | Decisión | Alternativa rechazada | Razón |
|---|---|---|---|
| D1 | Separar skills (paquete) de estado (`.product-hero/`) | Monolito en `.product-hero/skills/` | Patrón probado de AI Hero; actualización independiente |
| D2 | Specs siempre en MD; tickets en tracker | PRD publicado al tracker (como Matt) | PM necesita wiki viva local; tracker para ejecución |
| D3 | `specs/draft/` + `specs/live/` | Una carpeta + frontmatter status | Separación física más clara para agentes |
| D4 | Slices embebidos en md-only | `.scratch/` local (como Matt) | Mantener `.product-hero/` lean; migración limpia a tracker |
| D5 | `_unassigned/` bucket | Parent obligatorio desde `/ph-to-spec` | No bloquear velocidad en el día a día |
| D6 | Prioridad MD, status tracker | Una sola fuente de verdad | Son ejes distintos; mezclarlos causa drift |
| D7 | `grill-with-docs` ≠ `grill-strategy` | Un solo grill | Dominio vs stakeholders son preguntas diferentes |
| D8 | Cursor Rule para HITL | `system-prompt.md` en `.product-hero/` | Cursor descubre rules, no symlinks a .md sueltos |
| D9 | English persistence | Idioma del usuario en artefactos | Un solo idioma canónico para specs, skills y contexto; mejor para equipos internacionales y agentes |
| D10 | `.git/info/exclude` por default | `.gitignore` obligatorio | Estado PM privado por defecto sin modificar archivos commiteables del repo |
| D11 | Lectura de código, escritura acotada | Product Hero aislado del codebase | Specs realistas requieren contexto técnico; escritura solo en `.product-hero/` |
| D12 | Fronteras con Matt | Un solo CONTEXT.md compartido | Cada framework tiene su glosario; lectura cruzada, escritura separada |

---

## Apéndice A — Template de spec (draft)

```yaml
---
delivery_unit: login-sso
parent_unit: acme-corp
status: draft
tracker_parent: null
tracker_refs: []
created: 2026-07-09
updated: 2026-07-09
---

# {{vocabulary.spec_document_name}}: Login SSO

## Problem Statement
...

## Solution
...

## User Stories
1. As a {{vocabulary.user_target}}, I want ...

## Acceptance Criteria
- [ ] ...

## Vertical Slices
<!-- md-only mode only. Removed after tracker migration -->
### Slice 1: Basic SSO redirect
**Blocked by:** None
- [ ] Given ... When ... Then ...

## Out of Scope
...
```

## Apéndice B — Template de decision map

```markdown
# Decision Map: {{initiative-name}}

## auth-strategy: SSO or magic links?
Blocked by: —
Status: open
Type: Grilling

### Question
Which authentication method for the MVP?

### Answer
(pending)
```
