const {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
} = require("fs");
const { join, dirname } = require("path");
const { getConfigValue, interpolate } = require("./interpolate");
const {
  UNASSIGNED_BUCKET,
  toSlug,
  getSpecFolders,
  parseSpecFrontmatter,
  buildSpecFrontmatter,
} = require("./to-spec");
const {
  findDraftSpec,
  parseEmbeddedVerticalSlices,
  isMdOnlyMode,
  getIssueTrackerProvider,
  buildHitlConsentTable,
  removeVerticalSlicesSection,
} = require("./to-tickets");
const {
  summarizeSpecReview,
  assertShipAllowed,
} = require("./review-spec");
const { assertProductHeroWritePath } = require("./glossary");

const NEXT_SKILL_AFTER_SHIP = "/ph-to-gtm";

/**
 * @param {string} draftRelativePath
 * @param {string} draftContent
 */
function assertParentAssigned(draftRelativePath, draftContent) {
  const parsed = parseSpecFrontmatter(draftContent);
  const parentSlug = parsed.parent_unit ? String(parsed.parent_unit) : "";

  if (
    draftRelativePath.includes(`/${UNASSIGNED_BUCKET}/`) ||
    parentSlug === UNASSIGNED_BUCKET
  ) {
    throw new Error(
      "Cannot ship: parent unit is unassigned. Assign a parent via /ph-to-spec before running /ph-ship-spec."
    );
  }
}

/**
 * @param {{
 *   reviewSummary?: ReturnType<typeof summarizeSpecReview>,
 *   reviewFindings?: Array<{ status: string, resolution?: string }>
 * }} options
 */
