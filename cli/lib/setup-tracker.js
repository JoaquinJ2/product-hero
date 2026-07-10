const { readFileSync, existsSync, mkdirSync, writeFileSync } = require("fs");
const { join } = require("path");
const {
  readMattIssueTracker,
  buildImportedIssueTracker,
  inferWorkspaceIdFromGit,
  MATT_TRACKER_REL,
} = require("./matt-import");

const TEMPLATE_DIR = join(__dirname, "..", "..", "templates", "agents");

/** @type {Record<string, string>} */
const TRACKER_TEMPLATE_FILES = Object.freeze({
  github: "issue-tracker-github.md",
  gitlab: "issue-tracker-gitlab.md",
  jira: "issue-tracker-jira.md",
  linear: "issue-tracker-linear.md",
  local: "issue-tracker-local.md",
});

/** @type {readonly string[]} */
const SUPPORTED_TRACKER_PROVIDERS = Object.freeze([
  "github",
  "gitlab",
  "jira",
  "linear",
  "local",
]);

/**
 * @param {string} repoRoot
 * @returns {{
 *   issueTrackerDocExists: boolean,
 *   provider: string | null,
 *   workspaceId: string,
 *   trackerPath: string | null,
 *   source: "existing" | "none"
 * }}
 */
function readTrackerSetupState(repoRoot) {
  const matt = readMattIssueTracker(repoRoot);

  return {
    issueTrackerDocExists: matt.detected,
    provider: matt.provider,
    workspaceId: matt.workspaceId,
    trackerPath: matt.trackerPath,
    source: matt.detected ? "existing" : "none",
  };
}

/**
 * @param {string} provider
 * @returns {string | null}
 */
function getTrackerTemplatePath(provider) {
  const fileName = TRACKER_TEMPLATE_FILES[provider];
  if (!fileName) {
    return null;
  }

  return join(TEMPLATE_DIR, fileName);
}

/**
 * @param {string} provider
 * @param {Record<string, string>} [replacements]
 * @returns {string}
 */
function loadTrackerTemplate(provider, replacements = {}) {
  const templatePath = getTrackerTemplatePath(provider);
  if (!templatePath || !existsSync(templatePath)) {
    throw new Error(`No issue tracker template for provider "${provider}".`);
  }

  let content = readFileSync(templatePath, "utf8");
  for (const [key, value] of Object.entries(replacements)) {
    content = content.replaceAll(`{{${key}}}`, value);
  }

  return content;
}

/**
 * @param {string} provider
 * @param {string} [workspaceId]
 * @param {string} repoRoot
 * @returns {Record<string, unknown>}
 */
function buildIssueTrackerConfig(provider, workspaceId, repoRoot) {
  const resolvedWorkspaceId =
    workspaceId?.trim() ||
    (provider === "github" || provider === "gitlab"
      ? inferWorkspaceIdFromGit(repoRoot)
      : provider === "local"
        ? "local"
        : "");

  if (!resolvedWorkspaceId) {
    throw new Error(`workspace_id is required for provider "${provider}".`);
  }

  return buildImportedIssueTracker({
    provider,
    workspaceId: resolvedWorkspaceId,
  });
}

/**
 * @param {string} provider
 * @param {boolean} [externalRequestsSurface]
 * @returns {string}
 */
/** @type {Record<string, string>} */
const STATIC_AGENT_TEMPLATE_FILES = Object.freeze({
  triageLabels: "triage-labels.md",
  domainPm: "domain-pm.md",
});

/** @type {readonly string[]} */
const AGENT_DOC_FILENAMES = Object.freeze([
  "issue-tracker.md",
  "triage-labels.md",
  "domain-pm.md",
]);

/**
 * @param {string} repoRoot
 * @returns {string}
 */
function getAgentsDir(repoRoot) {
  return join(repoRoot, "docs", "agents");
}

/**
 * @param {string} repoRoot
 * @param {string} fileName
 * @returns {string}
 */
function getAgentDocPath(repoRoot, fileName) {
  return join(getAgentsDir(repoRoot), fileName);
}

/**
 * @param {string} repoRoot
 * @returns {{
 *   issueTracker: boolean,
 *   triageLabels: boolean,
 *   domainPm: boolean,
 *   missing: string[],
 *   allPresent: boolean
 * }}
 */
