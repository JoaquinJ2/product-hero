const {
  loadReconciliationContext,
  buildDriftTableRows,
  hasReconciliationDrift,
  buildSyncDriftTableMarkdown,
  buildSyncBrief,
  buildCanvasRenderHint,
  formatReconciliationOutput,
  buildTrackerReconciliationReadPlan,
} = require("./reconciliation");

const NEXT_SKILL_AFTER_SYNC = "/ph-prioritize";

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @param {{
 *   trackerIssues?: Array<{ ref: string, status?: string, priority?: string }>,
 *   canvasAvailable?: boolean
 * }} [options]
 * @returns {{
 *   rows: ReturnType<typeof buildDriftTableRows>,
 *   table: string,
 *   output: ReturnType<typeof formatReconciliationOutput>,
 *   trackerReadPlan: ReturnType<typeof buildTrackerReconciliationReadPlan>,
 *   driftDetected: boolean,
 *   nextSkill: string | null
 * }}
 */
function runSync(productHeroDir, config, options = {}) {
  const context = loadReconciliationContext(productHeroDir, config);
  const rows = buildDriftTableRows({
    roadmapItems: context.roadmapItems,
    specRecords: context.specRecords,
    config,
    trackerIssues: options.trackerIssues,
  });

  const table = buildSyncDriftTableMarkdown(config, rows);
  const driftDetected = hasReconciliationDrift(rows);
  const canvasHint = buildCanvasRenderHint({
    title: "sync drift table",
    rows,
  });

  return {
    rows,
    table,
    output: formatReconciliationOutput({
      config,
      markdown: table,
      canvasHint,
      canvasAvailable: options.canvasAvailable,
    }),
    trackerReadPlan: buildTrackerReconciliationReadPlan(config),
    driftDetected,
    nextSkill: driftDetected ? NEXT_SKILL_AFTER_SYNC : null,
  };
}

module.exports = {
  NEXT_SKILL_AFTER_SYNC,
  buildSyncBrief,
  runSync,
};
