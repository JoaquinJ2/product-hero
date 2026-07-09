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
const {
  ROADMAP_PRIORITIZABLE_SECTIONS,
  MOSCOW_PRIORITIES,
  FRAMEWORK_RICE,
  FRAMEWORK_MOSCOW,
  resolvePrioritizationFramework,
  calculateRiceScore,
  formatScoreTag,
  parseRoadmap,
  parseRoadmapEntry,
  upsertScoreInEntry,
  sortEntriesByFramework,
  applyPrioritizationToRoadmap,
  buildPrioritizationMatrix,
  buildPrioritizationBrief,
  loadPrioritizeContext,
  buildTrackerReadPlan,
  writePrioritizedRoadmap,
  NEXT_SKILL_AFTER_PRIORITIZE,
} = require("../lib/prioritize");

function saasConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

function agencyConfig() {
  return buildBootstrapConfig({
    businessType: "agency",
    deliveryUnit: "deliverable",
    parentUnit: "client",
    domain: "agency.example",
  });
}

const SAMPLE_ROADMAP = `# Roadmap

Strategic priority index. Execution status lives in the issue tracker when connected.

## Now (in draft or development)

- [login-sso] parent: acme-corp | spec: specs/draft/acme-corp/login-sso.md

## Next (queued)

- [checkout-redesign] parent: acme-corp | source: synthesis-2026-07-09
- [billing-portal] parent: acme-corp | source: synthesis-2026-07-09

## Later (backlog)

- [mobile-offline] parent: acme-corp

## Shipped (live)

- [onboarding-v2] parent: acme-corp | shipped: 2026-06-15
`;

describe("resolvePrioritizationFramework", () => {
  it("defaults SaaS config to rice", () => {
    assert.equal(resolvePrioritizationFramework(saasConfig()), FRAMEWORK_RICE);
  });

  it("defaults Agency config to moscow", () => {
    assert.equal(resolvePrioritizationFramework(agencyConfig()), FRAMEWORK_MOSCOW);
  });
});

describe("calculateRiceScore and formatScoreTag", () => {
  it("computes RICE as (reach × impact × confidence) / effort", () => {
    assert.equal(
      calculateRiceScore({ reach: 1000, impact: 3, confidence: 0.8, effort: 3 }),
      800
    );
  });

  it("formats RICE and MoSCoW score tags for roadmap lines", () => {
    assert.equal(formatScoreTag(FRAMEWORK_RICE, 780), "RICE: 780");
    assert.equal(formatScoreTag(FRAMEWORK_MOSCOW, "Must"), "MoSCoW: Must");
  });
});

describe("parseRoadmap and parseRoadmapEntry", () => {
  it("parses Now/Next/Later entries without touching Shipped", () => {
    const parsed = parseRoadmap(SAMPLE_ROADMAP);

    assert.equal(parsed.sections.now.length, 1);
    assert.equal(parsed.sections.next.length, 2);
    assert.equal(parsed.sections.later.length, 1);
    assert.equal(parsed.sections.shipped.length, 1);

    const entry = parseRoadmapEntry(parsed.sections.next[0].line);
    assert.equal(entry.slug, "checkout-redesign");
    assert.equal(entry.metadata.parent, "acme-corp");
  });
});

describe("upsertScoreInEntry", () => {
  it("adds or replaces RICE scores on roadmap lines", () => {
    const line =
      "- [checkout-redesign] parent: acme-corp | source: synthesis-2026-07-09";
    const updated = upsertScoreInEntry(line, FRAMEWORK_RICE, 520);

    assert.match(updated, /RICE: 520/);
    assert.match(updated, /parent: acme-corp/);
    assert.doesNotMatch(updated, /RICE: 520.*RICE:/);
  });

  it("adds or replaces MoSCoW priorities on roadmap lines", () => {
    const line = "- [client-portal] parent: globex | source: kickoff-2026-07-01";
    const updated = upsertScoreInEntry(line, FRAMEWORK_MOSCOW, "Should");

    assert.match(updated, /MoSCoW: Should/);
  });
});

