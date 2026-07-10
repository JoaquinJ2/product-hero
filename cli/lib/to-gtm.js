const { readFileSync, existsSync, readdirSync } = require("fs");
const { join } = require("path");
const { getConfigValue, interpolate } = require("./interpolate");
const {
  parseSpecFrontmatter,
  findLiveSpec,
  toSlug,
} = require("./to-spec");
const { buildHitlConsentTable } = require("./to-tickets");

const NEXT_SKILL_AFTER_GTM = "/ph-handoff";

/**
 * @param {Record<string, unknown>} config
 * @returns {{
 *   deliveryUnit: string,
 *   parentUnit: string,
 *   userTarget: string,
 *   specDocumentName: string
 * }}
 */
function getGtmVocabulary(config) {
  return {
    deliveryUnit:
      getConfigValue(config, "core_entities.delivery_unit") || "delivery unit",
    parentUnit:
      getConfigValue(config, "core_entities.parent_unit") || "parent unit",
    userTarget: getConfigValue(config, "vocabulary.user_target") || "user",
    specDocumentName:
      getConfigValue(config, "vocabulary.spec_document_name") || "spec",
  };
}

/**
 * @param {string} specContent
 * @param {string} heading
 * @returns {string}
 */
function extractSpecSection(specContent, heading) {
  const match = specContent.match(
    new RegExp(`## ${heading}\\n([\\s\\S]*?)(?=\\n## |\\s*$)`)
  );

  return match ? match[1].trim() : "";
}

/**
 * @param {string} specContent
 * @returns {string[]}
 */
function parseUserStories(specContent) {
  const body = extractSpecSection(specContent, "User Stories");
  if (!body) {
    return [];
  }

  return body
    .split("\n")
    .map((line) => line.replace(/^\d+\.\s*/, "").trim())
    .filter(Boolean);
}

/**
 * @param {string} specContent
 * @returns {string[]}
 */
function parseAcceptanceCriteria(specContent) {
  const body = extractSpecSection(specContent, "Acceptance Criteria");
  if (!body) {
    return [];
  }

  return [...body.matchAll(/^- \[[ x]\]\s*(.+)$/gm)].map((item) => item[1].trim());
}

/**
 * @param {string} specContent
 * @returns {string}
 */
