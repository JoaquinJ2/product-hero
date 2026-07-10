const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { execSync, spawnSync } = require("node:child_process");
const {
  mkdtempSync,
  rmSync,
  existsSync,
  readFileSync,
  writeFileSync,
  lstatSync,
  realpathSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { getExternalWorkspaceDir } = require("../lib/workspace");
const { hasExcludeEntry } = require("../lib/git-exclude");
const { RECOMMENDED_GITIGNORE } = require("../lib/track");
const { validateUsageMetrics } = require("../lib/telemetry");

const CLI = join(__dirname, "../bin/product-hero.js");

function runCli(args, cwd) {
  const result = spawnSync("node", [CLI, ...args], {
    cwd,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    const err = new Error(result.stderr || result.stdout || "CLI failed");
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

function gitStatusPorcelain(cwd) {
  return execSync("git status --porcelain", { cwd, encoding: "utf8" }).trim();
}

describe("product-hero init --external", () => {
  /** @type {string} */
  let tempDir;
  /** @type {string[]} */
  let workspacesToClean;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-external-"));
    workspacesToClean = [];
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
    for (const ws of workspacesToClean) {
      rmSync(ws, { recursive: true, force: true });
    }
  });

  it("creates external workspace and symlink", () => {
    const repo = mkdtempSync(join(tempDir, "external-"));
    createGitRepo(repo);

    const output = runCli(["init", "--external"], repo);
    assert.match(output, /external mode/i);

    const repoRoot = execSync("git rev-parse --show-toplevel", {
      cwd: repo,
      encoding: "utf8",
    }).trim();
    const workspaceDir = getExternalWorkspaceDir(repoRoot);
    workspacesToClean.push(workspaceDir);

    assert.ok(existsSync(workspaceDir));
    assert.ok(existsSync(join(workspaceDir, "product-hero.config.json")));
    assert.ok(existsSync(join(workspaceDir, "CONTEXT.md")));

    const symlinkPath = join(repo, ".product-hero");
    assert.ok(existsSync(symlinkPath));
    const stat = lstatSync(symlinkPath);
    assert.ok(stat.isSymbolicLink());
    assert.equal(realpathSync(symlinkPath), workspaceDir);
  });

  it("excludes .product-hero from git", () => {
    const repo = mkdtempSync(join(tempDir, "external-exclude-"));
    createGitRepo(repo);

    runCli(["init", "--external"], repo);

    const exclude = readFileSync(join(repo, ".git", "info", "exclude"), "utf8");
    assert.ok(hasExcludeEntry(exclude));
  });

  it("leaves git status clean", () => {
    const repo = mkdtempSync(join(tempDir, "external-clean-"));
    createGitRepo(repo);

    runCli(["init", "--external"], repo);

    const status = gitStatusPorcelain(repo);
    assert.equal(status, "");
  });

  it("installs cursor rule in repo", () => {
    const repo = mkdtempSync(join(tempDir, "external-rule-"));
    createGitRepo(repo);

    runCli(["init", "--external"], repo);

    const rulePath = join(repo, ".cursor", "rules", "product-hero.mdc");
    assert.ok(existsSync(rulePath));
    assert.match(readFileSync(rulePath, "utf8"), /HITL/);
  });
});

describe("product-hero track", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-track-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("removes exclude and shows .product-hero in git status", () => {
    const repo = mkdtempSync(join(tempDir, "track-"));
    createGitRepo(repo);

    runCli(["init"], repo);

    const excludeBefore = readFileSync(
      join(repo, ".git", "info", "exclude"),
      "utf8"
    );
    assert.ok(hasExcludeEntry(excludeBefore));

    const output = runCli(["track"], repo);
    assert.match(output, /tracked storage mode/i);

    const excludeAfter = readFileSync(
      join(repo, ".git", "info", "exclude"),
      "utf8"
    );
    assert.equal(hasExcludeEntry(excludeAfter), false);

    const status = gitStatusPorcelain(repo);
    assert.match(status, /\.product-hero/);
  });

  it("prints recommended gitignore entries without modifying .gitignore", () => {
    const repo = mkdtempSync(join(tempDir, "track-gitignore-"));
    createGitRepo(repo);

    const gitignorePath = join(repo, ".gitignore");
    const original = "# keep me\nnode_modules/\n";
    writeFileSync(gitignorePath, original);

    runCli(["init"], repo);
    const output = runCli(["track"], repo);

    for (const entry of RECOMMENDED_GITIGNORE) {
      assert.match(output, new RegExp(entry.replace(/\./g, "\\.")));
    }

    assert.equal(readFileSync(gitignorePath, "utf8"), original);
  });

  it("backfills telemetry files when upgrading to tracked mode", () => {
    const repo = mkdtempSync(join(tempDir, "track-telemetry-"));
    createGitRepo(repo);

    runCli(["init"], repo);

    const metricsPath = join(repo, ".product-hero", "telemetry", "usage-metrics.json");
    const backlogPath = join(repo, ".product-hero", "telemetry", "evolution-backlog.md");
    rmSync(metricsPath);
    rmSync(backlogPath);

    runCli(["track"], repo);

    assert.ok(existsSync(metricsPath));
    assert.ok(existsSync(backlogPath));
    const validation = validateUsageMetrics(
      JSON.parse(readFileSync(metricsPath, "utf8"))
    );
    assert.equal(validation.valid, true);
    assert.match(readFileSync(backlogPath, "utf8"), /Evolution backlog/);

    rmSync(repo, { recursive: true, force: true });
  });

  it("fails when .product-hero is not initialized", () => {
    const repo = mkdtempSync(join(tempDir, "track-no-init-"));
    createGitRepo(repo);

    const result = spawnSync("node", [CLI, "track"], {
      cwd: repo,
      encoding: "utf8",
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /not found/i);
  });
});

describe("product-hero --help", () => {
  it("documents all three storage modes", () => {
    const result = spawnSync("node", [CLI, "--help"], { encoding: "utf8" });
    assert.equal(result.status, 0);

    const output = `${result.stdout}${result.stderr}`;
    assert.match(output, /local/i);
    assert.match(output, /tracked/i);
    assert.match(output, /external/i);
    assert.match(output, /--external/);
  });
});
