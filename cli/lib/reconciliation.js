const { readFileSync, existsSync, statSync } = require("fs");
const { join } = require("path");
const { getConfigValue, interpolate } = require("./interpolate");
const {
  UNASSIGNED_BUCKET,
  toSlug,
  getSpecFolders,
  listMarkdownFilesRecursive,
  parseSpecFrontmatter,
} = require("./to-spec");
const { parseRoadmap } = require("./prioritize");
const {
  parseEmbeddedVerticalSlices,
  isMdOnlyMode,
  isTrackerConnected,
  getIssueTrackerProvider,
} = require("./to-tickets");
const { buildJiraReconciliationReadPlan } = require("./jira");
const { buildLinearReconciliationReadPlan } = require("./linear");

const UNASSIGNED_MAX_AGE_MS = 48 * 60 * 60 * 1000;

const ISSUE_DUPLICATE = "duplicate";
const ISSUE_ORPHAN_SPEC = "orphan-spec";
const ISSUE_ORPHAN_TICKET = "orphan-ticket";
const ISSUE_SPEC_TRACKER_DRIFT = "spec-tracker-drift";
const ISSUE_UNASSIGNED_STALE = "unassigned-stale";
const ISSUE_MISSING_SPEC = "missing-spec";
const ISSUE_PRIORITY_DRIFT = "priority-drift";

/**
 * @param {Record<string, unknown>} config
 * @returns {{
 *   syncMode: string,
 *   priorityAuthority: string,
 *   statusAuthority: string,
 *   provider: string,
 *   deliveryUnitLabel: string,
 *   parentUnitLabel: string
 * }}
 */
function getReconciliationAuthorities(config) {
  return {
    syncMode: getConfigValue(config, "issue_tracker.sync_mode") || "md-only",
    priorityAuthority: getConfigValue(config, "issue_tracker.priority_authority") || "md",
    statusAuthority: getConfigValue(config, "issue_tracker.status_authority") || "tracker",
    provider: getConfigValue(config, "issue_tracker.provider") || "none",
    deliveryUnitLabel:
      getConfigValue(config, "core_entities.delivery_unit") || "delivery unit",
    parentUnitLabel:
      getConfigValue(config, "core_entities.parent_unit") || "parent unit",
  };
}

/**
 * @param {string} roadmapContent
 * @returns {Array<{
 *   slug: string,
 *   section: string,
 *   parentUnit: string | null,
 *   specPath: string | null,
 *   trackerRefs: string[],
 *   line: string
 * }>}
 */
