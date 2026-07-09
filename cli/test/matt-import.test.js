const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { execSync } = require("node:child_process");
const { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const {
  readMattIssueTracker,
  detectMattSetup,
  detectEngineeringGlossary,
  inferWorkspaceIdFromGit,
} = require("../lib/matt-import");

function createGitRepo(dir) {
  execSync("git init", { cwd: dir, stdio: "pipe" });
  execSync('git config user.email "test@example.com"', { cwd: dir, stdio: "pipe" });
  execSync('git config user.name "Test User"', { cwd: dir, stdio: "pipe" });
}

describe("readMattIssueTracker", () => {
  /** @type {string} */
  let tempDir;

  it("detects GitHub provider from Matt issue-tracker.md", () => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-matt-"));
    createGitRepo(tempDir);

    mkdirSync(join(tempDir, "docs", "agents"), { recursive: true });
    writeFileSync(
      join(tempDir, "docs", "agents", "issue-tracker.md"),
      "# Issue tracker: GitHub\n\nUse gh CLI.\n"
    );

    const info = readMattIssueTracker(tempDir);
    assert.equal(info.detected, true);
    assert.equal(info.provider, "github");
    assert.equal(info.trackerPath, "docs/agents/issue-tracker.md");

    rmSync(tempDir, { recursive: true, force: true });
  });

  it("does not write to Matt paths", () => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-matt-readonly-"));
    createGitRepo(tempDir);

    const trackerPath = join(tempDir, "docs", "agents", "issue-tracker.md");
    mkdirSync(join(tempDir, "docs", "agents"), { recursive: true });
    const original = "# Issue tracker: Linear\n";
    writeFileSync(trackerPath, original);

    readMattIssueTracker(tempDir);

    assert.equal(readFileSync(trackerPath, "utf8"), original);

    rmSync(tempDir, { recursive: true, force: true });
  });
});

describe("detectMattSetup", () => {
  it("returns false when issue-tracker.md is missing", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "product-hero-no-matt-"));
    assert.equal(detectMattSetup(tempDir), false);
    rmSync(tempDir, { recursive: true, force: true });
  });
});

describe("detectEngineeringGlossary", () => {
  it("detects root CONTEXT.md without writing", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "product-hero-root-context-"));
    writeFileSync(join(tempDir, "CONTEXT.md"), "# Engineering glossary\n");
    assert.equal(detectEngineeringGlossary(tempDir), true);
    rmSync(tempDir, { recursive: true, force: true });
  });
});

describe("inferWorkspaceIdFromGit", () => {
  it("parses owner/repo from origin remote", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "product-hero-git-remote-"));
    createGitRepo(tempDir);
    execSync(
      "git remote add origin https://github.com/acme-corp/widget.git",
      { cwd: tempDir, stdio: "pipe" }
    );

    assert.equal(inferWorkspaceIdFromGit(tempDir), "acme-corp/widget");

    rmSync(tempDir, { recursive: true, force: true });
  });
});
