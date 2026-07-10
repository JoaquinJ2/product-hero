const { writeFileSync, readFileSync } = require("fs");
const { join, posix } = require("path");
const { execFileSync } = require("child_process");
const { assertProductHeroWritePath } = require("./glossary");
const { buildHitlConsentTable } = require("./hitl");
const {
  toSlug,
  getSpecFolders,
  parseSpecFrontmatter,
  buildSpecFrontmatter,
  listMarkdownFilesRecursive,
} = require("./to-spec");
const { MATT_TRACKER_REL } = require("./issue-tracker");

const NEXT_SKILL_SUGGESTION = "/ph-handoff";
const VERTICAL_SLICES_MARKER =
  "<!-- md-only mode only. Removed after tracker migration -->";

/** @type {readonly { id: string, label: string }[]} */
const PUBLISH_GATE_CHECKLIST = Object.freeze([
  {
    id: "openQuestions",
    label: "Draft spec has zero unchecked open questions",
  },
  {
    id: "codebaseExplored",
    label: "Codebase explored: files, existing tests, shared components named in ticket",
  },
  {
    id: "acceptanceCriteriaSplit",
    label: "AC split: dev-verifiable vs human QA",
  },
  {
    id: "filterParity",
    label: "Filter/hook parity documented when detail page uses different pipeline",
  },
  {
    id: "labelsReady",
    label: "Labels follow docs/agents/triage-labels.md",
  },
]);

/**
 * @param {string} specContent
 * @returns {boolean}
 */
function specHasUncheckedOpenQuestions(specContent) {
  const sectionMatch = specContent.match(
    /## Open Questions([\s\S]*?)(?=\n## |\s*$)/i
  );
  if (!sectionMatch) {
    return false;
  }

  return /- \[ \]/.test(sectionMatch[1]);
}

/**
 * @param {{
 *   openQuestionsResolved: boolean,
 *   codebaseExplored: boolean,
 *   acceptanceCriteriaSplit: boolean,
 *   filterParityDocumented?: boolean,
 *   filterParityRequired?: boolean,
 *   labelsDocumentReady?: boolean,
 *   prsOrigin?: boolean,
 *   blockers?: string[]
 * }} input
 * @returns {{
 *   readyForDev: boolean,
 *   checklist: Array<{ id: string, label: string, passed: boolean }>,
 *   recommendedLabels: string[],
 *   summaryMarkdown: string,
 *   blockedReason: string | null
 * }}
 */
function buildTicketPublishGate(input) {
  const filterRequired = input.filterParityRequired === true;
  const filterPassed = filterRequired ? input.filterParityDocumented === true : true;

  const checklist = [
    {
      id: "openQuestions",
      label: PUBLISH_GATE_CHECKLIST[0].label,
      passed: input.openQuestionsResolved === true,
    },
    {
      id: "codebaseExplored",
      label: PUBLISH_GATE_CHECKLIST[1].label,
      passed: input.codebaseExplored === true,
    },
    {
      id: "acceptanceCriteriaSplit",
      label: PUBLISH_GATE_CHECKLIST[2].label,
      passed: input.acceptanceCriteriaSplit === true,
    },
    {
      id: "filterParity",
      label: PUBLISH_GATE_CHECKLIST[3].label,
      passed: filterPassed,
    },
    {
      id: "labelsReady",
      label: PUBLISH_GATE_CHECKLIST[4].label,
      passed: input.labelsDocumentReady !== false,
    },
  ];

  const readyForDev = checklist.every((item) => item.passed);
  const recommendedLabels = readyForDev
    ? input.prsOrigin
      ? ["ready-for-agent", "prs-triage"]
      : ["ready-for-agent"]
    : ["needs-info"];

  const summaryLines = [
    "## READY-FOR-DEV CHECKLIST",
    "",
    ...checklist.map((item) => `- [${item.passed ? "x" : " "}] ${item.label}`),
    "",
    readyForDev
      ? `Recommended labels: ${recommendedLabels.join(", ")}`
      : "Gate failed — apply **needs-info**; do **not** apply ready-for-agent.",
  ];

  if (!readyForDev && Array.isArray(input.blockers) && input.blockers.length > 0) {
    summaryLines.push("", "Blockers:", ...input.blockers.map((item) => `- ${item}`));
  }

  return {
    readyForDev,
    checklist,
    recommendedLabels,
    summaryMarkdown: summaryLines.join("\n"),
    blockedReason: readyForDev
      ? null
      : (input.blockers || []).join("; ") || "Publish gate checklist incomplete.",
  };
}

