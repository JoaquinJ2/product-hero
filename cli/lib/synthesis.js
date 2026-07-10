const { readFileSync, writeFileSync, existsSync } = require("fs");
const { join } = require("path");
const { getConfigValue, interpolate } = require("./interpolate");
const { stripImplementationInternals } = require("./capture-feedback");
const { toSlug } = require("./to-spec");
const { assertProductHeroWritePath } = require("./glossary");
const { writeContextPillar } = require("./setup-product");

const NEXT_SKILL_PRIORITIZE = "/ph-prioritize";
const NEXT_SKILL_TO_SPEC = "/ph-to-spec";
const USER_PERSONAS_RELATIVE_PATH = "context/user-personas.md";

/** @type {readonly string[]} */
const SYNTHESIS_THEMES = Object.freeze([
  "opportunity",
  "ux-friction",
  "open-question",
  "defect",
]);

/**
 * @typedef {{
 *   title: string,
 *   summary: string,
 *   theme: string,
 *   signals?: string[],
 *   domainTerms?: string[],
 *   personaArchetypes?: string[]
 * }} SynthesisSignal
 */

/**
 * @typedef {{
 *   slug: string,
 *   title: string,
 *   theme: string,
 *   summary: string,
 *   signals: string[],
 *   parentUnit?: string | null,
 *   roadmapSection: "next" | "later"
 * }} SynthesisOpportunity
 */

/**
 * @typedef {{
 *   archetype: string,
 *   painPoints?: string[],
 *   goals?: string[],
 *   behaviors?: string[]
 * }} PersonaArchetypeUpdate
 */

/**
 * @param {Record<string, unknown>} config
 * @returns {{
 *   deliveryUnit: string,
 *   parentUnit: string,
 *   userTarget: string,
 *   specDocumentName: string
 * }}
 */
function getSynthesisVocabulary(config) {
  return {
    deliveryUnit:
      getConfigValue(config, "core_entities.delivery_unit") || "delivery unit",
    parentUnit:
      getConfigValue(config, "core_entities.parent_unit") || "parent unit",
    userTarget: getConfigValue(config, "vocabulary.user_target") || "user",
    specDocumentName:
      getConfigValue(config, "vocabulary.spec_document_name") || "spec",
  };
}

/**
 * @param {string} [date]
 * @returns {string}
 */
function buildSynthesisSourceTag(date) {
  const normalized = date || new Date().toISOString().slice(0, 10);
  return `synthesis-${normalized}`;
}

/**
 * @param {string} summary
 * @returns {string}
 */
function deriveTitleFromSummary(summary) {
  const cleaned = summary.replace(/[.!?]+$/, "").trim();
  const words = cleaned.split(/\s+/).slice(0, 8);
  return words.join(" ");
}

/**
 * @param {string} summary
 * @returns {string}
 */
function inferThemeFromSummary(summary) {
  const lower = summary.toLowerCase();

  if (/\b(bug|defect|fail|error|broken)\b/.test(lower)) {
    return "defect";
  }

  if (/\b(confus|friction|skip|wizard|unclear|hard to)\b/.test(lower)) {
    return "ux-friction";
  }

  if (/\b(question|unsure|whether|should we)\b/.test(lower)) {
    return "open-question";
  }

  return "opportunity";
}

/**
 * @param {string} text
 * @returns {SynthesisSignal[]}
 */
