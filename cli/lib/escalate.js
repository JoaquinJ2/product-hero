const { readFileSync, existsSync } = require("fs");
const { join } = require("path");
const { getConfigValue, interpolate } = require("./interpolate");
const { buildHitlConsentTable } = require("./hitl");
const { buildCanvasRenderHint } = require("./reconciliation");
const { isTrackerConnected, getIssueTrackerProvider } = require("./to-tickets");
const {
  SLACK_MCP_DOC_REL,
  buildSlackReadPlan,
  buildSlackPostMcpCommand,
  getSlackMonitoringConfig,
} = require("./slack");

const NEXT_SKILL_HANDOFF = "/handoff";
const NEXT_SKILL_TRIAGE = "/triage";
const CANVAS_MIN_ITEMS_FOR_ESCALATE = 3;

const ESCALATION_URGENCY = Object.freeze({
  low: "low",
  medium: "medium",
  high: "high",
  critical: "critical",
});

/** @type {readonly string[]} */
const DEFAULT_CHURN_KEYWORDS = Object.freeze([
  "cancel",
  "cancellation",
  "churn",
  "downgrade",
  "leaving",
  "switch to",
  "competitor",
  "frustrated",
  "angry",
  "outage",
  "downtime",
  "broken",
  "legal",
  "renewal",
  "not renewing",
  "disappointed",
  "executive escalation",
]);

/**
 * @typedef {{
 *   id: string,
 *   channelId: string,
 *   channelName: string,
 *   text: string,
 *   author: string,
 *   permalink: string | null,
 *   postedAt: string,
 *   threadTs: string | null
 * }} SlackMessage
 */

/**
 * @typedef {{
 *   id: string,
 *   channelName: string,
 *   excerpt: string,
 *   vipElevated: boolean,
 *   vipSignals: string[],
 *   churnSignals: string[],
 *   productStackSignals: string[],
 *   urgencyScore: number,
 *   urgencyLevel: string
 * }} EscalationClassificationRow
 */

/**
 * @typedef {{
 *   channel: string,
 *   message: string,
 *   signalId: string
 * }} EscalationSlackPost
 */

/**
 * @typedef {{
 *   title: string,
 *   body: string,
 *   labels?: string[],
 *   signalId: string
 * }} EscalationTrackerIssue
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
function getEscalateVocabulary(config) {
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
 * @param {string | null} businessModelContent
 * @param {string | null} personasContent
 * @returns {string[]}
 */
function extractChurnKeywords(businessModelContent, personasContent) {
  const keywords = new Set(DEFAULT_CHURN_KEYWORDS);
  const corpus = `${businessModelContent || ""}\n${personasContent || ""}`.toLowerCase();

  if (/\bchurn\b/.test(corpus)) {
    keywords.add("churn");
  }
  if (/\brewal\b/.test(corpus)) {
    keywords.add("renewal");
  }
  if (/\bcancel/.test(corpus)) {
    keywords.add("cancel");
  }

  return [...keywords];
}

/**
 * @param {string | null} productStackContent
 * @param {string | null} businessModelContent
 * @returns {string[]}
 */
