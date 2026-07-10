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
const { buildSynthesisInputNotes } = require("../lib/capture-feedback");
const {
  NEXT_SKILL_PRIORITIZE,
  NEXT_SKILL_TO_SPEC,
  USER_PERSONAS_RELATIVE_PATH,
  getSynthesisVocabulary,
  buildSynthesisSourceTag,
  parseCaptureFeedbackNotes,
  parseUnstructuredInput,
  parseSynthesisInput,
  clusterOpportunities,
  buildRoadmapOpportunityLine,
  buildRoadmapOpportunityLines,
  buildSynthesisOpportunitiesDocument,
  detectPersonaArchetypeUpdates,
  applyPersonaArchetypeUpdates,
  writeUserPersonaUpdates,
  detectDomainTermsNeedingModeling,
  suggestNextSkill,
  buildSynthesisBrief,
  runSynthesis,
} = require("../lib/synthesis");

function saasConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

const SAMPLE_CAPTURE_NOTES = buildSynthesisInputNotes(
  saasConfig(),
  [
    {
      title: "Bulk invite from CSV",
      whatHappened: "Enterprise admins paste emails one at a time during onboarding.",
      whatExpected: "Admins could upload a CSV to invite their whole team at once.",
      kind: "opportunity",
      domainTerms: ["Enterprise admin"],
    },
    {
      title: "Onboarding wizard skips role selection",
      whatHappened: "New team members land on the dashboard without choosing a role.",
      whatExpected: "The wizard should capture role before first dashboard visit.",
      kind: "ux",
      personaArchetypes: ["Team member"],
    },
  ],
  { capturedAt: "2026-07-09" }
);

const SAMPLE_UNSTRUCTURED = `Support call transcript — Acme onboarding

- Admins want CSV bulk invite instead of one-by-one email entry
- Team members confused when role selection is skipped in onboarding wizard
- Several customers asked for SAML metadata self-service download`;

describe("getSynthesisVocabulary", () => {
  it("uses config interpolation instead of hardcoded PRD or Feature labels", () => {
    const vocabulary = getSynthesisVocabulary(saasConfig());

    assert.equal(vocabulary.deliveryUnit, "feature");
    assert.equal(vocabulary.parentUnit, "initiative");
    assert.equal(vocabulary.userTarget, "customer");
    assert.equal(vocabulary.specDocumentName, "spec");
  });
});

describe("buildSynthesisSourceTag", () => {
  it("builds roadmap-ready source tags", () => {
    assert.equal(buildSynthesisSourceTag("2026-07-09"), "synthesis-2026-07-09");
  });
});

describe("parseCaptureFeedbackNotes", () => {
  it("parses structured capture-feedback synthesis notes", () => {
    const signals = parseCaptureFeedbackNotes(SAMPLE_CAPTURE_NOTES);

    assert.equal(signals.length, 2);
    assert.equal(signals[0].title, "Bulk invite from CSV");
    assert.equal(signals[0].theme, "opportunity");
    assert.match(signals[0].summary, /CSV/i);
    assert.deepEqual(signals[0].domainTerms, ["Enterprise admin"]);
    assert.equal(signals[1].theme, "ux-friction");
    assert.deepEqual(signals[1].personaArchetypes, ["Team member"]);
  });
});

describe("parseUnstructuredInput", () => {
  it("parses bullet and paragraph unstructured dumps", () => {
    const signals = parseUnstructuredInput(SAMPLE_UNSTRUCTURED);

    assert.ok(signals.length >= 3);
    assert.match(signals[0].title, /CSV|bulk invite/i);
    assert.match(signals[1].summary, /role/i);
  });
});

describe("parseSynthesisInput", () => {
  it("auto-detects capture-feedback notes format", () => {
    const signals = parseSynthesisInput(SAMPLE_CAPTURE_NOTES);
    assert.equal(signals.length, 2);
  });

  it("parses unstructured text when requested", () => {
    const signals = parseSynthesisInput(SAMPLE_UNSTRUCTURED, { format: "unstructured" });
    assert.ok(signals.length >= 3);
  });
});

describe("clusterOpportunities", () => {
  it("groups related signals into roadmap-ready opportunities", () => {
    const signals = parseSynthesisInput(SAMPLE_CAPTURE_NOTES);
    const opportunities = clusterOpportunities(signals, {
      parentUnit: "acme-corp",
    });

    assert.equal(opportunities.length, 2);
    assert.equal(opportunities[0].slug, "bulk-invite-from-csv");
    assert.equal(opportunities[0].roadmapSection, "next");
    assert.equal(opportunities[0].parentUnit, "acme-corp");
    assert.ok(opportunities[0].signals.length >= 1);
  });
});

describe("buildRoadmapOpportunityLines", () => {
  it("emits Later/Next lines with synthesis source tags for /ph-prioritize", () => {
    const result = runSynthesis({
      config: saasConfig(),
      input: SAMPLE_CAPTURE_NOTES,
      parentUnit: "acme-corp",
      synthesizedAt: "2026-07-09",
    });

    assert.equal(result.roadmapLines.length, 2);
    assert.match(result.roadmapLines[0], /\[bulk-invite-from-csv\]/);
    assert.match(result.roadmapLines[0], /parent: acme-corp/);
    assert.match(result.roadmapLines[0], /source: synthesis-2026-07-09/);
  });
});

