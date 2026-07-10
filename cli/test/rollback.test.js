const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  mkdirSync,
  existsSync,
} = require("node:fs");
const { join, dirname } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const { writeSkillBackups } = require("../lib/self-upgrade");
const {
  TELEMETRY_BACKUPS_RELATIVE_PATH,
  deriveSkillName,
  listAvailableBackups,
  summarizeBackup,
  buildBackupListMarkdown,
  readBackupManifest,
  readBackupSkillContent,
  buildRestoreDiffPreview,
  buildRollbackHitlPlan,
  restoreSkillFromBackup,
  recordRollbackRestore,
  buildRollbackBrief,
  runRollback,
} = require("../lib/rollback");

function sampleConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

function sampleSkillsRoot(root, content) {
  const skillsRoot = join(root, "skills");
  const handoffSkill = join(skillsRoot, "upkeep", "ph-handoff", "SKILL.md");
  mkdirSync(dirname(handoffSkill), { recursive: true });
  writeFileSync(
    handoffSkill,
    content ||
      `---
name: ph-handoff
description: Session handoff skill.
---

# Handoff

Current corrupted prompt after self-upgrade.
`
  );
  return skillsRoot;
}

function seedBackup(productHeroDir, skillsRoot, timestamp, skillContent) {
  writeSkillBackups({
    productHeroDir,
    skillsRoot,
    skillRelativePaths: ["upkeep/ph-handoff/SKILL.md"],
    timestamp,
  });

  if (skillContent) {
    writeFileSync(
      join(
        productHeroDir,
        "telemetry",
        "backups",
        timestamp,
        "upkeep",
        "ph-handoff",
        "SKILL.md"
      ),
      skillContent
    );
  }
}

describe("deriveSkillName", () => {
  it("derives slash skill names from backup relative paths", () => {
    assert.equal(deriveSkillName("upkeep/ph-handoff/SKILL.md"), "/ph-handoff");
    assert.equal(deriveSkillName("main-flow/ph-to-spec/SKILL.md"), "/ph-to-spec");
  });
});

describe("listAvailableBackups", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-rollback-list-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("lists backups with timestamp, skill name, and summary from manifest", () => {
    const productHeroDir = join(tempDir, "list", ".product-hero");
    const skillsRoot = sampleSkillsRoot(join(tempDir, "list"));
    seedBackup(productHeroDir, skillsRoot, "2026-07-10T10-00-00Z");

    const backups = listAvailableBackups(productHeroDir);

    assert.equal(backups.length, 1);
    assert.equal(backups[0].timestamp, "2026-07-10T10-00-00Z");
    assert.equal(backups[0].skills[0].skillName, "/ph-handoff");
    assert.match(backups[0].summary, /1 skill file/i);
  });

  it("returns an empty list when no backups exist yet", () => {
    const productHeroDir = join(tempDir, "empty", ".product-hero");
    mkdirSync(join(productHeroDir, "telemetry"), { recursive: true });

    assert.deepEqual(listAvailableBackups(productHeroDir), []);
  });

  it("works with a manually seeded backup without running self-upgrade", () => {
    const productHeroDir = join(tempDir, "seeded", ".product-hero");
    const timestamp = "2026-07-09T08-00-00Z";
    const backupDir = join(productHeroDir, "telemetry", "backups", timestamp);
    const backupSkill = join(backupDir, "upkeep", "ph-handoff", "SKILL.md");

    mkdirSync(dirname(backupSkill), { recursive: true });
    writeFileSync(
      backupSkill,
      "# Handoff\n\nSeeded backup content for rollback tests.\n"
    );
    writeFileSync(
      join(backupDir, "manifest.json"),
      `${JSON.stringify(
        {
          timestamp,
          skills_root: "/tmp/skills",
          files: [
            {
              skillRelativePath: "upkeep/ph-handoff/SKILL.md",
              backupRelativePath: `${TELEMETRY_BACKUPS_RELATIVE_PATH}${timestamp}/upkeep/ph-handoff/SKILL.md`,
            },
          ],
        },
        null,
        2
      )}\n`
    );

    const backups = listAvailableBackups(productHeroDir);

    assert.equal(backups.length, 1);
    assert.equal(backups[0].timestamp, timestamp);
    assert.match(backups[0].skills[0].summary, /ph-handoff/i);
  });
});

describe("buildRestoreDiffPreview", () => {
  it("previews diff between backup and current installed skill file", () => {
    const diff = buildRestoreDiffPreview({
      skillRelativePath: "upkeep/ph-handoff/SKILL.md",
      backupContent: "# Handoff\n\nGood prompt from backup.\n",
      currentContent: "# Handoff\n\nCorrupted prompt after self-upgrade.\n",
    });

    assert.match(diff, /upkeep\/ph-handoff\/SKILL\.md/);
    assert.match(diff, /Good prompt from backup/);
    assert.match(diff, /Corrupted prompt after self-upgrade/);
    assert.match(diff, /^[-+]/m);
  });
});

