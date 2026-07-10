const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  writeFileSync,
  mkdtempSync,
  rmSync,
  mkdirSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig, writeBootstrapArtifacts } = require("../lib/bootstrap");
const { writeContextPillar, CONTEXT_PILLARS } = require("../lib/setup-product");
const {
  V1_MAIN_PIPELINE,
  GLOBAL_REGISTRY_FILENAME,
  GLOBAL_REGISTRY_PATH,
  routeUserIntent,
  buildRoutingRecommendation,
  buildV1PipelineSummary,
  loadGlobalSkillRegistry,
  findGlobalSkillsNotInProject,
  resolveAskHeroRouting,
} = require("../lib/ask-hero");

function sampleConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

function completeContext(productHeroDir) {
  const contextDir = join(productHeroDir, "context");
  mkdirSync(contextDir, { recursive: true });
  const prose = "English product memory for ask-hero routing tests.\n";
  for (const pillar of CONTEXT_PILLARS) {
    writeContextPillar({
      productHeroDir,
      file: pillar.file,
      content: prose,
    });
  }
}

describe("V1_MAIN_PIPELINE", () => {
  it("documents the PRD §6.2 main flow in order", () => {
    assert.deepEqual(V1_MAIN_PIPELINE, [
      "/ph-grill-docs",
      "/ph-decision-map",
      "/ph-grill-strategy",
      "/ph-to-spec",
      "/ph-to-tickets",
      "/ph-handoff",
    ]);
  });
});

describe("buildV1PipelineSummary", () => {
  it("uses config vocabulary in the pipeline description", () => {
    const summary = buildV1PipelineSummary(sampleConfig());

    assert.match(summary, /feature/i);
    assert.match(summary, /\/ph-grill-docs/);
    assert.match(summary, /\/ph-to-spec/);
    assert.match(summary, /\/ph-handoff/);
  });
});

describe("routeUserIntent", () => {
  it("routes vague ideas to grill-with-docs", () => {
    const route = routeUserIntent({ intent: "I have a vague product idea to explore" });
    assert.equal(route.recommendedSkill, "/ph-grill-docs");
    assert.equal(route.requiresConfirmation, true);
  });

  it("routes open strategic questions to decision-map", () => {
    const route = routeUserIntent({ intent: "We still have multiple open questions before spec work" });
    assert.equal(route.recommendedSkill, "/ph-decision-map");
  });

  it("routes stakeholder validation to grill-strategy", () => {
    const route = routeUserIntent({ intent: "Stress test this with CEO and engineering stakeholders" });
    assert.equal(route.recommendedSkill, "/ph-grill-strategy");
  });

  it("routes spec and ticket intents to the correct v1 skills", () => {
    assert.equal(
      routeUserIntent({ intent: "Write the spec for this feature" }).recommendedSkill,
      "/ph-to-spec"
    );
    assert.equal(
      routeUserIntent({ intent: "Break this into vertical slices and tickets" }).recommendedSkill,
      "/ph-to-tickets"
    );
    assert.equal(
      routeUserIntent({ intent: "End this session and hand off" }).recommendedSkill,
      "/ph-handoff"
    );
  });
});

describe("resolveAskHeroRouting", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-ask-hero-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("redirects to bootstrap when project state is missing", () => {
    const routing = resolveAskHeroRouting(tempDir, {
      intent: "Help me write a spec",
    });

    assert.equal(routing.redirect, "/ph-bootstrap");
    assert.match(routing.reason, /init/i);
    assert.equal(routing.requiresConfirmation, true);
  });

  it("redirects to setup-product when context is incomplete", () => {
    const productHeroDir = join(tempDir, ".product-hero");
    mkdirSync(productHeroDir, { recursive: true });
    writeBootstrapArtifacts({
      productHeroDir,
      answers: {
        businessType: "saas",
        deliveryUnit: "feature",
        parentUnit: "initiative",
        domain: "hero.app",
      },
    });

    const routing = resolveAskHeroRouting(tempDir, {
      intent: "Help me write a spec",
    });

    assert.equal(routing.redirect, "/ph-setup-product");
    assert.match(routing.reason, /context/i);
  });

  it("returns an intent route when preconditions pass", () => {
    const productHeroDir = join(tempDir, ".product-hero");
    mkdirSync(productHeroDir, { recursive: true });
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

    const routing = resolveAskHeroRouting(tempDir, {
      intent: "I need to document this feature in a spec",
    });

    assert.equal(routing.redirect, null);
    assert.equal(routing.recommendedSkill, "/ph-to-spec");
    assert.match(routing.reason, /feature/i);
    assert.equal(routing.requiresConfirmation, true);
  });
});

describe("global registry helpers", () => {
  it("exports the global registry path under ~/.product-hero/", () => {
    assert.match(GLOBAL_REGISTRY_PATH, /global-registry\.json$/);
    assert.match(GLOBAL_REGISTRY_PATH, /\.product-hero/);
    assert.equal(GLOBAL_REGISTRY_FILENAME, "global-registry.json");
  });

  it("finds globally installed skills missing from the active project", () => {
    const missing = findGlobalSkillsNotInProject(
      {
        skills: [
          { name: "ph-prioritize", package: "product-hero" },
          { name: "ph-to-spec", package: "product-hero" },
        ],
      },
      ["ph-to-spec", "ph-handoff"]
    );

    assert.deepEqual(missing, [{ name: "ph-prioritize", package: "product-hero" }]);
  });

  it("buildRoutingRecommendation mentions global registry skills when relevant", () => {
    const recommendation = buildRoutingRecommendation({
      config: sampleConfig(),
      intent: "What should I do next in the pipeline?",
      projectSkills: ["ph-to-spec", "ph-handoff"],
      globalRegistry: {
        skills: [{ name: "ph-prioritize", package: "product-hero", phase: "v1.1" }],
      },
    });

    assert.equal(recommendation.recommendedSkill, "/ph");
    assert.match(recommendation.globalRegistryNote, /ph-prioritize/i);
    assert.match(recommendation.globalRegistryNote, /global-registry\.json/);
    assert.match(recommendation.pipelineSummary, /\/ph-grill-docs/);
    assert.equal(recommendation.requiresConfirmation, true);
  });
});
