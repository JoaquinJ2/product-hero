const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  mkdirSync,
  existsSync,
  copyFileSync,
} = require("node:fs");
const { join, dirname } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const { assertSkillWritePath } = require("../lib/glossary");
const {
  appendUsageMetric,
  appendEvolutionBacklogEntry,
  ensureTelemetryFiles,
  buildEmptyEvolutionBacklog,
} = require("../lib/telemetry");
const {
  TELEMETRY_BACKUPS_RELATIVE_PATH,
  NEXT_SKILL_ROLLBACK,
  getSelfUpgradeVocabulary,
  parseEvolutionBacklogEntries,
  loadSelfUpgradeTelemetry,
  clusterFrictionPatterns,
  resolveSkillRelativePath,
  buildPromptImprovementProposals,
  buildPromptPatchDiff,
  buildSelfUpgradeSummaryMarkdown,
  writeSkillBackups,
  buildSelfUpgradeHitlPlan,
  applyPromptPatches,
  recordSelfUpgradeMutations,
  buildSelfUpgradeBrief,
  runSelfUpgrade,
} = require("../lib/self-upgrade");

function sampleConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

function seedTelemetry(productHeroDir) {
  ensureTelemetryFiles(productHeroDir);

  appendUsageMetric({
    productHeroDir,
    timestamp: "2026-07-10T08:00:00.000Z",
    entry: {
      skill: "/ph-handoff",
      event: "session-compressed",
      outcome: "success",
    },
  });

  appendUsageMetric({
    productHeroDir,
    timestamp: "2026-07-10T09:00:00.000Z",
    entry: {
      skill: "precondition-gate",
      event: "high-token-warning",
      outcome: "warned",
      metadata: { chat_message_count: 42 },
    },
  });

  appendUsageMetric({
    productHeroDir,
    timestamp: "2026-07-10T09:30:00.000Z",
    entry: {
      skill: "/ph-sync",
      event: "drift-detected",
      outcome: "failed",
      metadata: { drift_count: 3 },
    },
  });

  appendEvolutionBacklogEntry({
    productHeroDir,
    timestamp: "2026-07-10T09:00:00.000Z",
    entry: {
      slug: "high-token-window",
      signal: "gate-warning",
      skill: "precondition-gate",
      summary: "Chat history exceeded 30 messages; user was warned to run /ph-handoff.",
      metadata: { chat_message_count: 42 },
    },
  });
}

function sampleSkillsRoot(root) {
  const skillsRoot = join(root, "skills");
  const handoffSkill = join(skillsRoot, "upkeep", "ph-handoff", "SKILL.md");
  mkdirSync(dirname(handoffSkill), { recursive: true });
  writeFileSync(
    handoffSkill,
    `---
name: ph-handoff
description: Session handoff skill.
---

# Handoff

Compress the current session for the next conversation.

## Process

1. Review the current session.
2. Write telemetry/session-state.json.
`
  );
  return skillsRoot;
}

describe("getSelfUpgradeVocabulary", () => {
  it("uses config interpolation instead of hardcoded labels", () => {
    const vocabulary = getSelfUpgradeVocabulary(sampleConfig());

    assert.equal(vocabulary.deliveryUnit, "feature");
    assert.equal(vocabulary.parentUnit, "initiative");
  });
});

describe("parseEvolutionBacklogEntries and loadSelfUpgradeTelemetry", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-self-upgrade-load-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("parses evolution backlog entries and loads telemetry together", () => {
    const productHeroDir = join(tempDir, "load");
    seedTelemetry(productHeroDir);

    const telemetry = loadSelfUpgradeTelemetry(productHeroDir);

    assert.equal(telemetry.usageMetrics.entries.length, 3);
    assert.equal(telemetry.evolutionEntries.length, 1);
    assert.equal(telemetry.evolutionEntries[0].signal, "gate-warning");
  });

  it("parses markdown evolution entries from raw content", () => {
    const content = `${buildEmptyEvolutionBacklog()}## 2026-07-10T09:00:00.000Z — drift-sync

- **signal**: drift-detected
- **skill**: /ph-sync
- **summary**: Repeated roadmap ↔ tracker drift during upkeep.
`;

    const entries = parseEvolutionBacklogEntries(content);

    assert.equal(entries.length, 1);
    assert.equal(entries[0].skill, "/ph-sync");
    assert.match(entries[0].summary, /drift/i);
  });
});