describe("buildRollbackHitlPlan", () => {
  it("builds HITL consent rows before restoring from backup", () => {
    const plan = buildRollbackHitlPlan({
      timestamp: "2026-07-10T10-00-00Z",
      skillRelativePath: "upkeep/ph-handoff/SKILL.md",
      skillName: "/ph-handoff",
      diffPreview: "diff preview",
    });

    assert.equal(plan.requiresHitl, true);
    assert.match(plan.consentTable, /Awaiting explicit consent/i);
    assert.match(plan.consentTable, /upkeep\/ph-handoff\/SKILL\.md/);
    assert.match(plan.consentTable, /2026-07-10T10-00-00Z/);
    assert.match(plan.diffPreview, /diff preview/);
  });
});

describe("recordRollbackRestore", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-rollback-restore-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("restores skill file from backup on explicit HITL approval", () => {
    const productHeroDir = join(tempDir, "restore", ".product-hero");
    const skillsRoot = sampleSkillsRoot(join(tempDir, "restore"));
    const timestamp = "2026-07-10T10-00-00Z";
    const goodContent = "# Handoff\n\nGood prompt from backup.\n";

    seedBackup(productHeroDir, skillsRoot, timestamp, goodContent);

    const result = recordRollbackRestore({
      approved: true,
      productHeroDir,
      skillsRoot,
      timestamp,
      skillRelativePath: "upkeep/ph-handoff/SKILL.md",
    });

    assert.equal(result.restored, true);
    assert.equal(
      readFileSync(join(skillsRoot, "upkeep", "ph-handoff", "SKILL.md"), "utf8"),
      goodContent
    );
    assert.match(result.confirmation, /successfully/i);
  });

  it("rejects restore without explicit HITL approval", () => {
    assert.throws(
      () =>
        recordRollbackRestore({
          approved: false,
          productHeroDir: join(tempDir, "reject", ".product-hero"),
          skillsRoot: sampleSkillsRoot(join(tempDir, "reject")),
          timestamp: "2026-07-10T10-00-00Z",
          skillRelativePath: "upkeep/ph-handoff/SKILL.md",
        }),
      /Explicit \[Y\] consent required/
    );
  });

  it("refuses to restore Matt paths", () => {
    assert.throws(
      () =>
        recordRollbackRestore({
          approved: true,
          productHeroDir: join(tempDir, "matt", ".product-hero"),
          skillsRoot: sampleSkillsRoot(join(tempDir, "matt")),
          timestamp: "2026-07-10T10-00-00Z",
          skillRelativePath: "docs/agents/issue-tracker.md",
        }),
      /Matt/
    );
  });
});

describe("buildBackupListMarkdown and summarizeBackup", () => {
  it("renders backup inventory for chat selection", () => {
    const listing = summarizeBackup(
      {
        timestamp: "2026-07-10T10-00-00Z",
        files: [
          {
            skillRelativePath: "upkeep/ph-handoff/SKILL.md",
            backupRelativePath:
              "telemetry/backups/2026-07-10T10-00-00Z/upkeep/ph-handoff/SKILL.md",
          },
        ],
      },
      "2026-07-10T10-00-00Z"
    );

    assert.equal(listing.skillCount, 1);
    assert.match(buildBackupListMarkdown([listing]), /Rollback backup inventory/i);
    assert.match(buildBackupListMarkdown([listing]), /\/ph-handoff/);
  });
});

describe("buildRollbackBrief", () => {
  it("frames rollback with backup source and HITL boundary", () => {
    const brief = buildRollbackBrief(sampleConfig());

    assert.match(brief, /telemetry\/backups/i);
    assert.match(brief, /HITL/i);
    assert.match(brief, /ph-self-upgrade/i);
    assert.match(brief, /feature/i);
  });
});

describe("runRollback", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-rollback-run-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("lists backups when no selection is provided", () => {
    const productHeroDir = join(tempDir, "run-list", ".product-hero");
    const skillsRoot = sampleSkillsRoot(join(tempDir, "run-list"));
    seedBackup(productHeroDir, skillsRoot, "2026-07-10T10-00-00Z");

    const result = runRollback({
      productHeroDir,
      skillsRoot,
      config: sampleConfig(),
    });

    assert.equal(result.requiresSelection, true);
    assert.equal(result.backups.length, 1);
    assert.match(result.listing, /Rollback backup inventory/i);
  });

  it("runs end-to-end preview and HITL plan for a selected backup", () => {
    const productHeroDir = join(tempDir, "run-preview", ".product-hero");
    const skillsRoot = sampleSkillsRoot(join(tempDir, "run-preview"));
    const timestamp = "2026-07-10T10-00-00Z";
    const goodContent = "# Handoff\n\nGood prompt from backup.\n";

    seedBackup(productHeroDir, skillsRoot, timestamp, goodContent);

    const result = runRollback({
      productHeroDir,
      skillsRoot,
      config: sampleConfig(),
      timestamp,
      skillRelativePath: "upkeep/ph-handoff/SKILL.md",
    });

    assert.equal(result.requiresSelection, false);
    assert.match(result.diffPreview, /Good prompt from backup/);
    assert.equal(result.hitlPlan.requiresHitl, true);
    assert.equal(readBackupManifest(join(productHeroDir, "telemetry", "backups", timestamp)).timestamp, timestamp);
  });
});
