const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdtempSync,
  rmSync,
  mkdirSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const { writeDraftSpec, parseSpecFrontmatter, UNASSIGNED_BUCKET } = require("../lib/to-spec");
const {
  REVIEW_STATUS_MATCHED,
  summarizeSpecReview,
} = require("../lib/review-spec");
const {
  NEXT_SKILL_AFTER_SHIP,
  assertParentAssigned,
  assertReviewGatePassed,
  allocateNextPdrNumber,
  buildPdrDocument,
  promoteSpecContentToLive,
  resolveLivePathFromDraft,
  promoteRoadmapNowToShipped,
  buildTrackerShipHitlPlan,
  buildShipSpecBrief,
  shipSpec,
} = require("../lib/ship-spec");

function saasConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

const PASSING_REVIEW = summarizeSpecReview([
  { status: REVIEW_STATUS_MATCHED },
  { status: REVIEW_STATUS_MATCHED },
]);

const SAMPLE_ROADMAP = `# Roadmap

## Now (in draft or development)

- [login-sso] parent: acme-corp | spec: specs/draft/acme-corp/login-sso.md

## Next (queued)

## Later (backlog)

## Shipped (live)

- [onboarding-v2] parent: acme-corp | shipped: 2026-06-15 | PDR: decisions/PDR-001.md
`;

describe("assertParentAssigned", () => {
  it("blocks ship when draft lives under _unassigned", () => {
    assert.throws(
      () => assertParentAssigned("specs/draft/_unassigned/login-sso.md", "---\n---\n"),
      /parent.*unassigned/i
    );
  });

  it("blocks ship when frontmatter parent_unit is _unassigned", () => {
    assert.throws(
      () =>
        assertParentAssigned("specs/draft/acme-corp/login-sso.md", `---
parent_unit: ${UNASSIGNED_BUCKET}
delivery_unit: login-sso
---`),
      /parent.*unassigned/i
    );
  });

  it("allows ship when parent is assigned", () => {
    assert.doesNotThrow(() =>
      assertParentAssigned(
        "specs/draft/acme-corp/login-sso.md",
        `---
parent_unit: acme-corp
delivery_unit: login-sso
---`
      )
    );
  });
});

describe("assertReviewGatePassed", () => {
  it("requires a passing review summary before ship", () => {
    assert.throws(
      () =>
        assertReviewGatePassed({
          reviewSummary: summarizeSpecReview([{ status: "gap" }]),
        }),
      /ph-review-spec/i
    );
  });

  it("accepts a passing review summary", () => {
    assert.doesNotThrow(() =>
      assertReviewGatePassed({ reviewSummary: PASSING_REVIEW })
    );
  });
});

describe("allocateNextPdrNumber and buildPdrDocument", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-ship-spec-pdr-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("allocates sequential PDR numbers", () => {
    const productHeroDir = join(tempDir, "pdr-seq");
    const decisionsDir = join(productHeroDir, "decisions");
    mkdirSync(decisionsDir, { recursive: true });
    writeFileSync(join(decisionsDir, "PDR-001.md"), "# PDR-001\n", "utf8");
    writeFileSync(join(decisionsDir, "PDR-002.md"), "# PDR-002\n", "utf8");

    assert.equal(allocateNextPdrNumber(productHeroDir, saasConfig()), "003");
  });

  it("creates an immutable PDR with closure rationale in English", () => {
    const pdr = buildPdrDocument({
      config: saasConfig(),
      pdrNumber: "003",
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      closureRationale: "Enterprise SSO unblocks Q3 expansion deals.",
      liveSpecPath: "specs/live/acme-corp/login-sso.md",
      draftSpecPath: "specs/draft/acme-corp/login-sso.md",
      shipDate: "2026-07-09",
    });

    assert.match(pdr, /# PDR-003: login-sso/);
    assert.match(pdr, /Closure rationale/);
    assert.match(pdr, /Enterprise SSO unblocks/);
    assert.match(pdr, /feature/i);
    assert.match(pdr, /Immutable/i);
  });
});

