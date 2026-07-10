const {
  loadReconciliationContext,
  runBacklogHealthChecks,
  buildBacklogHealthReport,
  buildBacklogHealthBrief,
  buildCanvasRenderHint,
  formatReconciliationOutput,
  buildTrackerReconciliationReadPlan,
} = require("./reconciliation");

const NEXT_SKILL_AFTER_BACKLOG_HEALTH = "/ph-sync";

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @param {{
 *   trackerIssues?: Array<{ ref: string, status?: string, priority?: string }>,
 *   nowMs?: number,
 *   canvasAvailable?: boolean
 * }} [options]
 * @returns {{
 *   issues: ReturnType<typeof runBacklogHealthChecks>,
 *   report: string,
 *   output: ReturnType<typeof formatReconciliationOutput>,
 *   trackerReadPlan: ReturnType<typeof buildTrackerReconciliationReadPlan>,
 *   nextSkill: string,
 *   healthy: boolean
 * }}
 */
function runBacklogHealth(productHeroDir, config, options = {}) {
  const context = loadReconciliationContext(productHeroDir, config);
  const issues = runBacklogHealthChecks({
    roadmapItems: context.roadmapItems,
    specRecords: context.specRecords,
    config,
    trackerIssues: options.trackerIssues,
    nowMs: options.nowMs,
  });

  const report = buildBacklogHealthReport(config, issues);
  const canvasHint = buildCanvasRenderHint({
    title: "backlog health report",
    issues,
  });

  return {
    issues,
    report,
    output: formatReconciliationOutput({
      config,
      markdown: report,
      canvasHint,
      canvasAvailable: options.canvasAvailable,
    }),
    trackerReadPlan: buildTrackerReconciliationReadPlan(config),
    nextSkill: issues.length === 0 ? null : NEXT_SKILL_AFTER_BACKLOG_HEALTH,
    healthy: issues.length === 0,
  };
}

module.exports = {
  NEXT_SKILL_AFTER_BACKLOG_HEALTH,
  buildBacklogHealthBrief,
  runBacklogHealth,
};
