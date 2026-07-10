const { readFileSync, existsSync } = require("fs");
const { join } = require("path");
const { getConfigValue, interpolate } = require("./interpolate");
const { CONTEXT_DIR } = require("./context");

const VERDICT_BLOCKER = "blocker";
const VERDICT_TRADE_OFF = "trade-off";
const VERDICT_PASS = "pass";
const NEXT_SKILL_WHEN_CLEAR = "/ph-to-spec";
const NEXT_SKILL_WHEN_BLOCKED = "/ph-decision-map";

/** @type {readonly { id: string, title: string, heading: string, focus: string, promptTemplate: string }[]} */
const STRATEGY_PERSONAS = Object.freeze([
  {
    id: "ceo",
    title: "CEO",
    heading: "CEO (ROI)",
    focus: "ROI, opportunity cost, and strategic alignment with current OKRs",
    promptTemplate:
      "As CEO, challenge whether this {{core_entities.delivery_unit}} is the highest-ROI use of the team this quarter. Tie questions to `context/current-okrs.md` and `context/business-model.md`.",
  },
  {
    id: "engineering",
    title: "Engineering",
    heading: "Engineering (technical debt)",
    focus: "technical debt, feasibility, and maintenance burden",
    promptTemplate:
      "As Engineering, stress-test feasibility, hidden debt, and operational burden for this {{core_entities.delivery_unit}}. Reference `context/product-stack.md` and `context/product-principles.md`.",
  },
  {
    id: "user",
    title: "User",
    heading: "User ({{vocabulary.user_target}} frustration)",
    focus: "frustration, adoption risk, and workflow friction for the {{vocabulary.user_target}}",
    promptTemplate:
      "As the {{vocabulary.user_target}}, challenge adoption risk, frustration, and workflow friction. Reference `context/user-personas.md` and concrete user scenarios.",
  },
]);

/** @type {readonly string[]} */
const STRATEGY_CONTEXT_FILES = Object.freeze([
  "current-okrs.md",
  "business-model.md",
  "product-principles.md",
  "user-personas.md",
  "product-stack.md",
]);

/**
 * @typedef {{
 *   personaId: string,
 *   concerns: string[],
 *   questions: string[],
 *   verdict: "blocker" | "trade-off" | "pass"
 * }} PersonaFindings
 */

/**
 * @typedef {{
 *   problemStatement: string,
 *   outOfScope: string[],
 *   acceptanceCriteria: string[]
 * }} SpecInputSeeds
 */

/**
 * @param {string} personaId
 * @returns {{ id: string, title: string, heading: string, focus: string, promptTemplate: string }}
 */
function getPersonaById(personaId) {
  const persona = STRATEGY_PERSONAS.find((entry) => entry.id === personaId);
  if (!persona) {
    throw new Error(`Unknown strategy persona: ${personaId}`);
  }

  return persona;
}

/**
 * @param {Record<string, unknown>} config
 * @returns {{
 *   deliveryUnit: string,
 *   parentUnit: string,
 *   userTarget: string,
 *   specDocumentName: string
 * }}
 */
function getStrategyVocabulary(config) {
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
 * @param {{
 *   persona: (typeof STRATEGY_PERSONAS)[number],
 *   config: Record<string, unknown>,
 *   initiative: string
 * }} options
 * @returns {string}
 */
function buildPersonaInterviewBrief(options) {
  const initiative = options.initiative.trim();
  if (!initiative) {
    throw new Error("initiative is required.");
  }

  const prompt = interpolate(options.persona.promptTemplate, options.config);
  const heading = interpolate(options.persona.heading, options.config);

  return [
    `## ${heading}`,
    `Initiative under review: ${initiative}`,
    `Focus: ${options.persona.focus}`,
    prompt,
    "",
    "Ask pointed questions. Capture concerns, open questions, and a verdict: blocker, trade-off, or pass.",
  ].join("\n");
}

/**
 * @param {(typeof STRATEGY_PERSONAS)[number]} persona
 * @param {PersonaFindings} findings
 * @param {Record<string, unknown>} [config]
 * @returns {string}
 */
function buildPersonaFindingsSection(persona, findings, config = {}) {
  if (!Array.isArray(findings.concerns) || findings.concerns.length === 0) {
    throw new Error(`${persona.id} findings require at least one concern.`);
  }

  if (!Array.isArray(findings.questions) || findings.questions.length === 0) {
    throw new Error(`${persona.id} findings require at least one open question.`);
  }

  const heading = interpolate(persona.heading, config);
  const concerns = findings.concerns.map((item) => `- ${item.trim()}`).join("\n");
  const questions = findings.questions.map((item) => `- ${item.trim()}`).join("\n");

  return [
    `## ${heading}`,
    `**Verdict:** ${findings.verdict}`,
    "",
    "### Concerns",
    concerns,
    "",
    "### Open questions",
    questions,
    "",
  ].join("\n").trimEnd();
}

/**
 * @param {string[]} items
 * @returns {string}
 */
function formatBulletList(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return "- None identified.";
  }

  return items.map((item) => `- ${item.trim()}`).join("\n");
}