function extractProductStackKeywords(productStackContent, businessModelContent) {
  const keywords = new Set();
  const corpus = `${productStackContent || ""}\n${businessModelContent || ""}`;

  for (const match of corpus.matchAll(/\b([A-Za-z][A-Za-z0-9_-]{2,})\b/g)) {
    const token = match[1].toLowerCase();
    if (
      ["salesforce", "sso", "saml", "stripe", "hubspot", "zendesk", "slack"].includes(
        token
      )
    ) {
      keywords.add(token);
    }
  }

  for (const line of corpus.split("\n")) {
    const bullet = line.match(/^[-*]\s+(.+)$/);
    if (!bullet) {
      continue;
    }

    for (const word of bullet[1].split(/\s+/)) {
      const normalized = word.replace(/[^a-z0-9_-]/gi, "").toLowerCase();
      if (normalized.length >= 4) {
        keywords.add(normalized);
      }
    }
  }

  return [...keywords];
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
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @returns {{
 *   personasContent: string | null,
 *   businessModelContent: string | null,
 *   productStackContent: string | null,
 *   vipAccounts: string[],
 *   vipKeywords: string[],
 *   churnKeywords: string[],
 *   productStackKeywords: string[]
 * }}
 */
function loadEscalationContext(productHeroDir, config) {
  const personasPath = join(productHeroDir, "context", "user-personas.md");
  const businessModelPath = join(productHeroDir, "context", "business-model.md");
  const productStackPath = join(productHeroDir, "context", "product-stack.md");

  const personasContent = existsSync(personasPath)
    ? readFileSync(personasPath, "utf8")
    : null;
  const businessModelContent = existsSync(businessModelPath)
    ? readFileSync(businessModelPath, "utf8")
    : null;
  const productStackContent = existsSync(productStackPath)
    ? readFileSync(productStackPath, "utf8")
    : null;

  return {
    personasContent,
    businessModelContent,
    productStackContent,
    vipAccounts: getTier1VipAccounts(config),
    vipKeywords: extractVipKeywords(personasContent, businessModelContent),
    churnKeywords: extractChurnKeywords(businessModelContent, personasContent),
    productStackKeywords: extractProductStackKeywords(
      productStackContent,
      businessModelContent
    ),
  };
}

/**
 * @param {Array<Record<string, unknown>>} rawMessages
 * @returns {SlackMessage[]}
 */
function normalizeSlackMessages(rawMessages) {
  return rawMessages.map((message) => {
    const id = typeof message.ts === "string" ? message.ts : String(message.ts || "");
    const channelId = typeof message.channel === "string" ? message.channel : "unknown";
    const channelName =
      typeof message.channel_name === "string"
        ? message.channel_name
        : typeof message.channelName === "string"
          ? message.channelName
          : channelId;
    const text = typeof message.text === "string" ? message.text : "";
    const author =
      typeof message.username === "string"
        ? message.username
        : typeof message.user === "string"
          ? message.user
          : "unknown";

    return {
      id,
      channelId,
      channelName,
      text,
      author,
      permalink:
        typeof message.permalink === "string" ? message.permalink : null,
      postedAt: id.includes(".")
        ? new Date(Number(id.split(".")[0]) * 1000).toISOString()
        : new Date(0).toISOString(),
      threadTs:
        typeof message.thread_ts === "string"
          ? message.thread_ts
          : typeof message.threadTs === "string"
            ? message.threadTs
            : null,
    };
  });
}

/**
 * @param {SlackMessage} message
 * @param {ReturnType<typeof loadEscalationContext>} context
 * @returns {string[]}
 */
function detectVipSignalsForMessage(message, context) {
  const haystack = `${message.text}\n${message.author}\n${message.channelName}`.toLowerCase();
  /** @type {string[]} */
  const signals = [];

  for (const account of context.vipAccounts) {
    if (haystack.includes(account.toLowerCase())) {
      signals.push(`tier_1_vip:${account}`);
    }
  }

  for (const keyword of context.vipKeywords) {
    if (haystack.includes(keyword.toLowerCase())) {
      signals.push(`keyword:${keyword}`);
    }
  }

  return signals;
}

/**
 * @param {SlackMessage} message
 * @param {string[]} churnKeywords
 * @returns {string[]}
 */
function detectChurnSignals(message, churnKeywords) {
  const haystack = message.text.toLowerCase();
  return churnKeywords.filter((keyword) => haystack.includes(keyword.toLowerCase()));
}

/**
 * @param {SlackMessage} message
 * @param {string[]} productStackKeywords
 * @returns {string[]}
 */
function detectProductStackSignals(message, productStackKeywords) {
  const haystack = message.text.toLowerCase();
  return productStackKeywords.filter((keyword) => haystack.includes(keyword.toLowerCase()));
}

/**
 * @param {number} score
 * @returns {string}
 */
function resolveUrgencyLevel(score) {
  if (score >= 80) {
    return ESCALATION_URGENCY.critical;
  }
  if (score >= 60) {
    return ESCALATION_URGENCY.high;
  }
  if (score >= 40) {
    return ESCALATION_URGENCY.medium;
  }
  return ESCALATION_URGENCY.low;
}

/**
 * @param {SlackMessage} message
 * @param {ReturnType<typeof loadEscalationContext>} context
 * @returns {{
 *   vipElevated: boolean,
 *   vipSignals: string[],
 *   churnSignals: string[],
 *   productStackSignals: string[],
 *   urgencyScore: number,
 *   urgencyLevel: string
 * }}
 */
function scoreEscalationSignal(message, context) {
  const vipSignals = detectVipSignalsForMessage(message, context);
  const churnSignals = detectChurnSignals(message, context.churnKeywords);
  const productStackSignals = detectProductStackSignals(
    message,
    context.productStackKeywords
  );

  let urgencyScore = 0;

  if (vipSignals.some((signal) => signal.startsWith("tier_1_vip:"))) {
    urgencyScore += 40;
  } else if (vipSignals.length > 0) {
    urgencyScore += 15;
  }

  urgencyScore += Math.min(churnSignals.length * 10, 30);
  urgencyScore += Math.min(productStackSignals.length * 10, 20);

  if (message.channelName.toLowerCase().includes("vip")) {
    urgencyScore += 5;
  }

  urgencyScore = Math.min(urgencyScore, 100);

  return {
    vipElevated: vipSignals.length > 0,
    vipSignals,
    churnSignals,
    productStackSignals,
    urgencyScore,
    urgencyLevel: resolveUrgencyLevel(urgencyScore),
  };
}

/**
 * @param {SlackMessage[]} messages
 * @param {ReturnType<typeof loadEscalationContext>} context
 * @returns {EscalationClassificationRow[]}
 */
function buildEscalationClassificationRows(messages, context) {
  return messages.map((message) => {
    const scored = scoreEscalationSignal(message, context);
    const excerpt = message.text.replace(/\s+/g, " ").trim().slice(0, 160);

    return {
      id: message.id,
      channelName: message.channelName,
      excerpt,
      vipElevated: scored.vipElevated,
      vipSignals: scored.vipSignals,
      churnSignals: scored.churnSignals,
      productStackSignals: scored.productStackSignals,
      urgencyScore: scored.urgencyScore,
      urgencyLevel: scored.urgencyLevel,
    };
  });
}

/**
 * @param {EscalationClassificationRow[]} rows
 * @returns {string}
 */
function buildEscalationSummaryMarkdown(rows) {
  const lines = [
    "# VIP churn escalation summary",
    "",
    "| Channel | Urgency | VIP | Churn signals | Excerpt |",
    "|---|---|---|---|---|",
  ];

  for (const row of rows) {
    lines.push(
      `| ${row.channelName} | ${row.urgencyLevel} (${row.urgencyScore}) | ${
        row.vipElevated ? "yes" : "no"
      } | ${row.churnSignals.join(", ") || "—"} | ${row.excerpt} |`
    );
  }

  return lines.join("\n");
}

/**
 * @param {number} itemCount
 * @returns {boolean}
 */
function shouldPreferCanvasForEscalate(itemCount) {
  return itemCount >= CANVAS_MIN_ITEMS_FOR_ESCALATE;
}

/**
 * @param {{ itemCount: number }} options
 * @returns {string}
 */
function buildEscalateCanvasRenderHint(options) {
  return buildCanvasRenderHint({
    title: "VIP churn escalation signals",
    description:
      "Render a table of Slack signals scored by urgency with VIP and churn context.",
    itemCount: options.itemCount,
  });
}

/**
 * @param {{
 *   summary: string,
 *   itemCount: number,
 *   canvasAvailable?: boolean
 * }} options
 * @returns {{
 *   format: "canvas-hint" | "markdown",
 *   content: string,
 *   renderHint: string | null
 * }}
 */
function formatEscalateOutput(options) {
  if (
    options.canvasAvailable !== false &&
    shouldPreferCanvasForEscalate(options.itemCount)
  ) {
    return {
      format: "canvas-hint",
      content: options.summary,
      renderHint: buildEscalateCanvasRenderHint({ itemCount: options.itemCount }),
    };
  }

  return {
    format: "markdown",
    content: options.summary,
    renderHint: null,
  };
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function buildEscalateBrief(config) {
  return [
    "# VIP churn escalation",
    "",
    interpolate(
      "Monitor Slack support channels for {{vocabulary.user_target}} churn risk signals affecting {{core_entities.delivery_unit}} delivery.",
      config
    ),
    "",
    "Cross-reference each signal against:",
    "- `context/business-model.md`",
    "- `context/product-stack.md`",
    "- `context/user-personas.md`",
    `- \`client_tiers.tier_1_vip\` (or legacy \`vip_context.tier_1_vip\`)`,
    "",
    "Present a HITL consent table before posting Slack alerts or creating tracker items.",
    "Never read `.product-hero/.env` — credentials are CLI-injected only.",
  ].join("\n");
}

/**
 * @param {string} repoRoot
 * @param {Record<string, unknown>} config
 * @returns {ReturnType<typeof buildSlackReadPlan> & { docPath: string }}
 */
function buildSlackEscalationReadPlan(repoRoot, config) {
  const plan = buildSlackReadPlan(config, {
    purpose: "VIP churn escalation monitoring",
  });

  return {
    ...plan,
    docPath: join(repoRoot, SLACK_MCP_DOC_REL),
  };
}

/**
 * @param {EscalationTrackerIssue[]} trackerIssues
 * @param {string} [provider]
 * @returns {string[]}
 */
function buildEscalationTrackerCommands(trackerIssues, provider = "github") {
  if (provider !== "github") {
    return trackerIssues.map(
      (issue) =>
        `Create tracker issue "${issue.title}" for escalation signal ${issue.signalId} per docs/agents/issue-tracker.md.`
    );
  }

  return trackerIssues.map((issue) => {
    const labels = (issue.labels || ["needs-triage"])
      .map((label) => `--label "${label}"`)
      .join(" ");
  const body = issue.body.replace(/"/g, '\\"');

    return `gh issue create --title "${issue.title}" --body "${body}" ${labels}`.trim();
  });
}

/**
 * @param {Record<string, unknown>} config
 * @param {{
 *   alertChannel: string | null,
 *   slackPosts: EscalationSlackPost[],
 *   trackerIssues?: EscalationTrackerIssue[]
 * }} options
 * @returns {{
 *   requiresHitl: true,
 *   consentTable: string,
 *   mutations: {
 *     slackPosts: EscalationSlackPost[],
 *     trackerIssues: EscalationTrackerIssue[]
 *   },
 *   commands: string[]
 * }}
 */
function buildEscalationHitlPlan(config, options) {
  const trackerIssues = options.trackerIssues || [];
  /** @type {Array<{
   *   action: string,
   *   ticketId: string,
   *   proposedChange: string,
   *   strategicReason: string
   * }>} */
  const consentRows = [];

  for (const post of options.slackPosts) {
    consentRows.push({
      action: "Post Slack alert",
      ticketId: post.signalId,
      proposedChange: `Post to ${post.channel}: ${post.message.slice(0, 120)}`,
      strategicReason: "Notify the team about VIP churn risk from monitored support channels.",
    });
  }

  for (const issue of trackerIssues) {
    consentRows.push({
      action: "Create tracker issue",
      ticketId: issue.signalId,
      proposedChange: `Create issue "${issue.title}"`,
      strategicReason:
        "Capture VIP churn escalation in the tracker for triage and spec follow-up.",
    });
  }

  const provider = getIssueTrackerProvider(config);
  const commands = [
    ...options.slackPosts.map((post) =>
      buildSlackPostMcpCommand(post.channel, post.message)
    ),
    ...buildEscalationTrackerCommands(trackerIssues, provider),
  ];

  return {
    requiresHitl: true,
    consentTable: buildHitlConsentTable({
      platform: "Slack and tracker",
      rows: consentRows,
    }),
    mutations: {
      slackPosts: options.slackPosts,
      trackerIssues,
    },
    commands,
  };
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   approved: boolean,
 *   plan: ReturnType<typeof buildEscalationHitlPlan>
 * }} options
 * @returns {{
 *   approved: true,
 *   commands: string[]
 * }}
 */
function recordEscalationMutations(options) {
  if (!options.approved) {
    throw new Error(
      "Explicit [Y] consent required before recording escalation mutations."
    );
  }

  if (
    options.plan.mutations.trackerIssues.length > 0 &&
    !isTrackerConnected(options.config)
  ) {
    throw new Error(
      "recordEscalationMutations requires a connected issue tracker when creating escalation issues."
    );
  }

  return {
    approved: true,
    commands: options.plan.commands,
  };
}

/**
 * @param {Array<{ urgencyLevel: string, vipElevated: boolean }>} rows
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function resolveEscalationFollowUpSkill(rows, config) {
  const hasHighUrgency = rows.some(
    (row) =>
      row.urgencyLevel === ESCALATION_URGENCY.high ||
      row.urgencyLevel === ESCALATION_URGENCY.critical
  );

  if (hasHighUrgency && isTrackerConnected(config)) {
    return NEXT_SKILL_TRIAGE;
  }

  return NEXT_SKILL_HANDOFF;
}

/**
 * @param {{
 *   repoRoot: string,
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   messages: Array<Record<string, unknown>>,
 *   canvasAvailable?: boolean
 * }} options
 * @returns {{
 *   readPlan: ReturnType<typeof buildSlackEscalationReadPlan>,
 *   context: ReturnType<typeof loadEscalationContext>,
 *   messages: SlackMessage[],
 *   rows: EscalationClassificationRow[],
 *   summary: string,
 *   output: ReturnType<typeof formatEscalateOutput>,
 *   highUrgencyCount: number,
 *   vipCount: number,
 *   nextSkill: string,
 *   alertChannel: string | null
 * }}
 */
function runEscalate(options) {
  const readPlan = buildSlackEscalationReadPlan(options.repoRoot, options.config);
  const context = loadEscalationContext(options.productHeroDir, options.config);
  const messages = normalizeSlackMessages(options.messages);
  const rows = buildEscalationClassificationRows(messages, context);
  const summary = buildEscalationSummaryMarkdown(rows);
  const output = formatEscalateOutput({
    summary,
    itemCount: rows.length,
    canvasAvailable: options.canvasAvailable,
  });
  const monitoring = getSlackMonitoringConfig(options.config);

  return {
    readPlan,
    context,
    messages,
    rows,
    summary,
    output,
    highUrgencyCount: rows.filter(
      (row) =>
        row.urgencyLevel === ESCALATION_URGENCY.high ||
        row.urgencyLevel === ESCALATION_URGENCY.critical
    ).length,
    vipCount: rows.filter((row) => row.vipElevated).length,
    nextSkill: resolveEscalationFollowUpSkill(rows, options.config),
    alertChannel: monitoring.alertChannel,
  };
}

module.exports = {
  NEXT_SKILL_HANDOFF,
  NEXT_SKILL_TRIAGE,
  CANVAS_MIN_ITEMS_FOR_ESCALATE,
  ESCALATION_URGENCY,
  getEscalateVocabulary,
  getTier1VipAccounts,
  loadEscalationContext,
  extractChurnKeywords,
  extractProductStackKeywords,
  normalizeSlackMessages,
  scoreEscalationSignal,
  buildEscalationClassificationRows,
  buildEscalationSummaryMarkdown,
  shouldPreferCanvasForEscalate,
  buildEscalateCanvasRenderHint,
  formatEscalateOutput,
  buildEscalateBrief,
  buildSlackEscalationReadPlan,
  buildEscalationHitlPlan,
  buildEscalationTrackerCommands,
  recordEscalationMutations,
  resolveEscalationFollowUpSkill,
  runEscalate,
};
