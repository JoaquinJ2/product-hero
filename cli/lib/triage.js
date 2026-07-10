const { readFileSync, existsSync } = require("fs");
const { join } = require("path");
const { getConfigValue, interpolate } = require("./interpolate");
const { buildHitlConsentTable } = require("./hitl");
const { loadReconciliationContext, buildCanvasRenderHint } = require("./reconciliation");
const { isTrackerConnected, getIssueTrackerProvider } = require("./to-tickets");
const { MATT_TRACKER_REL } = require("./matt-import");

const NEXT_SKILL_AFTER_TRIAGE = "/sync";
const TRIAGE_LABELS_DOC_REL = "docs/agents/triage-labels.md";
const CANVAS_MIN_ITEMS_FOR_TRIAGE = 3;

const TRIAGE_BUCKETS = Object.freeze({
  unlabeled: "unlabeled",
  needsTriage: "needs-triage",
  needsInfoWithActivity: "needs-info-with-activity",
});

/** @type {readonly string[]} */
const DEFAULT_TRACKED_TRIAGE_LABELS = Object.freeze([
  "needs-triage",
  "needs-info",
  "ready-for-agent",
  "ready-for-human",
  "wontfix",
]);

/** @type {Record<string, string>} */
const DEFAULT_TRIAGE_LABEL_MAP = Object.freeze({
  needsTriage: "needs-triage",
  needsInfo: "needs-info",
  readyForAgent: "ready-for-agent",
  readyForHuman: "ready-for-human",
  wontfix: "wontfix",
});

/**
 * @typedef {{
 *   id: string,
 *   ref: string,
 *   title: string,
 *   body: string,
 *   labels: string[],
 *   state: string,
 *   updatedAt: string,
 *   createdAt: string,
 *   commentsCount: number
 * }} TrackerInboxItem
 */

/**
 * @typedef {{
 *   id: string,
 *   ref: string,
 *   title: string,
 *   bucket: string,
 *   coverage: "spec-covered" | "unassigned",
 *   matchedSpecPath: string | null,
 *   roadmapSection: string | null,
 *   vipElevated: boolean,
 *   vipSignals: string[],
 *   updatedAt: string
 * }} TriageClassificationRow
 */

/**
 * @typedef {{
 *   id: string,
 *   ref: string,
 *   addLabels: string[],
 *   removeLabels?: string[],
 *   proposedRole: string,
 *   reason: string
 * }} TriageLabelMutation
 */

/**
 * @param {Record<string, unknown>} config
 * @returns {{
 *   deliveryUnit: string,
 *   parentUnit: string,
 *   userTarget: string,
 *   specDocumentName: string
 * }}
 */