function assertReviewGatePassed(options) {
  if (options.reviewSummary) {
    assertShipAllowed(options.reviewSummary);
    return;
  }

  if (options.reviewFindings) {
    assertShipAllowed(summarizeSpecReview(options.reviewFindings));
    return;
  }

  throw new Error(
    "Successful /ph-review-spec is required before /ph-ship-spec. Provide reviewSummary or reviewFindings from a passing review."
  );
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function allocateNextPdrNumber(productHeroDir, config) {
  const decisionsFolder =
    getConfigValue(config, "folder_mapping.decisions") || "decisions";
  const decisionsDir = join(productHeroDir, decisionsFolder);

  if (!existsSync(decisionsDir)) {
    return "001";
  }

  const numbers = readdirSync(decisionsDir)
    .map((fileName) => fileName.match(/^PDR-(\d+)\.md$/))
    .filter(Boolean)
    .map((match) => Number(match[1]));

  const next = numbers.length > 0 ? Math.max(...numbers) + 1 : 1;
  return String(next).padStart(3, "0");
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function resolveDecisionsFolder(config) {
  return getConfigValue(config, "folder_mapping.decisions") || "decisions";
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   pdrNumber: string,
 *   deliveryUnit: string,
 *   parentUnit: string,
 *   closureRationale: string,
 *   liveSpecPath: string,
 *   draftSpecPath: string,
 *   shipDate: string
 * }} options
 * @returns {string}
 */
function buildPdrDocument(options) {
  const rationale = options.closureRationale.trim();
  if (!rationale) {
    throw new Error("closureRationale is required for PDR creation.");
  }

  const deliveryUnit =
    getConfigValue(options.config, "core_entities.delivery_unit") || "delivery unit";
  const parentUnit =
    getConfigValue(options.config, "core_entities.parent_unit") || "parent unit";
  const strategicDecision =
    getConfigValue(options.config, "core_entities.strategic_decision") ||
    "product decision record";

  const deliverySlug = toSlug(options.deliveryUnit);
  const parentSlug = toSlug(options.parentUnit);

  return [
    `# PDR-${options.pdrNumber}: ${deliverySlug}`,
    "",
    `Immutable ${strategicDecision} for this ${deliveryUnit} close.`,
    "",
    "## Summary",
    `- Delivery unit: ${deliverySlug}`,
    `- Parent unit: ${parentSlug}`,
    `- Shipped: ${options.shipDate}`,
    `- Live spec: \`${options.liveSpecPath}\``,
    `- Draft origin: \`${options.draftSpecPath}\``,
    "",
    "## Closure rationale",
    rationale,
    "",
    "## Linked artifacts",
    `- Live spec: \`${options.liveSpecPath}\``,
    `- Draft origin: \`${options.draftSpecPath}\``,
    "",
  ].join("\n");
}

/**
 * @param {string} draftContent
 * @returns {string}
 */
function promoteSpecContentToLive(draftContent) {
  const parsed = parseSpecFrontmatter(draftContent);
  const today = new Date().toISOString().slice(0, 10);
  const updatedFrontmatter = buildSpecFrontmatter({
    ...parsed,
    status: "live",
    updated: today,
  });

  let promoted = draftContent.replace(/^---\r?\n[\s\S]*?\r?\n---/, updatedFrontmatter);
  if (parseEmbeddedVerticalSlices(promoted).length > 0) {
    promoted = removeVerticalSlicesSection(promoted);
  }

  return promoted;
}

/**
 * @param {string} draftRelativePath
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function resolveLivePathFromDraft(draftRelativePath, config) {
  const { delivery_specs_draft, delivery_specs_live } = getSpecFolders(config);
  if (!draftRelativePath.startsWith(`${delivery_specs_draft}/`)) {
    throw new Error(`Draft spec path must start with ${delivery_specs_draft}/.`);
  }

  return draftRelativePath.replace(
    `${delivery_specs_draft}/`,
    `${delivery_specs_live}/`
  );
}

/**
 * @param {string} roadmapContent
 * @param {{
 *   deliveryUnit: string,
 *   parentUnit: string,
 *   shipDate: string,
 *   pdrPath: string,
 *   liveSpecPath: string
 * }} options
 * @returns {string}
 */
function promoteRoadmapNowToShipped(roadmapContent, options) {
  const slug = toSlug(options.deliveryUnit);
  const parentSlug = toSlug(options.parentUnit);
  const entryPattern = new RegExp(
    `^- \\[${slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\][^\n]*\n?`,
    "m"
  );

  const nowMatch = roadmapContent.match(
    /## Now \(in draft or development\)([\s\S]*?)(?=## |\s*$)/
  );

  if (!nowMatch) {
    return roadmapContent;
  }

  const nowSection = nowMatch[1];
  const entryMatch = nowSection.match(entryPattern);
  if (!entryMatch) {
    return roadmapContent;
  }

  const shippedEntry = `- [${slug}] parent: ${parentSlug} | shipped: ${options.shipDate} | PDR: ${options.pdrPath} | spec: ${options.liveSpecPath}`;
  const nowWithoutEntry = nowSection.replace(entryPattern, "");
  const shippedMatch = roadmapContent.match(/## Shipped \(live\)([\s\S]*?)(?=## |\s*$)/);
  const shippedBody = shippedMatch ? shippedMatch[1] : "\n\n";
  const shippedWithEntry = `${shippedBody.trimEnd()}\n${shippedEntry}\n`;

  let updated = roadmapContent.replace(
    /## Now \(in draft or development\)([\s\S]*?)(?=## |\s*$)/,
    `## Now (in draft or development)${nowWithoutEntry}`
  );

  updated = updated.replace(
    /## Shipped \(live\)([\s\S]*?)(?=## |\s*$)/,
    `## Shipped (live)\n\n${shippedWithEntry.trim()}\n`
  );

  return updated;
}

/**
 * @param {Record<string, unknown>} config
 * @param {string[]} trackerRefs
 * @returns {{
 *   requiresHitl: boolean,
 *   summary: string,
 *   consentTable: string | null
 * }}
 */
function buildTrackerShipHitlPlan(config, trackerRefs) {
  if (isMdOnlyMode(config)) {
    return {
      requiresHitl: false,
      summary: "md-only mode: no external tracker status changes required.",
      consentTable: null,
    };
  }

  if (!Array.isArray(trackerRefs) || trackerRefs.length === 0) {
    return {
      requiresHitl: false,
      summary: interpolate(
        "Connected tracker ({{issue_tracker.provider}}) has no tracker_refs on this spec. Ship proceeds without tracker mutations.",
        config
      ),
      consentTable: null,
    };
  }

  const provider = getIssueTrackerProvider(config);
  const rows = trackerRefs.map((ref) => ({
    action: "Close issue",
    ticketId: ref,
    proposedChange: "Mark issue Done / Closed after successful ship.",
    strategicReason: "Delivery unit promoted to live spec.",
  }));

  return {
    requiresHitl: true,
    summary: interpolate(
      "Connected tracker ({{issue_tracker.provider}}) status changes require explicit HITL before /ph-ship-spec mutates external issues.",
      config
    ),
    consentTable: buildHitlConsentTable({
      platform: provider === "github" ? "GitHub" : provider,
      rows,
    }),
  };
}

/**
 * @param {Record<string, unknown>} config
 * @param {{ deliveryUnit: string, draftSpecPath: string }} context
 * @returns {string}
 */
function buildShipSpecBrief(config, context) {
  const deliveryUnit =
    getConfigValue(config, "core_entities.delivery_unit") || "delivery unit";
  const parentUnit =
    getConfigValue(config, "core_entities.parent_unit") || "parent unit";
  const strategicDecision =
    getConfigValue(config, "core_entities.strategic_decision") ||
    "product decision record";

  return [
    `# Ship ${deliveryUnit}: draft → live`,
    "",
    `Promote \`${context.draftSpecPath}\` to live, create an immutable PDR (${strategicDecision}), and move the roadmap entry Now → Shipped.`,
    "",
    "Prerequisites:",
    "- `/ph-review-spec` must pass with no gaps or unresolved deviations.",
    `- Parent ${parentUnit} must be assigned (not \`${UNASSIGNED_BUCKET}/\`).`,
    "",
    "After promotion, run `/ph-to-gtm` for launch materials.",
    "Present tracker status HITL consent before closing external issues.",
    "",
  ].join("\n");
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   deliveryUnit: string,
 *   closureRationale: string,
 *   reviewSummary?: ReturnType<typeof summarizeSpecReview>,
 *   reviewFindings?: Array<{ status: string, resolution?: string }>,
 *   shipDate?: string
 * }} options
 * @returns {{
 *   liveRelativePath: string,
 *   pdrRelativePath: string,
 *   pdrNumber: string,
 *   roadmapUpdated: boolean,
 *   trackerHitlPlan: ReturnType<typeof buildTrackerShipHitlPlan>,
 *   nextSkill: string
 * }}
 */
function shipSpec(options) {
  const draft = findDraftSpec(
    options.productHeroDir,
    options.config,
    options.deliveryUnit
  );

  if (!draft) {
    throw new Error(
      `No draft spec found for delivery unit: ${toSlug(options.deliveryUnit)}. Run /ph-to-spec first.`
    );
  }

  assertParentAssigned(draft.relativePath, draft.content);
  assertReviewGatePassed({
    reviewSummary: options.reviewSummary,
    reviewFindings: options.reviewFindings,
  });

  const closureRationale = options.closureRationale.trim();
  if (!closureRationale) {
    throw new Error("closureRationale is required.");
  }

  const shipDate = options.shipDate || new Date().toISOString().slice(0, 10);
  const liveRelativePath = resolveLivePathFromDraft(draft.relativePath, options.config);
  const liveAbsolutePath = join(options.productHeroDir, liveRelativePath);
  const liveContent = promoteSpecContentToLive(draft.content);

  assertProductHeroWritePath(`.product-hero/${liveRelativePath}`);
  mkdirSync(dirname(liveAbsolutePath), { recursive: true });
  writeFileSync(liveAbsolutePath, liveContent, "utf8");

  const draftAbsolutePath = join(options.productHeroDir, draft.relativePath);
  unlinkSync(draftAbsolutePath);

  const pdrNumber = allocateNextPdrNumber(options.productHeroDir, options.config);
  const decisionsFolder = resolveDecisionsFolder(options.config);
  const pdrRelativePath = `${decisionsFolder}/PDR-${pdrNumber}.md`;
  const parsed = parseSpecFrontmatter(draft.content);
  const parentUnit = parsed.parent_unit ? String(parsed.parent_unit) : toSlug(options.deliveryUnit);

  const pdrContent = buildPdrDocument({
    config: options.config,
    pdrNumber,
    deliveryUnit: options.deliveryUnit,
    parentUnit,
    closureRationale,
    liveSpecPath: liveRelativePath,
    draftSpecPath: draft.relativePath,
    shipDate,
  });

  assertProductHeroWritePath(`.product-hero/${pdrRelativePath}`);
  mkdirSync(join(options.productHeroDir, decisionsFolder), { recursive: true });
  writeFileSync(join(options.productHeroDir, pdrRelativePath), pdrContent, "utf8");

  const trackerRefs = Array.isArray(parsed.tracker_refs)
    ? parsed.tracker_refs.map((item) => String(item))
    : [];
  const trackerHitlPlan = buildTrackerShipHitlPlan(options.config, trackerRefs);

  let roadmapUpdated = false;
  const roadmapPath = join(options.productHeroDir, "roadmap.md");
  if (existsSync(roadmapPath)) {
    const roadmapBefore = readFileSync(roadmapPath, "utf8");
    const roadmapAfter = promoteRoadmapNowToShipped(roadmapBefore, {
      deliveryUnit: options.deliveryUnit,
      parentUnit,
      shipDate,
      pdrPath: pdrRelativePath,
      liveSpecPath: liveRelativePath,
    });

    if (roadmapAfter !== roadmapBefore) {
      assertProductHeroWritePath(".product-hero/roadmap.md");
      writeFileSync(roadmapPath, roadmapAfter, "utf8");
      roadmapUpdated = true;
    }
  }

  return {
    liveRelativePath,
    pdrRelativePath,
    pdrNumber,
    roadmapUpdated,
    trackerHitlPlan,
    nextSkill: NEXT_SKILL_AFTER_SHIP,
  };
}

module.exports = {
  NEXT_SKILL_AFTER_SHIP,
  assertParentAssigned,
  assertReviewGatePassed,
  allocateNextPdrNumber,
  buildPdrDocument,
  promoteSpecContentToLive,
  resolveLivePathFromDraft,
  promoteRoadmapNowToShipped,
  buildTrackerShipHitlPlan,
  buildShipSpecBrief,
  shipSpec,
};
