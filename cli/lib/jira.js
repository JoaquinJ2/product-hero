const { readFileSync, existsSync } = require("fs");
const { join } = require("path");
const { execFileSync } = require("child_process");
const { getConfigValue, interpolate } = require("./interpolate");
const { buildHitlConsentTable } = require("./hitl");

const JIRA_ENV_VARS = Object.freeze({
  BASE_URL: "JIRA_BASE_URL",
  EMAIL: "JIRA_EMAIL",
  API_TOKEN: "JIRA_API_TOKEN",
});

const JIRA_READ_FIELDS =
  "summary, status, priority, parent, sprint, description, acceptance criteria";

/**
 * @param {string} content
 * @returns {Record<string, string>}
 */
function parseDotEnv(content) {
  /** @type {Record<string, string>} */
  const vars = {};

  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separator = trimmed.indexOf("=");
    if (separator === -1) {
      continue;
    }

    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();
    vars[key] = value;
  }

  return vars;
}

/**
 * CLI-only: load Jira credentials from process env and `.product-hero/.env`.
 * The LLM must never read `.env` — call this from CLI paths only.
 * @param {string} productHeroDir
 * @returns {{ JIRA_BASE_URL: string, JIRA_EMAIL: string, JIRA_API_TOKEN: string }}
 */
function loadJiraEnv(productHeroDir) {
  /** @type {Record<string, string>} */
  let fileVars = {};
  const envPath = join(productHeroDir, ".env");

  if (existsSync(envPath)) {
    fileVars = parseDotEnv(readFileSync(envPath, "utf8"));
  }

  return {
    JIRA_BASE_URL: process.env[JIRA_ENV_VARS.BASE_URL] || fileVars[JIRA_ENV_VARS.BASE_URL] || "",
    JIRA_EMAIL: process.env[JIRA_ENV_VARS.EMAIL] || fileVars[JIRA_ENV_VARS.EMAIL] || "",
    JIRA_API_TOKEN:
      process.env[JIRA_ENV_VARS.API_TOKEN] || fileVars[JIRA_ENV_VARS.API_TOKEN] || "",
  };
}

/**
 * @param {{ JIRA_BASE_URL: string, JIRA_EMAIL: string, JIRA_API_TOKEN: string }} env
 * @returns {string[]}
 */
