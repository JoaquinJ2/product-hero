const { getConfigValue, interpolate } = require("./interpolate");
const { toSlug } = require("./to-spec");

const NEXT_SKILL_TO_SPEC = "/ph-to-spec";
const NEXT_SKILL_GRILL_WITH_DOCS = "/ph-grill-docs";
const NEXT_SKILL_DECISION_MAP = "/ph-decision-map";
const CANVAS_FILE_EXTENSION = ".canvas.tsx";
const MIN_SCREENS_FOR_CANVAS = 2;
const OPEN_QUESTION_PREFIX = /^Open:\s*/i;

/**
 * @typedef {{
 *   step: number,
 *   title: string,
 *   summary: string
 * }} FlowScreen
 */

/**
 * @typedef {{
 *   initiativeTitle: string,
 *   screens: FlowScreen[],
 *   openQuestions: string[]
 * }} FlowPrototypePlan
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
function getPrototypeFlowVocabulary(config) {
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
 * @param {string} text
 * @returns {{
 *   initiativeTitle: string | null,
 *   screens: Array<{ title: string, summary: string }>,
 *   openQuestions: string[]
 * }}
 */
function parseFlowInput(text) {
  if (!text || !text.trim()) {
    return { initiativeTitle: null, screens: [], openQuestions: [] };
  }

  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  /** @type {string | null} */
  let initiativeTitle = null;
  /** @type {Array<{ title: string, summary: string }>} */
  const screens = [];
  /** @type {string[]} */
  const openQuestions = [];

  for (const line of lines) {
    const openQuestion = line.match(/^Open:\s*(.+)$/i);
    if (openQuestion) {
      openQuestions.push(openQuestion[1].trim());
      continue;
    }

    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    if (numbered) {
      screens.push({
        title: deriveScreenTitle(numbered[1]),
        summary: numbered[1].trim(),
      });
      continue;
    }

    const bullet = line.match(/^[-*]\s+(.+)$/);
    if (bullet) {
      screens.push({
        title: deriveScreenTitle(bullet[1]),
        summary: bullet[1].trim(),
      });
      continue;
    }

    const step = line.match(/^Step\s+\d+:\s*(.+)$/i);
    if (step) {
      screens.push({
        title: deriveScreenTitle(step[1]),
        summary: step[1].trim(),
      });
      continue;
    }

    if (!initiativeTitle && screens.length === 0 && openQuestions.length === 0) {
      initiativeTitle = line;
    }
  }

  return { initiativeTitle, screens, openQuestions };
}

/**
 * @param {string} summary
 * @returns {string}
 */
function deriveScreenTitle(summary) {
  const cleaned = summary.replace(/[.!?]+$/, "").trim();
  const clause = cleaned.split(/\s+and\s+/i)[0];
  const words = clause.split(/\s+/).slice(0, 8);
  return words.join(" ");
}

/**
 * @param {ReturnType<typeof parseFlowInput>} parsed
 * @param {{ initiativeTitle?: string }} [options]
 * @returns {FlowPrototypePlan}
 */
function buildFlowPrototypePlan(parsed, options = {}) {
  const initiativeTitle =
    options.initiativeTitle || parsed.initiativeTitle || "Flow prototype";

  return {
    initiativeTitle,
    screens: parsed.screens.map((screen, index) => ({
      step: index + 1,
      title: screen.title,
      summary: screen.summary,
    })),
    openQuestions: parsed.openQuestions,
  };
}

/**
 * @param {FlowPrototypePlan} plan
 * @param {{ canvasAvailable?: boolean, forceCanvas?: boolean, forceChat?: boolean }} [options]
 * @returns {boolean}
 */
function shouldPreferCanvasForFlow(plan, options = {}) {
  if (options.forceChat) {
    return false;
  }

  if (options.forceCanvas) {
    return true;
  }

  if (plan.screens.length >= MIN_SCREENS_FOR_CANVAS) {
    return true;
  }

  return Boolean(options.canvasAvailable && plan.screens.length > 1);
}

/**
 * @param {FlowPrototypePlan} plan
 * @returns {string}
 */
