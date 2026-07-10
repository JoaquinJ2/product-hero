const { readFileSync, existsSync } = require("fs");
const { join } = require("path");
const { getConfigValue, interpolate } = require("./interpolate");
const { parseDotEnv } = require("./jira");

const SLACK_MCP_DOC_REL = "docs/agents/slack-mcp.md";

const SLACK_ENV_VARS = Object.freeze({
  BOT_TOKEN: "SLACK_BOT_TOKEN",
  TEAM_ID: "SLACK_TEAM_ID",
});

/**
 * @param {Record<string, unknown>} config
 * @returns {{
 *   enabled: boolean,
 *   supportChannels: string[],
 *   alertChannel: string | null
 * }}
 */
function getSlackMonitoringConfig(config) {
  const slackMonitoring = config.slack_monitoring;
  if (!slackMonitoring || typeof slackMonitoring !== "object") {
    return {
      enabled: false,
      supportChannels: [],
      alertChannel: null,
    };
  }

  return {
    enabled: slackMonitoring.enabled !== false,
    supportChannels: Array.isArray(slackMonitoring.support_channels)
      ? slackMonitoring.support_channels.filter((entry) => typeof entry === "string")
      : [],
    alertChannel:
      typeof slackMonitoring.alert_channel === "string"
        ? slackMonitoring.alert_channel
        : null,
  };
}

/**
 * CLI-only: load Slack credentials from process env and `.product-hero/.env`.
 * The LLM must never read `.env` — call this from CLI paths only.
 * @param {string} productHeroDir
 * @returns {{ SLACK_BOT_TOKEN: string, SLACK_TEAM_ID: string }}
 */
function loadSlackEnv(productHeroDir) {
  /** @type {Record<string, string>} */
  let fileVars = {};
  const envPath = join(productHeroDir, ".env");

  if (existsSync(envPath)) {
    fileVars = parseDotEnv(readFileSync(envPath, "utf8"));
  }

  return {
    SLACK_BOT_TOKEN:
      process.env[SLACK_ENV_VARS.BOT_TOKEN] || fileVars[SLACK_ENV_VARS.BOT_TOKEN] || "",
    SLACK_TEAM_ID:
      process.env[SLACK_ENV_VARS.TEAM_ID] || fileVars[SLACK_ENV_VARS.TEAM_ID] || "",
  };
}

/**
 * @param {{ SLACK_BOT_TOKEN: string, SLACK_TEAM_ID: string }} env
 * @returns {string[]}
 */
function getMissingSlackEnvVars(env) {
  return [SLACK_ENV_VARS.BOT_TOKEN].filter(
    (name) => !env[name] || !env[name].trim()
  );
}

/**
 * @param {string} channel
 * @param {{ purpose?: string, lookbackHours?: number }} [options]
 * @returns {string}
 */
function buildSlackReadChannelMcpCommand(channel, options = {}) {
  const purpose = options.purpose || "VIP churn escalation monitoring";
  const lookbackHours = options.lookbackHours || 48;

  return (
    `Read Slack channel ${channel} via MCP (read-only, last ${lookbackHours}h): ` +
    `messages and thread replies for ${purpose}. Never post without HITL.`
  );
}

/**
 * @param {string} channel
 * @param {string} message
 * @returns {string}
 */
function buildSlackPostMcpCommand(channel, message) {
  const preview = message.replace(/\s+/g, " ").trim().slice(0, 120);

  return (
    `Post Slack message to ${channel} via MCP after HITL [Y]: "${preview}"`
  );
}

/**
 * @param {Record<string, unknown>} config
 * @param {{
 *   purpose?: string,
 *   channels?: string[],
 *   lookbackHours?: number
 * }} [options]
 * @returns {{
 *   provider: "slack",
 *   readOnly: true,
 *   summary: string,
 *   commands: string[],
 *   channels: string[],
 *   alertChannel: string | null
 * }}
 */
function buildSlackReadPlan(config, options = {}) {
  const monitoring = getSlackMonitoringConfig(config);
  const purpose = options.purpose || "VIP churn escalation monitoring";
  const channels = options.channels || monitoring.supportChannels;
  const lookbackHours = options.lookbackHours || 48;

  const commands =
    channels.length > 0
      ? channels.map((channel) =>
          buildSlackReadChannelMcpCommand(channel, { purpose, lookbackHours })
        )
      : [
          `Read Slack support channels per ${SLACK_MCP_DOC_REL} via MCP (read-only, last ${lookbackHours}h) for ${purpose}.`,
        ];

  return {
    provider: "slack",
    readOnly: true,
    summary: interpolate(
      "Connected Slack workspace is read-only for /ph-escalate unless the user approves alert posts via HITL.",
      config
    ),
    commands,
    channels,
    alertChannel: monitoring.alertChannel,
  };
}

module.exports = {
  SLACK_MCP_DOC_REL,
  SLACK_ENV_VARS,
  getSlackMonitoringConfig,
  loadSlackEnv,
  getMissingSlackEnvVars,
  buildSlackReadChannelMcpCommand,
  buildSlackPostMcpCommand,
  buildSlackReadPlan,
};
