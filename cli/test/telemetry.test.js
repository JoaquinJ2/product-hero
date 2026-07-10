const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  readFileSync,
  mkdtempSync,
  rmSync,
  existsSync,
  writeFileSync,
  mkdirSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const {
  USAGE_METRICS_RELATIVE_PATH,
  EVOLUTION_BACKLOG_RELATIVE_PATH,
  USAGE_METRICS_SCHEMA_VERSION,
  resolveUsageMetricsPath,
  resolveEvolutionBacklogPath,
  buildEmptyUsageMetrics,
  buildEmptyEvolutionBacklog,
  validateUsageMetrics,
  readUsageMetrics,
  appendUsageMetric,
  appendEvolutionBacklogEntry,
  ensureTelemetryFiles,
  recordHandoffUsageMetric,
  maybeRecordHighTokenGateWarning,
} = require("../lib/telemetry");
const { writeSessionState } = require("../lib/handoff");
const { HIGH_TOKEN_MESSAGE_THRESHOLD } = require("../lib/handoff");

function sampleConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

describe("telemetry paths and empty templates", () => {
  it("resolves usage metrics and evolution backlog under telemetry/", () => {
    assert.equal(resolveUsageMetricsPath(), USAGE_METRICS_RELATIVE_PATH);
    assert.equal(resolveUsageMetricsPath(), "telemetry/usage-metrics.json");
    assert.equal(resolveEvolutionBacklogPath(), EVOLUTION_BACKLOG_RELATIVE_PATH);
    assert.equal(resolveEvolutionBacklogPath(), "telemetry/evolution-backlog.md");
  });

  it("builds documented empty templates", () => {
    const metrics = buildEmptyUsageMetrics();
    assert.equal(metrics.schema_version, USAGE_METRICS_SCHEMA_VERSION);
    assert.deepEqual(metrics.entries, []);

    const backlog = buildEmptyEvolutionBacklog();
    assert.match(backlog, /schema_version:\s*"1\.0"/);
    assert.match(backlog, /# Evolution backlog/);
    assert.match(backlog, /Entry schema/);
  });
});

describe("validateUsageMetrics", () => {
  it("accepts valid empty and populated documents", () => {
    const empty = validateUsageMetrics(buildEmptyUsageMetrics());
    assert.equal(empty.valid, true);

    const populated = validateUsageMetrics({
      schema_version: USAGE_METRICS_SCHEMA_VERSION,
      entries: [
        {
          id: "handoff-2026-07-10T10:00:00.000Z",
          timestamp: "2026-07-10T10:00:00.000Z",
          skill: "/ph-handoff",
          event: "session-compressed",
          outcome: "success",
          metadata: { active_unit_count: 1 },
        },
      ],
    });
    assert.equal(populated.valid, true);
  });

  it("rejects invalid schema versions and missing required fields", () => {
    const badVersion = validateUsageMetrics({
      schema_version: "9.9",
      entries: [],
    });
    assert.equal(badVersion.valid, false);

    const missingSkill = validateUsageMetrics({
      schema_version: USAGE_METRICS_SCHEMA_VERSION,
      entries: [{ timestamp: "2026-07-10T10:00:00.000Z", event: "x", outcome: "success" }],
    });
    assert.equal(missingSkill.valid, false);
  });
});

describe("appendUsageMetric", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-telemetry-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("appends structured English entries to usage-metrics.json", () => {
    const productHeroDir = join(tempDir, "append-metric");
    ensureTelemetryFiles(productHeroDir);

    const result = appendUsageMetric({
      productHeroDir,
      entry: {
        skill: "/ph-handoff",
        event: "session-compressed",
        outcome: "success",
        metadata: { active_unit_count: 2 },
      },
      timestamp: "2026-07-10T10:15:00.000Z",
    });

    assert.equal(result.entryCount, 1);
    assert.match(result.entryId, /ph-handoff-2026-07-10T10:15:00.000Z/);

    const metricsPath = join(productHeroDir, USAGE_METRICS_RELATIVE_PATH);
    const written = JSON.parse(readFileSync(metricsPath, "utf8"));
    assert.equal(written.entries.length, 1);
    assert.equal(written.entries[0].skill, "/ph-handoff");
    assert.equal(written.entries[0].outcome, "success");
    assert.equal(written.entries[0].metadata.active_unit_count, 2);

    const validation = validateUsageMetrics(written);
    assert.equal(validation.valid, true);
  });

  it("preserves prior entries on subsequent appends", () => {
    const productHeroDir = join(tempDir, "append-twice");
    ensureTelemetryFiles(productHeroDir);

    appendUsageMetric({
      productHeroDir,
      entry: {
        skill: "/ph-handoff",
        event: "session-compressed",
        outcome: "success",
      },
      timestamp: "2026-07-10T10:00:00.000Z",
    });
    appendUsageMetric({
      productHeroDir,
      entry: {
        skill: "precondition-gate",
        event: "high-token-warning",
        outcome: "warned",
        metadata: { chat_message_count: 35 },
      },
      timestamp: "2026-07-10T11:00:00.000Z",
    });

    const metrics = readUsageMetrics(productHeroDir);
    assert.equal(metrics.entries.length, 2);
  });
});

