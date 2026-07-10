const { writeFileSync, readFileSync, existsSync } = require("fs");
const { join } = require("path");
const { validateConfig } = require("./validate-config");
const { buildImportedIssueTracker } = require("./matt-import");

const DEFAULT_FOLDER_MAPPING = Object.freeze({
  context: "context",
  delivery_specs_draft: "specs/draft",
  delivery_specs_live: "specs/live",
  decisions: "decisions",
  maps: "maps",
});

/** @type {Record<string, { spec_document_name: string, user_target: string }>} */
const VOCABULARY_BY_BUSINESS = {
  agency: { spec_document_name: "deliverable spec", user_target: "client" },
  saas: { spec_document_name: "spec", user_target: "customer" },
  consulting: { spec_document_name: "scope document", user_target: "stakeholder" },
  physical: { spec_document_name: "product spec", user_target: "customer" },
  other: { spec_document_name: "spec", user_target: "user" },
};

/** @type {Record<string, string>} */
const PRIORITIZATION_BY_BUSINESS = {
  saas: "rice",
  agency: "moscow",
};

/** @type {Record<string, string>} */
const STRATEGIC_DECISION_BY_BUSINESS = {
  agency: "delivery decision record",
  consulting: "engagement decision record",
};

/**
 * @typedef {{
 *   businessType: string,
 *   deliveryUnit: string,
 *   parentUnit: string,
 *   domain: string,
 *   importMattTracker?: { provider: string, workspaceId: string } | null
 * }} BootstrapAnswers
 */

/**
 * @param {string} businessType
 * @returns {string}
 */
function defaultPrioritizationFramework(businessType) {
  return PRIORITIZATION_BY_BUSINESS[businessType] || "cost-benefit";
}

/**
 * @param {string} businessType
 * @returns {string}
 */
function defaultStrategicDecision(businessType) {
  return STRATEGIC_DECISION_BY_BUSINESS[businessType] || "product decision record";
}

/**
 * @param {BootstrapAnswers} answers
 * @returns {Record<string, unknown>}
 */
function buildBootstrapConfig(answers) {
  const vocabulary =
    VOCABULARY_BY_BUSINESS[answers.businessType] || VOCABULARY_BY_BUSINESS.other;

  const issueTracker = answers.importMattTracker
    ? buildImportedIssueTracker(answers.importMattTracker)
    : {
        provider: "none",
        sync_mode: "md-only",
        priority_authority: "md",
        status_authority: "tracker",
        workspace_id: "local",
      };

  return {
    business_type: answers.businessType,
    domain: answers.domain,
    core_entities: {
      parent_unit: answers.parentUnit,
      delivery_unit: answers.deliveryUnit,
      strategic_decision: defaultStrategicDecision(answers.businessType),
    },
    folder_mapping: { ...DEFAULT_FOLDER_MAPPING },
    vocabulary: { ...vocabulary },
    issue_tracker: issueTracker,
    client_tiers: {
      tier_1_vip: [],
      alert_threshold_mrr: 0,
    },
    prioritization_framework: defaultPrioritizationFramework(answers.businessType),
  };
}

/**
 * @param {Record<string, unknown> | { domain?: string }} config
 * @returns {boolean}
 */
function isBootstrapped(config) {
  return Boolean(config.domain && config.domain !== "unset");
}

/**
 * @param {string} content
 * @param {{
 *   parentUnit: string,
 *   deliveryUnit: string,
 *   specDocumentName: string,
 *   strategicDecision: string
 * }} terms
 * @returns {string}
 */
function updateContextGlossary(content, terms) {
  let updated = content;

  updated = updated.replace(
    /\*\*Parent Unit\*\*:\s*\nTODO[^\n]*/i,
    `**Parent Unit**: ${terms.parentUnit}\nGroups related ${terms.deliveryUnit}s under a single ${terms.parentUnit}.`
  );

  updated = updated.replace(
    /\*\*Delivery Unit\*\*:\s*\nTODO[^\n]*/i,
    `**Delivery Unit**: ${terms.deliveryUnit}\nMinimum unit through the full cycle: /ph-to-spec → /ph-to-tickets → /ph-ship-spec.`
  );

  updated = updated.replace(
    /\*\*PDR \(Product Decision Record\)\*\*:[^\n]*\n[^\n]*/i,
    `**PDR (${capitalizeWords(terms.strategicDecision)})**:\nImmutable record of the strategic *why* behind a close. Linked to exactly one ${terms.deliveryUnit}.`
  );

  updated = updated.replace(
    /\*\*Spec\*\*:\s*\nFormal description[^\n]*/i,
    `**Spec**:\nFormal description of a ${terms.deliveryUnit}'s behavior. Name from \`vocabulary.spec_document_name\` (${terms.specDocumentName}).`
  );

  return updated;
}

/**
 * @param {string} value
 * @returns {string}
 */
function capitalizeWords(value) {
  return value.replace(/\b\w/g, (char) => char.toUpperCase());
}

/**
 * @param {{
 *   productHeroDir: string,
 *   answers: BootstrapAnswers
 * }} options
 * @returns {{ config: Record<string, unknown>, contextPath: string }}
 */
function writeBootstrapArtifacts({ productHeroDir, answers }) {
  const config = buildBootstrapConfig(answers);
  const validation = validateConfig(config);

  if (!validation.valid) {
    throw new Error(`Invalid bootstrap config: ${validation.errors.join("; ")}`);
  }

  const configPath = join(productHeroDir, "product-hero.config.json");
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");

  const contextPath = join(productHeroDir, "CONTEXT.md");
  const existingContext = existsSync(contextPath)
    ? readFileSync(contextPath, "utf8")
    : "";

  const updatedContext = updateContextGlossary(existingContext, {
    parentUnit: answers.parentUnit,
    deliveryUnit: answers.deliveryUnit,
    specDocumentName: config.vocabulary.spec_document_name,
    strategicDecision: config.core_entities.strategic_decision,
  });

  writeFileSync(contextPath, updatedContext, "utf8");

  return { config, contextPath };
}

module.exports = {
  buildBootstrapConfig,
  isBootstrapped,
  updateContextGlossary,
  writeBootstrapArtifacts,
  DEFAULT_FOLDER_MAPPING,
};
