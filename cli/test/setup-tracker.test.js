const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  mkdtempSync,
  rmSync,
  writeFileSync,
  mkdirSync,
  readFileSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const {
  readTrackerSetupState,
  loadTrackerTemplate,
  loadStaticAgentTemplate,
  readAgentDocsState,
  writeMissingAgentDocs,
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

describe("readAgentDocsState", () => {
  let repoRoot;

  before(() => {
    repoRoot = mkdtempSync(join(tmpdir(), "product-hero-agent-docs-"));
    mkdirSync(join(repoRoot, "docs", "agents"), { recursive: true });
    writeFileSync(
      join(repoRoot, "docs", "agents", "issue-tracker.md"),
      "# Issue tracker: Jira\n",
      "utf8"
    );
  });

  after(() => {
    rmSync(repoRoot, { recursive: true, force: true });
  });

  it("reports missing triage-labels and domain-pm without overwriting existing tracker doc", () => {
    const state = readAgentDocsState(repoRoot);
    assert.equal(state.issueTracker, true);
    assert.equal(state.triageLabels, false);
    assert.equal(state.domainPm, false);
    assert.deepEqual(state.missing, ["triage-labels.md", "domain-pm.md"]);
  });
});

describe("loadStaticAgentTemplate", () => {
  it("loads triage-labels template with workspace substitution", () => {
    const content = loadStaticAgentTemplate("triageLabels", { workspace_id: "WSK" });
    assert.match(content, /WSK/);
    assert.match(content, /ready-for-agent/);
    assert.match(content, /prs-triage/);
  });

  it("loads domain-pm template", () => {
    const content = loadStaticAgentTemplate("domainPm");
    assert.match(content, /\.product-hero\/CONTEXT\.md/);
    assert.match(content, /Read-only/);
  });
});

describe("writeMissingAgentDocs", () => {
  let repoRoot;

  before(() => {
    repoRoot = mkdtempSync(join(tmpdir(), "product-hero-write-agent-docs-"));
  });

  after(() => {
    rmSync(repoRoot, { recursive: true, force: true });
  });

  it("requires explicit HITL approval", () => {
    assert.throws(
      () => writeMissingAgentDocs(repoRoot, { provider: "jira", workspaceId: "WSK" }),
      /Explicit \[Y\] consent required/
    );
  });

  it("writes triage-labels and domain-pm without overwriting existing issue-tracker.md", () => {
    mkdirSync(join(repoRoot, "docs", "agents"), { recursive: true });
    writeFileSync(
      join(repoRoot, "docs", "agents", "issue-tracker.md"),
      "# Issue tracker: Jira\n\nExisting tracker rules.\n",
      "utf8"
    );

    const result = writeMissingAgentDocs(repoRoot, {
      provider: "jira",
      workspaceId: "WSK",
      approved: true,
    });

    assert.deepEqual(result.written, ["triage-labels.md", "domain-pm.md"]);
    assert.deepEqual(result.skipped, ["issue-tracker.md"]);
    assert.match(
      readFileSync(join(repoRoot, "docs", "agents", "triage-labels.md"), "utf8"),
      /WSK/
    );
    assert.match(
      readFileSync(join(repoRoot, "docs", "agents", "domain-pm.md"), "utf8"),
      /PM domain context/
    );
    assert.match(
      readFileSync(join(repoRoot, "docs", "agents", "issue-tracker.md"), "utf8"),
      /Existing tracker rules/
    );
  });
});
