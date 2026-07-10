const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { execSync, spawnSync } = require("node:child_process");
const {
  mkdtempSync,
  rmSync,
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { ensureGitExclude, removeGitExclude, hasExcludeEntry } = require("../lib/git-exclude");

const CLI = join(__dirname, "../bin/product-hero.js");
const { validateUsageMetrics } = require("../lib/telemetry");

const REQUIRED_PATHS = [
  "product-hero.config.json",
  ".env.example",
  "CONTEXT.md",
  "roadmap.md",
  "context/business-model.md",
  "context/user-personas.md",
  "context/product-principles.md",
  "context/current-okrs.md",
  "context/product-stack.md",
  "specs/draft/_unassigned/.gitkeep",
  "specs/live/.gitkeep",
  "decisions/.gitkeep",
  "maps/.gitkeep",
  "telemetry/usage-metrics.json",
  "telemetry/evolution-backlog.md",
];

function runInit(cwd) {
  const result = spawnSync("node", [CLI, "init"], {
    cwd,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    const err = new Error(result.stderr || result.stdout || "init failed");
    err.stderr = result.stderr;
    err.stdout = result.stdout;
    throw err;
  }
  return `${result.stdout}${result.stderr}`;
}

function createGitRepo(dir) {
  execSync("git init", { cwd: dir, stdio: "pipe" });
  execSync('git config user.email "test@example.com"', { cwd: dir, stdio: "pipe" });
  execSync('git config user.name "Test User"', { cwd: dir, stdio: "pipe" });
}

describe("product-hero init", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-init-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("creates full .product-hero tree", () => {
    const repo = mkdtempSync(join(tempDir, "full-tree-"));
    createGitRepo(repo);

    runInit(repo);

    for (const rel of REQUIRED_PATHS) {
      assert.ok(
        existsSync(join(repo, ".product-hero", rel)),
        `missing .product-hero/${rel}`
      );
    }

    const metrics = JSON.parse(
      readFileSync(join(repo, ".product-hero", "telemetry/usage-metrics.json"), "utf8")
    );
    const metricsValidation = validateUsageMetrics(metrics);
    assert.equal(metricsValidation.valid, true, metricsValidation.errors.join("; "));

    const backlog = readFileSync(
      join(repo, ".product-hero", "telemetry/evolution-backlog.md"),
      "utf8"
    );
    assert.match(backlog, /Entry schema/);
  });

  it("does not modify .gitignore", () => {
    const repo = mkdtempSync(join(tempDir, "gitignore-"));
    createGitRepo(repo);

    const gitignorePath = join(repo, ".gitignore");
    const original = "# keep me\nnode_modules/\n";
    writeFileSync(gitignorePath, original);

    runInit(repo);

    assert.equal(readFileSync(gitignorePath, "utf8"), original);
  });

  it("adds .product-hero/ to .git/info/exclude", () => {
    const repo = mkdtempSync(join(tempDir, "exclude-"));
    createGitRepo(repo);

    runInit(repo);

    const exclude = readFileSync(join(repo, ".git", "info", "exclude"), "utf8");
    assert.ok(hasExcludeEntry(exclude));
  });

  it("installs cursor rule", () => {
    const repo = mkdtempSync(join(tempDir, "rule-"));
    createGitRepo(repo);

    runInit(repo);

    const rulePath = join(repo, ".cursor", "rules", "product-hero.mdc");
    assert.ok(existsSync(rulePath));
    assert.match(readFileSync(rulePath, "utf8"), /HITL/);
    assert.match(readFileSync(rulePath, "utf8"), /English persistence/);
  });

  it("is idempotent on second run", () => {
    const repo = mkdtempSync(join(tempDir, "idempotent-"));
    createGitRepo(repo);

    runInit(repo);

    const configPath = join(repo, ".product-hero", "product-hero.config.json");
    const originalConfig = readFileSync(configPath, "utf8");
    writeFileSync(
      configPath,
      originalConfig.replace('"domain": "unset"', '"domain": "my-product"')
    );

    const output = runInit(repo);

    assert.match(output, /already exists/i);
    assert.equal(
      readFileSync(configPath, "utf8"),
      originalConfig.replace('"domain": "unset"', '"domain": "my-product"')
    );
    assert.ok(existsSync(join(repo, ".product-hero", "CONTEXT.md")));
  });

  it("hints on Matt setup when issue-tracker.md exists", () => {
    const repo = mkdtempSync(join(tempDir, "matt-"));
    createGitRepo(repo);

    mkdirSync(join(repo, "docs", "agents"), { recursive: true });
    writeFileSync(
      join(repo, "docs", "agents", "issue-tracker.md"),
      "# Issue tracker\n"
    );

    const output = runInit(repo);

    assert.match(output, /ph-bootstrap/i);
    assert.match(output, /import/i);
  });

  it("fails outside a git repository", () => {
    const repo = mkdtempSync(join(tempDir, "no-git-"));

    assert.throws(
      () => runInit(repo),
      (err) => err.stderr.includes("Not inside a git repository")
    );
  });
});

describe("ensureGitExclude", () => {
  it("appends entry idempotently", () => {
    const repo = mkdtempSync(join(tmpdir(), "exclude-unit-"));
    createGitRepo(repo);

    const first = ensureGitExclude(repo);
    assert.equal(first.added, true);

    const second = ensureGitExclude(repo);
    assert.equal(second.added, false);

    const content = readFileSync(join(repo, ".git", "info", "exclude"), "utf8");
    assert.ok(hasExcludeEntry(content));

    rmSync(repo, { recursive: true, force: true });
  });

  it("handles missing trailing newline", () => {
    const repo = mkdtempSync(join(tmpdir(), "exclude-nl-"));
    createGitRepo(repo);

    const excludePath = join(repo, ".git", "info", "exclude");
    writeFileSync(excludePath, "# no trailing newline");

    ensureGitExclude(repo);

    const content = readFileSync(excludePath, "utf8");
    assert.ok(content.endsWith(".product-hero\n"));
    assert.match(content, /# no trailing newline\n\.product-hero\n/);

    rmSync(repo, { recursive: true, force: true });
  });
});

describe("removeGitExclude", () => {
  it("removes exclude entries idempotently", () => {
    const repo = mkdtempSync(join(tmpdir(), "remove-exclude-"));
    createGitRepo(repo);

    ensureGitExclude(repo);
    const first = removeGitExclude(repo);
    assert.equal(first.removed, true);

    const exclude = readFileSync(join(repo, ".git", "info", "exclude"), "utf8");
    assert.equal(hasExcludeEntry(exclude), false);

    const second = removeGitExclude(repo);
    assert.equal(second.removed, false);

    rmSync(repo, { recursive: true, force: true });
  });
});
