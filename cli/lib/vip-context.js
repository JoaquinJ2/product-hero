/**
 * @param {Record<string, unknown>} config
 * @returns {string[]}
 */
function getTier1VipAccounts(config) {
  const clientTiers = config.client_tiers;
  if (
    clientTiers &&
    typeof clientTiers === "object" &&
    Array.isArray(clientTiers.tier_1_vip)
  ) {
    return clientTiers.tier_1_vip.filter((entry) => typeof entry === "string");
  }

  const vipContext = config.vip_context;
  if (
    vipContext &&
    typeof vipContext === "object" &&
    Array.isArray(vipContext.tier_1_vip)
  ) {
    return vipContext.tier_1_vip.filter((entry) => typeof entry === "string");
  }

  return [];
}

/**
 * @param {string | null} personasContent
 * @param {string | null} businessModelContent
 * @returns {string[]}
 */
function extractVipKeywords(personasContent, businessModelContent) {
  const keywords = new Set(["vip", "enterprise", "strategic account"]);
  const corpus = `${personasContent || ""}\n${businessModelContent || ""}`.toLowerCase();

  if (/\benterprise\b/.test(corpus)) {
    keywords.add("enterprise");
  }
  if (/\bvip\b/.test(corpus)) {
    keywords.add("vip");
  }
  if (/\bstrategic\b/.test(corpus)) {
    keywords.add("strategic");
  }

  return [...keywords];
}

/**
 * @param {string} haystack
 * @param {{
 *   vipAccounts: string[],
 *   vipKeywords: string[]
 * }} context
 * @param {{ style?: "triage" | "escalate" }} [options]
 * @returns {string[]}
 */
function detectVipSignalsInText(haystack, context, options = {}) {
  const normalizedHaystack = haystack.toLowerCase();
  const style = options.style || "triage";
  /** @type {string[]} */
  const signals = [];

  for (const account of context.vipAccounts) {
    if (normalizedHaystack.includes(account.toLowerCase())) {
      signals.push(
        style === "escalate"
          ? `tier_1_vip:${account}`
          : `VIP account match: ${account}`
      );
    }
  }

  for (const keyword of context.vipKeywords) {
    if (normalizedHaystack.includes(keyword.toLowerCase())) {
      signals.push(
        style === "escalate"
          ? `keyword:${keyword}`
          : `VIP keyword match: ${keyword}`
      );
    }
  }

  return [...new Set(signals)];
}

module.exports = {
  getTier1VipAccounts,
  extractVipKeywords,
  detectVipSignalsInText,
};