function readAgentDocsState(repoRoot) {
  const issueTracker = existsSync(getAgentDocPath(repoRoot, "issue-tracker.md"));
  const triageLabels = existsSync(getAgentDocPath(repoRoot, "triage-labels.md"));
  const domainPm = existsSync(getAgentDocPath(repoRoot, "domain-pm.md"));

  /** @type {string[]} */
  const missing = [];
  if (!issueTracker) {
    missing.push("issue-tracker.md");
  }
  if (!triageLabels) {
    missing.push("triage-labels.md");
  }
  if (!domainPm) {
    missing.push("domain-pm.md");
  }

  return {
    issueTracker,
    triageLabels,
    domainPm,
    missing,
    allPresent: missing.length === 0,
  };
}

/**
 * @param {"triageLabels" | "domainPm"} templateKey
 * @param {Record<string, string>} [replacements]
 * @returns {string}
 */
function loadStaticAgentTemplate(templateKey, replacements = {}) {
  const fileName = STATIC_AGENT_TEMPLATE_FILES[templateKey];
  if (!fileName) {
    throw new Error(`No static agent template for "${templateKey}".`);
  }

  const templatePath = join(TEMPLATE_DIR, fileName);
  if (!existsSync(templatePath)) {
    throw new Error(`Missing static agent template: ${templatePath}`);
  }

  let content = readFileSync(templatePath, "utf8");
  for (const [key, value] of Object.entries(replacements)) {
    content = content.replaceAll(`{{${key}}}`, value);
  }

  return content;
}

/**
 * @param {string} repoRoot
 * @param {{
 *   provider?: string,
 *   workspaceId?: string,
 *   approved?: boolean
 * }} options
 * @returns {{
 *   written: string[],
 *   skipped: string[],
 *   agentsDir: string
 * }}
 */
function writeMissingAgentDocs(repoRoot, options = {}) {
  if (options.approved !== true) {
    throw new Error("Explicit [Y] consent required before writing docs/agents/ files.");
  }

  const state = readAgentDocsState(repoRoot);
  const agentsDir = getAgentsDir(repoRoot);
  mkdirSync(agentsDir, { recursive: true });

  /** @type {string[]} */
  const written = [];
  /** @type {string[]} */
  const skipped = [];

  if (state.issueTracker) {
    skipped.push("issue-tracker.md");
  } else if (options.provider && options.provider !== "none") {
    const workspaceId = options.workspaceId?.trim() || "PROJECT";
    const content = loadTrackerTemplate(options.provider, {
      workspace_id: workspaceId,
    });
    writeFileSync(getAgentDocPath(repoRoot, "issue-tracker.md"), content, "utf8");
    written.push("issue-tracker.md");
  } else if (!state.issueTracker) {
    skipped.push("issue-tracker.md");
  }

  if (state.triageLabels) {
    skipped.push("triage-labels.md");
  } else {
    const workspaceId = options.workspaceId?.trim() || "PROJECT";
    const content = loadStaticAgentTemplate("triageLabels", {
      workspace_id: workspaceId,
    });
    writeFileSync(getAgentDocPath(repoRoot, "triage-labels.md"), content, "utf8");
    written.push("triage-labels.md");
  }

  if (state.domainPm) {
    skipped.push("domain-pm.md");
  } else {
    const content = loadStaticAgentTemplate("domainPm");
    writeFileSync(getAgentDocPath(repoRoot, "domain-pm.md"), content, "utf8");
    written.push("domain-pm.md");
  }

  return { written, skipped, agentsDir };
}

/**
 * @param {string} provider
 * @param {boolean} [externalRequestsSurface]
 * @returns {string}
 */
function defaultAgentsIssueTrackerSummary(provider, externalRequestsSurface = false) {
  if (provider === "github") {
    const prNote = externalRequestsSurface
      ? "External PRs are a triage surface."
      : "External PRs are not a triage surface.";
    return `GitHub Issues (${prNote})`;
  }

  if (provider === "gitlab") {
    const mrNote = externalRequestsSurface
      ? "External MRs are a triage surface."
      : "External MRs are not a triage surface.";
    return `GitLab Issues (${mrNote})`;
  }

  if (provider === "local") {
    return "Local markdown under `.scratch/`";
  }

  return `${provider} (see issue-tracker.md)`;
}

module.exports = {
  MATT_TRACKER_REL,
  TEMPLATE_DIR,
  TRACKER_TEMPLATE_FILES,
  STATIC_AGENT_TEMPLATE_FILES,
  AGENT_DOC_FILENAMES,
  SUPPORTED_TRACKER_PROVIDERS,
  readTrackerSetupState,
  getAgentsDir,
  getAgentDocPath,
  readAgentDocsState,
  getTrackerTemplatePath,
  loadTrackerTemplate,
  loadStaticAgentTemplate,
  buildIssueTrackerConfig,
  writeMissingAgentDocs,
  defaultAgentsIssueTrackerSummary,
};