describe("clusterFrictionPatterns", () => {
  it("clusters warned and failed usage metrics with evolution signals by skill", () => {
    const productHeroDir = mkdtempSync(join(tmpdir(), "product-hero-self-upgrade-cluster-"));
    try {
      seedTelemetry(productHeroDir);
      const telemetry = loadSelfUpgradeTelemetry(productHeroDir);
      const clusters = clusterFrictionPatterns(
        telemetry.usageMetrics,
        telemetry.evolutionEntries
      );

      assert.ok(clusters.length >= 2);
      const syncCluster = clusters.find((cluster) => cluster.skill === "/ph-sync");
      const gateCluster = clusters.find(
        (cluster) => cluster.skill === "precondition-gate"
      );

      assert.equal(syncCluster?.failCount, 1);
      assert.equal(gateCluster?.warnCount, 1);
      assert.ok(gateCluster?.summaries.some((summary) => /ph-handoff/i.test(summary)));
    } finally {
      rmSync(productHeroDir, { recursive: true, force: true });
    }
  });
});

describe("resolveSkillRelativePath and assertSkillWritePath", () => {
  it("resolves installed skill paths from slash commands", () => {
    assert.equal(resolveSkillRelativePath("/ph-handoff"), "upkeep/ph-handoff/SKILL.md");
    assert.equal(resolveSkillRelativePath("/ph-sync"), "upkeep/ph-sync/SKILL.md");
    assert.equal(resolveSkillRelativePath("precondition-gate"), null);
  });

  it("refuses Matt paths and non-skill targets", () => {
    assert.throws(
      () => assertSkillWritePath("docs/agents/issue-tracker.md"),
      /Matt/
    );
    assert.throws(() => assertSkillWritePath("../escape/SKILL.md"), /Skill write guard/);
    assert.doesNotThrow(() => assertSkillWritePath("upkeep/ph-handoff/SKILL.md"));
  });
});

describe("buildPromptImprovementProposals", () => {
  it("builds actionable SKILL.md patch proposals from friction clusters", () => {
    const productHeroDir = mkdtempSync(join(tmpdir(), "product-hero-self-upgrade-proposals-"));
    try {
      seedTelemetry(productHeroDir);
      const telemetry = loadSelfUpgradeTelemetry(productHeroDir);
      const clusters = clusterFrictionPatterns(
        telemetry.usageMetrics,
        telemetry.evolutionEntries
      );
      const proposals = buildPromptImprovementProposals(clusters);

      assert.ok(proposals.length >= 1);
      const syncProposal = proposals.find((proposal) => proposal.skill === "/ph-sync");
      assert.ok(syncProposal);
      assert.equal(syncProposal.skillRelativePath, "upkeep/ph-sync/SKILL.md");
      assert.match(syncProposal.rationale, /friction/i);
      assert.ok(syncProposal.patchType === "append" || syncProposal.patchType === "replace");
    } finally {
      rmSync(productHeroDir, { recursive: true, force: true });
    }
  });
});

describe("buildPromptPatchDiff and buildSelfUpgradeSummaryMarkdown", () => {
  it("renders diff summaries for proposed prompt patches", () => {
    const proposal = {
      id: "handoff-1",
      skill: "/ph-handoff",
      skillRelativePath: "upkeep/ph-handoff/SKILL.md",
      frictionCount: 2,
      rationale: "Reduce token-window friction before handoff.",
      patchType: "append",
      appendText: "## Token window\n\nOffer `/ph-handoff` when chat history is long.",
    };

    const diff = buildPromptPatchDiff(proposal);
    assert.match(diff, /append/i);
    assert.match(diff, /Token window/i);

    const summary = buildSelfUpgradeSummaryMarkdown([proposal]);
    assert.match(summary, /Self-upgrade proposal summary/i);
    assert.match(summary, /\/ph-handoff/);
  });
});

describe("writeSkillBackups", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-self-upgrade-backup-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("writes timestamped backups under telemetry/backups before mutation", () => {
    const productHeroDir = join(tempDir, ".product-hero");
    const skillsRoot = sampleSkillsRoot(tempDir);
    const timestamp = "2026-07-10T10-00-00Z";

    const result = writeSkillBackups({
      productHeroDir,
      skillsRoot,
      skillRelativePaths: ["upkeep/ph-handoff/SKILL.md"],
      timestamp,
    });

    assert.match(result.backupDir, /telemetry[/\\]backups[/\\]2026-07-10T10-00-00Z/);
    assert.equal(
      existsSync(join(result.backupDir, "upkeep", "ph-handoff", "SKILL.md")),
      true
    );
    assert.equal(existsSync(join(result.backupDir, "manifest.json")), true);
    assert.match(result.manifest[0].skillRelativePath, /ph-handoff/);
  });
});

