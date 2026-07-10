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
  NEXT_SKILL_AFTER_TRIAGE,
  TRIAGE_BUCKETS,
  CANVAS_MIN_ITEMS_FOR_TRIAGE,
  getTriageVocabulary,
  loadTriageLabelMap,
  buildTriageBrief,
  buildTrackerInboxReadPlan,
  normalizeGithubInboxItems,
  assignInboxBucket,
  sortInboxOldestFirst,
  bucketInboxItems,
  loadTriageContext,
  detectVipSignals,
  crossReferenceInboxItem,
  buildTriageClassificationRows,
  buildTriageInboxSummaryMarkdown,
  shouldPreferCanvasForTriage,
  buildTriageCanvasRenderHint,
  formatTriageOutput,
  buildTriageLabelHitlPlan,
  buildGithubLabelCommands,
  recordTriageLabelMutations,
  runTriage,
} = require("../lib/triage");

function githubConfig() {
  const config = buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
  config.issue_tracker = {
    provider: "github",
    sync_mode: "hybrid",
    priority_authority: "md",
    status_authority: "tracker",
    workspace_id: "acme/login-app",
  };
  config.vip_context = {
    tier_1_vip: ["Acme Corp", "Globex"],
    alert_threshold_mrr: 50000,
  };
  return config;
}

const SAMPLE_GITHUB_INBOX = [
  {
    number: 42,
    title: "Acme Corp SSO login fails after idle timeout",
    body: "Enterprise admin reports redirect loop after lunch.",
    labels: [{ name: "needs-triage" }],
    state: "OPEN",
    updatedAt: "2026-07-08T10:00:00Z",
    createdAt: "2026-07-08T09:00:00Z",
    comments: [],
  },
  {
    number: 55,
    title: "Clarify billing portal export format",
    body: "Need sample CSV columns before we can reproduce.",
    labels: [{ name: "needs-info" }],
    state: "OPEN",
    updatedAt: "2026-07-07T08:00:00Z",
    createdAt: "2026-07-07T08:00:00Z",
    comments: [{ body: "Can you attach a redacted export?" }],
  },
  {
    number: 61,
    title: "Globex dashboard widget request",
    body: "VIP customer wants a usage summary widget on the home page.",
    labels: [],
    state: "OPEN",
    updatedAt: "2026-07-06T12:00:00Z",
    createdAt: "2026-07-01T12:00:00Z",
    comments: [],
  },
];

function sampleProductHeroDir(root) {
  const productHeroDir = join(root, ".product-hero");
  mkdirSync(join(productHeroDir, "context"), { recursive: true });
  mkdirSync(join(productHeroDir, "specs", "live", "acme-corp"), { recursive: true });

  writeFileSync(
    join(productHeroDir, "roadmap.md"),
    `# Roadmap

## Now (in draft or development)

- [enterprise-sso] parent: acme-corp | github: 42 | spec: specs/live/acme-corp/enterprise-sso.md

## Later (backlog)

- [billing-portal] parent: acme-corp
`
  );

  writeFileSync(
    join(productHeroDir, "specs", "live", "acme-corp", "enterprise-sso.md"),
    `---
delivery_unit: enterprise-sso
parent_unit: acme-corp
tracker_refs:
  - github:42
---

# Enterprise SSO

Live spec for Acme Corp SSO.
`
  );

  writeFileSync(
    join(productHeroDir, "context", "user-personas.md"),
    "# User Personas\n\n## Primary persona\n\nEnterprise admin at strategic accounts.\n"
  );

  writeFileSync(
    join(productHeroDir, "context", "business-model.md"),
    "# Business model\n\nVIP enterprise accounts drive the majority of ARR.\n"
  );

  return productHeroDir;
}

describe("getTriageVocabulary", () => {
  it("uses config interpolation instead of hardcoded PRD or Feature labels", () => {
    const vocabulary = getTriageVocabulary(githubConfig());

    assert.equal(vocabulary.deliveryUnit, "feature");
    assert.equal(vocabulary.parentUnit, "initiative");
    assert.equal(vocabulary.userTarget, "customer");
  });
});

