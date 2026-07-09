const { readFileSync, existsSync } = require("fs");
const { join } = require("path");
const { getConfigValue, interpolate } = require("./interpolate");
const { buildHitlConsentTable } = require("./hitl");
const { parseDotEnv } = require("./jira");

const LINEAR_ENV_VARS = Object.freeze({
  API_KEY: "LINEAR_API_KEY",
});

const LINEAR_READ_FIELDS =
  "title, status, priority, parent, cycle, project, description, acceptance criteria";

const LINEAR_GRAPHQL_URL = "https://api.linear.app/graphql";

/**
 * @param {string} productHeroDir
 * @returns {{ LINEAR_API_KEY: string }}
 */
function loadLinearEnv(productHeroDir) {
  /** @type {Record<string, string>} */
  let fileVars = {};
  const envPath = join(productHeroDir, ".env");

  if (existsSync(envPath)) {
    fileVars = parseDotEnv(readFileSync(envPath, "utf8"));
  }

  return {
    LINEAR_API_KEY:
      process.env[LINEAR_ENV_VARS.API_KEY] || fileVars[LINEAR_ENV_VARS.API_KEY] || "",
  };
}

/**
 * @param {{ LINEAR_API_KEY: string }} env
 * @returns {string[]}
 */
function getMissingLinearEnvVars(env) {
  return Object.values(LINEAR_ENV_VARS).filter((name) => !env[name] || !env[name].trim());
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function getLinearWorkspaceId(config) {
  const workspaceId = getConfigValue(config, "issue_tracker.workspace_id");
  if (!workspaceId || !workspaceId.trim()) {
    throw new Error("issue_tracker.workspace_id is required when provider is linear.");
  }

  return workspaceId.trim();
}

/**
 * @param {string} ref
 * @returns {{ provider: "linear", identifier: string, teamKey: string, number: number }}
 */
function parseLinearTrackerRef(ref) {
  const normalized = String(ref).trim();
  const match =
    normalized.match(/^linear:([A-Z]+-\d+)$/i) || normalized.match(/^([A-Z]+-\d+)$/);

  if (!match) {
    throw new Error(`Invalid Linear tracker ref: ${ref}`);
  }

  const identifier = match[1].toUpperCase();
  const parts = identifier.split("-");
  const number = Number(parts.pop());
  const teamKey = parts.join("-");

  if (!teamKey || !Number.isFinite(number)) {
    throw new Error(`Invalid Linear tracker ref: ${ref}`);
  }

  return {
    provider: "linear",
    identifier,
    teamKey,
    number,
  };
}

/**
 * @param {string} identifier
 * @returns {string}
 */
function formatLinearTrackerRef(identifier) {
  return `linear:${identifier.toUpperCase()}`;
}

/**
 * @param {string} identifier
 * @returns {string}
 */
function buildLinearReadIssueMcpCommand(identifier) {
  return (
    `Read Linear issue ${identifier} via MCP (read-only): ${LINEAR_READ_FIELDS}. ` +
    "Never update workflow state or edit without HITL."
  );
}

/**
 * @param {Record<string, unknown>} config
 * @param {{
 *   refs?: string[],
 *   purpose?: string
 * }} [options]
 * @returns {{
 *   provider: "linear",
 *   readOnly: true,
 *   summary: string,
 *   commands: string[],
 *   workspaceId: string
 * }}
 */
function buildLinearReadPlan(config, options = {}) {
  const workspaceId = getLinearWorkspaceId(config);
  const purpose = options.purpose || "tracker reconciliation";
  /** @type {string[]} */
  const commands = [];

  if (Array.isArray(options.refs) && options.refs.length > 0) {
    for (const ref of options.refs) {
      const { identifier } = parseLinearTrackerRef(ref);
      commands.push(buildLinearReadIssueMcpCommand(identifier));
    }
  } else {
    commands.push(
      `Search Linear team/project ${workspaceId} via MCP (read-only): open issues with status, cycle, parent, and acceptance criteria for ${purpose}.`
    );
  }

  return {
    provider: "linear",
    readOnly: true,
    summary: interpolate(
      "Connected Linear workspace {{issue_tracker.workspace_id}} is read-only unless the user approves writes via HITL.",
      config
    ),
    commands,
    workspaceId,
  };
}

/**
 * @param {Record<string, unknown>} config
 * @returns {ReturnType<typeof buildLinearReadPlan>}
 */
function buildLinearReconciliationReadPlan(config) {
  return buildLinearReadPlan(config, {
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
function buildLinearIssueBody(slice, context) {
  const lines = ["## Parent", ""];

  if (context.trackerParent) {
    lines.push(context.trackerParent);
  } else {
    lines.push(`Parent unit: ${context.parentUnit}`);
  }

  lines.push("");
  lines.push(`Delivery unit: ${context.deliveryUnit}`);
  lines.push("");
  lines.push(`**Blocked by:** ${slice.blockedBy?.trim() || "None"}`);

  if (slice.scope && slice.scope.trim()) {
    lines.push("");
    lines.push(slice.scope.trim());
  }

  lines.push("");
  lines.push("## Acceptance Criteria");
  lines.push("");
  for (const criterion of slice.acceptanceCriteria) {
    lines.push(`- [ ] ${criterion.trim()}`);
  }

  return lines.join("\n").trimEnd();
}

/**
 * @param {string} apiKey
 * @param {string} query
 * @param {Record<string, unknown>} [variables]
 * @returns {Promise<Record<string, unknown>>}
 */
async function linearGraphql(apiKey, query, variables = {}) {
  const response = await fetch(LINEAR_GRAPHQL_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: apiKey,
    },
    body: JSON.stringify({ query, variables }),
  });

  const payload = await response.json();
  if (!response.ok || payload.errors) {
    const message = Array.isArray(payload.errors)
      ? payload.errors.map((error) => error.message).join("; ")
      : `Linear API error (${response.status})`;
    throw new Error(message);
  }

  return payload.data;
}

/**
 * @param {string} workspaceId
 * @returns {boolean}
 */
function isLinearUuid(workspaceId) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    workspaceId
  );
}

