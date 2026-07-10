const { existsSync, readFileSync } = require("fs");
const { join } = require("path");
const { parseProviderFromTracker, MATT_TRACKER_REL } = require("./matt-import");
const { interpolate } = require("./interpolate");

/**
 * @param {Record<string, unknown>} config
 * @returns {boolean}
 */
function isMdOnlyProvider(config) {
  const tracker = config.issue_tracker;
  if (!tracker || typeof tracker !== "object") {
    return true;
  }

  return tracker.provider === "none";
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function getConfiguredProvider(config) {
  const tracker = config.issue_tracker;
  if (!tracker || typeof tracker !== "object") {
    throw new Error("Config is missing issue_tracker.");
  }

  const provider = tracker.provider;
  if (typeof provider !== "string" || !provider.trim()) {
    throw new Error("issue_tracker.provider must be a non-empty string.");
  }

  return provider;
}

/**
 * @param {string} repoRoot
 * @returns {string}
 */
function getIssueTrackerDocPath(repoRoot) {
  return join(repoRoot, MATT_TRACKER_REL);
}

/**
 * @param {string} repoRoot
 * @returns {string | null}
 */
function readIssueTrackerDoc(repoRoot) {
  const path = getIssueTrackerDocPath(repoRoot);
  if (!existsSync(path)) {
    return null;
  }

  return readFileSync(path, "utf8");
}

/**
 * @param {string} repoRoot
 * @returns {string | null}
 */
function resolveTrackerDocProvider(repoRoot) {
  const content = readIssueTrackerDoc(repoRoot);
  if (!content) {
    return null;
  }

  return parseProviderFromTracker(content);
}

/**
 * @param {string} repoRoot
 */
function assertIssueTrackerDoc(repoRoot) {
  if (!readIssueTrackerDoc(repoRoot)) {
    throw new Error(
      `Missing ${MATT_TRACKER_REL}. Run /ph-setup-tracker (or /setup-matt-pocock-skills if using Matt engineering skills).`
    );
  }
}

/**
 * @param {{ refs?: string[] }} [options]
 * @returns {string[]}
 */
function buildGithubReadCommands(options = {}) {
  const refs = options.refs || [];

  if (refs.length > 0) {
    return refs.map((ref) => {
      const id = ref.includes(":") ? ref.split(":").pop() : ref;
      return `gh issue view ${id} --comments`;
    });
  }

  return ["gh issue list --state open --json number,title,body,labels,state"];
}

/**
 * @param {string} repoRoot
 * @param {Record<string, unknown>} config
 * @param {{ purpose?: string, refs?: string[] }} [options]
 * @returns {{
 *   provider: string,
 *   readOnly: true,
 *   issueTrackerDoc: string | null,
 *   summary: string,
 *   commands: string[]
 * }}
 */
function buildTrackerReadPlan(repoRoot, config, options = {}) {
  const purpose = options.purpose || "tracker operations";
  const root = repoRoot || process.cwd();

  if (isMdOnlyProvider(config)) {
    return {
      provider: "none",
      readOnly: true,
      issueTrackerDoc: null,
      summary: "md-only mode: use roadmap and embedded spec slices only.",
      commands: [],
    };
  }

  const provider = getConfiguredProvider(config);
  const issueTrackerDoc = MATT_TRACKER_REL;
  const docExists = existsSync(getIssueTrackerDocPath(root));

  if (provider === "github") {
    return {
      provider,
      readOnly: true,
      issueTrackerDoc,
      summary: interpolate(
        `GitHub tracker for ${purpose}. Follow ${issueTrackerDoc}. Read-only unless the user approves writes via HITL.`,
        config
      ),
      commands: buildGithubReadCommands({ refs: options.refs }),
    };
  }

  /** @type {string[]} */
  const commands = [];
  if (options.refs && options.refs.length > 0) {
    for (const ref of options.refs) {
      commands.push(`Fetch ${ref} per ${issueTrackerDoc}.`);
    }
  } else {
    commands.push(`List open issues per ${issueTrackerDoc}.`);
  }

  return {
    provider,
    readOnly: true,
    issueTrackerDoc,
    summary: docExists
      ? interpolate(
          `Connected tracker ({{issue_tracker.provider}}) for ${purpose}. Follow ${issueTrackerDoc} for all reads and writes. Never mutate without HITL.`,
          config
        )
      : `Connected tracker (${provider}) but ${issueTrackerDoc} is missing. Run /ph-setup-tracker.`,
    commands,
  };
}

/**
 * @param {string} repoRoot
 * @param {Record<string, unknown>} config
 * @returns {ReturnType<typeof buildTrackerReadPlan>}
 */
function buildTrackerReconciliationReadPlan(repoRoot, config) {
  return buildTrackerReadPlan(repoRoot, config, {
    purpose: "reconciliation and backlog health",
  });
}

/**
 * @param {string} repoRoot
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function buildTrackerWriteBrief(repoRoot, config) {
  if (isMdOnlyProvider(config)) {
    throw new Error("Tracker writes require a connected issue tracker.");
  }

  const provider = getConfiguredProvider(config);
  const docExists = existsSync(getIssueTrackerDocPath(repoRoot || process.cwd()));

  return [
    `# Tracker writes (${provider})`,
    "",
    docExists
      ? `After HITL [Y], create issues following ${MATT_TRACKER_REL}.`
      : `Create ${MATT_TRACKER_REL} first (run /ph-setup-tracker).`,
    "Use MCP servers or CLI tools documented there.",
    "Record returned ticket IDs as tracker refs (e.g. `jira:PROJ-123`, `linear:LIN-456`, `github:42`).",
    "",
  ].join("\n");
}

module.exports = {
  MATT_TRACKER_REL,
  getIssueTrackerDocPath,
  readIssueTrackerDoc,
  resolveTrackerDocProvider,
  assertIssueTrackerDoc,
  buildGithubReadCommands,
  buildTrackerReadPlan,
  buildTrackerReconciliationReadPlan,
  buildTrackerWriteBrief,
};