describe("loadTriageLabelMap", () => {
  /** @type {string} */
  let repoRoot;

  before(() => {
    repoRoot = mkdtempSync(join(tmpdir(), "product-hero-triage-labels-"));
    mkdirSync(join(repoRoot, "docs", "agents"), { recursive: true });
    writeFileSync(
      join(repoRoot, "docs", "agents", "triage-labels.md"),
      readFileSync(
        join(__dirname, "../../docs/agents/triage-labels.md"),
        "utf8"
      )
    );
  });

  after(() => {
    rmSync(repoRoot, { recursive: true, force: true });
  });

  it("loads canonical triage labels from docs/agents/triage-labels.md", () => {
    const labels = loadTriageLabelMap(repoRoot);

    assert.equal(labels.needsTriage, "needs-triage");
    assert.equal(labels.readyForAgent, "ready-for-agent");
    assert.equal(labels.wontfix, "wontfix");
  });
});

describe("normalizeGithubInboxItems and bucketing", () => {
  it("normalizes gh JSON and buckets inbox items oldest first", () => {
    const items = normalizeGithubInboxItems(SAMPLE_GITHUB_INBOX);
    const buckets = bucketInboxItems(items);

    assert.equal(items.length, 3);
    assert.equal(buckets[TRIAGE_BUCKETS.unlabeled].length, 1);
    assert.equal(buckets[TRIAGE_BUCKETS.needsTriage].length, 1);
    assert.equal(buckets[TRIAGE_BUCKETS.needsInfoWithActivity].length, 1);
    assert.equal(buckets[TRIAGE_BUCKETS.needsTriage][0].id, "42");
    assert.equal(
      sortInboxOldestFirst(items)[0].id,
      "61",
      "oldest created item first"
    );
  });

  it("assigns unlabeled bucket when no triage labels are present", () => {
    const items = normalizeGithubInboxItems(SAMPLE_GITHUB_INBOX);
    const unlabeled = items.find((item) => item.id === "61");

    assert.equal(assignInboxBucket(unlabeled), TRIAGE_BUCKETS.unlabeled);
  });
});

describe("buildTrackerInboxReadPlan", () => {
  /** @type {string} */
  let repoRoot;

  before(() => {
    repoRoot = mkdtempSync(join(tmpdir(), "product-hero-triage-read-"));
    mkdirSync(join(repoRoot, "docs", "agents"), { recursive: true });
    writeFileSync(join(repoRoot, "docs", "agents", "issue-tracker.md"), "# GitHub\n");
  });

  after(() => {
    rmSync(repoRoot, { recursive: true, force: true });
  });

  it("builds GitHub inbox read commands first", () => {
    const plan = buildTrackerInboxReadPlan(repoRoot, githubConfig());

    assert.equal(plan.provider, "github");
    assert.equal(plan.readOnly, true);
    assert.match(plan.commands[0], /gh issue list/);
    assert.match(plan.commands[0], /labels/);
  });
});

describe("crossReferenceInboxItem and VIP elevation", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-triage-xref-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("cross-references live specs and roadmap coverage", () => {
    const productHeroDir = sampleProductHeroDir(tempDir);
    const context = loadTriageContext(productHeroDir, githubConfig());
    const items = normalizeGithubInboxItems(SAMPLE_GITHUB_INBOX);
    const ssoItem = items.find((item) => item.id === "42");
    const reference = crossReferenceInboxItem(ssoItem, context);

    assert.equal(reference.coverage, "spec-covered");
    assert.match(reference.matchedSpecPath || "", /enterprise-sso\.md/);
    assert.equal(reference.roadmapSection, "now");
  });

  it("flags VIP-related items using persona and business-model context", () => {
    const productHeroDir = sampleProductHeroDir(tempDir);
    const context = loadTriageContext(productHeroDir, githubConfig());
    const items = normalizeGithubInboxItems(SAMPLE_GITHUB_INBOX);
    const vipItem = items.find((item) => item.id === "61");
    const signals = detectVipSignals(vipItem, context);

    assert.ok(signals.length >= 1);
    assert.match(signals.join(" "), /Globex|VIP/i);
  });
});

describe("buildTriageClassificationRows", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-triage-rows-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("builds classification rows for inbox summary output", () => {
    const productHeroDir = sampleProductHeroDir(tempDir);
    const context = loadTriageContext(productHeroDir, githubConfig());
    const items = normalizeGithubInboxItems(SAMPLE_GITHUB_INBOX);
    const rows = buildTriageClassificationRows(items, context);

    assert.equal(rows.length, 3);
    assert.equal(rows.find((row) => row.id === "42")?.coverage, "spec-covered");
    assert.equal(rows.find((row) => row.id === "61")?.vipElevated, true);
  });
});