/**
 * @param {SpecInputSeeds} specInputs
 * @returns {string}
 */
function buildSpecInputsSection(specInputs) {
  if (!specInputs.problemStatement || !specInputs.problemStatement.trim()) {
    throw new Error("specInputs.problemStatement is required.");
  }

  return [
    "## Spec inputs for /ph-to-spec",
    `Problem statement seed: ${specInputs.problemStatement.trim()}`,
    "",
    "Out-of-scope seed:",
    formatBulletList(specInputs.outOfScope || []),
    "",
    "Acceptance criteria seeds:",
    formatBulletList(specInputs.acceptanceCriteria || []),
    "",
  ].join("\n").trimEnd();
}

/**
 * @param {{
 *   initiative: string,
 *   initiativeSummary: string,
 *   personaFindings: PersonaFindings[],
 *   tensions?: string[],
 *   blockers?: string[],
 *   tradeOffs?: string[],
 *   specInputs: SpecInputSeeds,
 *   config?: Record<string, unknown>
 * }} options
 * @returns {string}
 */
function buildStrategyFeedbackDocument(options) {
  const initiative = options.initiative.trim();
  const initiativeSummary = options.initiativeSummary.trim();

  if (!initiative) {
    throw new Error("initiative is required.");
  }

  if (!initiativeSummary) {
    throw new Error("initiativeSummary is required.");
  }

  if (!Array.isArray(options.personaFindings) || options.personaFindings.length === 0) {
    throw new Error("At least one persona findings block is required.");
  }

  const config = options.config || {};
  const personaSections = options.personaFindings.map((findings) => {
    const persona = getPersonaById(findings.personaId);
    return buildPersonaFindingsSection(persona, findings, config);
  });

  const blockers = options.blockers || [];
  const hasBlockingVerdict = options.personaFindings.some(
    (findings) => findings.verdict === VERDICT_BLOCKER
  );
  const nextSkill = suggestNextSkill({
    blockerCount: blockers.length,
    hasBlockingVerdict,
  });

  return [
    `# Strategy Stress Test: ${initiative}`,
    "",
    "## Initiative",
    initiativeSummary,
    "",
    ...personaSections,
    "",
    "## Cross-persona tensions",
    formatBulletList(options.tensions || []),
    "",
    "## Blockers",
    formatBulletList(blockers),
    "",
    "## Acceptable trade-offs",
    formatBulletList(options.tradeOffs || []),
    "",
    buildSpecInputsSection(options.specInputs),
    "",
    "## Recommended next step",
    nextSkill,
    "",
  ].join("\n");
}

/**
 * @param {string} content
 * @returns {{
 *   initiative: string,
 *   initiativeSummary: string,
 *   personaFindings: PersonaFindings[],
 *   tensions: string[],
 *   blockers: string[],
 *   tradeOffs: string[],
 *   specInputs: SpecInputSeeds,
 *   nextSkill: string
 * }}
 */
