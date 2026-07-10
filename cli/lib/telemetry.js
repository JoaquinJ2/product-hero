const { readFileSync, writeFileSync, existsSync, mkdirSync } = require("fs");
const { join } = require("path");
const Ajv = require("ajv");
const { getPackageRoot } = require("./package-root");
const { assertProductHeroWritePath } = require("./glossary");

const USAGE_METRICS_RELATIVE_PATH = "telemetry/usage-metrics.json";
const EVOLUTION_BACKLOG_RELATIVE_PATH = "telemetry/evolution-backlog.md";
const USAGE_METRICS_SCHEMA_VERSION = "1.0";
const EVOLUTION_BACKLOG_SCHEMA_VERSION = "1.0";
const HIGH_TOKEN_MESSAGE_THRESHOLD = 30;
const HIGH_TOKEN_WARNING = "⚠️ High token window. Consider /ph-handoff.";

/** @type {import("ajv").ValidateFunction | null} */
let _validateUsageMetrics = null;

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
 * @returns {import("ajv").ValidateFunction}
 */
function getUsageMetricsValidator() {
  if (_validateUsageMetrics) {
    return _validateUsageMetrics;
  }

  const packageRoot = getPackageRoot();
  const schemaPath = join(packageRoot, "schemas", "usage-metrics.schema.json");
  const schema = JSON.parse(readFileSync(schemaPath, "utf8"));
  const ajv = new Ajv({ allErrors: true, strict: false });
  _validateUsageMetrics = ajv.compile(schema);
  return _validateUsageMetrics;
}

/**
 * @returns {string}
 */
function resolveUsageMetricsPath() {
  return USAGE_METRICS_RELATIVE_PATH;
}

/**
 * @returns {string}
 */
function resolveEvolutionBacklogPath() {
  return EVOLUTION_BACKLOG_RELATIVE_PATH;
}

/**
 * @returns {{ schema_version: string, entries: unknown[] }}
 */
function buildEmptyUsageMetrics() {
  return {
    schema_version: USAGE_METRICS_SCHEMA_VERSION,
    entries: [],
  };
}

/**
 * @returns {string}
 */
function buildEmptyEvolutionBacklog() {
  return `---
schema_version: "${EVOLUTION_BACKLOG_SCHEMA_VERSION}"
updated: null
---

# Evolution backlog

Append-only friction signals for \`/ph-self-upgrade\`. All entry content in English.

## Entry schema

Each signal is a level-2 heading (\`## {timestamp} — {slug}\`) followed by bullet fields:

- **signal**: friction category (e.g. \`gate-warning\`, \`user-reported\`)
- **skill**: originating skill or subsystem
- **summary**: one-line English description
- Additional metadata as bullet fields with snake_case keys

---

`;
}

/**
 * @param {unknown} document
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateUsageMetrics(document) {
  const validate = getUsageMetricsValidator();
  const valid = validate(document);

  if (valid) {
    return { valid: true, errors: [] };
  }

  const errors = (validate.errors || []).map((error) => {
    const path = error.instancePath || "(root)";
    return `${path}: ${error.message || "invalid"}`;
  });

  return { valid: false, errors };
}

/**
 * @param {string} productHeroDir
 * @returns {{ schema_version: string, entries: Array<Record<string, unknown>> }}
 */
function readUsageMetrics(productHeroDir) {
  const absolutePath = join(productHeroDir, USAGE_METRICS_RELATIVE_PATH);
  if (!existsSync(absolutePath)) {
    return buildEmptyUsageMetrics();
  }

  return JSON.parse(readFileSync(absolutePath, "utf8"));
}

/**
 * @param {string} productHeroDir
 * @returns {string}
 */
function readEvolutionBacklog(productHeroDir) {
  const absolutePath = join(productHeroDir, EVOLUTION_BACKLOG_RELATIVE_PATH);
  if (!existsSync(absolutePath)) {
    return buildEmptyEvolutionBacklog();
  }

  return readFileSync(absolutePath, "utf8");
}

/**
 * @param {string} productHeroDir
 * @param {{ schema_version: string, entries: unknown[] }} document
 */