function buildCanvasVsChatGuidance(plan) {
  return [
    "Output mode guidance:",
    `- Prefer **Cursor Canvas** when the flow has two or more screens (${plan.screens.length} detected) or the PM asks for wireframes.`,
    "- Use **chat-only** markdown when exploring a single screen, copy tweaks, or a lightweight outline.",
    "- Canvas artifacts are throwaway `.canvas.tsx` files under the workspace `canvases/` directory — never production repo code.",
    "- All screen labels, buttons, and copy in the prototype must be English.",
  ].join("\n");
}

/**
 * @param {{
 *   title: string,
 *   plan: FlowPrototypePlan
 * }} options
 * @returns {string}
 */
function buildCanvasRenderHint(options) {
  return [
    `Canvas preferred: interactive wireframe for "${options.title}".`,
    `Render ${options.plan.screens.length} screens with English labels and light navigation hints.`,
    `Write a single ${CANVAS_FILE_EXTENSION} file to the workspace canvases/ directory per the Cursor Canvas skill.`,
    "If Canvas is unavailable, use buildChatOnlyFlowOutline() instead.",
  ].join(" ");
}

/**
 * @param {FlowPrototypePlan} plan
 * @param {Record<string, unknown>} config
 * @returns {{
 *   filename: string,
 *   title: string,
 *   screenCount: number,
 *   englishLabels: string[],
 *   instructions: string,
 *   renderHint: string
 * }}
 */
function buildCanvasArtifactSpec(plan, config) {
  const vocabulary = getPrototypeFlowVocabulary(config);
  const slug = toSlug(plan.initiativeTitle);
  const englishLabels = plan.screens.map((screen) => screen.title);

  return {
    filename: `${slug}${CANVAS_FILE_EXTENSION}`,
    title: plan.initiativeTitle,
    screenCount: plan.screens.length,
    englishLabels,
    instructions: [
      "Create a throwaway Cursor Canvas wireframe for PM flow exploration — not production code in the repo.",
      `Show ${plan.screens.length} screens for the ${vocabulary.deliveryUnit} "${plan.initiativeTitle}".`,
      "Use cursor/canvas components only; embed flow data inline; no fetch or external imports.",
      "All labels and copy in English.",
    ].join(" "),
    renderHint: buildCanvasRenderHint({ title: plan.initiativeTitle, plan }),
  };
}

/**
 * @param {FlowPrototypePlan} plan
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function buildChatOnlyFlowOutline(plan, config) {
  const vocabulary = getPrototypeFlowVocabulary(config);

  const screenLines = plan.screens.map(
    (screen) =>
      `${screen.step}. **${screen.title}** — ${screen.summary}`
  );

  const questionLines =
    plan.openQuestions.length > 0
      ? plan.openQuestions.map((question) => `- ${question}`)
      : ["- None captured"];

  return [
    `# Flow prototype: ${plan.initiativeTitle}`,
    "",
    interpolate(
      "Throwaway wireframe outline for a {{core_entities.delivery_unit}}. Not a formal {{vocabulary.spec_document_name}}.",
      config
    ),
    "",
    "## Screens",
    "",
    ...screenLines,
    "",
    "## Open questions",
    "",
    ...questionLines,
    "",
    `User target: ${vocabulary.userTarget}`,
    "",
  ].join("\n");
}

/**
 * @param {FlowPrototypePlan} plan
 * @param {{ vocabularyGaps?: string[], hasStrategicFork?: boolean }} [options]
 * @returns {string}
 */
function suggestNextSkill(plan, options = {}) {
  if (options.vocabularyGaps?.length) {
    return NEXT_SKILL_GRILL_WITH_DOCS;
  }

  if (plan.openQuestions.length >= 2 || options.hasStrategicFork) {
    return NEXT_SKILL_DECISION_MAP;
  }

  return NEXT_SKILL_TO_SPEC;
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   plan: FlowPrototypePlan,
 *   canvasAvailable?: boolean,
 *   forceCanvas?: boolean,
 *   forceChat?: boolean
 * }} options
 * @returns {{
 *   format: "canvas" | "markdown",
 *   content: string,
 *   renderHint: string | null,
 *   canvasSpec: ReturnType<typeof buildCanvasArtifactSpec> | null
 * }}
 */
