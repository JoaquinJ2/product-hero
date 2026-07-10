const { getConfigValue, interpolate } = require("./interpolate");
const { buildHitlConsentTable } = require("./hitl");
const {
  isMdOnlyMode,
  isTrackerConnected,
  getIssueTrackerProvider,
  formatTrackerRef,
} = require("./to-tickets");
const { defaultCreateJiraIssue } = require("./jira");
const { defaultCreateLinearIssue } = require("./linear");

const ROUTE_SYNTHESIS = "synthesis-input";
const ROUTE_TRACKER_BUG = "tracker-bug";

const NEXT_SKILL_AFTER_CAPTURE = "/ph-handoff";

/**
 * @typedef {{
 *   title: string,
 *   whatHappened: string,
 *   whatExpected: string,
 *   stepsToReproduce?: string[],
 *   additionalContext?: string,
 *   kind?: "bug" | "opportunity" | "ux" | "question",
 *   route?: typeof ROUTE_SYNTHESIS | typeof ROUTE_TRACKER_BUG,
 *   domainTerms?: string[],
 *   personaArchetypes?: string[],
 *   internalNotes?: string
 * }} FeedbackItem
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
function getCaptureFeedbackVocabulary(config) {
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
 * Remove file paths, line numbers, and function-call internals from user-facing text.
 * @param {string} text
 * @returns {string}
 */