function writeUsageMetrics(productHeroDir, document) {
  const relativePath = `.product-hero/${USAGE_METRICS_RELATIVE_PATH}`;
  assertProductHeroWritePath(relativePath);

  const validation = validateUsageMetrics(document);
  if (!validation.valid) {
    throw new Error(
      `Invalid usage metrics document: ${validation.errors.join("; ")}`
    );
  }

  const absolutePath = join(productHeroDir, USAGE_METRICS_RELATIVE_PATH);
  mkdirSync(join(absolutePath, ".."), { recursive: true });
  writeFileSync(absolutePath, `${JSON.stringify(document, null, 2)}\n`, "utf8");
}

/**
 * @param {string} productHeroDir
 * @param {string} content
 */
function writeEvolutionBacklog(productHeroDir, content) {
  const relativePath = `.product-hero/${EVOLUTION_BACKLOG_RELATIVE_PATH}`;
  assertProductHeroWritePath(relativePath);

  const absolutePath = join(productHeroDir, EVOLUTION_BACKLOG_RELATIVE_PATH);
  mkdirSync(join(absolutePath, ".."), { recursive: true });
  writeFileSync(absolutePath, content.endsWith("\n") ? content : `${content}\n`, "utf8");
}

/**
 * @param {string} skill
 * @param {string} [timestamp]
 * @returns {string}
 */