function getMissingJiraEnvVars(env) {
  return Object.values(JIRA_ENV_VARS).filter((name) => !env[name] || !env[name].trim());
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function getJiraProjectKey(config) {
  const workspaceId = getConfigValue(config, "issue_tracker.workspace_id");
  if (!workspaceId || !workspaceId.trim()) {
    throw new Error("issue_tracker.workspace_id is required when provider is jira.");
  }

  return workspaceId.trim();
}

/**
 * @param {string} ref
 * @returns {{ provider: "jira", issueKey: string }}
 */
function parseJiraTrackerRef(ref) {
  const normalized = String(ref).trim();
  const match =
    normalized.match(/^jira:([A-Z][A-Z0-9]+-\d+)$/i) ||
    normalized.match(/^([A-Z][A-Z0-9]+-\d+)$/);

  if (!match) {
    throw new Error(`Invalid Jira tracker ref: ${ref}`);
  }

  return {
    provider: "jira",
    issueKey: match[1].toUpperCase(),
  };
}

/**
 * @param {string} issueKey
 * @returns {string}
 */
function formatJiraTrackerRef(issueKey) {
  return `jira:${issueKey.toUpperCase()}`;
}

/**
 * @param {string} issueKey
 * @returns {string}
 */
function buildJiraReadIssueMcpCommand(issueKey) {
  return (
    `Read Jira issue ${issueKey} via MCP (read-only): ${JIRA_READ_FIELDS}. ` +
    "Never transition or edit without HITL."
  );
}

/**
 * @param {Record<string, unknown>} config
 * @param {{
 *   refs?: string[],
 *   purpose?: string
 * }} [options]
 * @returns {{
 *   provider: "jira",
 *   readOnly: true,
 *   summary: string,
 *   commands: string[],
 *   projectKey: string
 * }}
 */
function buildJiraReadPlan(config, options = {}) {
  const projectKey = getJiraProjectKey(config);
  const purpose = options.purpose || "tracker reconciliation";
  /** @type {string[]} */
  const commands = [];

  if (Array.isArray(options.refs) && options.refs.length > 0) {
    for (const ref of options.refs) {
      const { issueKey } = parseJiraTrackerRef(ref);
      commands.push(buildJiraReadIssueMcpCommand(issueKey));
    }
  } else {
    commands.push(
      `Search Jira project ${projectKey} via MCP (read-only JQL): project = ${projectKey} AND statusCategory != Done ORDER BY updated DESC. ` +
        `Fetch ${JIRA_READ_FIELDS} for ${purpose}.`
    );
  }

  return {
    provider: "jira",
    readOnly: true,
    summary: interpolate(
      "Connected Jira project {{issue_tracker.workspace_id}} is read-only unless the user approves writes via HITL.",
      config
    ),
    commands,
    projectKey,
  };
}

/**
 * @param {Record<string, unknown>} config
 * @returns {ReturnType<typeof buildJiraReadPlan>}
 */
function buildJiraReconciliationReadPlan(config) {
  return buildJiraReadPlan(config, {
    purpose: "roadmap ↔ spec ↔ tracker reconciliation",
  });
}

/**
 * @param {{
 *   title: string,
 *   scope?: string,
 *   blockedBy?: string | null,
 *   acceptanceCriteria: string[]
 * }} slice
 * @param {{
 *   deliveryUnit: string,
 *   parentUnit: string,
 *   trackerParent?: string | null
 * }} context
 * @returns {string}
 */
function buildJiraIssueBody(slice, context) {
  const lines = ["h2. Parent", ""];

  if (context.trackerParent) {
    lines.push(context.trackerParent);
  } else {
    lines.push(`Parent unit: ${context.parentUnit}`);
  }

  lines.push("");
  lines.push(`Delivery unit: ${context.deliveryUnit}`);
  lines.push("");
  lines.push(`*Blocked by:* ${slice.blockedBy?.trim() || "None"}`);

  if (slice.scope && slice.scope.trim()) {
    lines.push("");
    lines.push(slice.scope.trim());
  }

  lines.push("");
  lines.push("h2. Acceptance Criteria");
  lines.push("");
  for (const criterion of slice.acceptanceCriteria) {
    lines.push(`* ${criterion.trim()}`);
  }

  return lines.join("\n").trimEnd();
}

/**
 * @param {string} text
 * @returns {object}
 */
function plainTextToAdf(text) {
  /** @type {object[]} */
  const content = [];

  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }

    if (trimmed.startsWith("h2. ")) {
      content.push({
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: trimmed.slice(4) }],
      });
      continue;
    }

    if (trimmed.startsWith("* ")) {
      content.push({
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: trimmed.slice(2) }],
              },
            ],
          },
        ],
      });
      continue;
    }

    content.push({
      type: "paragraph",
      content: [{ type: "text", text: trimmed }],
    });
  }

  return {
    type: "doc",
    version: 1,
    content: content.length > 0 ? content : [{ type: "paragraph", content: [{ type: "text", text: "" }] }],
  };
}

/**
 * @param {{
 *   baseUrl: string,
 *   email: string,
 *   apiToken: string,
 *   projectKey: string,
 *   summary: string,
 *   description: string,
 *   parentKey?: string | null,
 *   issueType?: string
 * }} options
 * @returns {Promise<string>}
 */
async function createJiraIssueRest(options) {
  const auth = Buffer.from(`${options.email}:${options.apiToken}`).toString("base64");
  const baseUrl = options.baseUrl.replace(/\/$/, "");
  /** @type {Record<string, unknown>} */
  const fields = {
    project: { key: options.projectKey },
    summary: options.summary,
    description: plainTextToAdf(options.description),
    issuetype: { name: options.issueType || "Task" },
  };

  if (options.parentKey) {
    fields.parent = { key: options.parentKey };
  }

  const response = await fetch(`${baseUrl}/rest/api/3/issue`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ fields }),
  });

  const payload = await response.json();
  if (!response.ok) {
    const message =
      typeof payload.errorMessages === "object" && payload.errorMessages.length > 0
        ? payload.errorMessages.join("; ")
        : payload.message || `Jira API error (${response.status})`;
    throw new Error(message);
  }

  if (!payload.key) {
    throw new Error("Jira API response did not include an issue key.");
  }

  return String(payload.key);
}

/**
 * @param {{
 *   baseUrl: string,
 *   email: string,
 *   apiToken: string,
 *   issueKey: string,
 *   fields: Record<string, unknown>
 * }} options
 * @returns {Promise<string>}
 */