/**
 * @param {string} apiKey
 * @param {string} workspaceId
 * @returns {Promise<string>}
 */
async function resolveLinearTeamId(apiKey, workspaceId) {
  if (isLinearUuid(workspaceId)) {
    return workspaceId;
  }

  const data = await linearGraphql(
    apiKey,
    `query Teams {
      teams {
        nodes {
          id
          key
        }
      }
    }`
  );

  const teams = data.teams?.nodes || [];
  const match = teams.find((team) => String(team.key).toUpperCase() === workspaceId.toUpperCase());
  if (!match) {
    throw new Error(`Linear team not found for workspace_id: ${workspaceId}`);
  }

  return String(match.id);
}

/**
 * @param {string} apiKey
 * @param {string} ref
 * @returns {Promise<string | null>}
 */
async function resolveLinearIssueId(apiKey, ref) {
  if (!ref) {
    return null;
  }

  const { teamKey, number } = parseLinearTrackerRef(ref);
  const data = await linearGraphql(
    apiKey,
    `query IssueByNumber($teamKey: String!, $number: Float!) {
      issues(filter: { team: { key: { eq: $teamKey } }, number: { eq: $number } }, first: 1) {
        nodes {
          id
          identifier
        }
      }
    }`,
    { teamKey, number }
  );

  const issue = data.issues?.nodes?.[0];
  return issue ? String(issue.id) : null;
}

/**
 * @param {{
 *   apiKey: string,
 *   teamId: string,
 *   title: string,
 *   description: string,
 *   parentId?: string | null
 * }} options
 * @returns {Promise<string>}
 */
async function createLinearIssueRest(options) {
  const data = await linearGraphql(
    options.apiKey,
    `mutation IssueCreate($input: IssueCreateInput!) {
      issueCreate(input: $input) {
        success
        issue {
          id
          identifier
        }
      }
    }`,
    {
      input: {
        teamId: options.teamId,
        title: options.title,
        description: options.description,
        parentId: options.parentId || undefined,
      },
    }
  );

  const result = data.issueCreate;
  if (!result?.success || !result.issue?.identifier) {
    throw new Error("Linear issueCreate did not return an identifier.");
  }

  return String(result.issue.identifier);
}

/**
 * @param {{
 *   apiKey: string,
 *   issueId: string,
 *   title?: string,
 *   description?: string
 * }} options
 * @returns {Promise<string>}
 */