/**
 * @param {{
 *   whatToBuild: string,
 *   codeSeams?: string[],
 *   devCriteria: string[],
 *   qaCriteria: string[],
 *   specRelativePath: string,
 *   blockedBy?: string | null
 * }} options
 * @returns {string}
 */
function buildDevReadyTicketBody(options) {
  const lines = ["## What to build", "", options.whatToBuild.trim(), ""];

  if (Array.isArray(options.codeSeams) && options.codeSeams.length > 0) {
    lines.push("## Code seams (verified)", "");
    for (const seam of options.codeSeams) {
      lines.push(`- ${seam.trim()}`);
    }
    lines.push("");
  }

  lines.push("## Acceptance criteria — dev-verifiable", "");
  for (const criterion of options.devCriteria) {
    lines.push(`- [ ] ${criterion.trim()}`);
  }

  lines.push("");
  lines.push("## Acceptance criteria — human QA", "");
  for (const criterion of options.qaCriteria) {
    lines.push(`- [ ] ${criterion.trim()}`);
  }

  lines.push("");
  lines.push("## Spec", "");
  lines.push(options.specRelativePath.trim());
  lines.push("");
  lines.push("## Blocked by", "");
  lines.push(options.blockedBy?.trim() || "None");

  return lines.join("\n").trimEnd();
}

/**
 * @param {string} specContent
 * @returns {{
 *   openQuestionsResolved: boolean,
 *   hasOpenQuestionsSection: boolean
 * }}
 */
function evaluateSpecPublishReadiness(specContent) {
  const hasOpenQuestions = specHasUncheckedOpenQuestions(specContent);
  return {
    openQuestionsResolved: !hasOpenQuestions,
    hasOpenQuestionsSection: /## Open Questions/i.test(specContent),
  };
}


/**
 * @typedef {{
 *   title: string,
 *   scope?: string,
 *   blockedBy?: string | null,
 *   acceptanceCriteria: string[]
 * }} VerticalSlice
 */

/**
 * @param {Record<string, unknown>} config
 * @returns {boolean}
 */
function isMdOnlyMode(config) {
  const tracker = config.issue_tracker;
  if (!tracker || typeof tracker !== "object") {
    throw new Error("Config is missing issue_tracker.");
  }

  return tracker.provider === "none";
}

/**
 * @param {Record<string, unknown>} config
 * @returns {boolean}
 */