function parseStrategyFeedback(content) {
  const initiativeMatch = content.match(/^# Strategy Stress Test:\s*(.+)$/m);
  const summaryMatch = content.match(/## Initiative\n([\s\S]*?)\n\n## /);
  const nextSkillMatch = content.match(/## Recommended next step\n(.+)$/m);

  /** @type {PersonaFindings[]} */
  const personaFindings = [];
  const personaPattern =
    /## ([^\n]+)\n\*\*Verdict:\*\*\s*(blocker|trade-off|pass)\n\n### Concerns\n([\s\S]*?)\n\n### Open questions\n([\s\S]*?)(?=\n## |\s*$)/g;

  let match;
  while ((match = personaPattern.exec(content)) !== null) {
    const heading = match[1].trim();
    const persona = STRATEGY_PERSONAS.find((entry) => {
      const normalizedHeading = entry.heading.replace(/\{\{[^}]+\}\}/g, ".*");
      return new RegExp(`^${normalizedHeading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`).test(
        heading
      ) || entry.heading === heading;
    });

    const concerns = [...match[3].matchAll(/^- (.+)$/gm)].map((item) => item[1].trim());
    const questions = [...match[4].matchAll(/^- (.+)$/gm)].map((item) => item[1].trim());

    personaFindings.push({
      personaId: persona ? persona.id : heading.toLowerCase(),
      concerns,
      questions,
      verdict: match[2],
    });
  }

  const listSection = (heading) => {
    const sectionMatch = content.match(
      new RegExp(`## ${heading}\\n([\\s\\S]*?)(?=\\n## |\\s*$)`)
    );
    if (!sectionMatch) {
      return [];
    }

    return [...sectionMatch[1].matchAll(/^- (.+)$/gm)]
      .map((item) => item[1].trim())
      .filter((item) => item !== "None identified.");
  };

  const problemMatch = content.match(/Problem statement seed:\s*(.+)/);
  const outOfScopeMatch = content.match(
    /Out-of-scope seed:\n([\s\S]*?)\n\nAcceptance criteria seeds:/
  );
  const acceptanceMatch = content.match(
    /Acceptance criteria seeds:\n([\s\S]*?)\n\n## Recommended next step/
  );

  return {
    initiative: initiativeMatch ? initiativeMatch[1].trim() : "",
    initiativeSummary: summaryMatch ? summaryMatch[1].trim() : "",
    personaFindings,
    tensions: listSection("Cross-persona tensions"),
    blockers: listSection("Blockers"),
    tradeOffs: listSection("Acceptable trade-offs"),
    specInputs: {
      problemStatement: problemMatch ? problemMatch[1].trim() : "",
      outOfScope: outOfScopeMatch
        ? [...outOfScopeMatch[1].matchAll(/^- (.+)$/gm)].map((item) => item[1].trim())
        : [],
      acceptanceCriteria: acceptanceMatch
        ? [...acceptanceMatch[1].matchAll(/^- (.+)$/gm)].map((item) => item[1].trim())
        : [],
    },
    nextSkill: nextSkillMatch ? nextSkillMatch[1].trim() : NEXT_SKILL_WHEN_CLEAR,
  };
}

/**
 * @param {string} content
 * @returns {{
 *   blockerCount: number,
 *   personaCount: number,
 *   openQuestionCount: number,
 *   hasBlockers: boolean,
 *   nextSkill: string
 * }}
 */
function summarizeStrategyFeedback(content) {
  const parsed = parseStrategyFeedback(content);
  const openQuestionCount = parsed.personaFindings.reduce(
    (count, findings) => count + findings.questions.length,
    0
  );

  return {
    blockerCount: parsed.blockers.length,
    personaCount: parsed.personaFindings.length,
    openQuestionCount: parsed.personaFindings.reduce(
      (count, findings) => count + findings.questions.length,
      0
    ),
    hasBlockers:
      parsed.blockers.length > 0 ||
      parsed.personaFindings.some((findings) => findings.verdict === VERDICT_BLOCKER),
    nextSkill: suggestNextSkill({
      blockerCount: parsed.blockers.length,
      hasBlockingVerdict: parsed.personaFindings.some(
        (findings) => findings.verdict === VERDICT_BLOCKER
      ),
    }),
  };
}

/**
 * @param {{ blockerCount: number, hasBlockingVerdict?: boolean }} options
 * @returns {string}
 */
function suggestNextSkill(options) {
  if (options.blockerCount > 0 || options.hasBlockingVerdict) {
    return NEXT_SKILL_WHEN_BLOCKED;
  }

  return NEXT_SKILL_WHEN_CLEAR;
}

/**
 * @param {string} productHeroDir
 * @returns {{
 *   contextFiles: Array<{ file: string, content: string }>,
 *   roadmap: string | null,
 *   readOnly: true
 * }}
 */
function loadStrategyContext(productHeroDir) {
  const contextDir = join(productHeroDir, CONTEXT_DIR);
  /** @type {Array<{ file: string, content: string }>} */
  const contextFiles = [];

  for (const file of STRATEGY_CONTEXT_FILES) {
    const filePath = join(contextDir, file);
    contextFiles.push({
      file,
      content: existsSync(filePath) ? readFileSync(filePath, "utf8") : "",
    });
  }

  const roadmapPath = join(productHeroDir, "roadmap.md");

  return {
    contextFiles,
    roadmap: existsSync(roadmapPath) ? readFileSync(roadmapPath, "utf8") : null,
    readOnly: true,
  };
}

/**
 * @param {Record<string, unknown>} config
 * @param {string} initiative
 * @returns {string[]}
 */
function buildStrategyStressTestPlan(config, initiative) {
  return STRATEGY_PERSONAS.map((persona) =>
    buildPersonaInterviewBrief({ persona, config, initiative })
  );
}

module.exports = {
  STRATEGY_PERSONAS,
  STRATEGY_CONTEXT_FILES,
  VERDICT_BLOCKER,
  VERDICT_TRADE_OFF,
  VERDICT_PASS,
  NEXT_SKILL_WHEN_CLEAR,
  NEXT_SKILL_WHEN_BLOCKED,
  getPersonaById,
  getStrategyVocabulary,
  buildPersonaInterviewBrief,
  buildPersonaFindingsSection,
  buildSpecInputsSection,
  buildStrategyFeedbackDocument,
  parseStrategyFeedback,
  summarizeStrategyFeedback,
  suggestNextSkill,
  loadStrategyContext,
  buildStrategyStressTestPlan,
};