async function updateLinearIssueRest(options) {
  const input = {};
  if (options.title) {
    input.title = options.title;
  }
  if (options.description) {
    input.description = options.description;
  }

  const data = await linearGraphql(
    options.apiKey,
    `mutation IssueUpdate($id: String!, $input: IssueUpdateInput!) {
      issueUpdate(id: $id, input: $input) {
        success
        issue {
          identifier
        }
      }
    }`,
    { id: options.issueId, input }
  );

  const result = data.issueUpdate;
  if (!result?.success || !result.issue?.identifier) {
    throw new Error("Linear issueUpdate failed.");
  }

  return String(result.issue.identifier);
}

/**
 * @param {{
 *   apiKey: string,
 *   issueId: string,
 *   stateId: string
 * }} options
 * @returns {Promise<string>}
 */
async function transitionLinearIssueRest(options) {
  const data = await linearGraphql(
    options.apiKey,
    `mutation IssueUpdate($id: String!, $input: IssueUpdateInput!) {
      issueUpdate(id: $id, input: $input) {
        success
        issue {
          identifier
        }
      }
    }`,
    {
      id: options.issueId,
      input: { stateId: options.stateId },
    }
  );

  const result = data.issueUpdate;
  if (!result?.success || !result.issue?.identifier) {
    throw new Error("Linear issue state transition failed.");
  }

  return String(result.issue.identifier);
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @returns {Promise<{
 *   apiKey: string,
 *   teamId: string,
 *   workspaceId: string
 * }>}
 */
async function resolveLinearRuntimeCredentials(productHeroDir, config) {
  const env = loadLinearEnv(productHeroDir);
  const missing = getMissingLinearEnvVars(env);
  if (missing.length > 0) {
    throw new Error(`Missing Linear env vars: ${missing.join(", ")}`);
  }

  const workspaceId = getLinearWorkspaceId(config);
  const teamId = await resolveLinearTeamId(env.LINEAR_API_KEY, workspaceId);

  return {
    apiKey: env.LINEAR_API_KEY,
    teamId,
    workspaceId,
  };
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   title: string,
 *   body: string,
 *   trackerParent?: string | null
 * }} options
 * @returns {Promise<string>}
 */
async function defaultCreateLinearIssue(options) {
  const credentials = await resolveLinearRuntimeCredentials(
    options.productHeroDir,
    options.config
  );
  const parentId = options.trackerParent
    ? await resolveLinearIssueId(credentials.apiKey, options.trackerParent)
    : null;

  return createLinearIssueRest({
    apiKey: credentials.apiKey,
    teamId: credentials.teamId,
    title: options.title,
    description: options.body,
    parentId,
  });
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   issueIdentifier: string,
 *   title?: string,
 *   description?: string
 * }} options
 * @returns {Promise<string>}
 */
async function defaultUpdateLinearIssue(options) {
  const credentials = await resolveLinearRuntimeCredentials(
    options.productHeroDir,
    options.config
  );
  const issueId = await resolveLinearIssueId(credentials.apiKey, options.issueIdentifier);
  if (!issueId) {
    throw new Error(`Linear issue not found: ${options.issueIdentifier}`);
  }

  return updateLinearIssueRest({
    apiKey: credentials.apiKey,
    issueId,
    title: options.title,
    description: options.description,
  });
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   issueIdentifier: string,
 *   stateId: string
 * }} options
 * @returns {Promise<string>}
 */