function isTrackerConnected(config) {
  return !isMdOnlyMode(config);
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function getIssueTrackerProvider(config) {
  const tracker = config.issue_tracker;
  if (!tracker || typeof tracker !== "object") {
    throw new Error("Config is missing issue_tracker.");
  }

  const provider = tracker.provider;
  if (typeof provider !== "string" || !provider.trim()) {
    throw new Error("issue_tracker.provider must be a non-empty string.");
  }

  return provider;
}

/**
 * @param {string} provider
 * @param {number | string} id
 * @returns {string}
 */
function formatTrackerRef(provider, id) {
  return `${provider}:${id}`;
}

/**
 * @param {VerticalSlice} slice
 * @param {{
 *   deliveryUnit: string,
 *   parentUnit: string,
 *   trackerParent?: string | null
 * }} context
 * @returns {string}
 */
function buildGitHubIssueBody(slice, context) {
  const lines = ["## Parent", ""];

  if (context.trackerParent) {
    lines.push(context.trackerParent);
  } else {
    lines.push(`Parent unit: ${context.parentUnit}`);
  }

  lines.push("");
  lines.push(`Delivery unit: ${context.deliveryUnit}`);
  lines.push("");
  lines.push(`**Blocked by:** ${slice.blockedBy?.trim() || "None"}`);

  if (slice.scope && slice.scope.trim()) {
    lines.push("");
    lines.push(slice.scope.trim());
  }

  lines.push("");
  lines.push("## Acceptance Criteria");
  lines.push("");
  for (const criterion of slice.acceptanceCriteria) {
    lines.push(`- [ ] ${criterion.trim()}`);
  }

  return lines.join("\n").trimEnd();
}

/**
 * @param {string} content
 * @returns {VerticalSlice[]}
 */
function parseEmbeddedVerticalSlices(content) {
  const sectionMatch = content.match(/## Vertical Slices([\s\S]*?)(?=\n## |\s*$)/);
  if (!sectionMatch) {
    return [];
  }

  const section = sectionMatch[1];
  const slicePattern =
    /### Slice \d+:\s*(.+)\n\*\*Blocked by:\*\*\s*(.+)(?:\n\n([\s\S]*?))?\n\n((?:- \[ \].*\n?)+)/g;

  /** @type {VerticalSlice[]} */
  const slices = [];
  let match;

  while ((match = slicePattern.exec(section)) !== null) {
    const title = match[1].trim();
    const blockedByRaw = match[2].trim();
    const scope = match[3] ? match[3].trim() : "";
    const criteriaBlock = match[4];
    const acceptanceCriteria = [...criteriaBlock.matchAll(/- \[ \]\s*(.+)/g)].map((item) =>
      item[1].trim()
    );

    slices.push({
      title,
      scope: scope || undefined,
      blockedBy: blockedByRaw.toLowerCase() === "none" ? null : blockedByRaw,
      acceptanceCriteria,
    });
  }

  return slices;
}

/**
 * @param {string} specContent
 * @returns {string}
 */
function removeVerticalSlicesSection(specContent) {
  return specContent
    .replace(/\n?## Vertical Slices[\s\S]*?(?=\n## |\s*$)/, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd()
    .concat("\n");
}

/**
 * @param {string} specContent
 * @param {{
 *   trackerRefs: string[],
 *   trackerParent?: string | null
 * }} options
 * @returns {string}
 */
function updateSpecTrackerFrontmatter(specContent, options) {
  const frontmatterMatch = specContent.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!frontmatterMatch) {
    throw new Error("Spec is missing YAML frontmatter.");
  }

  const parsed = parseSpecFrontmatter(specContent);
  const today = new Date().toISOString().slice(0, 10);
  const updatedFrontmatter = buildSpecFrontmatter({
    ...parsed,
    tracker_parent:
      options.trackerParent === undefined ? parsed.tracker_parent ?? null : options.trackerParent,
    tracker_refs: options.trackerRefs,
    updated: today,
  });

  return specContent.replace(/^---\r?\n[\s\S]*?\r?\n---/, updatedFrontmatter);
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function trackerPlatformLabel(config) {
  const provider = getIssueTrackerProvider(config);
  if (provider === "github") {
    return "GitHub";
  }
  if (provider === "jira") {
    return "Jira";
  }
  if (provider === "linear") {
    return "Linear";
  }

  return provider;
}

/**
 * @param {VerticalSlice[]} slices
 * @param {string} strategicReason
 * @returns {Array<{
 *   action: string,
 *   ticketId: string,
 *   proposedChange: string,
 *   strategicReason: string
 * }>}
 */
function buildTrackerConsentRows(slices, strategicReason, provider) {
  const actionByProvider = {
    jira: "Create Jira issue",
    linear: "Create Linear issue",
  };
  const action = actionByProvider[provider] || "Create issue";

  return slices.map((slice, index) => ({
    action,
    ticketId: "(new)",
    proposedChange: `Title: Slice ${index + 1}: ${slice.title.trim()}`,
    strategicReason: `${strategicReason} (slice ${index + 1}/${slices.length})`,
  }));
}

/**
 * @param {VerticalSlice} slice
 * @param {{
 *   deliveryUnit: string,
 *   parentUnit: string,
 *   trackerParent?: string | null
 * }} context
 * @param {string} provider
 * @returns {string}
 */
function buildTrackerIssueBody(slice, context) {
  return buildGitHubIssueBody(slice, context);
}

/**
 * @param {string} provider
 */
function assertTrackerWriteProviderSupported(provider) {
  if (!["github", "jira", "linear"].includes(provider)) {
    throw new Error(`Tracker provider "${provider}" is not supported yet.`);
  }
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   deliveryUnit: string,
 *   slices?: VerticalSlice[]
 * }} options
 * @param {string} draftContent
 * @returns {VerticalSlice[]}
 */
function resolveTrackerSlices(options, draftContent) {
  if (Array.isArray(options.slices) && options.slices.length > 0) {
    buildVerticalSlicesSection(options.slices);
    return options.slices;
  }

  const embedded = parseEmbeddedVerticalSlices(draftContent);
  if (embedded.length > 0) {
    return embedded;
  }

  throw new Error("At least one vertical slice is required.");
}

/**
 * @param {{
 *   title: string,
 *   body: string,
 *   cwd?: string
 * }} options
 * @returns {number}
 */
function defaultCreateGitHubIssue(options) {
  const output = execFileSync(
    "gh",
    ["issue", "create", "--title", options.title, "--body", options.body],
    {
      cwd: options.cwd,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    }
  );

  const urlMatch = output.match(/\/issues\/(\d+)\s*$/m);
  if (!urlMatch) {
    throw new Error("Could not parse GitHub issue number from gh output.");
  }

  return Number(urlMatch[1]);
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   deliveryUnit: string,
 *   slices?: VerticalSlice[],
 *   strategicReason: string
 * }} options
 * @returns {{
 *   mode: "tracker",
 *   status: "pending-consent",
 *   draftRelativePath: string,
 *   sliceCount: number,
 *   consentTable: string,
 *   consentRows: ReturnType<typeof buildTrackerConsentRows>
 * }}
 */
function prepareTrackerVerticalSlices(options) {
  if (!isTrackerConnected(options.config)) {
    throw new Error(
      "prepareTrackerVerticalSlices requires a connected issue tracker."
    );
  }

  const provider = getIssueTrackerProvider(options.config);
  assertTrackerWriteProviderSupported(provider);

  const draft = requireDraftSpec(
    options.productHeroDir,
    options.config,
    options.deliveryUnit
  );
  const slices = resolveTrackerSlices(options, draft.content);
  const consentRows = buildTrackerConsentRows(
    slices,
    options.strategicReason,
    provider
  );
  const consentTable = buildHitlConsentTable({
    platform: trackerPlatformLabel(options.config),
    rows: consentRows,
  });

  return {
    mode: "tracker",
    status: "pending-consent",
    draftRelativePath: draft.relativePath,
    sliceCount: slices.length,
    consentTable,
    consentRows,
  };
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   deliveryUnit: string,
 *   slices?: VerticalSlice[],
 *   trackerRefs: string[],
 *   trackerParent?: string | null,
 *   approved: boolean
 * }} options
 * @returns {{
 *   mode: "tracker",
 *   draftRelativePath: string,
 *   sliceCount: number,
 *   trackerRefs: string[],
 *   trackerParent: string | null,
 *   nextSkill: string
 * }}
 */
