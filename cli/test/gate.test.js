const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { execSync, spawnSync } = require("node:child_process");
const { mkdtempSync, rmSync, writeFileSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { runPreconditionGate } = require("../lib/gate");
const { writeBootstrapArtifacts } = require("../lib/bootstrap");
const { writeContextPillar, CONTEXT_PILLARS } = require("../lib/setup-product");

const CLI = join(__dirname, "../bin/product-hero.js");

function createGitRepo(dir) {
  execSync("git init", { cwd: dir, stdio: "pipe" });
  execSync('git config user.email "test@example.com"', { cwd: dir, stdio: "pipe" });
  execSync('git config user.name "Test User"', { cwd: dir, stdio: "pipe" });
}

function runInit(repo) {
  const result = spawnSync("node", [CLI, "init"], { cwd: repo, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

function completeContext(productHeroDir) {
  const prose = `# Pillar

English product memory for onboarding tests.
`;

  for (const pillar of CONTEXT_PILLARS) {
    writeContextPillar({
      productHeroDir,
      file: pillar.file,
      content: prose.replace("Pillar", pillar.pillar),
    });
  }
}

describe("runPreconditionGate", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-gate-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("redirects to bootstrap when config is missing", () => {
    const repo = mkdtempSync(join(tempDir, "no-config-"));
    const gate = runPreconditionGate(repo);

    assert.equal(gate.pass, false);
    assert.equal(gate.redirect, "/ph-bootstrap");
    assert.match(gate.message, /not initialized/i);

    rmSync(repo, { recursive: true, force: true });
  });

  it("redirects to bootstrap after init placeholder config", () => {
    const repo = mkdtempSync(join(tempDir, "init-only-"));
    createGitRepo(repo);
    runInit(repo);

    const gate = runPreconditionGate(repo);
    assert.equal(gate.pass, false);
    assert.equal(gate.redirect, "/ph-bootstrap");

    rmSync(repo, { recursive: true, force: true });
  });

  it("redirects to setup-product after bootstrap", () => {
    const repo = mkdtempSync(join(tempDir, "bootstrapped-"));
    createGitRepo(repo);
    runInit(repo);

    writeBootstrapArtifacts({
      productHeroDir: join(repo, ".product-hero"),
      answers: {
        businessType: "saas",
        deliveryUnit: "feature",
        parentUnit: "initiative",
        domain: "hero.app",
      },
    });

    const gate = runPreconditionGate(repo);
    assert.equal(gate.pass, false);
    assert.equal(gate.redirect, "/ph-setup-product");
    assert.ok(gate.incompleteContext.length > 0);

    rmSync(repo, { recursive: true, force: true });
  });

  it("passes after bootstrap and setup-product", () => {
    const repo = mkdtempSync(join(tempDir, "ready-"));
    createGitRepo(repo);
    runInit(repo);

    const productHeroDir = join(repo, ".product-hero");
    writeBootstrapArtifacts({
      productHeroDir,
      answers: {
        businessType: "saas",
        deliveryUnit: "feature",
        parentUnit: "initiative",
        domain: "hero.app",
      },
    });
    completeContext(productHeroDir);

    const gate = runPreconditionGate(repo);
    assert.equal(gate.pass, true);
    assert.equal(gate.redirect, null);

    rmSync(repo, { recursive: true, force: true });
  });

  it("records high-token telemetry when chatMessageCount exceeds threshold", () => {
    const repo = mkdtempSync(join(tempDir, "gate-token-warning-"));
    createGitRepo(repo);
    runInit(repo);

    const productHeroDir = join(repo, ".product-hero");
    writeBootstrapArtifacts({
      productHeroDir,
      answers: {
        businessType: "saas",
        deliveryUnit: "feature",
        parentUnit: "initiative",
        domain: "hero.app",
      },
    });
    completeContext(productHeroDir);

    const gate = runPreconditionGate(repo, { chatMessageCount: 42 });

    assert.equal(gate.pass, true);
    assert.match(gate.highTokenWarning || "", /Consider \/ph-handoff/);
    assert.equal(gate.telemetryRecorded, true);

    const metrics = JSON.parse(
      readFileSync(join(productHeroDir, "telemetry", "usage-metrics.json"), "utf8")
    );
    assert.equal(metrics.entries[0].skill, "precondition-gate");

    rmSync(repo, { recursive: true, force: true });
  });
});

describe("product-hero gate", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-gate-cli-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("exits 0 when onboarding is complete", () => {
    const repo = mkdtempSync(join(tempDir, "gate-pass-"));
    createGitRepo(repo);
    runInit(repo);

    const productHeroDir = join(repo, ".product-hero");
    writeBootstrapArtifacts({
      productHeroDir,
      answers: {
        businessType: "agency",
        deliveryUnit: "page",
        parentUnit: "client",
        domain: "agency.example",
      },
    });
    completeContext(productHeroDir);

    const result = spawnSync("node", [CLI, "gate"], { cwd: repo, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /preconditions met/i);

    rmSync(repo, { recursive: true, force: true });
  });

  it("exits 1 with redirect when context is incomplete", () => {
    const repo = mkdtempSync(join(tempDir, "gate-fail-"));
    createGitRepo(repo);
    runInit(repo);

    const result = spawnSync("node", [CLI, "gate"], { cwd: repo, encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /ph-bootstrap/i);

    rmSync(repo, { recursive: true, force: true });
  });
});
