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
const { CONTEXT_PILLARS } = require("../lib/setup-product");
const {
  STRATEGY_PERSONAS,
  STRATEGY_CONTEXT_FILES,
  VERDICT_BLOCKER,
  VERDICT_TRADE_OFF,
  VERDICT_PASS,
  NEXT_SKILL_WHEN_CLEAR,
  NEXT_SKILL_WHEN_BLOCKED,
  getStrategyVocabulary,
  buildPersonaInterviewBrief,
  buildPersonaFindingsSection,
  buildStrategyFeedbackDocument,
  parseStrategyFeedback,
  summarizeStrategyFeedback,
  suggestNextSkill,
  loadStrategyContext,
} = require("../lib/grill-strategy");

function sampleConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

const SAMPLE_FINDINGS = {
  ceo: {
    personaId: "ceo",
    concerns: ["Opportunity cost vs roadmap Q3 retention work."],
    questions: ["What revenue unlock does SSO enable this quarter?"],
    verdict: VERDICT_TRADE_OFF,
  },
  engineering: {
    personaId: "engineering",
    concerns: ["Auth module needs refactor before SAML."],
    questions: ["Can we reuse the existing OAuth callback flow?"],
    verdict: VERDICT_BLOCKER,
  },
  user: {
    personaId: "user",
    concerns: ["Enterprise admins expect IdP-initiated login."],
    questions: ["Will self-serve teams still use email login?"],
    verdict: VERDICT_PASS,
  },
};

describe("STRATEGY_PERSONAS", () => {
  it("defines CEO, Engineering, and User interview rounds", () => {
    assert.equal(STRATEGY_PERSONAS.length, 3);
    assert.deepEqual(
      STRATEGY_PERSONAS.map((persona) => persona.id),
      ["ceo", "engineering", "user"]
    );
    assert.match(STRATEGY_PERSONAS[0].focus, /ROI/i);
    assert.match(STRATEGY_PERSONAS[1].focus, /technical debt/i);
    assert.match(STRATEGY_PERSONAS[2].focus, /frustration/i);
  });
});

describe("getStrategyVocabulary", () => {
  it("uses config interpolation for delivery unit and user target", () => {
    const config = sampleConfig();
    const vocabulary = getStrategyVocabulary(config);

    assert.equal(vocabulary.deliveryUnit, "feature");
    assert.equal(vocabulary.parentUnit, "initiative");
    assert.equal(vocabulary.userTarget, "customer");
    assert.equal(vocabulary.specDocumentName, "spec");
  });
});

describe("buildPersonaInterviewBrief", () => {
  it("frames persona questions with config vocabulary", () => {
    const config = sampleConfig();
    const brief = buildPersonaInterviewBrief({
      persona: STRATEGY_PERSONAS[0],
      config,
      initiative: "Enterprise SSO",
    });

    assert.match(brief, /CEO/i);
    assert.match(brief, /feature/i);
    assert.match(brief, /ROI/i);
    assert.match(brief, /Enterprise SSO/);
  });
});