describe("appendEvolutionBacklogEntry", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-evolution-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("appends friction signals in English to evolution-backlog.md", () => {
    const productHeroDir = join(tempDir, "append-friction");
    ensureTelemetryFiles(productHeroDir);

    const result = appendEvolutionBacklogEntry({
      productHeroDir,
      entry: {
        slug: "high-token-window",
        signal: "gate-warning",
        skill: "precondition-gate",
        summary:
          "Chat history exceeded 30 messages; user was warned to run /ph-handoff.",
        metadata: { chat_message_count: 35 },
      },
      timestamp: "2026-07-10T12:00:00.000Z",
    });

    assert.match(result.entryHeading, /high-token-window/);

    const backlogPath = join(productHeroDir, EVOLUTION_BACKLOG_RELATIVE_PATH);
    const written = readFileSync(backlogPath, "utf8");
    assert.match(written, /## 2026-07-10T12:00:00.000Z — high-token-window/);
    assert.match(written, /\*\*signal\*\*: gate-warning/);
    assert.match(written, /\*\*skill\*\*: precondition-gate/);
    assert.match(written, /run \/ph-handoff/);
    assert.match(written, /\*\*chat_message_count\*\*: 35/);
    assert.match(written, /updated: 2026-07-10T12:00:00.000Z/);
  });
});

describe("ensureTelemetryFiles", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-telemetry-scaffold-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("creates valid empty telemetry files without overwriting existing data", () => {
    const productHeroDir = join(tempDir, "scaffold");
    const created = ensureTelemetryFiles(productHeroDir);

    assert.equal(created.usageMetricsCreated, true);
    assert.equal(created.evolutionBacklogCreated, true);
    assert.ok(existsSync(join(productHeroDir, USAGE_METRICS_RELATIVE_PATH)));
    assert.ok(existsSync(join(productHeroDir, EVOLUTION_BACKLOG_RELATIVE_PATH)));

    const metricsPath = join(productHeroDir, USAGE_METRICS_RELATIVE_PATH);
    writeFileSync(
      metricsPath,
      JSON.stringify({
        schema_version: USAGE_METRICS_SCHEMA_VERSION,
        entries: [
          {
            id: "keep-me",
            timestamp: "2026-07-10T09:00:00.000Z",
            skill: "/ph-handoff",
            event: "session-compressed",
            outcome: "success",
          },
        ],
      })
    );

    const second = ensureTelemetryFiles(productHeroDir);
    assert.equal(second.usageMetricsCreated, false);
    assert.equal(JSON.parse(readFileSync(metricsPath, "utf8")).entries[0].id, "keep-me");
  });
});

describe("handoff telemetry integration", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-handoff-telemetry-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("records a usage metric when handoff compresses a session", () => {
    const productHeroDir = join(tempDir, "handoff-metric");
    ensureTelemetryFiles(productHeroDir);

    const sessionState = {
      timestamp: "2026-07-10T13:00:00.000Z",
      active_units: [{ delivery_unit: "sso", parent_unit: "acme" }],
      pending_hitl: [],
      session_summary: "Compressed session for enterprise SSO work.",
      chat_message_count: 12,
      high_token_warning: false,
    };

    const result = recordHandoffUsageMetric({ productHeroDir, sessionState });
    assert.equal(result.recorded, true);

    const metrics = readUsageMetrics(productHeroDir);
    assert.equal(metrics.entries.length, 1);
    assert.equal(metrics.entries[0].skill, "/ph-handoff");
    assert.equal(metrics.entries[0].event, "session-compressed");
    assert.equal(metrics.entries[0].metadata.active_unit_count, 1);
  });

  it("writeSessionState appends a verifiable handoff metric row", () => {
    const productHeroDir = join(tempDir, "write-session-telemetry");
    mkdirSync(productHeroDir, { recursive: true });

    writeSessionState({
      productHeroDir,
      config: sampleConfig(),
      sessionSummary: "Drafted spec and prepared tracker slices.",
      activeUnits: [{ deliveryUnit: "billing-v2", parentUnit: "platform" }],
      chatMessageCount: 8,
    });

    const metrics = readUsageMetrics(productHeroDir);
    assert.equal(metrics.entries.length, 1);
    assert.equal(metrics.entries[0].skill, "/ph-handoff");
    assert.equal(metrics.entries[0].outcome, "success");
  });

  it("records gate friction when chat history exceeds the threshold", () => {
    const productHeroDir = join(tempDir, "gate-warning");
    ensureTelemetryFiles(productHeroDir);

    const result = maybeRecordHighTokenGateWarning({
      productHeroDir,
      chatMessageCount: HIGH_TOKEN_MESSAGE_THRESHOLD + 5,
    });

    assert.equal(result.recorded, true);
    assert.match(result.warning || "", /Consider \/ph-handoff/);

    const backlog = readFileSync(
      join(productHeroDir, EVOLUTION_BACKLOG_RELATIVE_PATH),
      "utf8"
    );
    assert.match(backlog, /high-token-window/);
    assert.match(backlog, /gate-warning/);

    const metrics = readUsageMetrics(productHeroDir);
    assert.equal(metrics.entries.length, 1);
    assert.equal(metrics.entries[0].event, "high-token-warning");
    assert.equal(metrics.entries[0].skill, "/ph-handoff");
  });

  it("records gate friction with an explicit source skill", () => {
    const productHeroDir = join(tempDir, "gate-warning-source");
    ensureTelemetryFiles(productHeroDir);

    maybeRecordHighTokenGateWarning({
      productHeroDir,
      chatMessageCount: HIGH_TOKEN_MESSAGE_THRESHOLD + 1,
      sourceSkill: "precondition-gate",
    });

    const metrics = readUsageMetrics(productHeroDir);
    assert.equal(metrics.entries[0].skill, "precondition-gate");
  });

  it("does not record gate friction below the threshold", () => {
    const productHeroDir = join(tempDir, "no-gate-warning");
    ensureTelemetryFiles(productHeroDir);

    const result = maybeRecordHighTokenGateWarning({
      productHeroDir,
      chatMessageCount: HIGH_TOKEN_MESSAGE_THRESHOLD,
    });

    assert.equal(result.recorded, false);
    assert.equal(result.warning, null);
    assert.equal(readUsageMetrics(productHeroDir).entries.length, 0);
  });
});