describe("sortEntriesByFramework", () => {
  it("orders RICE entries highest score first", () => {
    const entries = [
      { slug: "a", line: "- [a] parent: x | RICE: 200", sortValue: 200 },
      { slug: "b", line: "- [b] parent: x | RICE: 780", sortValue: 780 },
      { slug: "c", line: "- [c] parent: x | RICE: 520", sortValue: 520 },
    ];

    const sorted = sortEntriesByFramework(entries, FRAMEWORK_RICE);
    assert.deepEqual(
      sorted.map((entry) => entry.slug),
      ["b", "c", "a"]
    );
  });

  it("orders MoSCoW entries Must before Should before Could", () => {
    const entries = [
      { slug: "could", line: "- [could] parent: x | MoSCoW: Could", sortValue: "Could" },
      { slug: "must", line: "- [must] parent: x | MoSCoW: Must", sortValue: "Must" },
      { slug: "should", line: "- [should] parent: x | MoSCoW: Should", sortValue: "Should" },
    ];

    const sorted = sortEntriesByFramework(entries, FRAMEWORK_MOSCOW);
    assert.deepEqual(
      sorted.map((entry) => entry.slug),
      ["must", "should", "could"]
    );
  });
});

describe("applyPrioritizationToRoadmap", () => {
  it("produces RICE-scored and reordered SaaS roadmap entries", () => {
    const updated = applyPrioritizationToRoadmap(SAMPLE_ROADMAP, {
      framework: FRAMEWORK_RICE,
      scores: [
        {
          slug: "checkout-redesign",
          rice: { reach: 500, impact: 2, confidence: 0.7, effort: 1 },
        },
        {
          slug: "billing-portal",
          rice: { reach: 200, impact: 3, confidence: 0.9, effort: 2 },
        },
        { slug: "mobile-offline", rice: { reach: 100, impact: 1, confidence: 0.5, effort: 2 } },
      ],
    });

    assert.match(updated, /RICE: 700/);
    assert.match(updated, /RICE: 270/);
    assert.match(updated, /RICE: 25/);

    const parsed = parseRoadmap(updated);
    assert.equal(parsed.sections.next[0].slug, "checkout-redesign");
    assert.equal(parsed.sections.next[1].slug, "billing-portal");
    assert.match(parsed.sections.shipped[0].line, /onboarding-v2/);
    assert.doesNotMatch(parsed.sections.shipped[0].line, /RICE:/);
  });

  it("produces MoSCoW-scored Agency roadmap entries aligned to OKR tiers", () => {
    const updated = applyPrioritizationToRoadmap(SAMPLE_ROADMAP, {
      framework: FRAMEWORK_MOSCOW,
      scores: [
        { slug: "checkout-redesign", moscow: "Must" },
        { slug: "billing-portal", moscow: "Should" },
        { slug: "mobile-offline", moscow: "Could" },
      ],
    });

    assert.match(updated, /MoSCoW: Must/);
    assert.match(updated, /MoSCoW: Should/);
    assert.match(updated, /MoSCoW: Could/);

    const parsed = parseRoadmap(updated);
    assert.equal(parsed.sections.next[0].slug, "checkout-redesign");
    assert.equal(parsed.sections.next[1].slug, "billing-portal");
  });
});

describe("buildPrioritizationMatrix", () => {
  it("renders an English prioritization matrix for chat review", () => {
    const matrix = buildPrioritizationMatrix({
      config: saasConfig(),
      framework: FRAMEWORK_RICE,
      entries: [
        {
          slug: "checkout-redesign",
          parentUnit: "acme-corp",
          section: "next",
          scoreLabel: "RICE: 700",
        },
      ],
    });

    assert.match(matrix, /Prioritization matrix/i);
    assert.match(matrix, /checkout-redesign/);
    assert.match(matrix, /RICE: 700/);
    assert.match(matrix, /feature/);
  });
});

describe("buildPrioritizationBrief", () => {
  it("frames RICE scoring against OKRs for SaaS", () => {
    const brief = buildPrioritizationBrief(saasConfig(), {
      okrs: "Increase enterprise retention.",
      businessModel: "B2B SaaS with tiered pricing.",
    });

    assert.match(brief, /RICE/i);
    assert.match(brief, /current-okrs\.md/i);
    assert.match(brief, /feature/i);
    assert.doesNotMatch(brief, /\bPRD\b/);
    assert.doesNotMatch(brief, /\bFeature\b/);
  });

  it("frames MoSCoW scoring against OKRs for Agency", () => {
    const brief = buildPrioritizationBrief(agencyConfig(), {
      okrs: "Deliver Q3 client renewals.",
      businessModel: "Agency retainers with tiered clients.",
    });

    assert.match(brief, /MoSCoW/i);
    assert.match(MOSCOW_PRIORITIES.join("|"), new RegExp(brief.match(/Must|Should|Could/)?.[0] || "Must"));
    assert.match(brief, /deliverable/i);
  });
});

