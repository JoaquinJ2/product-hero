const { writeFileSync, readFileSync, existsSync, mkdirSync } = require("fs");
const { join } = require("path");
const { assertProductHeroWritePath } = require("./glossary");
const { getConfigValue } = require("./interpolate");
const {
  recordHandoffUsageMetric,
  maybeRecordHighTokenGateWarning,
} = require("./telemetry");

const SESSION_STATE_RELATIVE_PATH = "telemetry/session-state.json";
const HIGH_TOKEN_MESSAGE_THRESHOLD = 30;
const HIGH_TOKEN_WARNING = "⚠️ High token window. Consider /ph-handoff.";
const NEXT_SKILL_SUGGESTION = "/ph";

/**
 * @typedef {{
 *   deliveryUnit: string,
 *   parentUnit?: string,
 *   specPath?: string | null,
 *   mapPath?: string | null,
 *   status?: string
 * }} ActiveUnit
 */

/**
 * @returns {string}
 */
function resolveSessionStatePath() {
  return SESSION_STATE_RELATIVE_PATH;
}

/**
 * @param {number} messageCount
 * @returns {boolean}
 */
function shouldWarnHighTokenWindow(messageCount) {
  return messageCount > HIGH_TOKEN_MESSAGE_THRESHOLD;
}

/**
 * @param {number} messageCount
 * @returns {string | null}
 */
function buildHighTokenWarning(messageCount) {
  return shouldWarnHighTokenWindow(messageCount) ? HIGH_TOKEN_WARNING : null;
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   activeUnits?: ActiveUnit[],
 *   filesTouched?: string[],
 *   pendingHitl?: string[],
 *   decisionMapNotes?: string[],
 *   openQuestions?: string[],
 *   sessionSummary: string,
 *   nextRecommendedSkill?: string,
 *   chatMessageCount?: number,
 *   timestamp?: string
 * }} options
 * @returns {Record<string, unknown>}
 */
function buildSessionState(options) {
  if (!options.sessionSummary || !options.sessionSummary.trim()) {
    throw new Error("sessionSummary is required.");
  }

  const chatMessageCount = options.chatMessageCount ?? 0;

  return {
    timestamp: options.timestamp || new Date().toISOString(),
    delivery_unit_label:
      getConfigValue(options.config, "core_entities.delivery_unit") || "delivery unit",
    parent_unit_label:
      getConfigValue(options.config, "core_entities.parent_unit") || "parent unit",
    active_units: (options.activeUnits || []).map((unit) => ({
      delivery_unit: unit.deliveryUnit,
      parent_unit: unit.parentUnit || null,
      spec_path: unit.specPath || null,
      map_path: unit.mapPath || null,
      status: unit.status || "in-progress",
    })),
    files_touched: options.filesTouched || [],
    pending_hitl: options.pendingHitl || [],
    decision_map_notes: options.decisionMapNotes || [],
    open_questions: options.openQuestions || [],
    session_summary: options.sessionSummary.trim(),
    next_recommended_skill: options.nextRecommendedSkill || NEXT_SKILL_SUGGESTION,
    chat_message_count: chatMessageCount,
    high_token_warning: shouldWarnHighTokenWindow(chatMessageCount),
  };
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   activeUnits?: ActiveUnit[],
 *   filesTouched?: string[],
 *   pendingHitl?: string[],
 *   decisionMapNotes?: string[],
 *   openQuestions?: string[],
 *   sessionSummary: string,
 *   nextRecommendedSkill?: string,
 *   chatMessageCount?: number
 * }} options
 * @returns {{
 *   sessionStatePath: string,
 *   summary: string,
 *   highTokenWarning: string | null,
 *   nextSkill: string
 * }}
 */
function writeSessionState(options) {
  const sessionStatePath = resolveSessionStatePath();
  const productHeroRelativePath = `.product-hero/${sessionStatePath}`;
  assertProductHeroWritePath(productHeroRelativePath);

  const state = buildSessionState(options);
  const absolutePath = join(options.productHeroDir, sessionStatePath);
  mkdirSync(join(absolutePath, ".."), { recursive: true });
  writeFileSync(absolutePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");

  recordHandoffUsageMetric({
    productHeroDir: options.productHeroDir,
    sessionState: state,
  });

  if (shouldWarnHighTokenWindow(state.chat_message_count)) {
    maybeRecordHighTokenGateWarning({
      productHeroDir: options.productHeroDir,
      chatMessageCount: state.chat_message_count,
      sourceSkill: "/ph-handoff",
    });
  }

  return {
    sessionStatePath,
    summary: buildHandoffSummary(state),
    highTokenWarning: buildHighTokenWarning(state.chat_message_count),
    nextSkill: NEXT_SKILL_SUGGESTION,
  };
}

/**
 * @param {string} productHeroDir
 * @returns {Record<string, unknown> | null}
 */
function readSessionState(productHeroDir) {
  const absolutePath = join(productHeroDir, resolveSessionStatePath());
  if (!existsSync(absolutePath)) {
    return null;
  }

  return JSON.parse(readFileSync(absolutePath, "utf8"));
}

/**
 * @param {Record<string, unknown>} sessionState
 * @returns {string}
 */
function buildHandoffSummary(sessionState) {
  const activeUnits = Array.isArray(sessionState.active_units)
    ? sessionState.active_units
    : [];
  const unitLabels = activeUnits
    .map((unit) => {
      if (!unit || typeof unit !== "object") {
        return null;
      }

      return typeof unit.delivery_unit === "string" ? unit.delivery_unit : null;
    })
    .filter(Boolean);

  const parts = [
    typeof sessionState.session_summary === "string"
      ? sessionState.session_summary
      : "Session snapshot saved.",
  ];

  if (unitLabels.length > 0) {
    parts.push(`Active units: ${unitLabels.join(", ")}.`);
  }

  if (Array.isArray(sessionState.pending_hitl) && sessionState.pending_hitl.length > 0) {
    parts.push(`Pending HITL: ${sessionState.pending_hitl.join(" ")}`);
  }

  if (
    Array.isArray(sessionState.decision_map_notes) &&
    sessionState.decision_map_notes.length > 0
  ) {
    parts.push(sessionState.decision_map_notes.join(" "));
  }

  if (sessionState.high_token_warning) {
    parts.push(HIGH_TOKEN_WARNING);
  }

  return parts.join(" ");
}

module.exports = {
  SESSION_STATE_RELATIVE_PATH,
  HIGH_TOKEN_MESSAGE_THRESHOLD,
  HIGH_TOKEN_WARNING,
  NEXT_SKILL_SUGGESTION,
  resolveSessionStatePath,
  shouldWarnHighTokenWindow,
  buildHighTokenWarning,
  buildSessionState,
  writeSessionState,
  readSessionState,
  buildHandoffSummary,
};
