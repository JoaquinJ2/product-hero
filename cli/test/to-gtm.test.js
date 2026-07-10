const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  mkdirSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const { buildSpecDocument, parseSpecFrontmatter } = require("../lib/to-spec");
const { REVIEW_STATUS_MATCHED, summarizeSpecReview } = require("../lib/review-spec");
const { shipSpec } = require("../lib/ship-spec");
const {
  NEXT_SKILL_AFTER_GTM,
  getGtmVocabulary,
  extractGtmSourceMaterial,
  assertLiveSpecReady,
  findPdrForDeliveryUnit,
  loadGtmContext,
  buildGtmBrief,
  buildChangelogEntry,
  buildSalesBrief,
  buildMarketingCopy,
  buildGtmMaterialsDocument,
  buildExternalPublishHitlPlan,
  parseGtmMaterialsDocument,
} = require("../lib/to-gtm");

function saasConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

const LIVE_SPEC = buildSpecDocument({
  config: saasConfig(),
  deliveryUnit: "login-sso",
  parentUnit: "acme-corp",
  title: "Enterprise SSO",
  problemStatement: "Enterprise buyers cannot use their IdP.",
  solution: "Add SAML SSO for enterprise admins.",
  userStories: ["As an enterprise admin, I want IdP login so my team can access securely."],
  acceptanceCriteria: [
    "Given an enterprise admin, when they configure SAML, then users can sign in via IdP.",
    "Given a signed-in user, when their session expires, then they are redirected to login.",
  ],
}).replace("status: draft", "status: live");

const SAMPLE_PDR = `# PDR-003: login-sso

## Closure rationale
Enterprise SSO unblocks Q3 expansion deals.
`;

describe("getGtmVocabulary", () => {
  it("uses config interpolation for delivery unit and user target", () => {
    const vocabulary = getGtmVocabulary(saasConfig());

    assert.equal(vocabulary.deliveryUnit, "feature");
    assert.equal(vocabulary.parentUnit, "initiative");
    assert.equal(vocabulary.userTarget, "customer");
  });
});

describe("extractGtmSourceMaterial and assertLiveSpecReady", () => {
  it("extracts problem, solution, stories, and acceptance criteria", () => {
    const source = extractGtmSourceMaterial({
      specContent: LIVE_SPEC,
      liveSpecPath: "specs/live/acme-corp/login-sso.md",
      pdrContent: SAMPLE_PDR,
      pdrPath: "decisions/PDR-003.md",
      shipDate: "2026-07-09",
    });

    assert.equal(source.title, "Enterprise SSO");
    assert.equal(source.deliverySlug, "login-sso");
    assert.equal(source.acceptanceCriteria.length, 2);
    assert.match(source.closureRationale, /Q3 expansion/);
  });

  it("requires live spec status before GTM generation", () => {
    const draftSpec = LIVE_SPEC.replace("status: live", "status: draft");

    assert.throws(() => assertLiveSpecReady(draftSpec), /live spec/i);
  });
});

describe("findPdrForDeliveryUnit", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-to-gtm-pdr-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("finds PDR by explicit path or delivery unit slug", () => {
    const productHeroDir = join(tempDir, "pdr");
    const decisionsDir = join(productHeroDir, "decisions");
    mkdirSync(decisionsDir, { recursive: true });
    writeFileSync(join(decisionsDir, "PDR-003.md"), SAMPLE_PDR, "utf8");

    const config = saasConfig();
    const byPath = findPdrForDeliveryUnit(
      productHeroDir,
      config,
      "login-sso",
      "decisions/PDR-003.md"
    );
    const bySlug = findPdrForDeliveryUnit(productHeroDir, config, "login-sso");

    assert.equal(byPath?.relativePath, "decisions/PDR-003.md");
    assert.equal(bySlug?.relativePath, "decisions/PDR-003.md");
  });
});