describe("buildSelfUpgradeHitlPlan", () => {
  it("builds HITL consent rows for skill prompt patches", () => {
    const plan = buildSelfUpgradeHitlPlan([
      {
        id: "sync-1",
        skill: "/ph-sync",
        skillRelativePath: "upkeep/ph-sync/SKILL.md",
        frictionCount: 2,
        rationale: "Clarify drift triage after repeated failures.",
        patchType: "append",
        appendText: "## Drift follow-up\n\nRecommend `/ph-prioritize` when drift persists.",
      },
    ]);

    assert.equal(plan.requiresHitl, true);
    assert.match(plan.consentTable, /Awaiting explicit consent/i);
    assert.match(plan.consentTable, /upkeep\/ph-sync\/SKILL\.md/);
    assert.match(plan.diffSummary, /Drift follow-up/);
  });
});

describe("applyPromptPatches and recordSelfUpgradeMutations", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-self-upgrade-apply-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("applies approved patches only after backups are written", () => {
    const productHeroDir = join(tempDir, "apply", ".product-hero");
    const skillsRoot = sampleSkillsRoot(join(tempDir, "apply"));
    const skillPath = join(skillsRoot, "upkeep", "ph-handoff", "SKILL.md");
    const proposals = [
      {
        id: "handoff-1",
        skill: "/ph-handoff",
        skillRelativePath: "upkeep/ph-handoff/SKILL.md",
        frictionCount: 1,
        rationale: "Reinforce token-window guidance.",
        patchType: "append",
        appendText: "## Token window\n\nOffer `/ph-handoff` when chat history is long.",
      },
    ];
    const timestamp = "2026-07-10T11-00-00Z";

    const recorded = recordSelfUpgradeMutations({
      approved: true,
      productHeroDir,
      skillsRoot,
      proposals,
      timestamp,
    });

    assert.equal(recorded.approved, true);
    assert.equal(recorded.backup.timestamp, timestamp);
    assert.match(readFileSync(skillPath, "utf8"), /Token window/);
    assert.equal(
      existsSync(
        join(
          productHeroDir,
          "telemetry",
          "backups",
          timestamp,
          "upkeep",
          "ph-handoff",
          "SKILL.md"
        )
      ),
      true
    );
  });

  it("rejects mutations without explicit HITL approval", () => {
    assert.throws(
      () =>
        recordSelfUpgradeMutations({
          approved: false,
          productHeroDir: join(tempDir, "reject", ".product-hero"),
          skillsRoot: sampleSkillsRoot(join(tempDir, "reject")),
          proposals: [],
          timestamp: "2026-07-10T11-00-00Z",
        }),
      /Explicit \[Y\] consent required/
    );
  });
});

describe("buildSelfUpgradeBrief", () => {
  it("frames self-upgrade with telemetry sources and HITL boundary", () => {
    const brief = buildSelfUpgradeBrief(sampleConfig());

    assert.match(brief, /usage-metrics\.json/i);
    assert.match(brief, /evolution-backlog\.md/i);
    assert.match(brief, /telemetry\/backups/i);
    assert.match(brief, /HITL/i);
    assert.match(brief, /\/ph-rollback/i);
    assert.match(brief, /feature/i);
  });
});

describe("runSelfUpgrade", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-self-upgrade-run-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("runs end-to-end telemetry analysis with rollback routing", () => {
    const productHeroDir = join(tempDir, "run", ".product-hero");
    const skillsRoot = sampleSkillsRoot(join(tempDir, "run"));
    seedTelemetry(productHeroDir);

    const result = runSelfUpgrade({
      productHeroDir,
      skillsRoot,
      config: sampleConfig(),
    });

    assert.ok(result.clusters.length >= 1);
    assert.ok(result.proposals.length >= 1);
    assert.match(result.summary, /Self-upgrade proposal summary/i);
    assert.equal(result.nextSkillOnDegradation, NEXT_SKILL_ROLLBACK);
    assert.equal(result.backupRequiredBeforeApply, true);
  });
});