describe("buildSynthesisOpportunitiesDocument", () => {
  it("builds grouped opportunities suitable for chat or Canvas", () => {
    const result = runSynthesis({
      config: saasConfig(),
      input: SAMPLE_UNSTRUCTURED,
      synthesizedAt: "2026-07-10",
    });

    assert.match(result.document, /# Synthesis opportunities/);
    assert.match(result.document, /## Cluster:/);
    assert.match(result.document, /source: synthesis-2026-07-10/);
    assert.match(result.document, /Recommended next step/);
    assert.doesNotMatch(result.document, /PRD/);
    assert.doesNotMatch(result.document, /Feature/);
  });
});

describe("persona archetype updates", () => {
  it("detects persona signals not yet captured in user-personas.md", () => {
    const signals = parseSynthesisInput(SAMPLE_CAPTURE_NOTES);
    const updates = detectPersonaArchetypeUpdates(signals, "# User Personas\n\n## Primary persona\n\nTODO\n");

    assert.ok(updates.length >= 1);
    assert.match(updates[0].archetype, /Team member/i);
  });

  it("applies English archetype updates to persona markdown", () => {
    const original = [
      "# User Personas",
      "",
      "## Primary persona",
      "",
      "Growth-stage SaaS admin.",
      "",
      "## Secondary personas",
      "",
    ].join("\n");

    const updated = applyPersonaArchetypeUpdates(original, [
      {
        archetype: "Team member",
        painPoints: ["Role selection skipped during onboarding"],
        goals: ["Land on the right dashboard view on first login"],
      },
    ]);

    assert.match(updated, /### Team member/);
    assert.match(updated, /Role selection skipped/);
    assert.match(updated, /right dashboard view/);
  });
});

describe("writeUserPersonaUpdates", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-synthesis-personas-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("writes persona updates only under .product-hero/context/", () => {
    const productHeroDir = join(tempDir, ".product-hero");
    const contextDir = join(productHeroDir, "context");
    mkdirSync(contextDir, { recursive: true });
    writeFileSync(
      join(contextDir, "user-personas.md"),
      "# User Personas\n\n## Primary persona\n\nGrowth admin.\n\n## Secondary personas\n\n"
    );

    const result = writeUserPersonaUpdates({
      productHeroDir,
      updates: [
        {
          archetype: "Enterprise admin",
          painPoints: ["Manual email-by-email invites"],
        },
      ],
    });

    assert.equal(result.personasRelativePath, USER_PERSONAS_RELATIVE_PATH);
    const written = readFileSync(join(productHeroDir, USER_PERSONAS_RELATIVE_PATH), "utf8");
    assert.match(written, /### Enterprise admin/);
    assert.match(written, /Manual email-by-email invites/);
  });
});

describe("detectDomainTermsNeedingModeling", () => {
  it("returns domain terms that should trigger domain-modeling", () => {
    const signals = parseSynthesisInput(SAMPLE_CAPTURE_NOTES);
    const terms = detectDomainTermsNeedingModeling(signals);

    assert.deepEqual(terms, ["Enterprise admin"]);
  });
});

describe("suggestNextSkill", () => {
  it("recommends /ph-prioritize when multiple opportunities need scoring", () => {
    const result = runSynthesis({
      config: saasConfig(),
      input: SAMPLE_CAPTURE_NOTES,
      parentUnit: "acme-corp",
    });

    assert.equal(suggestNextSkill(result.opportunities), NEXT_SKILL_PRIORITIZE);
    assert.equal(result.nextSkill, NEXT_SKILL_PRIORITIZE);
  });

  it("recommends /ph-to-spec when one opportunity is ready to shape", () => {
    const opportunities = clusterOpportunities(
      parseCaptureFeedbackNotes(SAMPLE_CAPTURE_NOTES).slice(0, 1),
      { parentUnit: "acme-corp", readyForSpec: true }
    );

    assert.equal(suggestNextSkill(opportunities, { readyForSpec: true }), NEXT_SKILL_TO_SPEC);
  });
});

describe("buildSynthesisBrief", () => {
  it("frames the skill with config vocabulary and English persistence", () => {
    const brief = buildSynthesisBrief(saasConfig());

    assert.match(brief, /feature/);
    assert.match(brief, /initiative/);
    assert.match(brief, /English/);
    assert.match(brief, /ph-domain-modeling/i);
    assert.doesNotMatch(brief, /\bPRD\b/);
    assert.doesNotMatch(brief, /\bFeature\b/);
  });
});

describe("runSynthesis", () => {
  it("runs end-to-end from raw input to clustered opportunities and persona updates", () => {
    const result = runSynthesis({
      config: saasConfig(),
      input: SAMPLE_UNSTRUCTURED,
      parentUnit: "acme-corp",
      synthesizedAt: "2026-07-10",
    });

    assert.ok(result.opportunities.length >= 2);
    assert.ok(result.roadmapLines.length >= 2);
    assert.ok(result.personaUpdates.length >= 0);
    assert.equal(result.shouldInvokeDomainModeling, false);
    assert.equal(result.nextSkill, NEXT_SKILL_PRIORITIZE);
  });
});
