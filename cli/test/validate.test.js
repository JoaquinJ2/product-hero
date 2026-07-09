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
const { validateConfig, validateConfigFile } = require("../lib/validate-config");

const CLI = join(__dirname, "../bin/product-hero.js");

const VALID_CONFIG = {
  business_type: "saas",
  domain: "example.com",
  core_entities: {
    parent_unit: "initiative",
    delivery_unit: "feature",
    strategic_decision: "product decision record",
  },
  folder_mapping: {
    context: "context",
    delivery_specs_draft: "specs/draft",
    delivery_specs_live: "specs/live",
    decisions: "decisions",
    maps: "maps",
  },
  vocabulary: {
    spec_document_name: "spec",
    user_target: "customer",
  },
  issue_tracker: {
    provider: "none",
    sync_mode: "md-only",
    priority_authority: "md",
    status_authority: "tracker",
    workspace_id: "local",
  },
  client_tiers: {
    tier_1_vip: [],
    alert_threshold_mrr: 0,
  },
};

function runCli(args, cwd) {
  const result = spawnSync("node", [CLI, ...args], {
    cwd,
    encoding: "utf8",
  });
  return result;
}

function createGitRepo(dir) {
  execSync("git init", { cwd: dir, stdio: "pipe" });
  execSync('git config user.email "test@example.com"', { cwd: dir, stdio: "pipe" });
  execSync('git config user.name "Test User"', { cwd: dir, stdio: "pipe" });
}

describe("validateConfig", () => {
  it("passes a valid config object", () => {
    const result = validateConfig(VALID_CONFIG);
    assert.equal(result.valid, true);
    assert.deepEqual(result.errors, []);
  });

  it("fails when core_entities is missing", () => {
    const { core_entities: _removed, ...invalid } = VALID_CONFIG;
    const result = validateConfig(invalid);

    assert.equal(result.valid, false);
    assert.ok(
      result.errors.some((e) => e.includes("core_entities")),
      `expected core_entities error, got: ${result.errors.join("; ")}`
    );
  });

  it("fails on invalid business_type enum", () => {
    const result = validateConfig({
      ...VALID_CONFIG,
      business_type: "TODO",
    });

    assert.equal(result.valid, false);
    assert.ok(
      result.errors.some(
        (e) => e.includes("business_type") && e.includes("must be one of")
      ),
      `expected enum error, got: ${result.errors.join("; ")}`
    );
  });
});

describe("validateConfigFile", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-validate-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("reports missing file", () => {
    const result = validateConfigFile(join(tempDir, "missing.json"));
    assert.equal(result.valid, false);
    assert.match(result.errors[0], /not found/i);
  });

  it("reports invalid JSON", () => {
    const badPath = join(tempDir, "bad.json");
    writeFileSync(badPath, "{ not json");
    const result = validateConfigFile(badPath);
    assert.equal(result.valid, false);
    assert.match(result.errors[0], /invalid json/i);
  });
});

describe("product-hero validate", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-validate-cli-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("passes after init with default config", () => {
    const repo = mkdtempSync(join(tempDir, "init-validate-"));
    createGitRepo(repo);

    const initResult = runCli(["init"], repo);
    assert.equal(initResult.status, 0, initResult.stderr);

    const validateResult = runCli(["validate"], repo);
    assert.equal(validateResult.status, 0, validateResult.stderr);
    assert.match(validateResult.stdout, /config is valid/i);
  });

  it("fails with field-level errors for invalid config", () => {
    const repo = mkdtempSync(join(tempDir, "invalid-"));
    createGitRepo(repo);

    mkdirSync(join(repo, ".product-hero"), { recursive: true });
    writeFileSync(
      join(repo, ".product-hero", "product-hero.config.json"),
      JSON.stringify({ business_type: "TODO", domain: "x" }, null, 2)
    );

    const result = runCli(["validate"], repo);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /business_type/);
  });

  it("accepts a custom path argument", () => {
    const configPath = join(tempDir, "custom-config.json");
    writeFileSync(configPath, JSON.stringify(VALID_CONFIG, null, 2));

    const result = runCli(["validate", configPath], tempDir);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /config is valid/i);
  });
});