describe("loadPrioritizeContext", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-prioritize-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("loads roadmap, OKRs, business model, and tracker metadata read-only", () => {
    const productHeroDir = join(tempDir, ".product-hero");
    const contextDir = join(productHeroDir, "context");
    mkdirSync(contextDir, { recursive: true });

    writeFileSync(
      join(contextDir, "current-okrs.md"),
      "OKR: Grow enterprise ARR.\n",
      "utf8"
    );
    writeFileSync(
      join(contextDir, "business-model.md"),
      "Agency retainers with VIP clients.\n",
      "utf8"
    );
    writeFileSync(join(productHeroDir, "roadmap.md"), SAMPLE_ROADMAP, "utf8");
    writeFileSync(
      join(productHeroDir, "product-hero.config.json"),
      JSON.stringify(saasConfig(), null, 2),
      "utf8"
    );

    const loaded = loadPrioritizeContext(productHeroDir);

    assert.match(loaded.okrs, /enterprise ARR/);
    assert.match(loaded.businessModel, /Agency retainers/);
    assert.match(loaded.roadmap, /checkout-redesign/);
    assert.equal(loaded.readOnly, true);
    assert.equal(loaded.framework, FRAMEWORK_RICE);
  });
});

describe("buildTrackerReadPlan", () => {
  it("returns a read-only GitHub tracker plan when connected", () => {
    const config = saasConfig();
    config.issue_tracker.provider = "github";

    const plan = buildTrackerReadPlan(config);

    assert.equal(plan.readOnly, true);
    assert.equal(plan.provider, "github");
    assert.match(plan.summary, /read-only/i);
    assert.match(plan.commands.join("\n"), /gh issue list/);
    assert.match(plan.summary, /without explicit HITL/i);
  });

  it("skips tracker commands when provider is none", () => {
    const plan = buildTrackerReadPlan(saasConfig());

    assert.equal(plan.provider, "none");
    assert.equal(plan.commands.length, 0);
    assert.match(plan.summary, /md-only/i);
  });

  it("returns a read-only Jira MCP plan when provider is jira", () => {
    const config = saasConfig();
    config.issue_tracker = {
      provider: "jira",
      sync_mode: "hybrid",
      priority_authority: "md",
      status_authority: "tracker",
      workspace_id: "ACME",
    };

    const plan = buildTrackerReadPlan(config);

    assert.equal(plan.provider, "jira");
    assert.equal(plan.projectKey, "ACME");
    assert.match(plan.commands[0], /project = ACME/);
    assert.match(plan.summary, /prioritize/i);
  });

  it("returns a read-only Linear MCP plan when provider is linear", () => {
    const config = saasConfig();
    config.issue_tracker = {
      provider: "linear",
      sync_mode: "hybrid",
      priority_authority: "md",
      status_authority: "tracker",
      workspace_id: "ENG",
    };

    const plan = buildTrackerReadPlan(config);

    assert.equal(plan.provider, "linear");
    assert.equal(plan.workspaceId, "ENG");
    assert.match(plan.commands[0], /ENG/);
    assert.match(plan.summary, /prioritize/i);
  });
});

describe("writePrioritizedRoadmap", () => {
  it("writes only roadmap.md under .product-hero/", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-prioritize-write-"));
    const productHeroDir = join(repo, ".product-hero");
    mkdirSync(productHeroDir, { recursive: true });

    try {
      const result = writePrioritizedRoadmap(productHeroDir, SAMPLE_ROADMAP);
      const roadmap = readFileSync(join(productHeroDir, "roadmap.md"), "utf8");

      assert.equal(result.roadmapRelativePath, "roadmap.md");
      assert.equal(result.nextSkill, NEXT_SKILL_AFTER_PRIORITIZE);
      assert.match(roadmap, /checkout-redesign/);
      assert.equal(ROADMAP_PRIORITIZABLE_SECTIONS.includes("next"), true);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});
