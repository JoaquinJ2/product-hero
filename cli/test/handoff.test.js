const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  readFileSync,
  mkdtempSync,
  rmSync,
  existsSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const {
  SESSION_STATE_RELATIVE_PATH,
  HIGH_TOKEN_MESSAGE_THRESHOLD,
  HIGH_TOKEN_WARNING,
  NEXT_SKILL_SUGGESTION,
  resolveSessionStatePath,
  shouldWarnHighTokenWindow,
  buildHighTokenWarning,
  buildSessionState,
  writeSessionState,
  readSessionState,
  buildHandoffSummary,
} = require("../lib/handoff");

function sampleConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

const SAMPLE_HANDOFF = {
  activeUnits: [
    {
      deliveryUnit: "enterprise-sso",
      parentUnit: "acme-corp",
      specPath: "specs/draft/acme-corp/enterprise-sso.md",
      status: "in-progress",
    },
  ],
  filesTouched: [".product-hero/specs/draft/acme-corp/enterprise-sso.md"],
  pendingHitl: ["Awaiting [Y] to create GitHub issues for vertical slices."],
  decisionMapNotes: ["Decision map auth-overhaul has 1 open ticket: auth-strategy."],
  openQuestions: ["Confirm SAML vendor shortlist."],
  sessionSummary:
    "Drafted enterprise SSO spec and prepared tracker slices pending HITL approval.",
  nextRecommendedSkill: "/ask-hero",
  chatMessageCount: 12,
};

describe("resolveSessionStatePath", () => {
  it("writes session state under telemetry/", () => {
    assert.equal(resolveSessionStatePath(), SESSION_STATE_RELATIVE_PATH);
    assert.equal(resolveSessionStatePath(), "telemetry/session-state.json");
  });
});

describe("shouldWarnHighTokenWindow", () => {
  it("warns when chat history exceeds the PRD threshold", () => {
    assert.equal(shouldWarnHighTokenWindow(HIGH_TOKEN_MESSAGE_THRESHOLD), false);
    assert.equal(shouldWarnHighTokenWindow(HIGH_TOKEN_MESSAGE_THRESHOLD + 1), true);
  });

  it("builds the standard high-token warning message", () => {
    assert.equal(buildHighTokenWarning(HIGH_TOKEN_MESSAGE_THRESHOLD + 5), HIGH_TOKEN_WARNING);
    assert.equal(buildHighTokenWarning(10), null);
  });
});

describe("buildSessionState", () => {
  it("builds valid English session-state JSON with resumable context", () => {
    const config = sampleConfig();
    const state = buildSessionState({
      config,
      ...SAMPLE_HANDOFF,
    });

    assert.match(state.timestamp, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(state.delivery_unit_label, "feature");
    assert.equal(state.active_units.length, 1);
    assert.equal(state.active_units[0].delivery_unit, "enterprise-sso");
    assert.equal(state.files_touched.length, 1);
    assert.equal(state.pending_hitl.length, 1);
    assert.equal(state.decision_map_notes.length, 1);
    assert.equal(state.session_summary, SAMPLE_HANDOFF.sessionSummary);
    assert.equal(state.next_recommended_skill, "/ask-hero");
    assert.equal(state.high_token_warning, false);
  });

  it("flags high token warnings in the session state", () => {
    const state = buildSessionState({
      config: sampleConfig(),
      ...SAMPLE_HANDOFF,
      chatMessageCount: 42,
    });

    assert.equal(state.high_token_warning, true);
    assert.equal(state.chat_message_count, 42);
  });
});

describe("writeSessionState", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-handoff-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("writes telemetry/session-state.json under .product-hero only", () => {
    const productHeroDir = join(tempDir, ".product-hero");
    const result = writeSessionState({
      productHeroDir,
      config: sampleConfig(),
      ...SAMPLE_HANDOFF,
    });

    const statePath = join(productHeroDir, SESSION_STATE_RELATIVE_PATH);
    assert.equal(existsSync(statePath), true);
    assert.equal(result.sessionStatePath, SESSION_STATE_RELATIVE_PATH);
    assert.equal(result.nextSkill, NEXT_SKILL_SUGGESTION);

    const written = JSON.parse(readFileSync(statePath, "utf8"));
    assert.equal(written.session_summary, SAMPLE_HANDOFF.sessionSummary);
    assert.equal(written.active_units[0].spec_path, SAMPLE_HANDOFF.activeUnits[0].specPath);
  });

  it("creates telemetry files alongside session-state.json", () => {
    const productHeroDir = join(tempDir, "nested", ".product-hero");
    const result = writeSessionState({
      productHeroDir,
      config: sampleConfig(),
      ...SAMPLE_HANDOFF,
    });

    const statePath = join(productHeroDir, SESSION_STATE_RELATIVE_PATH);
    assert.equal(existsSync(statePath), true);
    assert.equal(result.sessionStatePath, SESSION_STATE_RELATIVE_PATH);
    assert.equal(existsSync(join(productHeroDir, "telemetry", "usage-metrics.json")), true);
  });

  it("records high-token gate friction when chat history is long", () => {
    const productHeroDir = join(tempDir, "handoff-token-warning", ".product-hero");
    writeSessionState({
      productHeroDir,
      config: sampleConfig(),
      ...SAMPLE_HANDOFF,
      chatMessageCount: HIGH_TOKEN_MESSAGE_THRESHOLD + 3,
    });

    const metrics = JSON.parse(
      readFileSync(join(productHeroDir, "telemetry", "usage-metrics.json"), "utf8")
    );
    const handoffWarnings = metrics.entries.filter(
      (entry) => entry.event === "high-token-warning" && entry.skill === "/handoff"
    );

    assert.equal(handoffWarnings.length, 1);
  });
});

describe("readSessionState and buildHandoffSummary", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-handoff-read-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("round-trips session state for ask-hero resume hints", () => {
    const productHeroDir = join(tempDir, ".product-hero");
    writeSessionState({
      productHeroDir,
      config: sampleConfig(),
      ...SAMPLE_HANDOFF,
    });

    const loaded = readSessionState(productHeroDir);
    assert.equal(loaded?.active_units.length, 1);
    assert.equal(loaded?.next_recommended_skill, "/ask-hero");

    const summary = buildHandoffSummary(loaded);
    assert.match(summary, /enterprise-sso/i);
    assert.match(summary, /HITL/i);
  });
});
