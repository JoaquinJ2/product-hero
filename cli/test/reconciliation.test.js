const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  writeFileSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  mkdirSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const { writeDraftSpec, UNASSIGNED_BUCKET } = require("../lib/to-spec");
const {
  ISSUE_DUPLICATE,
  ISSUE_ORPHAN_SPEC,
  ISSUE_ORPHAN_TICKET,
  ISSUE_SPEC_TRACKER_DRIFT,
  ISSUE_UNASSIGNED_STALE,
  UNASSIGNED_MAX_AGE_MS,
  flattenRoadmapItems,
  runBacklogHealthChecks,
  buildDriftTableRows,
  hasReconciliationDrift,
  buildBacklogHealthReport,
  buildSyncDriftTableMarkdown,
  shouldPreferCanvas,
  formatReconciliationOutput,
  buildCanvasRenderHint,
} = require("../lib/reconciliation");
const { runBacklogHealth } = require("../lib/backlog-health");
const { runSync } = require("../lib/sync");

function saasConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

const SAMPLE_ROADMAP = `# Roadmap

## Now (in draft or development)

- [login-sso] parent: acme-corp | spec: specs/draft/acme-corp/login-sso.md | github: 101
- [login-sso] parent: acme-corp | duplicate entry

## Next (queued)

- [billing-portal] parent: acme-corp

## Later (backlog)

## Shipped (live)
`;

describe("flattenRoadmapItems", () => {
  it("parses roadmap entries with section and tracker refs", () => {
    const items = flattenRoadmapItems(SAMPLE_ROADMAP);

    assert.equal(items.filter((item) => item.slug === "login-sso").length, 2);
    assert.equal(items.find((item) => item.slug === "login-sso")?.trackerRefs[0], "github:101");
  });
});

describe("runBacklogHealthChecks", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-reconciliation-health-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("flags duplicates, orphan specs, spec-tracker drift, and stale unassigned", () => {
    const productHeroDir = join(tempDir, "health");
    mkdirSync(productHeroDir, { recursive: true });
    const config = saasConfig();
    config.issue_tracker.provider = "github";
    config.issue_tracker.sync_mode = "hybrid";

    writeFileSync(join(productHeroDir, "roadmap.md"), SAMPLE_ROADMAP, "utf8");

    writeDraftSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Enterprise SSO",
    });

    writeDraftSpec({
      productHeroDir,
      config,
      deliveryUnit: "orphan-feature",
      parentUnit: "acme-corp",
      title: "Orphan Feature",
    });

    writeDraftSpec({
      productHeroDir,
      config,
      deliveryUnit: "stale-unassigned",
      parentUnclear: true,
      title: "Stale Unassigned",
    });

    const stalePath = join(
      productHeroDir,
      "specs/draft/_unassigned/stale-unassigned.md"
    );
    const staleTime = new Date(Date.now() - UNASSIGNED_MAX_AGE_MS - 1000);
    utimesSync(stalePath, staleTime, staleTime);

    const roadmapItems = flattenRoadmapItems(SAMPLE_ROADMAP);
    const { listSpecRecords } = require("../lib/reconciliation");
    const specRecords = listSpecRecords(productHeroDir, config);

    const issues = runBacklogHealthChecks({
      roadmapItems,
      specRecords,
      config,
      trackerIssues: [{ ref: "github:999", status: "open" }],
      nowMs: Date.now(),
    });

    assert.ok(issues.some((issue) => issue.type === ISSUE_DUPLICATE));
    assert.ok(issues.some((issue) => issue.type === ISSUE_ORPHAN_SPEC));
    assert.ok(issues.some((issue) => issue.type === ISSUE_ORPHAN_TICKET));
    assert.ok(issues.some((issue) => issue.type === ISSUE_UNASSIGNED_STALE));
    assert.ok(issues.some((issue) => issue.type === ISSUE_SPEC_TRACKER_DRIFT));
  });
});

describe("buildDriftTableRows and runSync", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-reconciliation-sync-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("produces a three-layer drift table and detects drift", () => {
    const productHeroDir = join(tempDir, "sync");
    mkdirSync(productHeroDir, { recursive: true });
    const config = saasConfig();
    config.issue_tracker.provider = "github";

    writeFileSync(join(productHeroDir, "roadmap.md"), SAMPLE_ROADMAP, "utf8");
    writeDraftSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Enterprise SSO",
    });

    const result = runSync(productHeroDir, config, {
      trackerIssues: [{ ref: "github:101", status: "open" }],
    });

    assert.equal(result.rows.length >= 2, true);
    assert.match(result.table, /Sync drift table/);
    assert.match(result.table, /login-sso/);
    assert.equal(result.driftDetected, true);
    assert.match(result.trackerReadPlan.summary, /read-only/i);
  });
});

describe("Canvas and markdown output", () => {
  it("prefers canvas when available with markdown fallback content", () => {
    const rows = buildDriftTableRows({
      roadmapItems: [],
      specRecords: [],
      config: saasConfig(),
    });
    const markdown = buildSyncDriftTableMarkdown(saasConfig(), rows);
    const hint = buildCanvasRenderHint({ title: "sync drift table", rows });

    assert.equal(shouldPreferCanvas({ canvasAvailable: true }), true);
    assert.equal(shouldPreferCanvas({ canvasAvailable: false }), false);

    const output = formatReconciliationOutput({
      config: saasConfig(),
      markdown,
      canvasHint: hint,
      canvasAvailable: true,
    });

    assert.equal(output.format, "canvas");
    assert.match(output.content, /Sync drift table/);
    assert.match(output.renderHint, /Canvas preferred/i);
  });
});

describe("runBacklogHealth integration", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-backlog-health-run-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("returns a health report without mutating files", () => {
    const productHeroDir = join(tempDir, "run");
    mkdirSync(productHeroDir, { recursive: true });
    const config = saasConfig();

    writeFileSync(join(productHeroDir, "roadmap.md"), SAMPLE_ROADMAP, "utf8");
    writeDraftSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Enterprise SSO",
    });

    const result = runBacklogHealth(productHeroDir, config);

    assert.match(result.report, /Backlog health report/);
    assert.equal(result.healthy, false);
    assert.equal(result.output.format, "markdown");
    assert.match(buildBacklogHealthReport(config, result.issues), /Total issues/);
  });
});