async function defaultTransitionLinearIssue(options) {
  const credentials = await resolveLinearRuntimeCredentials(
    options.productHeroDir,
    options.config
  );
  const issueId = await resolveLinearIssueId(credentials.apiKey, options.issueIdentifier);
  if (!issueId) {
    throw new Error(`Linear issue not found: ${options.issueIdentifier}`);
  }

  return transitionLinearIssueRest({
    apiKey: credentials.apiKey,
    issueId,
    stateId: options.stateId,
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
function buildLinearWriteConsentRows(items, strategicReason) {
  return items.map((item, index) => ({
    action: item.action || "Create Linear issue",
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
 *   provider: "linear",
 *   summary: string,
 *   consentTable: string
 * }}
 */
function buildLinearWriteHitlPlan(config, items, strategicReason) {
  return {
    requiresHitl: true,
    readOnly: true,
    provider: "linear",
    summary: interpolate(
      "Linear writes for workspace {{issue_tracker.workspace_id}} require explicit HITL. Titles and bodies must be in English.",
      config
    ),
    consentTable: buildHitlConsentTable({
      platform: "Linear",
      rows: buildLinearWriteConsentRows(items, strategicReason),
    }),
  };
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
 *   provider: "linear",
 *   summary: string,
 *   consentTable: string
 * }}
 */
function buildLinearMutationHitlPlan(config, rows) {
  return {
    requiresHitl: true,
    readOnly: true,
    provider: "linear",
    summary: interpolate(
      "Linear updates and workflow transitions for workspace {{issue_tracker.workspace_id}} require explicit HITL.",
      config
    ),
    consentTable: buildHitlConsentTable({
      platform: "Linear",
      rows,
    }),
  };
}

/**
 * @param {{
 *   identifier?: string,
 *   id?: string,
 *   title?: string,
 *   state?: { name?: string },
 *   priority?: number,
 *   priorityLabel?: string
 * }} issue
 * @returns {{ ref: string, status: string, priority: string | null }}
 */
function normalizeLinearIssueForReconciliation(issue) {
  const identifier = issue.identifier;
  if (!identifier) {
    throw new Error("Linear issue payload is missing identifier.");
  }

  return {
    ref: formatLinearTrackerRef(identifier),
    status: issue.state?.name || "unknown",
    priority:
      issue.priorityLabel ||
      (issue.priority !== undefined ? String(issue.priority) : null),
  };
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function buildLinearMcpSetupGuide(config) {
  const workspaceId = getLinearWorkspaceId(config);

  return [
    "# Linear MCP setup for Product Hero",
    "",
    "Product Hero reads and writes Linear when `issue_tracker.provider` is `linear`.",
    "",
    "## 1. Configure the workspace",
    "",
    `- Set \`issue_tracker.workspace_id\` to your Linear team key or team UUID (currently \`${workspaceId}\`).`,
    "- Team keys like `ENG` resolve automatically; UUIDs are used directly.",
    "",
    "## 2. Credentials (CLI-injected, LLM-blind)",
    "",
    "Copy `.product-hero/.env.example` to `.product-hero/.env` and set:",
    "",
    `- \`${LINEAR_ENV_VARS.API_KEY}\` — personal API key from Linear settings`,
    "",
    "The CLI loads this at runtime. **The agent must never read or write `.env`.**",
    "",
    "## 3. Enable Linear MCP in Cursor",
    "",
    "Install and authenticate the Linear MCP server in Cursor.",
    "Skills use MCP for read-only fetches (issues, status, cycle, parent links, acceptance criteria).",
    "",
    "## 4. Writes always use HITL",
    "",
    "Before creating or updating Linear issues or changing workflow state, present the consent table and wait for `[Y]`.",
    "Ticket titles and bodies are always written in English.",
    "",
    "## 5. Verify connection",
    "",
    "```bash",
    "npx product-hero linear-check",
    "```",
    "",
    "Checks required env var names are present without printing secret values.",
    "",
  ].join("\n");
}

module.exports = {
  LINEAR_ENV_VARS,
  LINEAR_READ_FIELDS,
  LINEAR_GRAPHQL_URL,
  loadLinearEnv,
  getMissingLinearEnvVars,
  getLinearWorkspaceId,
  parseLinearTrackerRef,
  formatLinearTrackerRef,
  buildLinearReadIssueMcpCommand,
  buildLinearReadPlan,
  buildLinearReconciliationReadPlan,
  buildLinearIssueBody,
  linearGraphql,
  resolveLinearTeamId,
  resolveLinearIssueId,
  createLinearIssueRest,
  updateLinearIssueRest,
  transitionLinearIssueRest,
  resolveLinearRuntimeCredentials,
  defaultCreateLinearIssue,
  defaultUpdateLinearIssue,
  defaultTransitionLinearIssue,
  buildLinearWriteConsentRows,
  buildLinearWriteHitlPlan,
  buildLinearMutationHitlPlan,
  normalizeLinearIssueForReconciliation,
  buildLinearMcpSetupGuide,
};
