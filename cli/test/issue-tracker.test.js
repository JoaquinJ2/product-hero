const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  mkdtempSync,
  rmSync,
  writeFileSync,
  mkdirSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const {
  MATT_TRACKER_REL,
  readIssueTrackerDoc,
  resolveTrackerDocProvider,
  buildGithubReadCommands,
  buildTrackerReadPlan,
  buildTrackerReconciliationReadPlan,
  buildTrackerWriteBrief,
} = require("../lib/issue-tracker");

function githubConfig() {
  const config = buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
  config.issue_tracker = {
    provider: "github",
    sync_mode: "hybrid",
    priority_authority: "md",
    status_authority: "tracker",
    workspace_id: "owner/repo",
  };
  return config;
}

function jiraConfig() {
  const config = githubConfig();
  config.issue_tracker.provider = "jira";
  config.issue_tracker.workspace_id = "ACME";
  return config;
}

describe("readIssueTrackerDoc", () => {
  let repoRoot;

  before(() => {
    repoRoot = mkdtempSync(join(tmpdir(), "product-hero-issue-tracker-"));
    mkdirSync(join(repoRoot, "docs", "agents"), { recursive: true });
    writeFileSync(
      join(repoRoot, MATT_TRACKER_REL),
      "# Issue tracker: Jira\n\nUse Atlassian MCP.\n",
      "utf8"
    );
  });

  after(() => {
    rmSync(repoRoot, { recursive: true, force: true });
  });

  it("reads docs/agents/issue-tracker.md", () => {
    const content = readIssueTrackerDoc(repoRoot);
    assert.match(content, /Issue tracker: Jira/);
    assert.equal(resolveTrackerDocProvider(repoRoot), "jira");
  });
});

describe("buildGithubReadCommands", () => {
  it("builds gh issue view commands from refs", () => {
    const commands = buildGithubReadCommands({ refs: ["github:42", "github:99"] });
    assert.deepEqual(commands, [
      "gh issue view 42 --comments",
      "gh issue view 99 --comments",
    ]);
  });
});

describe("buildTrackerReadPlan", () => {
  it("returns md-only plan when provider is none", () => {
    const config = buildBootstrapConfig({
      businessType: "saas",
      deliveryUnit: "feature",
      parentUnit: "initiative",
      domain: "hero.app",
    });
    const plan = buildTrackerReadPlan(process.cwd(), config);
    assert.equal(plan.provider, "none");
    assert.deepEqual(plan.commands, []);
  });

  it("returns gh commands for github provider", () => {
    const plan = buildTrackerReadPlan(process.cwd(), githubConfig());
    assert.equal(plan.provider, "github");
    assert.match(plan.commands[0], /gh issue list/);
    assert.match(plan.summary, /docs\/agents\/issue-tracker\.md/);
  });

  it("points jira provider at issue-tracker.md", () => {
    const plan = buildTrackerReadPlan(process.cwd(), jiraConfig(), {
      refs: ["jira:ACME-142"],
      purpose: "review",
    });
    assert.equal(plan.provider, "jira");
    assert.match(plan.commands[0], /jira:ACME-142/);
    assert.match(plan.commands[0], /issue-tracker\.md/);
  });
});

describe("buildTrackerReconciliationReadPlan", () => {
  it("delegates to buildTrackerReadPlan", () => {
    const plan = buildTrackerReconciliationReadPlan(process.cwd(), jiraConfig());
    assert.equal(plan.provider, "jira");
    assert.match(plan.summary, /reconciliation/i);
  });
});

describe("buildTrackerWriteBrief", () => {
  it("mentions issue-tracker.md for connected providers", () => {
    const brief = buildTrackerWriteBrief(process.cwd(), jiraConfig());
    assert.match(brief, /docs\/agents\/issue-tracker\.md/);
    assert.match(brief, /tracker refs/i);
  });
});