describe("promoteSpecContentToLive and resolveLivePathFromDraft", () => {
  it("updates frontmatter status to live", () => {
    const draft = `---
delivery_unit: login-sso
parent_unit: acme-corp
status: draft
created: 2026-07-01
updated: 2026-07-01
---

# spec: Enterprise SSO
`;

    const live = promoteSpecContentToLive(draft);
    const parsed = parseSpecFrontmatter(live);

    assert.equal(parsed.status, "live");
    assert.match(live, /# spec: Enterprise SSO/);
  });

  it("maps draft path to live path via folder_mapping", () => {
    const livePath = resolveLivePathFromDraft(
      "specs/draft/acme-corp/login-sso.md",
      saasConfig()
    );

    assert.equal(livePath, "specs/live/acme-corp/login-sso.md");
  });
});

describe("promoteRoadmapNowToShipped", () => {
  it("moves roadmap entry from Now to Shipped with PDR and ship date", () => {
    const updated = promoteRoadmapNowToShipped(SAMPLE_ROADMAP, {
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      shipDate: "2026-07-09",
      pdrPath: "decisions/PDR-003.md",
      liveSpecPath: "specs/live/acme-corp/login-sso.md",
    });

    assert.doesNotMatch(
      updated.split("## Shipped (live)")[0],
      /\[login-sso\]/
    );
    assert.match(updated, /## Shipped \(live\)[\s\S]*login-sso/);
    assert.match(updated, /shipped: 2026-07-09/);
    assert.match(updated, /PDR: decisions\/PDR-003\.md/);
    assert.match(updated, /spec: specs\/live\/acme-corp\/login-sso\.md/);
  });
});

describe("buildTrackerShipHitlPlan", () => {
  it("requires HITL before tracker status changes", () => {
    const config = saasConfig();
    config.issue_tracker.provider = "github";

    const plan = buildTrackerShipHitlPlan(config, ["github:101", "github:102"]);

    assert.equal(plan.requiresHitl, true);
    assert.match(plan.summary, /HITL/i);
    assert.match(plan.consentTable, /Close issue|github:101/);
  });

  it("skips tracker mutations in md-only mode", () => {
    const plan = buildTrackerShipHitlPlan(saasConfig(), []);

    assert.equal(plan.requiresHitl, false);
    assert.match(plan.summary, /md-only/i);
  });
});

describe("buildShipSpecBrief", () => {
  it("documents promotion flow and review prerequisite", () => {
    const brief = buildShipSpecBrief(saasConfig(), {
      deliveryUnit: "login-sso",
      draftSpecPath: "specs/draft/acme-corp/login-sso.md",
    });

    assert.match(brief, /ph-review-spec/i);
    assert.match(brief, /draft.*live/i);
    assert.match(brief, /product decision record/i);
    assert.match(brief, /\/ph-to-gtm/);
    assert.doesNotMatch(brief, /\bFeature\b/);
  });
});

describe("shipSpec", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-ship-spec-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("promotes draft to live, creates PDR, and updates roadmap", () => {
    const productHeroDir = join(tempDir, "happy-path");
    const config = saasConfig();

    writeDraftSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Enterprise SSO",
      acceptanceCriteria: ["Users can sign in via SAML."],
    });

    writeFileSync(join(productHeroDir, "roadmap.md"), SAMPLE_ROADMAP, "utf8");

    const result = shipSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      closureRationale: "Enterprise SSO unblocks Q3 expansion deals.",
      reviewSummary: PASSING_REVIEW,
      shipDate: "2026-07-09",
    });

    assert.equal(result.nextSkill, NEXT_SKILL_AFTER_SHIP);
    assert.equal(
      existsSync(join(productHeroDir, result.liveRelativePath)),
      true
    );
    assert.equal(
      existsSync(join(productHeroDir, "specs/draft/acme-corp/login-sso.md")),
      false
    );
    assert.equal(existsSync(join(productHeroDir, result.pdrRelativePath)), true);
    assert.equal(result.roadmapUpdated, true);

    const live = readFileSync(join(productHeroDir, result.liveRelativePath), "utf8");
    assert.equal(parseSpecFrontmatter(live).status, "live");

    const roadmap = readFileSync(join(productHeroDir, "roadmap.md"), "utf8");
    assert.match(roadmap, /shipped: 2026-07-09/);
    assert.match(roadmap, new RegExp(result.pdrRelativePath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  });

  it("blocks ship for unassigned parent", () => {
    const productHeroDir = join(tempDir, "unassigned");
    const config = saasConfig();

    writeDraftSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      parentUnclear: true,
      title: "Enterprise SSO",
    });

    assert.throws(
      () =>
        shipSpec({
          productHeroDir,
          config,
          deliveryUnit: "login-sso",
          closureRationale: "Should not ship.",
          reviewSummary: PASSING_REVIEW,
        }),
      /unassigned/i
    );
  });

  it("blocks ship when review-spec has not passed", () => {
    const productHeroDir = join(tempDir, "review-fail");
    const config = saasConfig();

    writeDraftSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Enterprise SSO",
    });

    assert.throws(
      () =>
        shipSpec({
          productHeroDir,
          config,
          deliveryUnit: "login-sso",
          closureRationale: "Should not ship.",
          reviewSummary: summarizeSpecReview([{ status: "gap" }]),
        }),
      /ph-review-spec/i
    );
  });
});