describe("loadGtmContext", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-to-gtm-load-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("loads live spec and PDR context read-only after ship", () => {
    const productHeroDir = join(tempDir, "shipped");
    const config = saasConfig();
    const passingReview = summarizeSpecReview([{ status: REVIEW_STATUS_MATCHED }]);

    const { writeDraftSpec } = require("../lib/to-spec");
    writeDraftSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Enterprise SSO",
      problemStatement: "Enterprise buyers cannot use their IdP.",
      solution: "Add SAML SSO for enterprise admins.",
      userStories: ["As an enterprise admin, I want IdP login so my team can access securely."],
      acceptanceCriteria: [
        "Given an enterprise admin, when they configure SAML, then users can sign in via IdP.",
      ],
    });

    const shipResult = shipSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      closureRationale: "Enterprise SSO unblocks Q3 expansion deals.",
      reviewSummary: passingReview,
      shipDate: "2026-07-09",
    });

    const loaded = loadGtmContext(productHeroDir, config, "login-sso", {
      pdrRelativePath: shipResult.pdrRelativePath,
      shipDate: "2026-07-09",
    });

    assert.equal(loaded.readOnly, true);
    assert.match(loaded.liveSpecPath, /specs\/live/);
    assert.equal(loaded.pdrPath, shipResult.pdrRelativePath);
    assert.equal(parseSpecFrontmatter(loaded.liveSpecContent).status, "live");
  });
});

describe("GTM material builders", () => {
  const source = extractGtmSourceMaterial({
    specContent: LIVE_SPEC,
    liveSpecPath: "specs/live/acme-corp/login-sso.md",
    pdrContent: SAMPLE_PDR,
    pdrPath: "decisions/PDR-003.md",
    shipDate: "2026-07-09",
  });

  it("builds changelog, sales brief, and marketing copy with config vocabulary", () => {
    const config = saasConfig();
    const changelog = buildChangelogEntry({ config, source });
    const salesBrief = buildSalesBrief({ config, source });
    const marketingCopy = buildMarketingCopy({ config, source });

    assert.match(changelog, /What's new/);
    assert.match(changelog, /configure SAML/);
    assert.match(salesBrief, /feature/i);
    assert.match(salesBrief, /initiative/i);
    assert.match(salesBrief, /customer/);
    assert.match(marketingCopy, /Headline/);
    assert.match(marketingCopy, /feature/i);
    assert.doesNotMatch(marketingCopy, /\bFeature\b/);
  });

  it("buildGtmBrief frames standalone or post-ship-spec usage", () => {
    const brief = buildGtmBrief(saasConfig(), {
      liveSpecPath: "specs/live/acme-corp/login-sso.md",
      deliveryUnit: "login-sso",
    });

    assert.match(brief, /GTM materials/i);
    assert.match(brief, /changelog/i);
    assert.match(brief, /HITL/i);
    assert.doesNotMatch(brief, /\bPRD\b/);
  });
});

describe("buildGtmMaterialsDocument and parseGtmMaterialsDocument", () => {
  it("produces copy-paste GTM document with all three sections", () => {
    const source = extractGtmSourceMaterial({
      specContent: LIVE_SPEC,
      liveSpecPath: "specs/live/acme-corp/login-sso.md",
      pdrContent: SAMPLE_PDR,
      pdrPath: "decisions/PDR-003.md",
      shipDate: "2026-07-09",
    });

    const document = buildGtmMaterialsDocument({ config: saasConfig(), source });

    assert.match(document, /# Go-to-market materials: login-sso/);
    assert.match(document, /## Public changelog/);
    assert.match(document, /## Sales brief/);
    assert.match(document, /## Marketing copy/);
    assert.match(document, /## Recommended next step\n\/ph-handoff/);

    const parsed = parseGtmMaterialsDocument(document);
    assert.equal(parsed.deliveryUnit, "login-sso");
    assert.equal(parsed.hasChangelog, true);
    assert.equal(parsed.hasSalesBrief, true);
    assert.equal(parsed.hasMarketingCopy, true);
    assert.equal(parsed.nextSkill, NEXT_SKILL_AFTER_GTM);
  });
});

describe("buildExternalPublishHitlPlan", () => {
  it("requires HITL before publishing to customer-facing channels", () => {
    const plan = buildExternalPublishHitlPlan(saasConfig());

    assert.equal(plan.requiresHitl, true);
    assert.equal(plan.readOnly, true);
    assert.match(plan.summary, /HITL/i);
    assert.match(plan.consentTable, /Publish changelog/);
    assert.match(plan.consentTable, /Awaiting explicit consent/i);
  });
});