function applyTrackerRefsToSpec(options) {
  if (!options.approved) {
    throw new Error("Explicit [Y] consent required before recording tracker refs.");
  }

  if (!isTrackerConnected(options.config)) {
    throw new Error("applyTrackerRefsToSpec requires a connected issue tracker.");
  }

  if (!Array.isArray(options.trackerRefs) || options.trackerRefs.length === 0) {
    throw new Error(
      `trackerRefs required — create issues via ${MATT_TRACKER_REL} first.`
    );
  }

  const draft = requireDraftSpec(
    options.productHeroDir,
    options.config,
    options.deliveryUnit
  );
  const slices = resolveTrackerSlices(options, draft.content);

  if (options.trackerRefs.length !== slices.length) {
    throw new Error(
      `Expected ${slices.length} tracker refs, got ${options.trackerRefs.length}.`
    );
  }

  const parsed = parseSpecFrontmatter(draft.content);
  let updatedContent = removeVerticalSlicesSection(draft.content);
  updatedContent = updateSpecTrackerFrontmatter(updatedContent, {
    trackerRefs: options.trackerRefs,
    trackerParent:
      options.trackerParent === undefined
        ? (typeof parsed.tracker_parent === "string" ? parsed.tracker_parent : null)
        : options.trackerParent ?? null,
  });

  const productHeroRelativePath = `.product-hero/${draft.relativePath}`;
  assertProductHeroWritePath(productHeroRelativePath);

  const draftAbsolutePath = join(options.productHeroDir, draft.relativePath);
  writeFileSync(draftAbsolutePath, updatedContent, "utf8");

  const trackerParent =
    options.trackerParent === undefined
      ? (typeof parsed.tracker_parent === "string" ? parsed.tracker_parent : null)
      : options.trackerParent ?? null;

  return {
    mode: "tracker",
    draftRelativePath: draft.relativePath,
    sliceCount: slices.length,
    trackerRefs: options.trackerRefs,
    trackerParent,
    nextSkill: NEXT_SKILL_SUGGESTION,
  };
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   deliveryUnit: string,
 *   slices?: VerticalSlice[],
 *   trackerRefs?: string[],
 *   trackerParent?: string | null,
 *   approved: boolean,
 *   repoRoot?: string,
 *   createGitHubIssue?: (options: { title: string, body: string, cwd?: string }) => number,
 *   publishGate?: ReturnType<typeof buildTicketPublishGate>
 * }} options
 * @returns {Promise<{
 *   mode: "tracker",
 *   draftRelativePath: string,
 *   sliceCount: number,
 *   trackerRefs: string[],
 *   trackerParent: string | null,
 *   nextSkill: string
 * }>}
 */