function parseSpecTitle(specContent) {
  const match = specContent.match(/^# [^\n:]+:\s*(.+)$/m);
  return match ? match[1].trim() : "";
}

/**
 * @param {string} pdrContent
 * @returns {string}
 */
function parsePdrClosureRationale(pdrContent) {
  const match = pdrContent.match(/## Closure rationale\n([\s\S]*?)(?=\n## |\s*$)/);
  return match ? match[1].trim() : "";
}

/**
 * @param {string} specContent
 */
function assertLiveSpecReady(specContent) {
  const parsed = parseSpecFrontmatter(specContent);
  if (parsed.status !== "live") {
    throw new Error(
      "GTM materials require a live spec. Run /ph-ship-spec before /ph-to-gtm."
    );
  }
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @param {string} deliveryUnit
 * @param {string | null | undefined} pdrRelativePath
 * @returns {{ relativePath: string, content: string } | null}
 */
function findPdrForDeliveryUnit(
  productHeroDir,
  config,
  deliveryUnit,
  pdrRelativePath = null
) {
  if (pdrRelativePath) {
    const absolutePath = join(productHeroDir, pdrRelativePath);
    if (existsSync(absolutePath)) {
      return {
        relativePath: pdrRelativePath,
        content: readFileSync(absolutePath, "utf8"),
      };
    }
  }

  const decisionsFolder =
    getConfigValue(config, "folder_mapping.decisions") || "decisions";
  const decisionsDir = join(productHeroDir, decisionsFolder);
  if (!existsSync(decisionsDir)) {
    return null;
  }

  const slug = toSlug(deliveryUnit);
  for (const fileName of readdirSync(decisionsDir)) {
    if (!/^PDR-\d+\.md$/.test(fileName)) {
      continue;
    }

    const relativePath = `${decisionsFolder}/${fileName}`;
    const content = readFileSync(join(productHeroDir, relativePath), "utf8");
    if (
      new RegExp(`# PDR-\\d+: ${slug}\\b`).test(content) ||
      content.includes(`Delivery unit: ${slug}`)
    ) {
      return { relativePath, content };
    }
  }

  return null;
}

/**
 * @param {{
 *   specContent: string,
 *   liveSpecPath: string,
 *   pdrContent?: string | null,
 *   pdrPath?: string | null,
 *   shipDate?: string | null
 * }} options
 * @returns {{
 *   title: string,
 *   deliverySlug: string,
 *   parentSlug: string,
 *   problemStatement: string,
 *   solution: string,
 *   userStories: string[],
 *   acceptanceCriteria: string[],
 *   closureRationale: string,
 *   liveSpecPath: string,
 *   pdrPath: string | null,
 *   shipDate: string | null
 * }}
 */
function extractGtmSourceMaterial(options) {
  const parsed = parseSpecFrontmatter(options.specContent);
  const deliverySlug = parsed.delivery_unit
    ? String(parsed.delivery_unit)
    : "";
  const parentSlug = parsed.parent_unit ? String(parsed.parent_unit) : "";

  return {
    title: parseSpecTitle(options.specContent) || deliverySlug,
    deliverySlug,
    parentSlug,
    problemStatement: extractSpecSection(options.specContent, "Problem Statement"),
    solution: extractSpecSection(options.specContent, "Solution"),
    userStories: parseUserStories(options.specContent),
    acceptanceCriteria: parseAcceptanceCriteria(options.specContent),
    closureRationale: options.pdrContent
      ? parsePdrClosureRationale(options.pdrContent)
      : "",
    liveSpecPath: options.liveSpecPath,
    pdrPath: options.pdrPath ?? null,
    shipDate: options.shipDate ?? null,
  };
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @param {string} deliveryUnit
 * @param {{ pdrRelativePath?: string | null, shipDate?: string | null }} [options]
 * @returns {{
 *   liveSpecPath: string,
 *   liveSpecContent: string,
 *   pdrPath: string | null,
 *   pdrContent: string | null,
 *   source: ReturnType<typeof extractGtmSourceMaterial>,
 *   readOnly: true
 * }}
 */
function loadGtmContext(productHeroDir, config, deliveryUnit, options = {}) {
  const live = findLiveSpec(productHeroDir, config, deliveryUnit);
  if (!live) {
    throw new Error(
      `No live spec found for delivery unit: ${toSlug(deliveryUnit)}. Run /ph-ship-spec first.`
    );
  }

  assertLiveSpecReady(live.content);

  const pdr = findPdrForDeliveryUnit(
    productHeroDir,
    config,
    deliveryUnit,
    options.pdrRelativePath
  );

  const source = extractGtmSourceMaterial({
    specContent: live.content,
    liveSpecPath: live.relativePath,
    pdrContent: pdr?.content ?? null,
    pdrPath: pdr?.relativePath ?? null,
    shipDate: options.shipDate ?? null,
  });

  return {
    liveSpecPath: live.relativePath,
    liveSpecContent: live.content,
    pdrPath: pdr?.relativePath ?? null,
    pdrContent: pdr?.content ?? null,
    source,
    readOnly: true,
  };
}

/**
 * @param {Record<string, unknown>} config
 * @param {{ liveSpecPath: string, deliveryUnit: string }} context
 * @returns {string}
 */
function buildGtmBrief(config, context) {
  const vocabulary = getGtmVocabulary(config);

  return [
    `# Generate GTM materials for ${vocabulary.deliveryUnit}: ${toSlug(context.deliveryUnit)}`,
    "",
    `Read the live ${vocabulary.specDocumentName} at \`${context.liveSpecPath}\` and any linked PDR.`,
    "Produce customer-facing copy in English using config vocabulary — never hardcode static product terms.",
    "",
    "Deliver three sections: public changelog entry, sales brief, and marketing copy.",
    "Present materials in chat for copy-paste. Do not publish externally without HITL.",
    "",
  ].join("\n");
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   source: ReturnType<typeof extractGtmSourceMaterial>
 * }} options
 * @returns {string}
 */
function buildChangelogEntry(options) {
  const vocabulary = getGtmVocabulary(options.config);
  const highlights = options.source.acceptanceCriteria.slice(0, 3).map((item) => `- ${item}`);

  return [
    `### ${options.source.title}`,
    options.source.shipDate ? `**Ship date:** ${options.source.shipDate}` : "",
    "",
    "#### What's new",
    highlights.length > 0 ? highlights.join("\n") : "- See live spec for full details.",
    "",
    "#### Why it matters",
    options.source.closureRationale || options.source.problemStatement || "Improves value for customers.",
    "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   source: ReturnType<typeof extractGtmSourceMaterial>
 * }} options
 * @returns {string}
 */
function buildSalesBrief(options) {
  const vocabulary = getGtmVocabulary(options.config);
  const stories = options.source.userStories.map((story) => `- ${story}`).join("\n");

  return [
    `**${vocabulary.deliveryUnit}:** ${options.source.title}`,
    `**${vocabulary.parentUnit}:** ${options.source.parentSlug}`,
    "",
    "### Problem",
    options.source.problemStatement || "See live spec.",
    "",
    "### Solution",
    options.source.solution || "See live spec.",
    "",
    `### Value for the ${vocabulary.userTarget}`,
    stories || `- Helps the ${vocabulary.userTarget} complete the workflow faster.`,
    "",
    "### Talk track",
    options.source.closureRationale ||
      `This ${vocabulary.deliveryUnit} is now live and ready for customer conversations.`,
    "",
  ].join("\n");
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   source: ReturnType<typeof extractGtmSourceMaterial>
 * }} options
 * @returns {string}
 */
function buildMarketingCopy(options) {
  const vocabulary = getGtmVocabulary(options.config);
  const headline = `Now live: ${options.source.title}`;
  const bullets = options.source.acceptanceCriteria
    .slice(0, 4)
    .map((item) => `✓ ${item}`)
    .join("\n");

  return [
    `**Headline:** ${headline}`,
    "",
    "**Body copy:**",
    `${options.source.solution || options.source.problemStatement} Built for every ${vocabulary.userTarget}.`,
    "",
    "**Proof points:**",
    bullets || `✓ New ${vocabulary.deliveryUnit} available under ${options.source.parentSlug}.`,
    "",
    "**CTA:**",
    `Learn how this ${vocabulary.deliveryUnit} helps your team — ask for a walkthrough.`,
    "",
  ].join("\n");
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   source: ReturnType<typeof extractGtmSourceMaterial>
 * }} options
 * @returns {string}
 */
function buildGtmMaterialsDocument(options) {
  const vocabulary = getGtmVocabulary(options.config);
  const deliverySlug = options.source.deliverySlug || toSlug(options.source.title);

  return [
    `# Go-to-market materials: ${deliverySlug}`,
    "",
    `Derived from live ${vocabulary.specDocumentName} (\`${options.source.liveSpecPath}\`).`,
    options.source.pdrPath ? `PDR: \`${options.source.pdrPath}\`` : "",
    "",
    "## Public changelog",
    buildChangelogEntry(options),
    "",
    "## Sales brief",
    buildSalesBrief(options),
    "",
    "## Marketing copy",
    buildMarketingCopy(options),
    "",
    "## Recommended next step",
    NEXT_SKILL_AFTER_GTM,
    "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * @param {Record<string, unknown>} config
 * @returns {{
 *   requiresHitl: true,
 *   readOnly: true,
 *   summary: string,
 *   consentTable: string
 * }}
 */
function buildExternalPublishHitlPlan(config) {
  const vocabulary = getGtmVocabulary(config);
  const rows = [
    {
      action: "Publish changelog",
      ticketId: "changelog",
      proposedChange: "Post public changelog entry to customer-facing release notes.",
      strategicReason: `Announce shipped ${vocabulary.deliveryUnit} to customers.`,
    },
    {
      action: "Share sales brief",
      ticketId: "sales-enablement",
      proposedChange: "Distribute sales brief to revenue team channels.",
      strategicReason: "Equip sales with launch positioning.",
    },
    {
      action: "Publish marketing copy",
      ticketId: "marketing",
      proposedChange: "Publish marketing copy to web, email, or social channels.",
      strategicReason: "Drive awareness for the live launch.",
    },
  ];

  return {
    requiresHitl: true,
    readOnly: true,
    summary: interpolate(
      "External publishing for this {{core_entities.delivery_unit}} requires explicit HITL. GTM drafts are read-only until the user approves channel updates.",
      config
    ),
    consentTable: buildHitlConsentTable({
      platform: "customer-facing channels",
      rows,
    }),
  };
}

/**
 * @param {string} content
 * @returns {{
 *   deliveryUnit: string,
 *   hasChangelog: boolean,
 *   hasSalesBrief: boolean,
 *   hasMarketingCopy: boolean,
 *   nextSkill: string
 * }}
 */
function parseGtmMaterialsDocument(content) {
  const titleMatch = content.match(/^# Go-to-market materials:\s*(.+)$/m);
  const nextSkillMatch = content.match(/## Recommended next step\n(.+)$/m);

  return {
    deliveryUnit: titleMatch ? titleMatch[1].trim() : "",
    hasChangelog: /## Public changelog/.test(content),
    hasSalesBrief: /## Sales brief/.test(content),
    hasMarketingCopy: /## Marketing copy/.test(content),
    nextSkill: nextSkillMatch ? nextSkillMatch[1].trim() : NEXT_SKILL_AFTER_GTM,
  };
}

module.exports = {
  NEXT_SKILL_AFTER_GTM,
  getGtmVocabulary,
  extractSpecSection,
  parseUserStories,
  parseAcceptanceCriteria,
  assertLiveSpecReady,
  findPdrForDeliveryUnit,
  extractGtmSourceMaterial,
  loadGtmContext,
  buildGtmBrief,
  buildChangelogEntry,
  buildSalesBrief,
  buildMarketingCopy,
  buildGtmMaterialsDocument,
  buildExternalPublishHitlPlan,
  parseGtmMaterialsDocument,
};