describe("buildPersonaFindingsSection", () => {
  it("renders actionable persona critique in English", () => {
    const section = buildPersonaFindingsSection(
      STRATEGY_PERSONAS[1],
      SAMPLE_FINDINGS.engineering
    );

    assert.match(section, /## Engineering \(technical debt\)/);
    assert.match(section, /\*\*Verdict:\*\* blocker/);
    assert.match(section, /### Concerns/);
    assert.match(section, /Auth module needs refactor/);
    assert.match(section, /### Open questions/);
  });
});

describe("buildStrategyFeedbackDocument", () => {
  it("builds a to-spec-ready stress test report", () => {
    const config = sampleConfig();
    const document = buildStrategyFeedbackDocument({
      initiative: "Enterprise SSO",
      initiativeSummary:
        "Add SAML SSO for enterprise customers before the Q3 board review.",
      personaFindings: [
        SAMPLE_FINDINGS.ceo,
        SAMPLE_FINDINGS.engineering,
        SAMPLE_FINDINGS.user,
      ],
      tensions: ["CEO wants a fast launch; Engineering flags auth refactor scope."],
      blockers: ["Auth module refactor is required before SAML work starts."],
      tradeOffs: ["Defer magic links to v2 if SAML ships in Q2."],
      specInputs: {
        problemStatement:
          "Enterprise buyers cannot use their IdP, blocking expansion deals.",
        outOfScope: ["Magic-link authentication", "SCIM provisioning"],
        acceptanceCriteria: [
          "Given an enterprise admin, when they configure SAML, then users can sign in via IdP.",
        ],
      },
      config,
    });

    assert.match(document, /# Strategy Stress Test: Enterprise SSO/);
    assert.match(document, /## CEO \(ROI\)/);
    assert.match(document, /## Engineering \(technical debt\)/);
    assert.match(document, /## User \(customer frustration\)/);
    assert.match(document, /## Cross-persona tensions/);
    assert.match(document, /## Blockers/);
    assert.match(document, /## Spec inputs for \/ph-to-spec/);
    assert.match(document, /Problem statement seed:/);
    assert.match(document, /## Recommended next step/);
  });
});

describe("parseStrategyFeedback and summarizeStrategyFeedback", () => {
  it("round-trips persona findings and blocker summary", () => {
    const config = sampleConfig();
    const document = buildStrategyFeedbackDocument({
      initiative: "Enterprise SSO",
      initiativeSummary: "Add SAML SSO for enterprise customers.",
      personaFindings: Object.values(SAMPLE_FINDINGS),
      tensions: ["CEO wants speed; Engineering wants refactor time."],
      blockers: ["Auth module refactor is required before SAML work starts."],
      tradeOffs: ["Defer magic links to v2."],
      specInputs: {
        problemStatement: "Enterprise buyers need IdP login.",
        outOfScope: ["Magic links"],
        acceptanceCriteria: ["Users can sign in via SAML."],
      },
      config,
    });

    const parsed = parseStrategyFeedback(document);
    assert.equal(parsed.initiative, "Enterprise SSO");
    assert.equal(parsed.personaFindings.length, 3);
    assert.equal(parsed.blockers.length, 1);
    assert.equal(parsed.specInputs.problemStatement, "Enterprise buyers need IdP login.");

    const summary = summarizeStrategyFeedback(document);
    assert.equal(summary.blockerCount, 1);
    assert.equal(summary.personaCount, 3);
    assert.equal(summary.hasBlockers, true);
  });
});

describe("suggestNextSkill", () => {
  it("recommends /ph-to-spec when strategy holds", () => {
    assert.equal(
      suggestNextSkill({ blockerCount: 0, hasBlockingVerdict: false }),
      NEXT_SKILL_WHEN_CLEAR
    );
  });

  it("recommends /ph-decision-map when blockers or blocking verdicts remain", () => {
    assert.equal(
      suggestNextSkill({ blockerCount: 1, hasBlockingVerdict: false }),
      NEXT_SKILL_WHEN_BLOCKED
    );
    assert.equal(
      suggestNextSkill({ blockerCount: 0, hasBlockingVerdict: true }),
      NEXT_SKILL_WHEN_BLOCKED
    );
  });
});

describe("loadStrategyContext", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-grill-strategy-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("loads strategy context pillars and roadmap without writing files", () => {
    const productHeroDir = join(tempDir, ".product-hero");
    const contextDir = join(productHeroDir, "context");
    mkdirSync(contextDir, { recursive: true });

    const prose = "English strategy context for grill-strategy tests.\n";
    for (const pillar of CONTEXT_PILLARS) {
      writeFileSync(join(contextDir, pillar.file), prose, "utf8");
    }

    writeFileSync(
      join(productHeroDir, "roadmap.md"),
      "# Roadmap\n\n## Next (queued)\n\n- [enterprise-sso] parent: acme | RICE: 400\n",
      "utf8"
    );

    const loaded = loadStrategyContext(productHeroDir);

    assert.equal(loaded.contextFiles.length, STRATEGY_CONTEXT_FILES.length);
    assert.match(loaded.roadmap, /enterprise-sso/);
    assert.equal(loaded.readOnly, true);
  });
});