function parseCaptureFeedbackNotes(text) {
  if (!text || !text.trim()) {
    return [];
  }

  const sections = text.split(/^###\s+\d+\.\s+/m).slice(1);
  /** @type {SynthesisSignal[]} */
  const signals = [];

  for (const section of sections) {
    const titleLine = section.split("\n")[0].trim();
    const themeMatch = section.match(/\*\*Theme:\*\*\s*([^\n]+)/i);
    const happenedMatch = section.match(/\*\*What happened:\*\*\s*([\s\S]*?)(?=\n\*\*|$)/i);
    const expectedMatch = section.match(/\*\*What was expected:\*\*\s*([\s\S]*?)(?=\n\*\*|$)/i);
    const domainTermsMatch = section.match(
      /\*\*Domain terms:\*\*\s*([\s\S]*?)(?=\n\*\*|$)/i
    );
    const personaMatch = section.match(
      /\*\*Persona archetypes:\*\*\s*([\s\S]*?)(?=\n\*\*|\n## |\s*$)/i
    );

    const whatHappened = stripImplementationInternals(happenedMatch?.[1] || "");
    const whatExpected = stripImplementationInternals(expectedMatch?.[1] || "");
    const summary = [whatHappened, whatExpected].filter(Boolean).join(" Expected: ");

    const domainTerms = domainTermsMatch
      ? domainTermsMatch[1]
          .split("\n")
          .map((line) => line.replace(/^-\s*/, "").trim())
          .filter(Boolean)
      : [];

    const personaArchetypes = personaMatch
      ? personaMatch[1]
          .split("\n")
          .map((line) => line.replace(/^-\s*/, "").trim())
          .filter(Boolean)
      : [];

    signals.push({
      title: titleLine,
      summary: summary || whatHappened || titleLine,
      theme: (themeMatch?.[1] || "opportunity").trim(),
      domainTerms,
      personaArchetypes,
    });
  }

  return signals;
}

/**
 * @param {string} text
 * @returns {SynthesisSignal[]}
 */
function parseUnstructuredInput(text) {
  if (!text || !text.trim()) {
    return [];
  }

  /** @type {SynthesisSignal[]} */
  const signals = [];

  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    const bullet = line.match(/^[-*]\s+(.+)$/);
    if (bullet) {
      const summary = stripImplementationInternals(bullet[1]);
      signals.push({
        title: deriveTitleFromSummary(summary),
        summary,
        theme: inferThemeFromSummary(summary),
      });
      continue;
    }

    if (/^#{1,6}\s+/.test(line) || /^Support call transcript/i.test(line)) {
      continue;
    }

    const summary = stripImplementationInternals(line);
    if (summary.length > 20) {
      signals.push({
        title: deriveTitleFromSummary(summary),
        summary,
        theme: inferThemeFromSummary(summary),
      });
    }
  }

  return signals;
}

/**
 * @param {string} text
 * @param {{ format?: "auto" | "capture-feedback" | "unstructured" }} [options]
 * @returns {SynthesisSignal[]}
 */
function parseSynthesisInput(text, options = {}) {
  const format = options.format || "auto";

  if (format === "capture-feedback") {
    return parseCaptureFeedbackNotes(text);
  }

  if (format === "unstructured") {
    return parseUnstructuredInput(text);
  }

  if (/^#\s+Feedback capture notes/m.test(text) || /^###\s+\d+\./m.test(text)) {
    return parseCaptureFeedbackNotes(text);
  }

  return parseUnstructuredInput(text);
}

/**
 * @param {SynthesisSignal[]} signals
 * @param {{ parentUnit?: string | null, readyForSpec?: boolean }} [options]
 * @returns {SynthesisOpportunity[]}
 */
function clusterOpportunities(signals, options = {}) {
  /** @type {Map<string, SynthesisOpportunity & { domainTerms: string[], personaArchetypes: string[] }>} */
  const grouped = new Map();

  for (const signal of signals) {
    const slug = toSlug(signal.title);
    const key = `${signal.theme}::${slug}`;
    const existing = grouped.get(key);

    if (existing) {
      existing.signals.push(signal.summary);
      existing.summary = existing.signals.join(" ");
      existing.domainTerms.push(...(signal.domainTerms || []));
      existing.personaArchetypes.push(...(signal.personaArchetypes || []));
      continue;
    }

    grouped.set(key, {
      slug,
      title: signal.title,
      theme: signal.theme,
      summary: signal.summary,
      signals: [signal.summary],
      parentUnit: options.parentUnit || null,
      roadmapSection: options.parentUnit ? "next" : "later",
      domainTerms: [...(signal.domainTerms || [])],
      personaArchetypes: [...(signal.personaArchetypes || [])],
    });
  }

  return [...grouped.values()].map(
    ({ domainTerms, personaArchetypes, ...opportunity }) => opportunity
  );
}

/**
 * @param {SynthesisOpportunity} opportunity
 * @param {string} sourceTag
 * @returns {string}
 */
function buildRoadmapOpportunityLine(opportunity, sourceTag) {
  const parts = [`- [${opportunity.slug}]`];

  if (opportunity.parentUnit) {
    parts.push(`parent: ${opportunity.parentUnit}`);
  }

  parts.push(`source: ${sourceTag}`);
  return parts.join(" | ");
}

/**
 * @param {SynthesisOpportunity[]} opportunities
 * @param {Record<string, unknown>} config
 * @param {{ sourceTag: string }} options
 * @returns {string[]}
 */
function buildRoadmapOpportunityLines(opportunities, config, options) {
  return opportunities.map((opportunity) =>
    buildRoadmapOpportunityLine(opportunity, options.sourceTag)
  );
}

/**
 * @param {SynthesisOpportunity[]} opportunities
 * @param {{ sourceTag: string, synthesizedAt: string }} options
 * @returns {string}
 */
function formatOpportunityClusters(opportunities, options) {
  return opportunities
    .map((opportunity) => {
      const sectionLabel =
        opportunity.roadmapSection === "next" ? "Next" : "Later";

      return [
        `## Cluster: ${opportunity.title}`,
        `- Theme: ${opportunity.theme}`,
        `- Roadmap section: ${sectionLabel}`,
        `- Slug: ${opportunity.slug}`,
        `- Source: ${options.sourceTag}`,
        opportunity.parentUnit ? `- Parent: ${opportunity.parentUnit}` : "",
        "",
        opportunity.summary,
        "",
        "### Signals",
        ...opportunity.signals.map((signal) => `- ${signal}`),
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}

/**
 * @param {Record<string, unknown>} config
 * @param {SynthesisOpportunity[]} opportunities
 * @param {{ sourceTag: string, synthesizedAt: string, nextSkill: string }} options
 * @returns {string}
 */
function buildSynthesisOpportunitiesDocument(config, opportunities, options) {
  const vocabulary = getSynthesisVocabulary(config);

  return [
    "# Synthesis opportunities",
    "",
    interpolate(
      "Grouped opportunities from unstructured input for {{core_entities.delivery_unit}} planning.",
      config
    ),
    "",
    "## Session",
    `- Synthesized: ${options.synthesizedAt}`,
    `- Source tag: ${options.sourceTag}`,
    `- User target: ${vocabulary.userTarget}`,
    "",
    formatOpportunityClusters(opportunities, options),
    "",
    "## Roadmap-ready lines",
    "",
    ...buildRoadmapOpportunityLines(opportunities, config, {
      sourceTag: options.sourceTag,
    }),
    "",
    "## Recommended next step",
    options.nextSkill,
    "",
  ].join("\n");
}

/**
 * @param {SynthesisSignal[]} signals
 * @param {string} [existingContent]
 * @returns {PersonaArchetypeUpdate[]}
 */
function detectPersonaArchetypeUpdates(signals, existingContent = "") {
  /** @type {PersonaArchetypeUpdate[]} */
  const updates = [];
  const seen = new Set();
  const haystack = existingContent.toLowerCase();

  for (const signal of signals) {
    for (const archetype of signal.personaArchetypes || []) {
      const key = archetype.toLowerCase();
      if (seen.has(key) || haystack.includes(key)) {
        continue;
      }

      seen.add(key);
      updates.push({
        archetype,
        painPoints: [signal.summary],
      });
    }
  }

  return updates;
}

/**
 * @param {string} content
 * @param {PersonaArchetypeUpdate[]} updates
 * @returns {string}
 */
function applyPersonaArchetypeUpdates(content, updates) {
  let result = content.trimEnd();

  if (!/## Secondary personas/i.test(result)) {
    result = `${result}\n\n## Secondary personas\n`;
  }

  for (const update of updates) {
    const lines = [
      "",
      `### ${update.archetype}`,
      "",
    ];

    if (update.goals?.length) {
      lines.push("**Goals:**", ...update.goals.map((goal) => `- ${goal}`), "");
    }

    if (update.painPoints?.length) {
      lines.push("**Pain points:**", ...update.painPoints.map((point) => `- ${point}`), "");
    }

    if (update.behaviors?.length) {
      lines.push("**Behaviors:**", ...update.behaviors.map((behavior) => `- ${behavior}`), "");
    }

    result = `${result}${lines.join("\n")}`.trimEnd();
  }

  return `${result}\n`;
}

/**
 * @param {{
 *   productHeroDir: string,
 *   updates: PersonaArchetypeUpdate[]
 * }} options
 * @returns {{ personasRelativePath: string, updated: boolean }}
 */
function writeUserPersonaUpdates(options) {
  const relativePath = `.product-hero/${USER_PERSONAS_RELATIVE_PATH}`;
  assertProductHeroWritePath(relativePath);

  if (!options.updates.length) {
    return { personasRelativePath: USER_PERSONAS_RELATIVE_PATH, updated: false };
  }

  const absolutePath = join(options.productHeroDir, USER_PERSONAS_RELATIVE_PATH);
  const existing = existsSync(absolutePath)
    ? readFileSync(absolutePath, "utf8")
    : "# User Personas\n\n## Primary persona\n\n## Secondary personas\n";

  const updatedContent = applyPersonaArchetypeUpdates(existing, options.updates);
  writeContextPillar({
    productHeroDir: options.productHeroDir,
    file: "user-personas.md",
    content: updatedContent,
  });

  return { personasRelativePath: USER_PERSONAS_RELATIVE_PATH, updated: true };
}

/**
 * @param {SynthesisSignal[]} signals
 * @returns {string[]}
 */
function detectDomainTermsNeedingModeling(signals) {
  const terms = new Set();

  for (const signal of signals) {
    for (const term of signal.domainTerms || []) {
      if (term.trim()) {
        terms.add(term.trim());
      }
    }
  }

  return [...terms];
}

/**
 * @param {SynthesisOpportunity[]} opportunities
 * @param {{ readyForSpec?: boolean }} [options]
 * @returns {string}
 */
function suggestNextSkill(opportunities, options = {}) {
  if (
    options.readyForSpec &&
    opportunities.length === 1 &&
    opportunities[0].parentUnit
  ) {
    return NEXT_SKILL_TO_SPEC;
  }

  return NEXT_SKILL_PRIORITIZE;
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function buildSynthesisBrief(config) {
  return [
    "# Synthesis session",
    "",
    "Cluster unstructured dumps into grouped opportunities for {{core_entities.delivery_unit}} planning.",
    "",
    "Accept raw transcripts, notes, or structured `/ph-capture-feedback` synthesis notes.",
    "Write all persisted output in English.",
    "",
    "When domain terms shift, invoke `skills/ph-domain-modeling/SKILL.md` and update `.product-hero/CONTEXT.md` inline.",
    "When persona archetypes emerge, update `context/user-personas.md` with `writeUserPersonaUpdates()`.",
    "",
    "Emit roadmap-ready lines with `source: synthesis-YYYY-MM-DD` for `/ph-prioritize`.",
    "Recommend `/ph-prioritize` for multiple opportunities or `/ph-to-spec` when one opportunity is ready to shape.",
    "",
    "Vocabulary: {{core_entities.delivery_unit}} / {{core_entities.parent_unit}}.",
    "",
  ]
    .map((line) => interpolate(line, config))
    .join("\n");
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   input?: string,
 *   format?: "auto" | "capture-feedback" | "unstructured",
 *   parentUnit?: string | null,
 *   synthesizedAt?: string,
 *   readyForSpec?: boolean,
 *   personaContent?: string,
 *   writePersonas?: boolean,
 *   productHeroDir?: string
 * }} options
 */
function runSynthesis(options) {
  const config = options.config;
  const input = options.input || "";
  const synthesizedAt = options.synthesizedAt || new Date().toISOString().slice(0, 10);
  const sourceTag = buildSynthesisSourceTag(synthesizedAt);
  const signals = parseSynthesisInput(input, { format: options.format });
  const opportunities = clusterOpportunities(signals, {
    parentUnit: options.parentUnit,
    readyForSpec: options.readyForSpec,
  });
  const nextSkill = suggestNextSkill(opportunities, {
    readyForSpec: options.readyForSpec,
  });
  const document = buildSynthesisOpportunitiesDocument(config, opportunities, {
    sourceTag,
    synthesizedAt,
    nextSkill,
  });
  const roadmapLines = buildRoadmapOpportunityLines(opportunities, config, {
    sourceTag,
  });
  const personaUpdates = detectPersonaArchetypeUpdates(
    signals,
    options.personaContent || ""
  );
  const domainTerms = detectDomainTermsNeedingModeling(signals);

  let personasWrite = { personasRelativePath: USER_PERSONAS_RELATIVE_PATH, updated: false };
  if (options.writePersonas && options.productHeroDir && personaUpdates.length > 0) {
    personasWrite = writeUserPersonaUpdates({
      productHeroDir: options.productHeroDir,
      updates: personaUpdates,
    });
  }

  return {
    signals,
    opportunities,
    document,
    roadmapLines,
    sourceTag,
    personaUpdates,
    domainTerms,
    shouldInvokeDomainModeling: domainTerms.length > 0,
    nextSkill,
    personasWrite,
  };
}

module.exports = {
  NEXT_SKILL_PRIORITIZE,
  NEXT_SKILL_TO_SPEC,
  USER_PERSONAS_RELATIVE_PATH,
  SYNTHESIS_THEMES,
  getSynthesisVocabulary,
  buildSynthesisSourceTag,
  parseCaptureFeedbackNotes,
  parseUnstructuredInput,
  parseSynthesisInput,
  clusterOpportunities,
  buildRoadmapOpportunityLine,
  buildRoadmapOpportunityLines,
  buildSynthesisOpportunitiesDocument,
  detectPersonaArchetypeUpdates,
  applyPersonaArchetypeUpdates,
  writeUserPersonaUpdates,
  detectDomainTermsNeedingModeling,
  suggestNextSkill,
  buildSynthesisBrief,
  runSynthesis,
};