function getTriageVocabulary(config) {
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
 * @param {string} repoRoot
 * @returns {Record<string, string>}
 */
function loadTriageLabelMap(repoRoot) {
  const path = join(repoRoot, TRIAGE_LABELS_DOC_REL);
  if (!existsSync(path)) {
    return { ...DEFAULT_TRIAGE_LABEL_MAP };
  }

  const content = readFileSync(path, "utf8");
  /** @type {Record<string, string>} */
  const map = { ...DEFAULT_TRIAGE_LABEL_MAP };
  const rows = content.match(/^\|\s*`([^`]+)`\s*\|\s*`([^`]+)`/gm) || [];

  for (const row of rows) {
    const match = row.match(/^\|\s*`([^`]+)`\s*\|\s*`([^`]+)`/);
    if (!match) {
      continue;
    }

    const mattLabel = match[1];
    const trackerLabel = match[2];

    if (mattLabel === "needs-triage") {
      map.needsTriage = trackerLabel;
    } else if (mattLabel === "needs-info") {
      map.needsInfo = trackerLabel;
    } else if (mattLabel === "ready-for-agent") {
      map.readyForAgent = trackerLabel;
    } else if (mattLabel === "ready-for-human") {
      map.readyForHuman = trackerLabel;
    } else if (mattLabel === "wontfix") {
      map.wontfix = trackerLabel;
    }
  }

  return map;
}

/**
 * @param {Array<Record<string, unknown>>} rawItems
 * @returns {TrackerInboxItem[]}
 */
function normalizeGithubInboxItems(rawItems) {
  return rawItems.map((item) => {
    const id = String(item.number);
    const labels = Array.isArray(item.labels)
      ? item.labels
          .map((label) => (typeof label === "string" ? label : label?.name))
          .filter(Boolean)
      : [];

    return {
      id,
      ref: `github:${id}`,
      title: typeof item.title === "string" ? item.title : `Issue ${id}`,
      body: typeof item.body === "string" ? item.body : "",
      labels,
      state: typeof item.state === "string" ? item.state : "OPEN",
      updatedAt:
        typeof item.updatedAt === "string"
          ? item.updatedAt
          : new Date(0).toISOString(),
      createdAt:
        typeof item.createdAt === "string"
          ? item.createdAt
          : typeof item.updatedAt === "string"
            ? item.updatedAt
            : new Date(0).toISOString(),
      commentsCount: Array.isArray(item.comments) ? item.comments.length : 0,
    };
  });
}

/**
 * @param {TrackerInboxItem} item
 * @param {Record<string, string>} [labelMap]
 * @returns {string}
 */
function assignInboxBucket(item, labelMap = DEFAULT_TRIAGE_LABEL_MAP) {
  const normalized = item.labels.map((label) => label.toLowerCase());
  const tracked = new Set(
    Object.values(labelMap).map((label) => label.toLowerCase())
  );
  const hasTriageLabel = normalized.some((label) => tracked.has(label));

  if (!hasTriageLabel) {
    return TRIAGE_BUCKETS.unlabeled;
  }

  if (normalized.includes(labelMap.needsTriage.toLowerCase())) {
    return TRIAGE_BUCKETS.needsTriage;
  }

  if (
    normalized.includes(labelMap.needsInfo.toLowerCase()) &&
    item.commentsCount > 0
  ) {
    return TRIAGE_BUCKETS.needsInfoWithActivity;
  }

  return "other";
}

/**
 * @param {TrackerInboxItem[]} items
 * @returns {TrackerInboxItem[]}
 */
function sortInboxOldestFirst(items) {
  return [...items].sort(
    (left, right) =>
      new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()
  );
}

/**
 * @param {TrackerInboxItem[]} items
 * @param {Record<string, string>} [labelMap]
 * @returns {Record<string, TrackerInboxItem[]>}
 */
function bucketInboxItems(items, labelMap = DEFAULT_TRIAGE_LABEL_MAP) {
  /** @type {Record<string, TrackerInboxItem[]>} */
  const buckets = {
    [TRIAGE_BUCKETS.unlabeled]: [],
    [TRIAGE_BUCKETS.needsTriage]: [],
    [TRIAGE_BUCKETS.needsInfoWithActivity]: [],
    other: [],
  };

  for (const item of sortInboxOldestFirst(items)) {
    const bucket = assignInboxBucket(item, labelMap);
    if (!buckets[bucket]) {
      buckets[bucket] = [];
    }
    buckets[bucket].push(item);
  }

  return buckets;
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @returns {ReturnType<typeof loadReconciliationContext> & {
 *   personasContent: string | null,
 *   businessModelContent: string | null,
 *   vipAccounts: string[],
 *   vipKeywords: string[]
 * }}
 */
function loadTriageContext(productHeroDir, config) {
  const reconciliation = loadReconciliationContext(productHeroDir, config);
  const personasPath = join(productHeroDir, "context", "user-personas.md");
  const businessModelPath = join(productHeroDir, "context", "business-model.md");
  const personasContent = existsSync(personasPath)
    ? readFileSync(personasPath, "utf8")
    : null;
  const businessModelContent = existsSync(businessModelPath)
    ? readFileSync(businessModelPath, "utf8")
    : null;

  const vipContext = config.vip_context;
  const vipAccounts =
    vipContext &&
    typeof vipContext === "object" &&
    Array.isArray(vipContext.tier_1_vip)
      ? vipContext.tier_1_vip.filter((entry) => typeof entry === "string")
      : [];

  const vipKeywords = extractVipKeywords(personasContent, businessModelContent);

  return {
    ...reconciliation,
    personasContent,
    businessModelContent,
    vipAccounts,
    vipKeywords,
  };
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
 * @param {TrackerInboxItem} item
 * @param {ReturnType<typeof loadTriageContext>} context
 * @returns {string[]}
 */
function detectVipSignals(item, context) {
  const haystack = `${item.title}\n${item.body}`.toLowerCase();
  /** @type {string[]} */
  const signals = [];

  for (const account of context.vipAccounts) {
    if (haystack.includes(account.toLowerCase())) {
      signals.push(`VIP account match: ${account}`);
    }
  }

  for (const keyword of context.vipKeywords) {
    if (haystack.includes(keyword.toLowerCase())) {
      signals.push(`VIP keyword match: ${keyword}`);
    }
  }

  return [...new Set(signals)];
}

/**
 * @param {TrackerInboxItem} item
 * @param {ReturnType<typeof loadTriageContext>} context
 * @returns {{
 *   coverage: "spec-covered" | "unassigned",
 *   matchedSpecPath: string | null,
 *   roadmapSection: string | null,
 *   vipSignals: string[],
 *   vipElevated: boolean
 * }}
 */
function crossReferenceInboxItem(item, context) {
  const liveSpecs = context.specRecords.filter(
    (record) => record.specLayer === "live"
  );

  let matchedSpec =
    liveSpecs.find((record) => record.trackerRefs.includes(item.ref)) || null;

  if (!matchedSpec) {
    const title = item.title.toLowerCase();
    matchedSpec =
      liveSpecs.find(
        (record) =>
          title.includes(record.slug) ||
          title.includes(record.slug.replace(/-/g, " "))
      ) || null;
  }

  const roadmapItem =
    context.roadmapItems.find((entry) => entry.trackerRefs.includes(item.ref)) ||
    (matchedSpec
      ? context.roadmapItems.find((entry) => entry.slug === matchedSpec.slug)
      : null);

  const vipSignals = detectVipSignals(item, context);

  return {
    coverage: matchedSpec ? "spec-covered" : "unassigned",
    matchedSpecPath: matchedSpec?.relativePath || null,
    roadmapSection: roadmapItem?.section || null,
    vipSignals,
    vipElevated: vipSignals.length > 0,
  };
}

/**
 * @param {TrackerInboxItem[]} items
 * @param {ReturnType<typeof loadTriageContext>} context
 * @param {Record<string, string>} [labelMap]
 * @returns {TriageClassificationRow[]}
 */
function buildTriageClassificationRows(items, context, labelMap = DEFAULT_TRIAGE_LABEL_MAP) {
  return sortInboxOldestFirst(items).map((item) => {
    const reference = crossReferenceInboxItem(item, context);

    return {
      id: item.id,
      ref: item.ref,
      title: item.title,
      bucket: assignInboxBucket(item, labelMap),
      coverage: reference.coverage,
      matchedSpecPath: reference.matchedSpecPath,
      roadmapSection: reference.roadmapSection,
      vipElevated: reference.vipElevated,
      vipSignals: reference.vipSignals,
      updatedAt: item.updatedAt,
    };
  });
}

/**
 * @param {TriageClassificationRow[]} rows
 * @param {Record<string, TrackerInboxItem[]>} buckets
 * @returns {string}
 */
function buildTriageInboxSummaryMarkdown(rows, buckets) {
  const formatBucket = (title, bucketKey) => {
    const bucketRows = rows.filter((row) => row.bucket === bucketKey);
    if (bucketRows.length === 0) {
      return `## ${title}\n\n- None.\n`;
    }

    return [
      `## ${title}`,
      "",
      ...bucketRows.map(
        (row) =>
          `- [${row.ref}] ${row.title} | coverage: ${row.coverage}${
            row.matchedSpecPath ? ` | spec: ${row.matchedSpecPath}` : ""
          }${row.roadmapSection ? ` | roadmap: ${row.roadmapSection}` : ""}${
            row.vipElevated ? " | VIP" : ""
          }`
      ),
      "",
    ].join("\n");
  };

  return [
    "# Inbox triage summary",
    "",
    formatBucket("Unlabeled", TRIAGE_BUCKETS.unlabeled),
    formatBucket("Needs triage", TRIAGE_BUCKETS.needsTriage),
    formatBucket("Needs info (with activity)", TRIAGE_BUCKETS.needsInfoWithActivity),
    "## Bucket counts",
    "",
    `- Unlabeled: ${buckets[TRIAGE_BUCKETS.unlabeled]?.length || 0}`,
    `- Needs triage: ${buckets[TRIAGE_BUCKETS.needsTriage]?.length || 0}`,
    `- Needs info with activity: ${buckets[TRIAGE_BUCKETS.needsInfoWithActivity]?.length || 0}`,
    "",
  ].join("\n");
}

/**
 * @param {number} itemCount
 * @returns {boolean}
 */
function shouldPreferCanvasForTriage(itemCount) {
  return itemCount >= CANVAS_MIN_ITEMS_FOR_TRIAGE;
}

/**
 * @param {{ itemCount: number }} options
 * @returns {string}
 */
function buildTriageCanvasRenderHint(options) {
  return [
    `Canvas preferred: render inbox triage summary for ${options.itemCount} items.`,
    "Group rows by bucket (unlabeled, needs-triage, needs-info with activity) and highlight VIP elevation.",
    buildCanvasRenderHint({
      title: "inbox triage summary",
      rows: Array.from({ length: options.itemCount }),
    }),
  ].join(" ");
}

/**
 * @param {{
 *   summary: string,
 *   itemCount: number,
 *   canvasAvailable?: boolean
 * }} options
 * @returns {{ format: "canvas" | "markdown", content: string, renderHint: string | null }}
 */
function formatTriageOutput(options) {
  if (shouldPreferCanvasForTriage(options.itemCount) && options.canvasAvailable !== false) {
    return {
      format: "canvas",
      content: options.summary,
      renderHint: buildTriageCanvasRenderHint({ itemCount: options.itemCount }),
    };
  }

  return {
    format: "markdown",
    content: options.summary,
    renderHint: null,
  };
}

/**
 * @param {string} repoRoot
 * @param {Record<string, unknown>} config
 * @returns {{
 *   provider: string,
 *   readOnly: boolean,
 *   summary: string,
 *   commands: string[]
 * }}
 */
function buildTrackerInboxReadPlan(repoRoot, config) {
  const provider = getIssueTrackerProvider(config);

  if (provider === "none") {
    return {
      provider,
      readOnly: true,
      summary:
        "Issue tracker is md-only (provider: none). Triage requires a connected tracker inbox.",
      commands: [],
    };
  }

  const readOnlySummary = interpolate(
    "Connected tracker ({{issue_tracker.provider}}) is read-only for /triage. Never add or remove labels without explicit HITL [Y].",
    config
  );

  if (provider === "github") {
    return {
      provider,
      readOnly: true,
      summary: readOnlySummary,
      commands: [
        'gh issue list --state open --json number,title,body,labels,state,createdAt,updatedAt,comments',
      ],
    };
  }

  if (provider === "jira") {
    const { buildJiraReadPlan } = require("./jira");
    const plan = buildJiraReadPlan(config, { purpose: "inbox triage" });

    return {
      ...plan,
      readOnly: true,
      summary: readOnlySummary,
      commands: [
        `List open inbox items per ${MATT_TRACKER_REL} for triage classification.`,
        ...plan.commands,
      ],
    };
  }

  if (provider === "linear") {
    const { buildLinearReadPlan } = require("./linear");
    const plan = buildLinearReadPlan(config, { purpose: "inbox triage" });

    return {
      ...plan,
      readOnly: true,
      summary: readOnlySummary,
      commands: [
        `List open inbox items per ${MATT_TRACKER_REL} for triage classification.`,
        ...plan.commands,
      ],
    };
  }

  return {
    provider,
    readOnly: true,
    summary: readOnlySummary,
    commands: [
      `List open inbox items per ${MATT_TRACKER_REL} for triage classification.`,
    ],
  };
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function buildTriageBrief(config) {
  return [
    "# Tracker inbox triage",
    "",
    interpolate(
      "Classify open tracker items against live {{core_entities.delivery_unit}} specs and roadmap context.",
      config
    ),
    "",
    "Present inbox buckets oldest first:",
    "- unlabeled",
    "- needs-triage",
    "- needs-info with activity",
    "",
    "Cross-reference each item against specs/live/ and roadmap.md.",
    "Elevate VIP-related items using context/user-personas.md, context/business-model.md, and vip_context.tier_1_vip.",
    "",
    `Apply triage labels from ${TRIAGE_LABELS_DOC_REL} only after HITL [Y].`,
    "Prefer Cursor Canvas when multiple items are in scope; otherwise use markdown summary.",
    "",
    "Never mutate tracker or Matt paths without explicit HITL approval.",
    "",
  ].join("\n");
}

/**
 * @param {Record<string, unknown>} config
 * @param {TriageLabelMutation[]} mutations
 * @returns {{
 *   requiresHitl: true,
 *   provider: string,
 *   mutations: TriageLabelMutation[],
 *   consentTable: string,
 *   commands: string[]
 * }}
 */
function buildTriageLabelHitlPlan(config, mutations) {
  if (!isTrackerConnected(config)) {
    throw new Error("Triage label mutations require a connected issue tracker.");
  }

  const provider = getIssueTrackerProvider(config);
  const consentRows = mutations.map((mutation) => ({
    action: "Apply triage label",
    ticketId: mutation.ref,
    proposedChange: `Add labels: ${mutation.addLabels.join(", ")}`,
    strategicReason: mutation.reason,
  }));

  return {
    requiresHitl: true,
    provider,
    mutations,
    consentTable: buildHitlConsentTable({
      platform: provider,
      rows: consentRows,
    }),
    commands: buildGithubLabelCommands(mutations, provider),
  };
}

/**
 * @param {TriageLabelMutation[]} mutations
 * @param {string} [provider]
 * @returns {string[]}
 */
function buildGithubLabelCommands(mutations, provider = "github") {
  if (provider !== "github") {
    return mutations.map(
      (mutation) =>
        `Apply labels ${mutation.addLabels.join(", ")} to ${mutation.ref} per ${MATT_TRACKER_REL}.`
    );
  }

  return mutations.flatMap((mutation) => {
    const commands = mutation.addLabels.map(
      (label) => `gh issue edit ${mutation.id} --add-label "${label}"`
    );

    if (Array.isArray(mutation.removeLabels)) {
      for (const label of mutation.removeLabels) {
        commands.push(`gh issue edit ${mutation.id} --remove-label "${label}"`);
      }
    }

    return commands;
  });
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   approved: boolean,
 *   mutations: TriageLabelMutation[]
 * }} options
 * @returns {{
 *   approved: true,
 *   provider: string,
 *   mutations: TriageLabelMutation[],
 *   commands: string[]
 * }}
 */
function recordTriageLabelMutations(options) {
  if (!options.approved) {
    throw new Error("Explicit [Y] consent required before recording triage label mutations.");
  }

  if (!isTrackerConnected(options.config)) {
    throw new Error("recordTriageLabelMutations requires a connected issue tracker.");
  }

  const provider = getIssueTrackerProvider(options.config);

  return {
    approved: true,
    provider,
    mutations: options.mutations,
    commands: buildGithubLabelCommands(options.mutations, provider),
  };
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   productHeroDir: string,
 *   repoRoot?: string,
 *   inboxItems?: Array<Record<string, unknown>>,
 *   canvasAvailable?: boolean
 * }} options
 */
function runTriage(options) {
  const repoRoot = options.repoRoot || process.cwd();
  const labelMap = loadTriageLabelMap(repoRoot);
  const items = normalizeGithubInboxItems(options.inboxItems || []);
  const context = loadTriageContext(options.productHeroDir, options.config);
  const buckets = bucketInboxItems(items, labelMap);
  const rows = buildTriageClassificationRows(items, context, labelMap);
  const summary = buildTriageInboxSummaryMarkdown(rows, buckets);
  const output = formatTriageOutput({
    summary,
    itemCount: rows.length,
    canvasAvailable: options.canvasAvailable,
  });
  const readPlan = buildTrackerInboxReadPlan(repoRoot, options.config);
  const vipCount = rows.filter((row) => row.vipElevated).length;
  const unassignedCount = rows.filter((row) => row.coverage === "unassigned").length;

  return {
    readPlan,
    labelMap,
    items,
    buckets,
    rows,
    summary,
    output,
    vipCount,
    unassignedCount,
    nextSkill: NEXT_SKILL_AFTER_TRIAGE,
  };
}

module.exports = {
  NEXT_SKILL_AFTER_TRIAGE,
  TRIAGE_LABELS_DOC_REL,
  TRIAGE_BUCKETS,
  CANVAS_MIN_ITEMS_FOR_TRIAGE,
  DEFAULT_TRACKED_TRIAGE_LABELS,
  DEFAULT_TRIAGE_LABEL_MAP,
  getTriageVocabulary,
  loadTriageLabelMap,
  buildTriageBrief,
  buildTrackerInboxReadPlan,
  normalizeGithubInboxItems,
  assignInboxBucket,
  sortInboxOldestFirst,
  bucketInboxItems,
  loadTriageContext,
  extractVipKeywords,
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
};