async function updateJiraIssueRest(options) {
  const auth = Buffer.from(`${options.email}:${options.apiToken}`).toString("base64");
  const baseUrl = options.baseUrl.replace(/\/$/, "");

  const response = await fetch(`${baseUrl}/rest/api/3/issue/${options.issueKey}`, {
    method: "PUT",
    headers: {
      Authorization: `Basic ${auth}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ fields: options.fields }),
  });

  if (!response.ok) {
    const payload = await response.json();
    const message =
      typeof payload.errorMessages === "object" && payload.errorMessages.length > 0
        ? payload.errorMessages.join("; ")
        : payload.message || `Jira API error (${response.status})`;
    throw new Error(message);
  }

  return options.issueKey;
}

/**
 * @param {{
 *   baseUrl: string,
 *   email: string,
 *   apiToken: string,
 *   issueKey: string,
 *   transitionId: string
 * }} options
 * @returns {Promise<string>}
 */
async function transitionJiraIssueRest(options) {
  const auth = Buffer.from(`${options.email}:${options.apiToken}`).toString("base64");
  const baseUrl = options.baseUrl.replace(/\/$/, "");

  const response = await fetch(
    `${baseUrl}/rest/api/3/issue/${options.issueKey}/transitions`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ transition: { id: options.transitionId } }),
    }
  );

  if (!response.ok) {
    const payload = await response.json();
    const message =
      typeof payload.errorMessages === "object" && payload.errorMessages.length > 0
        ? payload.errorMessages.join("; ")
        : payload.message || `Jira API error (${response.status})`;
    throw new Error(message);
  }

  return options.issueKey;
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @returns {{
 *   baseUrl: string,
 *   email: string,
 *   apiToken: string,
 *   projectKey: string
 * }}
 */
function resolveJiraRuntimeCredentials(productHeroDir, config) {
  const env = loadJiraEnv(productHeroDir);
  const missing = getMissingJiraEnvVars(env);
  if (missing.length > 0) {
    throw new Error(`Missing Jira env vars: ${missing.join(", ")}`);
  }

  return {
    baseUrl: env.JIRA_BASE_URL,
    email: env.JIRA_EMAIL,
    apiToken: env.JIRA_API_TOKEN,
    projectKey: getJiraProjectKey(config),
  };
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   issueKey: string,
 *   fields: Record<string, unknown>
 * }} options
 * @returns {Promise<string>}
 */
async function defaultUpdateJiraIssue(options) {
  const credentials = resolveJiraRuntimeCredentials(
    options.productHeroDir,
    options.config
  );

  return updateJiraIssueRest({
    baseUrl: credentials.baseUrl,
    email: credentials.email,
    apiToken: credentials.apiToken,
    issueKey: options.issueKey,
    fields: options.fields,
  });
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   issueKey: string,
 *   transitionId: string
 * }} options
 * @returns {Promise<string>}
 */
async function defaultTransitionJiraIssue(options) {
  const credentials = resolveJiraRuntimeCredentials(
    options.productHeroDir,
    options.config
  );

  return transitionJiraIssueRest({
    baseUrl: credentials.baseUrl,
    email: credentials.email,
    apiToken: credentials.apiToken,
    issueKey: options.issueKey,
    transitionId: options.transitionId,
  });
}

/**
 * @param {Array<{
 *   action: string,
 *   ticketId: string,
 *   proposedChange: string,
 *   strategicReason: string
 * }>} rows
 * @param {Record<string, unknown>} config
 * @returns {{
 *   requiresHitl: true,
 *   readOnly: true,
 *   provider: "jira",
 *   summary: string,
 *   consentTable: string
 * }}
 */
function buildJiraMutationHitlPlan(config, rows) {
  return {
    requiresHitl: true,
    readOnly: true,
    provider: "jira",
    summary: interpolate(
      "Jira updates and transitions for project {{issue_tracker.workspace_id}} require explicit HITL.",
      config
    ),
    consentTable: buildHitlConsentTable({
      platform: "Jira",
      rows,
    }),
  };
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   title: string,
 *   body: string,
 *   trackerParent?: string | null
 *   issueType?: string
 * }} options
 * @returns {Promise<string>}
 */
async function defaultCreateJiraIssue(options) {
  const env = loadJiraEnv(options.productHeroDir);
  const missing = getMissingJiraEnvVars(env);
  if (missing.length > 0) {
    throw new Error(`Missing Jira env vars: ${missing.join(", ")}`);
  }

  const projectKey = getJiraProjectKey(options.config);
  let parentKey = null;

  if (options.trackerParent) {
    parentKey = parseJiraTrackerRef(options.trackerParent).issueKey;
  }

  return createJiraIssueRest({
    baseUrl: env.JIRA_BASE_URL,
    email: env.JIRA_EMAIL,
    apiToken: env.JIRA_API_TOKEN,
    projectKey,
    summary: options.title,
    description: options.body,
    parentKey,
    issueType: options.issueType || "Task",
  });
}

/**
 * @param {Array<{
 *   action?: string,
 *   ticketId?: string,
 *   title: string,
 *   proposedChange?: string
 * }>} items
 * @param {string} strategicReason
 * @returns {Array<{
 *   action: string,
 *   ticketId: string,
 *   proposedChange: string,
 *   strategicReason: string
 * }>}
 */
function buildJiraWriteConsentRows(items, strategicReason) {
  return items.map((item, index) => ({
    action: item.action || "Create Jira issue",
    ticketId: item.ticketId || "(new)",
    proposedChange: item.proposedChange || `Title: ${item.title.trim()}`,
    strategicReason: `${strategicReason} (${index + 1}/${items.length})`,
  }));
}

/**
 * @param {Record<string, unknown>} config
 * @param {Array<{
 *   action?: string,
 *   ticketId?: string,
 *   title: string,
 *   proposedChange?: string
 * }>} items
 * @param {string} strategicReason
 * @returns {{
 *   requiresHitl: true,
 *   readOnly: true,
 *   provider: "jira",
 *   summary: string,
 *   consentTable: string
 * }}
 */
function buildJiraWriteHitlPlan(config, items, strategicReason) {
  return {
    requiresHitl: true,
    readOnly: true,
    provider: "jira",
    summary: interpolate(
      "Jira writes for project {{issue_tracker.workspace_id}} require explicit HITL. Titles and bodies must be in English.",
      config
    ),
    consentTable: buildHitlConsentTable({
      platform: "Jira",
      rows: buildJiraWriteConsentRows(items, strategicReason),
    }),
  };
}

/**
 * @param {{
 *   key?: string,
 *   fields?: {
 *     status?: { name?: string },
 *     priority?: { name?: string }
 *   },
 *   status?: { name?: string },
 *   priority?: { name?: string }
 * }} issue
 * @returns {{ ref: string, status: string, priority: string | null }}
 */
function normalizeJiraIssueForReconciliation(issue) {
  const key = issue.key;
  if (!key) {
    throw new Error("Jira issue payload is missing key.");
  }

  const status =
    issue.status?.name || issue.fields?.status?.name || "unknown";
  const priority =
    issue.priority?.name || issue.fields?.priority?.name || null;

  return {
    ref: formatJiraTrackerRef(key),
    status,
    priority,
  };
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function buildJiraMcpSetupGuide(config) {
  const projectKey = getJiraProjectKey(config);

  return [
    "# Jira MCP setup for Product Hero",
    "",
    "Product Hero reads and writes Jira when `issue_tracker.provider` is `jira`.",
    "",
    "## 1. Configure the project",
    "",
    `- Set \`issue_tracker.workspace_id\` to your Jira project key (currently \`${projectKey}\`).`,
    "- Keep `issue_tracker.sync_mode` aligned with your workflow (`hybrid` or `tracker-execution`).",
    "",
    "## 2. Credentials (CLI-injected, LLM-blind)",
    "",
    "Copy `.product-hero/.env.example` to `.product-hero/.env` and set:",
    "",
    `- \`${JIRA_ENV_VARS.BASE_URL}\` — e.g. https://your-org.atlassian.net`,
    `- \`${JIRA_ENV_VARS.EMAIL}\` — Atlassian account email`,
    `- \`${JIRA_ENV_VARS.API_TOKEN}\` — API token from Atlassian account settings`,
    "",
    "The CLI loads these at runtime. **The agent must never read or write `.env`.**",
    "",
    "## 3. Enable Jira MCP in Cursor",
    "",
    "Install and authenticate the Atlassian Rovo MCP server in Cursor.",
    "Skills use MCP for read-only fetches (issues, status, sprint, parent links, acceptance criteria).",
    "",
    "## 4. Writes always use HITL",
    "",
    "Before creating or updating Jira issues or transitioning status, present the consent table and wait for `[Y]`.",
    "Ticket titles and bodies are always written in English.",
    "",
    "## 5. Verify connection",
    "",
    "```bash",
    "npx product-hero jira-check",
    "```",
    "",
    "Checks required env var names are present without printing secret values.",
    "",
  ].join("\n");
}

module.exports = {
  JIRA_ENV_VARS,
  JIRA_READ_FIELDS,
  parseDotEnv,
  loadJiraEnv,
  getMissingJiraEnvVars,
  getJiraProjectKey,
  parseJiraTrackerRef,
  formatJiraTrackerRef,
  buildJiraReadIssueMcpCommand,
  buildJiraReadPlan,
  buildJiraReconciliationReadPlan,
  buildJiraIssueBody,
  plainTextToAdf,
  createJiraIssueRest,
  defaultCreateJiraIssue,
  updateJiraIssueRest,
  transitionJiraIssueRest,
  resolveJiraRuntimeCredentials,
  defaultUpdateJiraIssue,
  defaultTransitionJiraIssue,
  buildJiraWriteConsentRows,
  buildJiraWriteHitlPlan,
  buildJiraMutationHitlPlan,
  normalizeJiraIssueForReconciliation,
  buildJiraMcpSetupGuide,
};
