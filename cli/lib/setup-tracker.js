const { readFileSync, existsSync } = require("fs");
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
  SUPPORTED_TRACKER_PROVIDERS,
  readTrackerSetupState,
  getTrackerTemplatePath,
  loadTrackerTemplate,
  buildIssueTrackerConfig,
  defaultAgentsIssueTrackerSummary,
};
