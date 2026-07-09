#!/usr/bin/env node

const { readFileSync } = require("fs");
const { join, resolve } = require("path");
const { initLocal, initExternal } = require("../lib/init");
const { trackProject } = require("../lib/track");
const { validateConfigFile } = require("../lib/validate-config");
const { runPreconditionGate } = require("../lib/gate");
const { readMattIssueTracker } = require("../lib/matt-import");
const { getIssueTrackerProvider } = require("../lib/to-tickets");
const {
  loadJiraEnv,
  getMissingJiraEnvVars,
  getJiraProjectKey,
  buildJiraMcpSetupGuide,
  JIRA_ENV_VARS,
} = require("../lib/jira");
const {
  loadLinearEnv,
  getMissingLinearEnvVars,
  getLinearWorkspaceId,
  buildLinearMcpSetupGuide,
  LINEAR_ENV_VARS,
} = require("../lib/linear");

const pkg = JSON.parse(
  readFileSync(join(__dirname, "../../package.json"), "utf8")
);

const args = process.argv.slice(2);

function printHelp() {
  console.log(`product-hero — AI Product Hero CLI

Install the skills package, then initialize project state in your repo:

  npx skills add JoaquinJ2/product-hero -y
  npx product-hero init

Usage:
  product-hero [command] [options]

Commands:
  init       Initialize .product-hero/ project state
  track      Make .product-hero/ committable (tracked storage mode)
  validate   Validate product-hero.config.json against the schema
  gate       Check v1 skill preconditions (config + context completeness)
  matt-info  Read Matt (AI Hero) tracker metadata without modifying Matt paths
  jira-setup Print Jira MCP setup steps (env var names only)
  jira-check Verify Jira credentials are present (no secret values)
  linear-setup Print Linear MCP setup steps (env var names only)
  linear-check Verify Linear credentials are present (no secret values)

Options:
  --external   Store project state outside the repo (init only)
  -h, --help   Show this help message
  -V, --version Show version number

Storage modes:
  local (default)   product-hero init
                    State in .product-hero/; excluded via .git/info/exclude

  tracked           product-hero track
                    State in .product-hero/; committable by the team
                    (.env and telemetry/ should stay in .gitignore)

  external          product-hero init --external
                    State in ~/.product-hero/workspaces/<hash>/
                    Symlink .product-hero in repo; excluded from git`);
}

function runValidate() {
  const pathArg = args[1];
  const configPath = resolve(pathArg || ".product-hero/product-hero.config.json");
  const result = validateConfigFile(configPath);

  if (!result.valid) {
    for (const error of result.errors) {
      console.error(error);
    }
    process.exit(1);
  }

  console.log("Config is valid.");
  process.exit(0);
}

function runGate() {
  const cwd = process.cwd();
  const result = runPreconditionGate(cwd);

  if (!result.pass) {
    console.error(result.message);
    if (result.redirect) {
      console.error(`Redirect: ${result.redirect}`);
    }
    if (result.incompleteContext?.length) {
      console.error(`Incomplete context files: ${result.incompleteContext.join(", ")}`);
    }
    process.exit(1);
  }

  console.log(result.message);
  process.exit(0);
}

function runMattInfo() {
  const info = readMattIssueTracker(process.cwd());
  console.log(JSON.stringify(info, null, 2));
  process.exit(0);
}

function readConfig(configArg) {
  const configPath = resolve(configArg || ".product-hero/product-hero.config.json");
  return JSON.parse(readFileSync(configPath, "utf8"));
}

function runJiraSetup() {
  const config = readConfig(args[1]);
  if (getIssueTrackerProvider(config) !== "jira") {
    console.error('issue_tracker.provider must be "jira" for jira-setup.');
    process.exit(1);
  }

  console.log(buildJiraMcpSetupGuide(config));
  console.log("");
  console.log("See docs/agents/jira-mcp.md for skill-level tracker conventions.");
  process.exit(0);
}

function runJiraCheck() {
  const productHeroDir = resolve(args[1] || ".product-hero");
  const config = readConfig(args[2]);
  if (getIssueTrackerProvider(config) !== "jira") {
    console.error('issue_tracker.provider must be "jira" for jira-check.');
    process.exit(1);
  }

  const env = loadJiraEnv(productHeroDir);
  const missing = getMissingJiraEnvVars(env);
  if (missing.length > 0) {
    console.error(`Missing Jira env vars: ${missing.join(", ")}`);
    console.error(`Expected: ${Object.values(JIRA_ENV_VARS).join(", ")}`);
    process.exit(1);
  }

  const projectKey = getJiraProjectKey(config);
  console.log("Jira credentials present (values not shown).");
  console.log(`Project key: ${projectKey}`);
  process.exit(0);
}

function runLinearSetup() {
  const config = readConfig(args[1]);
  if (getIssueTrackerProvider(config) !== "linear") {
    console.error('issue_tracker.provider must be "linear" for linear-setup.');
    process.exit(1);
  }

  console.log(buildLinearMcpSetupGuide(config));
  console.log("");
  console.log("See docs/agents/linear-mcp.md for skill-level tracker conventions.");
  process.exit(0);
}

function runLinearCheck() {
  const productHeroDir = resolve(args[1] || ".product-hero");
  const config = readConfig(args[2]);
  if (getIssueTrackerProvider(config) !== "linear") {
    console.error('issue_tracker.provider must be "linear" for linear-check.');
    process.exit(1);
  }

  const env = loadLinearEnv(productHeroDir);
  const missing = getMissingLinearEnvVars(env);
  if (missing.length > 0) {
    console.error(`Missing Linear env vars: ${missing.join(", ")}`);
    console.error(`Expected: ${Object.values(LINEAR_ENV_VARS).join(", ")}`);
    process.exit(1);
  }

  const workspaceId = getLinearWorkspaceId(config);
  console.log("Linear credentials present (values not shown).");
  console.log(`Workspace id: ${workspaceId}`);
  process.exit(0);
}

if (args.includes("--version") || args.includes("-V")) {
  console.log(pkg.version);
  process.exit(0);
}

if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
  printHelp();
  process.exit(0);
}

const command = args[0];

try {
  if (command === "init") {
    if (args.includes("--external")) {
      initExternal();
    } else {
      initLocal();
    }
    process.exit(0);
  }

  if (command === "track") {
    trackProject();
    process.exit(0);
  }

  if (command === "validate") {
    runValidate();
  }

  if (command === "gate") {
    runGate();
  }

  if (command === "matt-info") {
    runMattInfo();
  }

  if (command === "jira-setup") {
    runJiraSetup();
  }

  if (command === "jira-check") {
    runJiraCheck();
  }

  if (command === "linear-setup") {
    runLinearSetup();
  }

  if (command === "linear-check") {
    runLinearCheck();
  }
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}

console.error(`Unknown argument: ${command}`);
console.error("Run product-hero --help for usage.");
process.exit(1);
