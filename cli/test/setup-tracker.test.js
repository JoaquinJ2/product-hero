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
const {
  readTrackerSetupState,
  loadTrackerTemplate,
  buildIssueTrackerConfig,
  defaultAgentsIssueTrackerSummary,
  SUPPORTED_TRACKER_PROVIDERS,
} = require("../lib/setup-tracker");

describe("SUPPORTED_TRACKER_PROVIDERS", () => {
  it("includes github, gitlab, jira, linear, and local", () => {
    for (const provider of ["github", "gitlab", "jira", "linear", "local"]) {
      assert.ok(SUPPORTED_TRACKER_PROVIDERS.includes(provider));
    }
  });
});

describe("readTrackerSetupState", () => {
  let repoRoot;

  before(() => {
    repoRoot = mkdtempSync(join(tmpdir(), "product-hero-setup-tracker-"));
    mkdirSync(join(repoRoot, "docs", "agents"), { recursive: true });
    writeFileSync(
      join(repoRoot, "docs", "agents", "issue-tracker.md"),
      "# Issue tracker: Linear\n",
      "utf8"
    );
  });

  after(() => {
    rmSync(repoRoot, { recursive: true, force: true });
  });

  it("detects existing issue-tracker.md without overwriting", () => {
    const state = readTrackerSetupState(repoRoot);
    assert.equal(state.issueTrackerDocExists, true);
    assert.equal(state.provider, "linear");
    assert.equal(state.source, "existing");
  });
});

describe("loadTrackerTemplate", () => {
  it("loads github template", () => {
    const content = loadTrackerTemplate("github");
    assert.match(content, /Issue tracker: GitHub/);
    assert.match(content, /gh issue create/);
  });

  it("substitutes workspace_id in jira template", () => {
    const content = loadTrackerTemplate("jira", { workspace_id: "ACME" });
    assert.match(content, /ACME/);
  });
});

describe("buildIssueTrackerConfig", () => {
  it("builds hybrid config for jira", () => {
    const config = buildIssueTrackerConfig("jira", "ACME", "/tmp");
    assert.equal(config.provider, "jira");
    assert.equal(config.workspace_id, "ACME");
    assert.equal(config.sync_mode, "hybrid");
  });
});

describe("defaultAgentsIssueTrackerSummary", () => {
  it("describes github without external PRs by default", () => {
    const summary = defaultAgentsIssueTrackerSummary("github");
    assert.match(summary, /GitHub Issues/);
    assert.match(summary, /not a triage surface/);
  });
});
