const { readFileSync, existsSync } = require("fs");
const { join } = require("path");
const { homedir } = require("os");
const { runPreconditionGate } = require("./gate");
const { getConfigValue, interpolate } = require("./interpolate");
const { readSessionState } = require("./handoff");
const { PRODUCT_HERO_DIR } = require("./init");

const GLOBAL_REGISTRY_FILENAME = "global-registry.json";
const GLOBAL_REGISTRY_PATH = join(homedir(), ".product-hero", GLOBAL_REGISTRY_FILENAME);

/** @type {readonly string[]} */
const V1_MAIN_PIPELINE = Object.freeze([
  "/ph-grill-docs",
  "/ph-decision-map",
  "/ph-grill-strategy",
  "/ph-to-spec",
  "/ph-to-tickets",
  "/ph-handoff",
]);

/** @type {readonly { skill: string, patterns: RegExp[], reason: string }[]} */
const INTENT_RULES = Object.freeze([
  {
    skill: "/ph-handoff",
    patterns: [/hand\s*off/i, /end (the )?session/i, /wrap up/i],
    reason: "Compress the current session into telemetry/session-state.json.",
  },
  {
    skill: "/ph-to-tickets",
    patterns: [/vertical slice/i, /break.*down/i, /ticket/i, /slice/i],
    reason: "Break the draft spec into vertical slices or tracker issues.",
  },
  {
    skill: "/ph-to-spec",
    patterns: [/write (the )?spec/i, /document (this|the)/i, /\bto-spec\b/i, /\bprd\b/i],
    reason: "Author or iterate the {{vocabulary.spec_document_name}} for this {{core_entities.delivery_unit}} in draft specs.",
  },
  {
    skill: "/ph-grill-strategy",
    patterns: [/stakeholder/i, /ceo/i, /engineering/i, /stress test/i, /strategy validation/i],
    reason: "Validate strategic fit with CEO, Engineering, and User personas.",
  },
  {
    skill: "/ph-decision-map",
    patterns: [/open questions?/i, /multiple decisions?/i, /decision map/i, /unresolved/i],
    reason: "Structure unresolved strategic questions before spec work.",
  },
  {
    skill: "/ph-grill-docs",
    patterns: [/vague idea/i, /discover/i, /vocabulary/i, /domain model/i, /fuzzy terms?/i],
    reason: "Sharpen product vocabulary and domain boundaries first.",
  },
  {
    skill: "/ph-setup-product",
    patterns: [/setup product/i, /context pillars?/i, /fill context/i],
    reason: "Complete the five context pillars before shaping work.",
  },
  {
    skill: "/ph-bootstrap",
    patterns: [/ph-bootstrap/i, /\bbootstrap\b/i, /initialize/i, /initialise/i],
    reason: "Initialize polymorphic project config after product-hero init.",
  },
]);

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function buildV1PipelineSummary(config) {
  const deliveryUnit =
    getConfigValue(config, "core_entities.delivery_unit") || "delivery unit";
  const specDocumentName =
    getConfigValue(config, "vocabulary.spec_document_name") || "spec";

  return [
    "v1 main pipeline:",
    "  vague idea",
    `    → /ph-grill-docs       (sharpen vocabulary for each ${deliveryUnit})`,
    "    → /ph-decision-map           (if multiple open questions)",
    "    → /ph-grill-strategy         (stakeholder stress test)",
    `    → /ph-to-spec                (${specDocumentName} in MD)`,
    "    → /ph-to-tickets             (vertical slices → tracker or embedded)",
    "    → /ph-handoff                (compact session)",
  ].join("\n");
}

/**
 * @param {string} intent
 * @returns {{ recommendedSkill: string, reason: string, requiresConfirmation: true }}
 */
function routeUserIntent({ intent }) {
  const normalized = intent.trim();
  if (!normalized) {
    throw new Error("intent is required.");
  }

  if (/what should i do next/i.test(normalized) || /which skill/i.test(normalized)) {
    return {
      recommendedSkill: "/ph",
      reason:
        "Clarify where you are in the v1 pipeline and recommend the next user-invoked skill.",
      requiresConfirmation: true,
    };
  }

  for (const rule of INTENT_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(normalized))) {
      return {
        recommendedSkill: rule.skill,
        reason: rule.reason,
        requiresConfirmation: true,
      };
    }
  }

  return {
    recommendedSkill: "/ph-grill-docs",
    reason:
      "Start with domain discovery when intent is ambiguous or still early in shaping.",
    requiresConfirmation: true,
  };
}