function flattenRoadmapItems(roadmapContent) {
  const parsed = parseRoadmap(roadmapContent);
  /** @type {Array<{
 *   slug: string,
 *   section: string,
 *   parentUnit: string | null,
 *   specPath: string | null,
 *   trackerRefs: string[],
 *   line: string
 * }>} */
  const items = [];

  for (const section of ["now", "next", "later", "shipped"]) {
    for (const entry of parsed.sections[section] || []) {
      const trackerRefs = [];
      for (const [key, value] of Object.entries(entry.metadata)) {
        if (["github", "jira", "linear"].includes(key)) {
          trackerRefs.push(`${key}:${value}`);
        }
      }

      items.push({
        slug: entry.slug,
        section,
        parentUnit: entry.metadata.parent || null,
        specPath: entry.metadata.spec || null,
        trackerRefs,
        line: entry.line,
      });
    }
  }

  return items;
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @returns {Array<{
 *   slug: string,
 *   parentUnit: string,
 *   relativePath: string,
 *   specLayer: "draft" | "live",
 *   status: string,
 *   trackerRefs: string[],
 *   hasEmbeddedSlices: boolean,
 *   createdAt: string | null,
 *   updatedAt: string | null,
 *   modifiedAtMs: number,
 *   isUnassigned: boolean
 * }>}
 */
function listSpecRecords(productHeroDir, config) {
  const { delivery_specs_draft, delivery_specs_live } = getSpecFolders(config);
  /** @type {Array<{
 *   slug: string,
 *   parentUnit: string,
 *   relativePath: string,
 *   specLayer: "draft" | "live",
 *   status: string,
 *   trackerRefs: string[],
 *   hasEmbeddedSlices: boolean,
 *   createdAt: string | null,
 *   updatedAt: string | null,
 *   modifiedAtMs: number,
 *   isUnassigned: boolean
 * }>} */
  const records = [];

  for (const layer of [
    { key: "draft", folder: delivery_specs_draft },
    { key: "live", folder: delivery_specs_live },
  ]) {
    const root = join(productHeroDir, layer.folder);
    for (const filePath of listMarkdownFilesRecursive(root)) {
      const content = readFileSync(filePath, "utf8");
      const parsed = parseSpecFrontmatter(content);
      const relativePath = join(layer.folder, filePath.slice(root.length + 1)).replace(
        /\\/g,
        "/"
      );
      const slug =
        (parsed.delivery_unit ? String(parsed.delivery_unit) : null) ||
        toSlug(filePath.split("/").pop().replace(/\.md$/, ""));
      const trackerRefs = Array.isArray(parsed.tracker_refs)
        ? parsed.tracker_refs.map((item) => String(item))
        : [];

      records.push({
        slug,
        parentUnit: parsed.parent_unit ? String(parsed.parent_unit) : "",
        relativePath,
        specLayer: layer.key,
        status: parsed.status ? String(parsed.status) : "draft",
        trackerRefs,
        hasEmbeddedSlices: parseEmbeddedVerticalSlices(content).length > 0,
        createdAt: parsed.created ? String(parsed.created) : null,
        updatedAt: parsed.updated ? String(parsed.updated) : null,
        modifiedAtMs: statSync(filePath).mtimeMs,
        isUnassigned:
          relativePath.includes(`/${UNASSIGNED_BUCKET}/`) ||
          parsed.parent_unit === UNASSIGNED_BUCKET,
      });
    }
  }

  return records;
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @returns {{
 *   roadmap: string | null,
 *   roadmapItems: ReturnType<typeof flattenRoadmapItems>,
 *   specRecords: ReturnType<typeof listSpecRecords>,
 *   authorities: ReturnType<typeof getReconciliationAuthorities>,
 *   readOnly: true
 * }}
 */
function loadReconciliationContext(productHeroDir, config) {
  const roadmapPath = join(productHeroDir, "roadmap.md");
  const roadmap = existsSync(roadmapPath) ? readFileSync(roadmapPath, "utf8") : null;

  return {
    roadmap,
    roadmapItems: roadmap ? flattenRoadmapItems(roadmap) : [],
    specRecords: listSpecRecords(productHeroDir, config),
    authorities: getReconciliationAuthorities(config),
    readOnly: true,
  };
}

/**
 * @param {ReturnType<typeof flattenRoadmapItems>} roadmapItems
 * @returns {Array<{ type: string, slug: string, message: string }>}
 */
function findDuplicateRoadmapItems(roadmapItems) {
  const counts = new Map();
  for (const item of roadmapItems) {
    counts.set(item.slug, (counts.get(item.slug) || 0) + 1);
  }

  /** @type {Array<{ type: string, slug: string, message: string }>} */
  const issues = [];
  for (const [slug, count] of counts.entries()) {
    if (count > 1) {
      issues.push({
        type: ISSUE_DUPLICATE,
        slug,
        message: `Duplicate roadmap entries for ${slug} (${count} occurrences).`,
      });
    }
  }

  return issues;
}

/**
 * @param {ReturnType<typeof flattenRoadmapItems>} roadmapItems
 * @param {ReturnType<typeof listSpecRecords>} specRecords
 * @returns {Array<{ type: string, slug: string, message: string, path?: string }>}
 */
function findOrphanSpecs(roadmapItems, specRecords) {
  const roadmapSlugs = new Set(roadmapItems.map((item) => item.slug));

  return specRecords
    .filter((record) => !roadmapSlugs.has(record.slug))
    .map((record) => ({
      type: ISSUE_ORPHAN_SPEC,
      slug: record.slug,
      path: record.relativePath,
      message: `Orphan ${record.specLayer} spec for ${record.slug} (${record.relativePath}) is not listed in roadmap.md.`,
    }));
}

/**
 * @param {ReturnType<typeof listSpecRecords>} specRecords
 * @param {Array<{ ref: string }>} trackerIssues
 * @returns {Array<{ type: string, slug: string, message: string, ref?: string }>}
 */
function findOrphanTrackerRefs(specRecords, trackerIssues) {
  const specRefs = new Set(specRecords.flatMap((record) => record.trackerRefs));

  return trackerIssues
    .filter((issue) => !specRefs.has(issue.ref))
    .map((issue) => ({
      type: ISSUE_ORPHAN_TICKET,
      slug: issue.ref,
      ref: issue.ref,
      message: `Orphan tracker ticket ${issue.ref} has no matching tracker_refs in any spec.`,
    }));
}

/**
 * @param {ReturnType<typeof listSpecRecords>} specRecords
 * @param {Record<string, unknown>} config
 * @returns {Array<{ type: string, slug: string, message: string, path?: string }>}
 */
function findSpecTrackerDrift(specRecords, config) {
  /** @type {Array<{ type: string, slug: string, message: string, path?: string }>} */
  const issues = [];
  const trackerConnected = isTrackerConnected(config);

  for (const record of specRecords) {
    if (trackerConnected && record.hasEmbeddedSlices) {
      issues.push({
        type: ISSUE_SPEC_TRACKER_DRIFT,
        slug: record.slug,
        path: record.relativePath,
        message: `${record.relativePath} still has embedded vertical slices while tracker is connected.`,
      });
    }

    if (
      trackerConnected &&
      record.specLayer === "draft" &&
      record.trackerRefs.length === 0 &&
      !record.hasEmbeddedSlices
    ) {
      issues.push({
        type: ISSUE_SPEC_TRACKER_DRIFT,
        slug: record.slug,
        path: record.relativePath,
        message: `${record.relativePath} has no tracker_refs or embedded slices in hybrid mode.`,
      });
    }

    if (isMdOnlyMode(config) && record.trackerRefs.length > 0) {
      issues.push({
        type: ISSUE_SPEC_TRACKER_DRIFT,
        slug: record.slug,
        path: record.relativePath,
        message: `${record.relativePath} has tracker_refs in md-only mode.`,
      });
    }
  }

  return issues;
}

/**
 * @param {ReturnType<typeof listSpecRecords>} specRecords
 * @param {number} [nowMs]
 * @returns {Array<{ type: string, slug: string, message: string, path?: string }>}
 */
function findStaleUnassigned(specRecords, nowMs = Date.now()) {
  return specRecords
    .filter((record) => record.isUnassigned && nowMs - record.modifiedAtMs > UNASSIGNED_MAX_AGE_MS)
    .map((record) => ({
      type: ISSUE_UNASSIGNED_STALE,
      slug: record.slug,
      path: record.relativePath,
      message: `${record.relativePath} has been in ${UNASSIGNED_BUCKET}/ for more than 48 hours.`,
    }));
}

/**
 * @param {ReturnType<typeof flattenRoadmapItems>} roadmapItems
 * @param {ReturnType<typeof listSpecRecords>} specRecords
 * @returns {Array<{ type: string, slug: string, message: string }>}
 */
function findMissingSpecs(roadmapItems, specRecords) {
  const specSlugs = new Set(specRecords.map((record) => record.slug));

  return roadmapItems
    .filter((item) => item.section !== "shipped" && !specSlugs.has(item.slug))
    .map((item) => ({
      type: ISSUE_MISSING_SPEC,
      slug: item.slug,
      message: `Roadmap item ${item.slug} in ${item.section} has no draft or live spec.`,
    }));
}

/**
 * @param {{
 *   roadmapItems: ReturnType<typeof flattenRoadmapItems>,
 *   specRecords: ReturnType<typeof listSpecRecords>,
 *   config: Record<string, unknown>,
 *   trackerIssues?: Array<{ ref: string, status?: string, priority?: string }>,
 *   nowMs?: number
 * }} options
 * @returns {Array<{ type: string, slug: string, message: string, path?: string, ref?: string }>}
 */
function runBacklogHealthChecks(options) {
  const trackerIssues = options.trackerIssues || [];

  return [
    ...findDuplicateRoadmapItems(options.roadmapItems),
    ...findOrphanSpecs(options.roadmapItems, options.specRecords),
    ...findMissingSpecs(options.roadmapItems, options.specRecords),
    ...findSpecTrackerDrift(options.specRecords, options.config),
    ...findStaleUnassigned(options.specRecords, options.nowMs),
    ...(trackerIssues.length > 0
      ? findOrphanTrackerRefs(options.specRecords, trackerIssues)
      : []),
  ];
}

/**
 * @param {{
 *   roadmapItems: ReturnType<typeof flattenRoadmapItems>,
 *   specRecords: ReturnType<typeof listSpecRecords>,
 *   config: Record<string, unknown>,
 *   trackerIssues?: Array<{ ref: string, status?: string, priority?: string }>
 * }} options
 * @returns {Array<{
 *   slug: string,
 *   roadmapSection: string | null,
 *   specPath: string | null,
 *   trackerRefs: string,
 *   trackerStatus: string | null,
 *   drift: string
 * }>}
 */
function buildDriftTableRows(options) {
  const slugs = new Set([
    ...options.roadmapItems.map((item) => item.slug),
    ...options.specRecords.map((record) => record.slug),
    ...(options.trackerIssues || []).map((issue) => issue.ref.split(":").pop() || issue.ref),
  ]);

  const trackerByRef = new Map(
    (options.trackerIssues || []).map((issue) => [issue.ref, issue])
  );

  /** @type {Array<{
 *   slug: string,
 *   roadmapSection: string | null,
 *   specPath: string | null,
 *   trackerRefs: string,
 *   trackerStatus: string | null,
 *   drift: string
 * }>} */
  const rows = [];

  for (const slug of [...slugs].sort()) {
    const roadmap = options.roadmapItems.find((item) => item.slug === slug);
    const spec =
      options.specRecords.find((record) => record.slug === slug && record.specLayer === "draft") ||
      options.specRecords.find((record) => record.slug === slug);
    const refs = spec?.trackerRefs || roadmap?.trackerRefs || [];
    const trackerStatus =
      refs.length > 0 && trackerByRef.get(refs[0])?.status
        ? trackerByRef.get(refs[0]).status
        : null;

    /** @type {string[]} */
    const driftFlags = [];
    if (roadmap && !spec) {
      driftFlags.push("missing-spec");
    }
    if (!roadmap && spec) {
      driftFlags.push("orphan-spec");
    }
    if (spec?.hasEmbeddedSlices && isTrackerConnected(options.config)) {
      driftFlags.push("embedded-slices");
    }
    if (
      isTrackerConnected(options.config) &&
      spec &&
      spec.trackerRefs.length === 0 &&
      !spec.hasEmbeddedSlices &&
      roadmap &&
      roadmap.section !== "shipped"
    ) {
      driftFlags.push("missing-tracker-refs");
    }
    if (spec?.isUnassigned) {
      driftFlags.push("unassigned-parent");
    }

    const authorities = getReconciliationAuthorities(options.config);
    if (
      authorities.priorityAuthority === "md" &&
      roadmap &&
      trackerStatus &&
      /backlog|todo/i.test(trackerStatus) &&
      roadmap.section === "now"
    ) {
      driftFlags.push("priority-axis-ok");
    }

    rows.push({
      slug,
      roadmapSection: roadmap ? roadmap.section : null,
      specPath: spec?.relativePath || roadmap?.specPath || null,
      trackerRefs: refs.join(", ") || "—",
      trackerStatus: trackerStatus || "—",
      drift: driftFlags.length > 0 ? driftFlags.join(", ") : "aligned",
    });
  }

  return rows;
}

/**
 * @param {Array<{ drift: string }>} rows
 * @returns {boolean}
 */
function hasReconciliationDrift(rows) {
  return rows.some((row) => row.drift !== "aligned");
}

/**
 * @param {Record<string, unknown>} config
 * @param {Array<{ type: string, slug: string, message: string }>} issues
 * @returns {string}
 */
function buildBacklogHealthReport(config, issues) {
  const authorities = getReconciliationAuthorities(config);
  const grouped = {
    duplicate: issues.filter((issue) => issue.type === ISSUE_DUPLICATE),
    orphanSpec: issues.filter((issue) => issue.type === ISSUE_ORPHAN_SPEC),
    orphanTicket: issues.filter((issue) => issue.type === ISSUE_ORPHAN_TICKET),
    specTrackerDrift: issues.filter((issue) => issue.type === ISSUE_SPEC_TRACKER_DRIFT),
    unassignedStale: issues.filter((issue) => issue.type === ISSUE_UNASSIGNED_STALE),
    missingSpec: issues.filter((issue) => issue.type === ISSUE_MISSING_SPEC),
  };

  const formatList = (items) =>
    items.length > 0 ? items.map((item) => `- ${item.message}`).join("\n") : "- None.";

  return [
    "# Backlog health report",
    "",
    `Linter for ${authorities.deliveryUnitLabel} backlog across roadmap, specs, and tracker.`,
    `sync_mode: ${authorities.syncMode} | priority_authority: ${authorities.priorityAuthority} | status_authority: ${authorities.statusAuthority}`,
    "",
    "## Duplicates",
    formatList(grouped.duplicate),
    "",
    "## Orphan specs",
    formatList(grouped.orphanSpec),
    "",
    "## Orphan tickets",
    formatList(grouped.orphanTicket),
    "",
    "## Spec ↔ tracker drift",
    formatList(grouped.specTrackerDrift),
    "",
    "## Missing specs for roadmap items",
    formatList(grouped.missingSpec),
    "",
    `## Stale ${UNASSIGNED_BUCKET}/ entries (>48h)`,
    formatList(grouped.unassignedStale),
    "",
    "## Summary",
    `- Total issues: ${issues.length}`,
    `- Healthy: ${issues.length === 0 ? "yes" : "no"}`,
    "",
  ].join("\n");
}

/**
 * @param {Record<string, unknown>} config
 * @param {ReturnType<typeof buildDriftTableRows>} rows
 * @returns {string}
 */
function buildSyncDriftTableMarkdown(config, rows) {
  const authorities = getReconciliationAuthorities(config);
  const header = [
    "| Delivery unit | Roadmap | Spec | Tracker refs | Tracker status | Drift |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  const body = rows.map(
    (row) =>
      `| ${row.slug} | ${row.roadmapSection || "—"} | ${row.specPath || "—"} | ${row.trackerRefs} | ${row.trackerStatus} | ${row.drift} |`
  );

  return [
    "# Sync drift table",
    "",
    `Three-layer reconciliation for each ${authorities.deliveryUnitLabel}.`,
    `priority_authority: ${authorities.priorityAuthority} | status_authority: ${authorities.statusAuthority}`,
    "",
    ...header,
    ...body,
    "",
    `Drift detected: ${hasReconciliationDrift(rows) ? "yes" : "no"}`,
    "",
  ].join("\n");
}

/**
 * @param {{ canvasAvailable?: boolean }} [options]
 * @returns {boolean}
 */
function shouldPreferCanvas(options = {}) {
  return Boolean(options.canvasAvailable);
}

/**
 * @param {{
 *   title: string,
 *   rows?: ReturnType<typeof buildDriftTableRows>,
 *   issues?: Array<{ type: string, message: string }>
 * }} options
 * @returns {string}
 */
function buildCanvasRenderHint(options) {
  return [
    `Canvas preferred: render the ${options.title} as an interactive table.`,
    "If Canvas is unavailable, use the markdown fallback from buildSyncDriftTableMarkdown() or buildBacklogHealthReport().",
    options.rows
      ? `Rows: ${options.rows.length}. Highlight rows where drift !== "aligned".`
      : "",
    options.issues ? `Issues: ${options.issues.length}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   markdown: string,
 *   canvasHint: string,
 *   canvasAvailable?: boolean
 * }} options
 * @returns {{ format: "canvas" | "markdown", content: string, renderHint: string | null }}
 */
function formatReconciliationOutput(options) {
  if (shouldPreferCanvas({ canvasAvailable: options.canvasAvailable })) {
    return {
      format: "canvas",
      content: options.markdown,
      renderHint: options.canvasHint,
    };
  }

  return {
    format: "markdown",
    content: options.markdown,
    renderHint: null,
  };
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function buildBacklogHealthBrief(config) {
  const authorities = getReconciliationAuthorities(config);

  return [
    `# Backlog health linter`,
    "",
    `Scan roadmap.md, specs, and tracker for duplicates, orphans, spec↔tracker drift, and stale ${UNASSIGNED_BUCKET}/ entries.`,
    `Respect sync_mode (${authorities.syncMode}) and authority split: priority=${authorities.priorityAuthority}, status=${authorities.statusAuthority}.`,
    "Read-only — never mutate without HITL.",
    "",
  ].join("\n");
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function buildSyncBrief(config) {
  const authorities = getReconciliationAuthorities(config);

  return [
    "# Sync reconciliation",
    "",
    "Build an explicit drift table across roadmap priority, spec presence, and tracker refs/status.",
    `priority_authority: ${authorities.priorityAuthority} | status_authority: ${authorities.statusAuthority}`,
    "Prefer Cursor Canvas for the matrix when available; fall back to markdown table otherwise.",
    "Read-only — never mutate without HITL.",
    "",
  ].join("\n");
}

/**
 * @param {Record<string, unknown>} config
 * @returns {{
 *   provider: string,
 *   readOnly: true,
 *   summary: string,
 *   commands: string[]
 * }}
 */
function buildTrackerReconciliationReadPlan(config) {
  if (isMdOnlyMode(config)) {
    return {
      provider: "none",
      readOnly: true,
      summary: "md-only mode: reconciliation uses roadmap and embedded spec slices only.",
      commands: [],
    };
  }

  const provider = getIssueTrackerProvider(config);
  /** @type {Record<string, string[]>} */
  const commandsByProvider = {
    github: ["gh issue list --state open --json number,title,labels,state"],
  };

  if (provider === "jira") {
    return buildJiraReconciliationReadPlan(config);
  }

  if (provider === "linear") {
    return buildLinearReconciliationReadPlan(config);
  }

  return {
    provider,
    readOnly: true,
    summary: interpolate(
      "Connected tracker ({{issue_tracker.provider}}) is read-only for reconciliation skills.",
      config
    ),
    commands: commandsByProvider[provider] || [`Read open issues from ${provider} (read-only).`],
  };
}

module.exports = {
  UNASSIGNED_MAX_AGE_MS,
  ISSUE_DUPLICATE,
  ISSUE_ORPHAN_SPEC,
  ISSUE_ORPHAN_TICKET,
  ISSUE_SPEC_TRACKER_DRIFT,
  ISSUE_UNASSIGNED_STALE,
  ISSUE_MISSING_SPEC,
  ISSUE_PRIORITY_DRIFT,
  getReconciliationAuthorities,
  flattenRoadmapItems,
  listSpecRecords,
  loadReconciliationContext,
  runBacklogHealthChecks,
  buildDriftTableRows,
  hasReconciliationDrift,
  buildBacklogHealthReport,
  buildSyncDriftTableMarkdown,
  shouldPreferCanvas,
  buildCanvasRenderHint,
  formatReconciliationOutput,
  buildBacklogHealthBrief,
  buildSyncBrief,
  buildTrackerReconciliationReadPlan,
};