function formatPrototypeOutput(options) {
  const preferCanvas = shouldPreferCanvasForFlow(options.plan, {
    canvasAvailable: options.canvasAvailable,
    forceCanvas: options.forceCanvas,
    forceChat: options.forceChat,
  });
  const outline = buildChatOnlyFlowOutline(options.plan, options.config);

  if (preferCanvas) {
    const canvasSpec = buildCanvasArtifactSpec(options.plan, options.config);
    return {
      format: "canvas",
      content: outline,
      renderHint: canvasSpec.renderHint,
      canvasSpec,
    };
  }

  return {
    format: "markdown",
    content: outline,
    renderHint: null,
    canvasSpec: null,
  };
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function buildPrototypeFlowBrief(config) {
  return [
    "# Prototype flow session",
    "",
    "Explore {{core_entities.delivery_unit}} user flows and wireframes before writing a formal {{vocabulary.spec_document_name}}.",
    "",
    "This is a throwaway PM prototype — adapt Matt `/prototype` for product context, not production code.",
    "",
    "Prefer Cursor Canvas (`.canvas.tsx` in workspace `canvases/`) for multi-screen flows.",
    "Use chat-only markdown for single-screen or copy-only exploration.",
    "",
    "All prototype labels and copy must be English.",
    "",
    "After review, recommend `/ph-to-spec`, `/ph-grill-docs`, or `/ph-decision-map` via `suggestNextSkill()`.",
    "",
    "Never write specs, roadmap, or Matt paths without separate explicit approval.",
    "",
    "Vocabulary: {{core_entities.delivery_unit}} / {{core_entities.parent_unit}} / {{vocabulary.user_target}}.",
    "",
  ]
    .map((line) => interpolate(line, config))
    .join("\n");
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   input?: string,
 *   initiativeTitle?: string,
 *   canvasAvailable?: boolean,
 *   forceCanvas?: boolean,
 *   forceChat?: boolean,
 *   vocabularyGaps?: string[],
 *   hasStrategicFork?: boolean
 * }} options
 */
function runPrototypeFlow(options) {
  const parsed = parseFlowInput(options.input || "");
  const plan = buildFlowPrototypePlan(parsed, {
    initiativeTitle: options.initiativeTitle,
  });
  const guidance = buildCanvasVsChatGuidance(plan);
  const preferCanvas = shouldPreferCanvasForFlow(plan, {
    canvasAvailable: options.canvasAvailable,
    forceCanvas: options.forceCanvas,
    forceChat: options.forceChat,
  });
  const output = formatPrototypeOutput({
    config: options.config,
    plan,
    canvasAvailable: options.canvasAvailable,
    forceCanvas: options.forceCanvas,
    forceChat: options.forceChat,
  });
  const nextSkill = suggestNextSkill(plan, {
    vocabularyGaps: options.vocabularyGaps,
    hasStrategicFork: options.hasStrategicFork,
  });

  return {
    plan,
    guidance,
    preferCanvas,
    output,
    canvasSpec: output.canvasSpec,
    nextSkill,
  };
}

module.exports = {
  NEXT_SKILL_TO_SPEC,
  NEXT_SKILL_GRILL_WITH_DOCS,
  NEXT_SKILL_DECISION_MAP,
  CANVAS_FILE_EXTENSION,
  MIN_SCREENS_FOR_CANVAS,
  OPEN_QUESTION_PREFIX,
  getPrototypeFlowVocabulary,
  buildPrototypeFlowBrief,
  parseFlowInput,
  buildFlowPrototypePlan,
  shouldPreferCanvasForFlow,
  buildCanvasVsChatGuidance,
  buildCanvasArtifactSpec,
  buildCanvasRenderHint,
  buildChatOnlyFlowOutline,
  formatPrototypeOutput,
  suggestNextSkill,
  runPrototypeFlow,
};