async function writeTrackerVerticalSlices(options) {
  if (!options.approved) {
    throw new Error("Explicit [Y] consent required before creating tracker issues.");
  }

  if (!isTrackerConnected(options.config)) {
    throw new Error(
      "writeTrackerVerticalSlices requires a connected issue tracker."
    );
  }

  const provider = getIssueTrackerProvider(options.config);
  assertTrackerWriteProviderSupported(provider);

  if (options.publishGate && !options.publishGate.readyForDev) {
    throw new Error(
      `Publish gate failed: ${options.publishGate.blockedReason || "checklist incomplete"}`
    );
  }

  if (provider !== "github") {
    if (!options.trackerRefs) {
      throw new Error(
        `Provider "${provider}" requires creating issues via ${MATT_TRACKER_REL}, then applyTrackerRefsToSpec({ trackerRefs }).`
      );
    }

    return applyTrackerRefsToSpec({
      productHeroDir: options.productHeroDir,
      config: options.config,
      deliveryUnit: options.deliveryUnit,
      slices: options.slices,
      trackerRefs: options.trackerRefs,
      trackerParent: options.trackerParent,
      approved: true,
    });
  }

  const draft = requireDraftSpec(
    options.productHeroDir,
    options.config,
    options.deliveryUnit
  );
  const slices = resolveTrackerSlices(options, draft.content);
  const parsed = parseSpecFrontmatter(draft.content);
  const parentUnit =
    typeof parsed.parent_unit === "string" ? parsed.parent_unit : toSlug(options.deliveryUnit);
  const cwd = options.repoRoot || join(options.productHeroDir, "..");

  /** @type {string[]} */
  const trackerRefs = [];

  for (const [index, slice] of slices.entries()) {
    const title = `Slice ${index + 1}: ${slice.title.trim()}`;
    const body = buildTrackerIssueBody(slice, {
      deliveryUnit: toSlug(options.deliveryUnit),
      parentUnit,
      trackerParent: options.trackerParent,
    });

    const createIssue = options.createGitHubIssue || defaultCreateGitHubIssue;
    const issueNumber = createIssue({ title, body, cwd });
    trackerRefs.push(formatTrackerRef("github", issueNumber));
  }

  return applyTrackerRefsToSpec({
    productHeroDir: options.productHeroDir,
    config: options.config,
    deliveryUnit: options.deliveryUnit,
    slices,
    trackerRefs,
    trackerParent: options.trackerParent,
    approved: true,
  });
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @param {string} deliveryUnitSlug
 * @returns {{ relativePath: string, content: string } | null}
 */
function findDraftSpec(productHeroDir, config, deliveryUnitSlug) {
  const { delivery_specs_draft } = getSpecFolders(config);
  const draftRoot = join(productHeroDir, delivery_specs_draft);
  const slug = toSlug(deliveryUnitSlug);

  for (const filePath of listMarkdownFilesRecursive(draftRoot)) {
    const content = readFileSync(filePath, "utf8");
    const parsed = parseSpecFrontmatter(content);
    const fileSlug = toSlug(filePath.split("/").pop().replace(/\.md$/, ""));

    if (parsed.delivery_unit === slug || fileSlug === slug) {
      const relativePath = posix.join(
        delivery_specs_draft,
        filePath.slice(draftRoot.length + 1).replace(/\\/g, "/")
      );

      return { relativePath, content };
    }
  }

  return null;
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @param {string} deliveryUnit
 * @returns {{ relativePath: string, content: string }}
 */
function requireDraftSpec(productHeroDir, config, deliveryUnit) {
  const draft = findDraftSpec(productHeroDir, config, deliveryUnit);
  if (!draft) {
    throw new Error(
      `No draft spec found for delivery unit: ${toSlug(deliveryUnit)}. Run /ph-to-spec first.`
    );
  }

  return draft;
}

/**
 * @param {VerticalSlice[]} slices
 * @returns {string}
 */
function buildVerticalSlicesSection(slices) {
  if (!Array.isArray(slices) || slices.length === 0) {
    throw new Error("At least one vertical slice is required.");
  }

  const lines = ["## Vertical Slices", VERTICAL_SLICES_MARKER, ""];

  slices.forEach((slice, index) => {
    if (!slice.title || !slice.title.trim()) {
      throw new Error(`Slice ${index + 1} is missing a title.`);
    }

    if (!Array.isArray(slice.acceptanceCriteria) || slice.acceptanceCriteria.length === 0) {
      throw new Error(`Slice ${index + 1} requires acceptance criteria.`);
    }

    lines.push(`### Slice ${index + 1}: ${slice.title.trim()}`);
    lines.push(`**Blocked by:** ${slice.blockedBy?.trim() || "None"}`);

    if (slice.scope && slice.scope.trim()) {
      lines.push("");
      lines.push(slice.scope.trim());
    }

    lines.push("");
    for (const criterion of slice.acceptanceCriteria) {
      lines.push(`- [ ] ${criterion.trim()}`);
    }
    lines.push("");
  });

  return lines.join("\n").trimEnd();
}

/**
 * @param {string} specContent
 * @param {string} slicesSection
 * @returns {string}
 */
function embedVerticalSlicesInSpec(specContent, slicesSection) {
  const existingPattern = /## Vertical Slices[\s\S]*?(?=\n## |\s*$)/;

  if (existingPattern.test(specContent)) {
    return specContent.replace(existingPattern, slicesSection);
  }

  const outOfScopeMatch = specContent.match(/\n## Out of Scope/);
  if (outOfScopeMatch && outOfScopeMatch.index !== undefined) {
    return (
      specContent.slice(0, outOfScopeMatch.index) +
      `\n\n${slicesSection}\n` +
      specContent.slice(outOfScopeMatch.index)
    );
  }

  return `${specContent.trimEnd()}\n\n${slicesSection}\n`;
}

/**
 * @param {string} specContent
 * @returns {string}
 */
function touchSpecUpdatedDate(specContent) {
  const today = new Date().toISOString().slice(0, 10);
  const frontmatterMatch = specContent.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!frontmatterMatch) {
    return specContent;
  }

  const parsed = parseSpecFrontmatter(specContent);
  const updatedFrontmatter = buildSpecFrontmatter({
    ...parsed,
    updated: today,
  });

  return specContent.replace(/^---\r?\n[\s\S]*?\r?\n---/, updatedFrontmatter);
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   deliveryUnit: string,
 *   slices: VerticalSlice[]
 * }} options
 * @returns {{
 *   mode: "md-only",
 *   draftRelativePath: string,
 *   sliceCount: number,
 *   nextSkill: string
 * }}
 */
function writeEmbeddedVerticalSlices(options) {
  if (!isMdOnlyMode(options.config)) {
    throw new Error(
      "writeEmbeddedVerticalSlices requires md-only mode (issue_tracker.provider: none)."
    );
  }

  const draft = requireDraftSpec(
    options.productHeroDir,
    options.config,
    options.deliveryUnit
  );

  const slicesSection = buildVerticalSlicesSection(options.slices);
  let updatedContent = embedVerticalSlicesInSpec(draft.content, slicesSection);
  updatedContent = touchSpecUpdatedDate(updatedContent);

  const productHeroRelativePath = `.product-hero/${draft.relativePath}`;
  assertProductHeroWritePath(productHeroRelativePath);

  const draftAbsolutePath = join(options.productHeroDir, draft.relativePath);
  writeFileSync(draftAbsolutePath, updatedContent, "utf8");

  return {
    mode: "md-only",
    draftRelativePath: draft.relativePath,
    sliceCount: options.slices.length,
    nextSkill: NEXT_SKILL_SUGGESTION,
  };
}

module.exports = {
  NEXT_SKILL_SUGGESTION,
  VERTICAL_SLICES_MARKER,
  PUBLISH_GATE_CHECKLIST,
  isMdOnlyMode,
  isTrackerConnected,
  getIssueTrackerProvider,
  formatTrackerRef,
  buildGitHubIssueBody,
  buildTrackerIssueBody,
  buildDevReadyTicketBody,
  specHasUncheckedOpenQuestions,
  evaluateSpecPublishReadiness,
  buildTicketPublishGate,
  assertTrackerWriteProviderSupported,
  buildHitlConsentTable,
  parseEmbeddedVerticalSlices,
  removeVerticalSlicesSection,
  updateSpecTrackerFrontmatter,
  prepareTrackerVerticalSlices,
  applyTrackerRefsToSpec,
  writeTrackerVerticalSlices,
  findDraftSpec,
  requireDraftSpec,
  buildVerticalSlicesSection,
  embedVerticalSlicesInSpec,
  writeEmbeddedVerticalSlices,
};