function stripImplementationInternals(text) {
  if (!text || typeof text !== "string") {
    return "";
  }

  let result = text;
  result = result.replace(
    /\b[\w./\\-]+\.(?:js|ts|tsx|jsx|py|go|rs|md|json)(?::\d+)?\b/gi,
    ""
  );
  result = result.replace(/\b(?:at )?line\s+\d+\b/gi, "");
  result = result.replace(/\b[a-z][a-zA-Z0-9]*\(\)/g, "");
  result = result.replace(/\s{2,}/g, " ").trim();

  return result;
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function buildCaptureFeedbackBrief(config) {
  const vocabulary = getCaptureFeedbackVocabulary(config);

  return [
    "# Capture feedback session",
    "",
    interpolate(
      "Run a conversational intake with the {{vocabulary.user_target}} or PM. No pre-existing {{vocabulary.spec_document_name}} is required.",
      config
    ),
    "",
    "Explore the codebase in the background for domain language and feature boundaries (PRD §12.2).",
    "Write user-facing and tracker-facing text in English without file paths, line numbers, or implementation internals.",
    "",
    "For each report:",
    "- Ask at most 2-3 clarifying questions (expected vs actual, reproduction, consistency).",
    "- Classify as a reproducible bug (tracker, HITL) or broader signal (synthesis input).",
    "- Use `buildFeedbackItemUserFacingBody()` for durable bug descriptions.",
    "- Present `buildTrackerBugHitlPlan()` before creating tracker issues.",
    "- Accumulate `buildSynthesisInputNotes()` for opportunities and md-only mode.",
    "- Route broader signals to `/ph-synthesis` when enough unstructured input accumulates.",
    "",
    `Vocabulary: {{core_entities.delivery_unit}} / {{core_entities.parent_unit}}.`,
    "",
  ]
    .map((line) => interpolate(line, config))
    .join("\n");
}

/**
 * @param {FeedbackItem} item
 * @param {Record<string, unknown>} config
 * @returns {typeof ROUTE_SYNTHESIS | typeof ROUTE_TRACKER_BUG}
 */
function classifyFeedbackRoute(item, config) {
  if (item.route === ROUTE_SYNTHESIS || item.route === ROUTE_TRACKER_BUG) {
    if (item.route === ROUTE_TRACKER_BUG && isMdOnlyMode(config)) {
      return ROUTE_SYNTHESIS;
    }

    return item.route;
  }

  const hasReproSteps =
    Array.isArray(item.stepsToReproduce) && item.stepsToReproduce.length > 0;
  const isBugSignal = item.kind === "bug" || hasReproSteps;
  const isOpportunity =
    item.kind === "opportunity" || item.kind === "ux" || item.kind === "question";

  if (isBugSignal && isTrackerConnected(config) && !isOpportunity) {
    return ROUTE_TRACKER_BUG;
  }

  return ROUTE_SYNTHESIS;
}

/**
 * @param {FeedbackItem} item
 * @returns {string}
 */
function buildFeedbackItemUserFacingBody(item) {
  const steps = (item.stepsToReproduce || [])
    .map(stripImplementationInternals)
    .filter(Boolean)
    .map((step, index) => `${index + 1}. ${step}`)
    .join("\n");

  const sections = [
    "## What happened",
    stripImplementationInternals(item.whatHappened),
    "",
    "## What I expected",
    stripImplementationInternals(item.whatExpected),
  ];

  if (steps) {
    sections.push("", "## Steps to reproduce", steps);
  }

  if (item.additionalContext) {
    sections.push(
      "",
      "## Additional context",
      stripImplementationInternals(item.additionalContext)
    );
  }

  return sections.join("\n");
}

/**
 * @param {FeedbackItem} item
 * @returns {string}
 */
function formatFeedbackTheme(item) {
  if (item.kind === "bug") {
    return "defect";
  }

  if (item.kind === "ux") {
    return "ux-friction";
  }

  if (item.kind === "question") {
    return "open-question";
  }

  return "opportunity";
}

/**
 * @param {Record<string, unknown>} config
 * @param {FeedbackItem[]} items
 * @param {{ capturedAt?: string }} [options]
 * @returns {string}
 */
function buildSynthesisInputNotes(config, items, options = {}) {
  const vocabulary = getCaptureFeedbackVocabulary(config);
  const capturedAt = options.capturedAt || new Date().toISOString().slice(0, 10);

  const itemSections = items.map((item, index) => {
    const domainTerms = (item.domainTerms || [])
      .map((term) => `- ${term}`)
      .join("\n");

    return [
      `### ${index + 1}. ${item.title}`,
      `**Route:** ${ROUTE_SYNTHESIS}`,
      `**Theme:** ${formatFeedbackTheme(item)}`,
      "",
      "**What happened:**",
      stripImplementationInternals(item.whatHappened),
      "",
      "**What was expected:**",
      stripImplementationInternals(item.whatExpected),
      "",
      item.additionalContext
        ? `**Signals:** ${stripImplementationInternals(item.additionalContext)}`
        : "",
      domainTerms ? `**Domain terms:**\n${domainTerms}` : "",
      (item.personaArchetypes || []).length > 0
        ? `**Persona archetypes:**\n${(item.personaArchetypes || [])
            .map((archetype) => `- ${archetype}`)
            .join("\n")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
  });

  return [
    "# Feedback capture notes",
    "",
    "Structured input for future `/ph-synthesis`. Written in English.",
    "",
    "## Session",
    `- Captured: ${capturedAt}`,
    `- User target: ${vocabulary.userTarget}`,
    `- Delivery unit vocabulary: ${vocabulary.deliveryUnit}`,
    "",
    "## Feedback items",
    "",
    ...itemSections,
    "",
    "## Recommended next step",
    "When enough unstructured signal accumulates, run `/ph-synthesis` (v2) to cluster opportunities and update personas.",
    "",
  ].join("\n");
}

/**
 * @param {FeedbackItem[]} items
 * @returns {Array<{
 *   action: string,
 *   ticketId: string,
 *   proposedChange: string,
 *   strategicReason: string
 * }>}
 */
function buildTrackerBugConsentRows(items) {
  return items.map((item, index) => ({
    action: "Create bug issue",
    ticketId: "(new)",
    proposedChange: `Title: ${item.title.trim()}`,
    strategicReason: `Capture reproducible defect ${index + 1}/${items.length} from feedback session.`,
  }));
}

/**
 * @param {string} provider
 * @param {ReturnType<typeof buildTrackerBugConsentRows>} rows
 * @returns {ReturnType<typeof buildTrackerBugConsentRows>}
 */
function labelTrackerBugConsentRows(provider, rows) {
  if (provider === "jira") {
    return rows.map((row) => ({
      ...row,
      action: "Create Jira bug issue",
    }));
  }

  if (provider === "linear") {
    return rows.map((row) => ({
      ...row,
      action: "Create Linear bug issue",
    }));
  }

  return rows;
}

/**
 * @param {Record<string, unknown>} config
 * @param {FeedbackItem[]} items
 * @returns {{
 *   requiresHitl: true,
 *   readOnly: true,
 *   provider: string,
 *   summary: string,
 *   consentTable: string,
 *   issueBodies: string[]
 * }}
 */
function buildTrackerBugHitlPlan(config, items) {
  if (!isTrackerConnected(config)) {
    throw new Error("Tracker bug HITL requires a connected issue tracker.");
  }

  const provider = getIssueTrackerProvider(config);
  const vocabulary = getCaptureFeedbackVocabulary(config);
  const consentRows = labelTrackerBugConsentRows(
    provider,
    buildTrackerBugConsentRows(items)
  );
  const issueBodies = items.map(buildFeedbackItemUserFacingBody);

  return {
    requiresHitl: true,
    readOnly: true,
    provider,
    summary: interpolate(
      "Creating tracker bugs for this {{core_entities.delivery_unit}} feedback requires explicit HITL. Issue bodies use domain language only — no implementation internals.",
      config
    ),
    consentTable: buildHitlConsentTable({
      platform: provider,
      rows: consentRows,
    }),
    issueBodies,
    vocabulary,
  };
}

/**
 * @param {Record<string, unknown>} config
 * @param {{
 *   items?: FeedbackItem[],
 *   capturedAt?: string
 * }} [options]
 * @returns {{
 *   items: Array<FeedbackItem & { route: string }>,
 *   synthesisNotes: string | null,
 *   trackerHitlPlan: ReturnType<typeof buildTrackerBugHitlPlan> | null,
 *   nextSkill: string,
 *   requiresHitl: boolean
 * }}
 */
function runCaptureFeedback(config, options = {}) {
  const items = options.items || [];
  const classified = items.map((item) => ({
    ...item,
    route: classifyFeedbackRoute(item, config),
  }));

  const synthesisItems = classified.filter((item) => item.route === ROUTE_SYNTHESIS);
  const trackerItems = classified.filter((item) => item.route === ROUTE_TRACKER_BUG);

  const synthesisNotes =
    synthesisItems.length > 0
      ? buildSynthesisInputNotes(config, synthesisItems, {
          capturedAt: options.capturedAt,
        })
      : null;

  const trackerHitlPlan =
    trackerItems.length > 0 ? buildTrackerBugHitlPlan(config, trackerItems) : null;

  return {
    items: classified,
    synthesisNotes,
    trackerHitlPlan,
    nextSkill: NEXT_SKILL_AFTER_CAPTURE,
    requiresHitl: trackerItems.length > 0,
  };
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   items: FeedbackItem[],
 *   approved: boolean,
 *   trackerParent?: string | null,
 *   createJiraIssue?: (options: {
 *     title: string,
 *     body: string,
 *     productHeroDir: string,
 *     config: Record<string, unknown>,
 *     trackerParent?: string | null,
 *     issueType?: string
 *   }) => Promise<string> | string,
 *   createLinearIssue?: (options: {
 *     title: string,
 *     body: string,
 *     productHeroDir: string,
 *     config: Record<string, unknown>,
 *     trackerParent?: string | null
 *   }) => Promise<string> | string
 * }} options
 * @returns {Promise<{
 *   provider: "jira" | "linear",
 *   trackerRefs: string[],
 *   issueBodies: string[],
 *   nextSkill: string
 * }>}
 */
async function writeTrackerFeedbackBugs(options) {
  if (!options.approved) {
    throw new Error("Explicit [Y] consent required before creating tracker issues.");
  }

  if (!isTrackerConnected(options.config)) {
    throw new Error("writeTrackerFeedbackBugs requires a connected issue tracker.");
  }

  const provider = getIssueTrackerProvider(options.config);
  if (provider !== "jira" && provider !== "linear") {
    throw new Error(`writeTrackerFeedbackBugs for provider "${provider}" is not supported yet.`);
  }

  /** @type {string[]} */
  const trackerRefs = [];
  const issueBodies = options.items.map(buildFeedbackItemUserFacingBody);

  for (const item of options.items) {
    const payload = {
      title: item.title.trim(),
      body: buildFeedbackItemUserFacingBody(item),
      productHeroDir: options.productHeroDir,
      config: options.config,
      trackerParent: options.trackerParent ?? null,
    };

    if (provider === "jira") {
      const createJiraIssue = options.createJiraIssue || defaultCreateJiraIssue;
      const issueKey = await createJiraIssue({
        ...payload,
        issueType: "Bug",
      });
      trackerRefs.push(formatTrackerRef("jira", issueKey));
      continue;
    }

    const createLinearIssue = options.createLinearIssue || defaultCreateLinearIssue;
    const issueIdentifier = await createLinearIssue(payload);
    trackerRefs.push(formatTrackerRef("linear", issueIdentifier));
  }

  return {
    provider,
    trackerRefs,
    issueBodies,
    nextSkill: NEXT_SKILL_AFTER_CAPTURE,
  };
}

module.exports = {
  ROUTE_SYNTHESIS,
  ROUTE_TRACKER_BUG,
  NEXT_SKILL_AFTER_CAPTURE,
  getCaptureFeedbackVocabulary,
  stripImplementationInternals,
  buildCaptureFeedbackBrief,
  classifyFeedbackRoute,
  buildFeedbackItemUserFacingBody,
  buildSynthesisInputNotes,
  buildTrackerBugConsentRows,
  buildTrackerBugHitlPlan,
  runCaptureFeedback,
  writeTrackerFeedbackBugs,
};
