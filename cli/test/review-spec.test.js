const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  mkdtempSync,
  rmSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const { buildSpecDocument, writeDraftSpec } = require("../lib/to-spec");
const { writeEmbeddedVerticalSlices } = require("../lib/to-tickets");
const {
  REVIEW_STATUS_MATCHED,
  REVIEW_STATUS_GAP,
  REVIEW_STATUS_DEVIATION,
  REVIEW_VERDICT_PASS,
  REVIEW_VERDICT_FAIL,
  NEXT_SKILL_WHEN_CLEAR,
  parseAcceptanceCriteria,
  collectAcceptanceCriteria,
  resolveReviewSpecTarget,
  loadReviewSpecContext,
  buildTrackerAcReadPlan,
  buildReviewSpecBrief,
  buildSpecReviewReport,
  parseSpecReviewReport,
  summarizeSpecReview,
  canProceedToShip,
  assertShipAllowed,
  suggestNextSkillAfterReview,
  buildShipBlockedMessage,
} = require("../lib/review-spec");

function saasConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

const SAMPLE_SPEC = buildSpecDocument({
  config: saasConfig(),
  deliveryUnit: "login-sso",
  parentUnit: "acme-corp",
  title: "Enterprise SSO",
  acceptanceCriteria: [
    "Given an enterprise admin, when they configure SAML, then users can sign in via IdP.",
    "Given a signed-in user, when their session expires, then they are redirected to login.",
  ],
});

const SAMPLE_SLICES = [
  {
    title: "SAML redirect flow",
    scope: "End-to-end IdP redirect and session cookie.",
    blockedBy: null,
    acceptanceCriteria: [
      "Given an unauthenticated user, when they click Sign in with SSO, then they are redirected to the IdP.",
    ],
  },
];

describe("parseAcceptanceCriteria", () => {
  it("extracts unchecked acceptance criteria from the spec body", () => {
    const criteria = parseAcceptanceCriteria(SAMPLE_SPEC);

    assert.equal(criteria.length, 2);
    assert.match(criteria[0], /configure SAML/);
  });
});

describe("collectAcceptanceCriteria", () => {
  it("collects spec ACs and embedded slice ACs in md-only mode", () => {
    const collected = collectAcceptanceCriteria(SAMPLE_SPEC, saasConfig());

    assert.equal(collected.mode, "md-only");
    assert.equal(collected.criteria.length, 2);
    assert.deepEqual(collected.trackerRefs, []);
  });

  it("includes tracker_refs when present in frontmatter", () => {
    const config = saasConfig();
    config.issue_tracker.provider = "github";
    const specWithRefs = buildSpecDocument({
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Enterprise SSO",
      acceptanceCriteria: ["Users can sign in via SAML."],
      trackerRefs: ["github:101", "github:102"],
    });

    const collected = collectAcceptanceCriteria(specWithRefs, config);

    assert.equal(collected.mode, "tracker");
    assert.deepEqual(collected.trackerRefs, ["github:101", "github:102"]);
  });
});

describe("resolveReviewSpecTarget and loadReviewSpecContext", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-review-spec-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("prefers draft spec over live for pre-ship review", () => {
    const productHeroDir = join(tempDir, "draft-pref");
    const config = saasConfig();

    writeDraftSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Enterprise SSO",
      acceptanceCriteria: ["Draft AC"],
    });

    const target = resolveReviewSpecTarget(productHeroDir, config, "login-sso");
    assert.equal(target.specMode, "draft");
    assert.match(target.relativePath, /specs\/draft/);
  });

  it("loads review context read-only with acceptance sources", () => {
    const productHeroDir = join(tempDir, "load-context");
    const config = saasConfig();

    writeDraftSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Enterprise SSO",
      acceptanceCriteria: ["Draft AC"],
    });

    writeEmbeddedVerticalSlices({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      slices: SAMPLE_SLICES,
    });

    const loaded = loadReviewSpecContext(productHeroDir, config, "login-sso");

    assert.equal(loaded.readOnly, true);
    assert.match(loaded.specPath, /login-sso\.md/);
    assert.ok(loaded.acceptance.criteria.length >= 2);
    assert.equal(loaded.trackerReadPlan.readOnly, true);
  });
});

describe("buildTrackerAcReadPlan", () => {
  it("returns read-only GitHub commands for tracker_refs", () => {
    const config = saasConfig();
    config.issue_tracker.provider = "github";

    const plan = buildTrackerAcReadPlan(config, ["github:101", "github:102"]);

    assert.equal(plan.readOnly, true);
    assert.match(plan.commands.join("\n"), /gh issue view 101/);
    assert.match(plan.summary, /read-only/i);
  });

  it("returns empty commands in md-only mode", () => {
    const plan = buildTrackerAcReadPlan(saasConfig(), []);

    assert.equal(plan.commands.length, 0);
    assert.match(plan.summary, /md-only/i);
  });

  it("points jira provider at issue-tracker.md for tracker_refs", () => {
    const config = saasConfig();
    config.issue_tracker = {
      provider: "jira",
      sync_mode: "hybrid",
      priority_authority: "md",
      status_authority: "tracker",
      workspace_id: "ACME",
    };

    const plan = buildTrackerAcReadPlan(config, ["jira:ACME-101"]);

    assert.equal(plan.provider, "jira");
    assert.match(plan.commands[0], /ACME-101/);
    assert.match(plan.commands[0], /issue-tracker\.md/);
    assert.match(plan.summary, /ph-review-spec/i);
  });

  it("points linear provider at issue-tracker.md for tracker_refs", () => {
    const config = saasConfig();
    config.issue_tracker = {
      provider: "linear",
      sync_mode: "hybrid",
      priority_authority: "md",
      status_authority: "tracker",
      workspace_id: "ENG",
    };

    const plan = buildTrackerAcReadPlan(config, ["linear:LIN-101"]);

    assert.equal(plan.provider, "linear");
    assert.match(plan.commands[0], /LIN-101/);
    assert.match(plan.commands[0], /issue-tracker\.md/);
    assert.match(plan.summary, /ph-review-spec/i);
  });
});

