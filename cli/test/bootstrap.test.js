const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, mkdtempSync, rmSync, mkdirSync, existsSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const {
  buildBootstrapConfig,
  isBootstrapped,
  updateContextGlossary,
  writeBootstrapArtifacts,
} = require("../lib/bootstrap");
const { validateConfig } = require("../lib/validate-config");

const PACKAGE_ROOT = join(__dirname, "../..");
const CONTEXT_TEMPLATE = readFileSync(
  join(PACKAGE_ROOT, "templates/product-hero/CONTEXT.md"),
  "utf8"
);

describe("buildBootstrapConfig", () => {
  it("builds a valid config without hardcoded PRD or Feature", () => {
    const config = buildBootstrapConfig({
      businessType: "agency",
      deliveryUnit: "page",
      parentUnit: "client",
      domain: "acme.example",
    });

    const result = validateConfig(config);
    assert.equal(result.valid, true, result.errors.join("; "));

    assert.equal(config.core_entities.delivery_unit, "page");
    assert.equal(config.core_entities.parent_unit, "client");
    assert.equal(config.domain, "acme.example");
    assert.equal(config.prioritization_framework, "moscow");
    assert.equal(config.vocabulary.spec_document_name, "deliverable spec");
    assert.equal(config.vocabulary.user_target, "client");

    const serialized = JSON.stringify(config);
    assert.doesNotMatch(serialized, /\bPRD\b/);
    assert.doesNotMatch(serialized, /\bFeature\b/);
  });

  it("imports Matt tracker settings when requested", () => {
    const config = buildBootstrapConfig({
      businessType: "saas",
      deliveryUnit: "feature",
      parentUnit: "initiative",
      domain: "widget.app",
      importMattTracker: {
        provider: "github",
        workspaceId: "acme/widget",
      },
    });

    assert.equal(config.issue_tracker.provider, "github");
    assert.equal(config.issue_tracker.workspace_id, "acme/widget");
    assert.equal(config.issue_tracker.sync_mode, "hybrid");
    assert.equal(config.prioritization_framework, "rice");
  });
});

describe("isBootstrapped", () => {
  it("treats init placeholder config as not bootstrapped", () => {
    assert.equal(isBootstrapped({ domain: "unset" }), false);
  });

  it("treats configured domain as bootstrapped", () => {
    assert.equal(isBootstrapped({ domain: "my-product" }), true);
  });
});

describe("updateContextGlossary", () => {
  it("replaces TODO placeholders with canonical English terms", () => {
    const updated = updateContextGlossary(CONTEXT_TEMPLATE, {
      parentUnit: "client",
      deliveryUnit: "page",
      specDocumentName: "deliverable spec",
      strategicDecision: "delivery decision record",
    });

    assert.doesNotMatch(updated, /\bTODO\b/);
    assert.match(updated, /\*\*Parent Unit\*\*:\s*client/i);
    assert.match(updated, /\*\*Delivery Unit\*\*:\s*page/i);
    assert.match(updated, /deliverable spec/);
  });
});

describe("writeBootstrapArtifacts", () => {
  it("writes config and CONTEXT.md under .product-hero only", () => {

    const repo = mkdtempSync(join(tmpdir(), "product-hero-bootstrap-write-"));
    const productHeroDir = join(repo, ".product-hero");
    mkdirSync(productHeroDir, { recursive: true });
    mkdirSync(join(repo, "docs", "agents"), { recursive: true });

    const trackerPath = join(repo, "docs", "agents", "issue-tracker.md");
    const trackerBefore = "# Issue tracker: GitHub\n";
    writeFileSync(trackerPath, trackerBefore);

    const rootContextPath = join(repo, "CONTEXT.md");
    const rootContextBefore = "# Engineering glossary\n";
    writeFileSync(rootContextPath, rootContextBefore);

    const scratchPath = join(repo, ".scratch", "notes.md");
    mkdirSync(join(repo, ".scratch"), { recursive: true });
    const scratchBefore = "# Local scratch\n";
    writeFileSync(scratchPath, scratchBefore);

    writeFileSync(join(productHeroDir, "CONTEXT.md"), CONTEXT_TEMPLATE);

    writeBootstrapArtifacts({
      productHeroDir,
      answers: {
        businessType: "saas",
        deliveryUnit: "feature",
        parentUnit: "initiative",
        domain: "hero.app",
      },
    });

    const config = JSON.parse(
      readFileSync(join(productHeroDir, "product-hero.config.json"), "utf8")
    );
    assert.equal(config.domain, "hero.app");
    assert.equal(readFileSync(trackerPath, "utf8"), trackerBefore);
    assert.equal(readFileSync(rootContextPath, "utf8"), rootContextBefore);
    assert.equal(readFileSync(scratchPath, "utf8"), scratchBefore);
    assert.ok(existsSync(join(productHeroDir, "product-hero.config.json")));

    rmSync(repo, { recursive: true, force: true });
  });
});