function buildUsageMetricId(skill, timestamp) {
  const safeSkill = skill.replace(/^\//, "").replace(/[^\w-]+/g, "-");
  return `${safeSkill}-${timestamp || new Date().toISOString()}`;
}

/**
 * @param {string} productHeroDir
 * @returns {{ usageMetricsCreated: boolean, evolutionBacklogCreated: boolean }}
 */
function ensureTelemetryFiles(productHeroDir) {
  const usageMetricsPath = join(productHeroDir, USAGE_METRICS_RELATIVE_PATH);
  const evolutionBacklogPath = join(productHeroDir, EVOLUTION_BACKLOG_RELATIVE_PATH);

  let usageMetricsCreated = false;
  let evolutionBacklogCreated = false;

  if (!existsSync(usageMetricsPath)) {
    writeUsageMetrics(productHeroDir, buildEmptyUsageMetrics());
    usageMetricsCreated = true;
  }

  if (!existsSync(evolutionBacklogPath)) {
    writeEvolutionBacklog(productHeroDir, buildEmptyEvolutionBacklog());
    evolutionBacklogCreated = true;
  }

  return { usageMetricsCreated, evolutionBacklogCreated };
}

/**
 * @param {{
 *   productHeroDir: string,
 *   entry: {
 *     skill: string,
 *     event: string,
 *     outcome: "success" | "warned" | "failed" | "skipped",
 *     metadata?: Record<string, unknown>
 *   },
 *   timestamp?: string
 * }} options
 * @returns {{ entryId: string, entryCount: number }}
 */
function appendUsageMetric(options) {
  ensureTelemetryFiles(options.productHeroDir);

  const timestamp = options.timestamp || new Date().toISOString();
  const entry = {
    id: buildUsageMetricId(options.entry.skill, timestamp),
    timestamp,
    skill: options.entry.skill,
    event: options.entry.event,
    outcome: options.entry.outcome,
    ...(options.entry.metadata ? { metadata: options.entry.metadata } : {}),
  };

  const document = readUsageMetrics(options.productHeroDir);
  document.entries.push(entry);
  writeUsageMetrics(options.productHeroDir, document);

  return {
    entryId: entry.id,
    entryCount: document.entries.length,
  };
}

/**
 * @param {Record<string, unknown>} metadata
 * @returns {string}
 */
function formatEvolutionMetadata(metadata) {
  return Object.entries(metadata)
    .map(([key, value]) => `- **${key}**: ${String(value)}`)
    .join("\n");
}

/**
 * @param {string} content
 * @param {string} timestamp
 * @returns {string}
 */
function updateEvolutionBacklogTimestamp(content, timestamp) {
  if (/^updated:\s*.+$/m.test(content)) {
    return content.replace(/^updated:\s*.+$/m, `updated: ${timestamp}`);
  }

  return content.replace(
    /^(---\n[\s\S]*?\n---\n)/,
    (frontmatter) => frontmatter.replace(/updated:\s*.+/, `updated: ${timestamp}`)
  );
}

/**
 * @param {{
 *   productHeroDir: string,
 *   entry: {
 *     slug: string,
 *     signal: string,
 *     skill: string,
 *     summary: string,
 *     metadata?: Record<string, unknown>
 *   },
 *   timestamp?: string
 * }} options
 * @returns {{ entryHeading: string }}
 */
function appendEvolutionBacklogEntry(options) {
  ensureTelemetryFiles(options.productHeroDir);

  const timestamp = options.timestamp || new Date().toISOString();
  const heading = `## ${timestamp} — ${options.entry.slug}`;
  const metadataBlock = options.entry.metadata
    ? `\n${formatEvolutionMetadata(options.entry.metadata)}`
    : "";

  const section = `${heading}

- **signal**: ${options.entry.signal}
- **skill**: ${options.entry.skill}
- **summary**: ${options.entry.summary}${metadataBlock}

`;

  let content = readEvolutionBacklog(options.productHeroDir);
  content = updateEvolutionBacklogTimestamp(content, timestamp);
  writeEvolutionBacklog(options.productHeroDir, `${content}${section}`);

  return { entryHeading: heading };
}

/**
 * @param {{
 *   productHeroDir: string,
 *   sessionState: Record<string, unknown>
 * }} options
 * @returns {{ recorded: boolean, entryId?: string }}
 */
function recordHandoffUsageMetric(options) {
  const activeUnits = Array.isArray(options.sessionState.active_units)
    ? options.sessionState.active_units
    : [];
  const pendingHitl = Array.isArray(options.sessionState.pending_hitl)
    ? options.sessionState.pending_hitl
    : [];

  const timestamp =
    typeof options.sessionState.timestamp === "string"
      ? options.sessionState.timestamp
      : new Date().toISOString();

  const result = appendUsageMetric({
    productHeroDir: options.productHeroDir,
    timestamp,
    entry: {
      skill: "/ph-handoff",
      event: "session-compressed",
      outcome: "success",
      metadata: {
        active_unit_count: activeUnits.length,
        pending_hitl_count: pendingHitl.length,
        chat_message_count:
          typeof options.sessionState.chat_message_count === "number"
            ? options.sessionState.chat_message_count
            : 0,
        high_token_warning: Boolean(options.sessionState.high_token_warning),
      },
    },
  });

  return { recorded: true, entryId: result.entryId };
}

/**
 * @param {{
 *   productHeroDir: string,
 *   chatMessageCount: number,
 *   sourceSkill?: string
 * }} options
 * @returns {{ recorded: boolean, warning: string | null }}
 */
function maybeRecordHighTokenGateWarning(options) {
  const warning = buildHighTokenWarning(options.chatMessageCount);
  if (!warning) {
    return { recorded: false, warning: null };
  }

  const timestamp = new Date().toISOString();
  const sourceSkill = options.sourceSkill || "/ph-handoff";

  appendEvolutionBacklogEntry({
    productHeroDir: options.productHeroDir,
    timestamp,
    entry: {
      slug: "high-token-window",
      signal: "gate-warning",
      skill: sourceSkill,
      summary:
        "Chat history exceeded 30 messages; user was warned to run /ph-handoff.",
      metadata: { chat_message_count: options.chatMessageCount },
    },
  });

  appendUsageMetric({
    productHeroDir: options.productHeroDir,
    timestamp,
    entry: {
      skill: sourceSkill,
      event: "high-token-warning",
      outcome: "warned",
      metadata: { chat_message_count: options.chatMessageCount },
    },
  });

  return { recorded: true, warning };
}

module.exports = {
  USAGE_METRICS_RELATIVE_PATH,
  EVOLUTION_BACKLOG_RELATIVE_PATH,
  USAGE_METRICS_SCHEMA_VERSION,
  EVOLUTION_BACKLOG_SCHEMA_VERSION,
  resolveUsageMetricsPath,
  resolveEvolutionBacklogPath,
  buildEmptyUsageMetrics,
  buildEmptyEvolutionBacklog,
  validateUsageMetrics,
  readUsageMetrics,
  readEvolutionBacklog,
  writeUsageMetrics,
  writeEvolutionBacklog,
  ensureTelemetryFiles,
  appendUsageMetric,
  appendEvolutionBacklogEntry,
  recordHandoffUsageMetric,
  maybeRecordHighTokenGateWarning,
};