describe("buildReviewSpecBrief", () => {
  it("frames spec-axis review with config vocabulary", () => {
    const brief = buildReviewSpecBrief(saasConfig(), {
      specPath: "specs/draft/acme-corp/login-sso.md",
      specMode: "draft",
    });

    assert.match(brief, /feature/i);
    assert.match(brief, /authoritative/i);
    assert.match(brief, /\/ph-ship-spec/);
    assert.doesNotMatch(brief, /\bPRD\b/);
  });
});

describe("buildSpecReviewReport and parseSpecReviewReport", () => {
  const findings = [
    {
      criterion: "Users can sign in via SAML.",
      source: "spec",
      sourceLabel: "Spec acceptance criteria",
      status: REVIEW_STATUS_MATCHED,
      evidence: "AuthControllerTest covers SAML callback.",
    },
    {
      criterion: "Session expiry redirects to login.",
      source: "spec",
      sourceLabel: "Spec acceptance criteria",
      status: REVIEW_STATUS_GAP,
      evidence: "No session middleware test or handler found.",
    },
    {
      criterion: "IdP redirect on SSO click.",
      source: "slice:SAML redirect flow",
      sourceLabel: "Slice: SAML redirect flow",
      status: REVIEW_STATUS_DEVIATION,
      evidence: "Redirect uses OAuth instead of SAML metadata URL.",
    },
  ];

  it("lists matched ACs, gaps, and deviations with pass/fail verdict", () => {
    const report = buildSpecReviewReport({
      config: saasConfig(),
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      specPath: "specs/draft/acme-corp/login-sso.md",
      specMode: "draft",
      findings,
    });

    assert.match(report, /# Spec Review: login-sso/);
    assert.match(report, /\*\*Verdict:\*\* FAIL/);
    assert.match(report, /## Matched acceptance criteria/);
    assert.match(report, /Users can sign in via SAML/);
    assert.match(report, /## Gaps \(not implemented\)/);
    assert.match(report, /Session expiry redirects/);
    assert.match(report, /## Deviations/);
    assert.match(report, /OAuth instead of SAML/);
    assert.match(report, /cannot proceed to `\/ph-ship-spec`/i);
  });

  it("round-trips findings and verdict", () => {
    const report = buildSpecReviewReport({
      config: saasConfig(),
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      specPath: "specs/draft/acme-corp/login-sso.md",
      specMode: "draft",
      findings,
    });

    const parsed = parseSpecReviewReport(report);
    assert.equal(parsed.deliveryUnit, "login-sso");
    assert.equal(parsed.verdict, REVIEW_VERDICT_FAIL);
    assert.equal(parsed.findings.length, 3);
  });

  it("passes when all criteria are matched", () => {
    const report = buildSpecReviewReport({
      config: saasConfig(),
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      specPath: "specs/draft/acme-corp/login-sso.md",
      specMode: "draft",
      findings: [
        {
          criterion: "Users can sign in via SAML.",
          source: "spec",
          sourceLabel: "Spec acceptance criteria",
          status: REVIEW_STATUS_MATCHED,
        },
      ],
    });

    assert.match(report, /\*\*Verdict:\*\* PASS/);
    assert.match(report, /## Recommended next step\n\/ph-ship-spec/);
  });
});

describe("summarizeSpecReview and ship gate", () => {
  it("blocks ship when gaps or unresolved deviations exist", () => {
    const summary = summarizeSpecReview([
      { status: REVIEW_STATUS_MATCHED },
      { status: REVIEW_STATUS_GAP },
      { status: REVIEW_STATUS_DEVIATION },
    ]);

    assert.equal(summary.verdict, REVIEW_VERDICT_FAIL);
    assert.equal(summary.canShip, false);
    assert.equal(canProceedToShip(summary), false);
    assert.equal(suggestNextSkillAfterReview(summary), null);

    assert.throws(() => assertShipAllowed(summary), /cannot proceed to \/ph-ship-spec/i);
    assert.match(buildShipBlockedMessage(summary), /\/ph-to-spec/);
  });

  it("allows ship when all criteria are matched", () => {
    const summary = summarizeSpecReview([
      { status: REVIEW_STATUS_MATCHED },
      { status: REVIEW_STATUS_MATCHED },
    ]);

    assert.equal(summary.verdict, REVIEW_VERDICT_PASS);
    assert.equal(summary.canShip, true);
    assert.equal(canProceedToShip(summary), true);
    assert.equal(suggestNextSkillAfterReview(summary), NEXT_SKILL_WHEN_CLEAR);
    assert.doesNotThrow(() => assertShipAllowed(summary));
  });

  it("allows ship when deviations are explicitly resolved", () => {
    const summary = summarizeSpecReview([
      { status: REVIEW_STATUS_MATCHED },
      { status: REVIEW_STATUS_DEVIATION, resolution: "Spec updated to document OAuth flow." },
    ]);

    assert.equal(summary.canShip, true);
  });
});
