const { execSync } = require("child_process");
const { existsSync, readFileSync } = require("fs");
const { join } = require("path");

const MATT_TRACKER_REL = join("docs", "agents", "issue-tracker.md");
const ROOT_CONTEXT = "CONTEXT.md";

const PROVIDER_ALIASES = {
  github: "github",
  jira: "jira",
  linear: "linear",
};

/**
 * @param {string} repoRoot
 * @returns {boolean}
 */
function detectMattSetup(repoRoot) {
  return existsSync(join(repoRoot, MATT_TRACKER_REL));
}

/**
 * @param {string} repoRoot
 * @returns {boolean}
 */
function detectEngineeringGlossary(repoRoot) {
  return existsSync(join(repoRoot, ROOT_CONTEXT));
}

/**
 * Parse provider from Matt issue-tracker.md heading.
 * @param {string} content
 * @returns {string | null}
 */
function parseProviderFromTracker(content) {
  const match = content.match(/^#\s*Issue tracker:\s*(\S+)/im);
  if (!match) {
    return null;
  }

  const raw = match[1].toLowerCase();
  return PROVIDER_ALIASES[raw] || null;
}

/**
 * Infer workspace id from git origin remote (owner/repo).
 * @param {string} repoRoot
 * @returns {string}
 */
function inferWorkspaceIdFromGit(repoRoot) {
  try {
    const remote = execSync("git remote get-url origin", {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    }).trim();

    const sshMatch = remote.match(/[:/]([^/]+\/[^/.]+)(?:\.git)?$/);
    if (sshMatch) {
      return sshMatch[1];
    }

    const httpsMatch = remote.match(/github\.com[/:]([^/]+\/[^/.]+)(?:\.git)?$/i);
    if (httpsMatch) {
      return httpsMatch[1];
    }
  } catch {
    // fall through
  }

  return "local";
}

/**
 * Read Matt tracker metadata without modifying Matt paths.
 * @param {string} repoRoot
 * @returns {{
 *   detected: boolean,
 *   provider: string | null,
 *   workspaceId: string,
 *   trackerPath: string | null,
 *   engineeringGlossaryDetected: boolean
 * }}
 */
function readMattIssueTracker(repoRoot) {
  const trackerPath = join(repoRoot, MATT_TRACKER_REL);
  const engineeringGlossaryDetected = detectEngineeringGlossary(repoRoot);

  if (!existsSync(trackerPath)) {
    return {
      detected: false,
      provider: null,
      workspaceId: inferWorkspaceIdFromGit(repoRoot),
      trackerPath: null,
      engineeringGlossaryDetected,
    };
  }

  const content = readFileSync(trackerPath, "utf8");
  const provider = parseProviderFromTracker(content);

  return {
    detected: true,
    provider,
    workspaceId: inferWorkspaceIdFromGit(repoRoot),
    trackerPath: "docs/agents/issue-tracker.md",
    engineeringGlossaryDetected,
  };
}

/**
 * Build issue_tracker block for bootstrap import.
 * @param {{ provider: string, workspaceId: string }} matt
 * @returns {Record<string, unknown>}
 */
function buildImportedIssueTracker(matt) {
  return {
    provider: matt.provider,
    sync_mode: "hybrid",
    priority_authority: "md",
    status_authority: "tracker",
    workspace_id: matt.workspaceId,
  };
}

module.exports = {
  detectMattSetup,
  detectEngineeringGlossary,
  readMattIssueTracker,
  parseProviderFromTracker,
  inferWorkspaceIdFromGit,
  buildImportedIssueTracker,
  MATT_TRACKER_REL,
};