/**
 * @returns {{ skills: Array<Record<string, unknown>> } | null}
 */
function loadGlobalSkillRegistry() {
  if (!existsSync(GLOBAL_REGISTRY_PATH)) {
    return null;
  }

  const parsed = JSON.parse(readFileSync(GLOBAL_REGISTRY_PATH, "utf8"));
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.skills)) {
    return { skills: [] };
  }

  return parsed;
}

/**
 * @param {{ skills: Array<Record<string, unknown>> } | null} registry
 * @param {string[]} projectSkills
 * @returns {Array<Record<string, unknown>>}
 */
function findGlobalSkillsNotInProject(registry, projectSkills) {
  if (!registry || !Array.isArray(registry.skills)) {
    return [];
  }

  const installed = new Set(projectSkills.map((skill) => skill.replace(/^\//, "")));

  return registry.skills.filter((skill) => {
    const name = typeof skill.name === "string" ? skill.name : "";
    return name && !installed.has(name);
  });
}

/**
 * @param {string} repoRoot
 * @param {{ intent: string }} options
 * @returns {{
 *   recommendedSkill: string | null,
 *   redirect: string | null,
 *   reason: string,
 *   requiresConfirmation: true,
 *   pipelineSummary?: string,
 *   resumeFromSession?: Record<string, unknown> | null
 * }}
 */
function resolveAskHeroRouting(repoRoot, options) {
  const productHeroDir = join(repoRoot, PRODUCT_HERO_DIR);
  const gate = runPreconditionGate(repoRoot);

  if (!gate.pass) {
    const reason =
      gate.redirect === "/ph-bootstrap"
        ? "Physical environment not initialized. Run npx product-hero init, then /ph-bootstrap."
        : gate.message;

    return {
      recommendedSkill: null,
      redirect: gate.redirect,
      reason,
      requiresConfirmation: true,
    };
  }

  const configPath = join(productHeroDir, "product-hero.config.json");
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  const route = routeUserIntent({ intent: options.intent });

  return {
    recommendedSkill: route.recommendedSkill,
    redirect: null,
    reason: interpolate(route.reason, config),
    requiresConfirmation: true,
    pipelineSummary: buildV1PipelineSummary(config),
    resumeFromSession: readSessionState(productHeroDir),
  };
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   intent: string,
 *   projectSkills?: string[],
 *   globalRegistry?: { skills: Array<Record<string, unknown>> } | null
 * }} options
 * @returns {{
 *   recommendedSkill: string,
 *   reason: string,
 *   pipelineSummary: string,
 *   globalRegistryNote: string | null,
 *   requiresConfirmation: true
 * }}
 */
function buildRoutingRecommendation(options) {
  const route = routeUserIntent({ intent: options.intent });
  const registry = options.globalRegistry ?? null;
  const missingGlobalSkills = findGlobalSkillsNotInProject(
    registry,
    options.projectSkills || []
  );

  let globalRegistryNote = null;
  if (missingGlobalSkills.length > 0) {
    const names = missingGlobalSkills
      .map((skill) => (typeof skill.name === "string" ? skill.name : "unknown"))
      .join(", ");
    globalRegistryNote = `Global registry (~/.product-hero/${GLOBAL_REGISTRY_FILENAME}) lists skills not present in this project: ${names}. Mention them only when relevant to the user's intent.`;
  }

  return {
    recommendedSkill: route.recommendedSkill,
    reason: interpolate(route.reason, options.config),
    pipelineSummary: buildV1PipelineSummary(options.config),
    globalRegistryNote,
    requiresConfirmation: true,
  };
}

module.exports = {
  V1_MAIN_PIPELINE,
  GLOBAL_REGISTRY_FILENAME,
  GLOBAL_REGISTRY_PATH,
  buildV1PipelineSummary,
  routeUserIntent,
  loadGlobalSkillRegistry,
  findGlobalSkillsNotInProject,
  resolveAskHeroRouting,
  buildRoutingRecommendation,
};
