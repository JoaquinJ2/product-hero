const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const {
  getTier1VipAccounts,
  extractVipKeywords,
  detectVipSignalsInText,
} = require("../lib/vip-context");

function sampleConfig() {
  const config = buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
  config.client_tiers = {
    tier_1_vip: ["Acme Corp"],
    alert_threshold_mrr: 50000,
  };
  return config;
}

describe("getTier1VipAccounts", () => {
  it("reads tier-1 VIP accounts from client_tiers with vip_context fallback", () => {
    assert.deepEqual(getTier1VipAccounts(sampleConfig()), ["Acme Corp"]);

    const legacyConfig = sampleConfig();
    delete legacyConfig.client_tiers;
    legacyConfig.vip_context = { tier_1_vip: ["Legacy VIP"] };

    assert.deepEqual(getTier1VipAccounts(legacyConfig), ["Legacy VIP"]);
  });
});

describe("detectVipSignalsInText", () => {
  it("formats triage and escalate VIP signal labels", () => {
    const context = {
      vipAccounts: ["Acme Corp"],
      vipKeywords: ["enterprise"],
    };

    const triageSignals = detectVipSignalsInText(
      "Acme Corp enterprise admin escalation",
      context,
      { style: "triage" }
    );
    const escalateSignals = detectVipSignalsInText(
      "Acme Corp enterprise admin escalation",
      context,
      { style: "escalate" }
    );

    assert.ok(triageSignals.some((signal) => signal.includes("VIP account match")));
    assert.ok(escalateSignals.some((signal) => signal.startsWith("tier_1_vip:")));
  });
});

describe("extractVipKeywords", () => {
  it("extracts VIP keywords from persona and business-model content", () => {
    const keywords = extractVipKeywords(
      "Enterprise admin for strategic accounts",
      "VIP customers drive ARR"
    );

    assert.ok(keywords.includes("enterprise"));
    assert.ok(keywords.includes("vip"));
    assert.ok(keywords.includes("strategic"));
  });
});