describe("formatTriageOutput", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-triage-output-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("prefers Canvas when multiple inbox items are classified", () => {
    const productHeroDir = sampleProductHeroDir(tempDir);
    const result = runTriage({
      config: githubConfig(),
      productHeroDir,
      repoRoot: tempDir,
      inboxItems: SAMPLE_GITHUB_INBOX,
      canvasAvailable: true,
    });

    assert.equal(result.rows.length, 3);
    assert.equal(shouldPreferCanvasForTriage(result.rows.length), true);
    assert.equal(result.output.format, "canvas");
    assert.match(result.output.renderHint || "", /Canvas preferred/i);
  });

  it("falls back to markdown for a single inbox item", () => {
    const productHeroDir = sampleProductHeroDir(tempDir);
    const result = runTriage({
      config: githubConfig(),
      productHeroDir,
      repoRoot: tempDir,
      inboxItems: SAMPLE_GITHUB_INBOX.slice(0, 1),
      canvasAvailable: true,
    });

    assert.equal(result.output.format, "markdown");
    assert.match(result.summary, /Inbox triage summary/);
  });
});

describe("buildTriageLabelHitlPlan", () => {
  it("builds HITL consent rows for triage label mutations", () => {
    const plan = buildTriageLabelHitlPlan(githubConfig(), [
      {
        id: "61",
        ref: "github:61",
        addLabels: ["needs-triage"],
        proposedRole: "needs-triage",
        reason: "Unlabeled VIP inbox item needs maintainer review.",
      },
    ]);

    assert.equal(plan.requiresHitl, true);
    assert.match(plan.consentTable, /Awaiting explicit consent/i);
    assert.match(plan.consentTable, /needs-triage/);
    assert.deepEqual(buildGithubLabelCommands(plan.mutations), [
      'gh issue edit 61 --add-label "needs-triage"',
    ]);

    const relabelCommands = buildGithubLabelCommands([
      {
        id: "42",
        ref: "github:42",
        addLabels: ["ready-for-agent"],
        removeLabels: ["needs-triage"],
        proposedRole: "ready-for-agent",
        reason: "Spec-covered item is ready for implementation.",
      },
    ]);

    assert.deepEqual(relabelCommands, [
      'gh issue edit 42 --add-label "ready-for-agent"',
      'gh issue edit 42 --remove-label "needs-triage"',
    ]);
  });
});

describe("recordTriageLabelMutations", () => {
  it("records approved label mutations without applying them automatically", () => {
    const recorded = recordTriageLabelMutations({
      config: githubConfig(),
      approved: true,
      mutations: [
        {
          id: "61",
          ref: "github:61",
          addLabels: ["needs-triage"],
          proposedRole: "needs-triage",
          reason: "Unlabeled VIP inbox item needs maintainer review.",
        },
      ],
    });

    assert.equal(recorded.approved, true);
    assert.equal(recorded.commands.length, 1);
    assert.match(recorded.commands[0], /gh issue edit 61/);
  });

  it("rejects label mutations without explicit HITL approval", () => {
    assert.throws(
      () =>
        recordTriageLabelMutations({
          config: githubConfig(),
          approved: false,
          mutations: [],
        }),
      /Explicit \[Y\] consent required/
    );
  });
});

describe("buildTriageBrief", () => {
  it("frames triage with config vocabulary, buckets, and HITL boundary", () => {
    const brief = buildTriageBrief(githubConfig());

    assert.match(brief, /feature/);
    assert.match(brief, /unlabeled/i);
    assert.match(brief, /needs-triage/i);
    assert.match(brief, /needs-info/i);
    assert.match(brief, /triage-labels\.md/);
    assert.match(brief, /HITL/i);
    assert.doesNotMatch(brief, /\bPRD\b/);
  });
});

describe("runTriage", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-triage-run-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("runs end-to-end inbox classification with next-skill routing", () => {
    const productHeroDir = sampleProductHeroDir(tempDir);
    const result = runTriage({
      config: githubConfig(),
      productHeroDir,
      repoRoot: tempDir,
      inboxItems: SAMPLE_GITHUB_INBOX,
      canvasAvailable: true,
    });

    assert.equal(result.buckets[TRIAGE_BUCKETS.unlabeled].length, 1);
    assert.ok(result.vipCount >= 1);
    assert.equal(result.nextSkill, NEXT_SKILL_AFTER_TRIAGE);
    assert.match(buildTriageInboxSummaryMarkdown(result.rows, result.buckets), /## Unlabeled/);
  });
});
