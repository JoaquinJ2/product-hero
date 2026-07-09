const { getConfigValue, interpolate } = require("./interpolate");
const {
  parseSpecFrontmatter,
  findLiveSpec,
  toSlug,
} = require("./to-spec");
const {
  findDraftSpec,
  parseEmbeddedVerticalSlices,
  isMdOnlyMode,
  isTrackerConnected,
  getIssueTrackerProvider,
} = require("./to-tickets");
const { buildJiraReadPlan } = require("./jira");
const { buildLinearReadPlan } = require("./linear");

const REVIEW_STATUS_MATCHED = "matched";
const REVIEW_STATUS_GAP = "gap";
const REVIEW_STATUS_DEVIATION = "deviation";

const REVIEW_VERDICT_PASS = "pass";
const REVIEW_VERDICT_FAIL = "fail";

const NEXT_SKILL_WHEN_CLEAR = "/ship-spec";

/** @type {readonly string[]} */
const REVIEW_STATUSES = Object.freeze([
  REVIEW_STATUS_MATCHED,
  REVIEW_STATUS_GAP,
  REVIEW_STATUS_DEVIATION,
]);

/**
 * @param {string} specContent
 * @returns {string[]}
 */
function parseAcceptanceCriteria(specContent) {
  const match = specContent.match(/## Acceptance Criteria\n([\s\S]*?)(?=\n## |\s*$)/);
  if (!match) {
    return [];
  }

  return [...match[1].matchAll(/^- \[[ x]\]\s*(.+)$/gm)].map((item) => item[1].trim());
}

/**
 * @param {string} specContent
 * @param {Record<string, unknown>} config
 * @returns {{
 *   mode: "md-only" | "tracker",
 *   criteria: Array<{ criterion: string, source: string, sourceLabel: string }>,
 *   trackerRefs: string[]
 * }}
 */
function collectAcceptanceCriteria(specContent, config) {
  /** @type {Array<{ criterion: string, source: string, sourceLabel: string }>} */
  const criteria = [];

  for (const criterion of parseAcceptanceCriteria(specContent)) {
    criteria.push({
      criterion,
      source: "spec",
      sourceLabel: "Spec acceptance criteria",
    });
  }

  for (const slice of parseEmbeddedVerticalSlices(specContent)) {
    for (const criterion of slice.acceptanceCriteria) {
      criteria.push({
        criterion,
        source: `slice:${slice.title}`,
        sourceLabel: `Slice: ${slice.title}`,
      });
    }
  }

  const parsed = parseSpecFrontmatter(specContent);
  const trackerRefs = Array.isArray(parsed.tracker_refs)
    ? parsed.tracker_refs.map((item) => String(item))
    : [];

  return {
    mode: isMdOnlyMode(config) ? "md-only" : "tracker",
    criteria,
    trackerRefs,
  };
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @param {string} deliveryUnit
 * @returns {{
 *   relativePath: string,
 *   content: string,
 *   specMode: "draft" | "live"
 * }}
 */
function resolveReviewSpecTarget(productHeroDir, config, deliveryUnit) {
  const draft = findDraftSpec(productHeroDir, config, deliveryUnit);
  if (draft) {
    return {
      relativePath: draft.relativePath,
      content: draft.content,
      specMode: "draft",
    };
  }

  const live = findLiveSpec(productHeroDir, config, deliveryUnit);
  if (live) {
    return {
      relativePath: live.relativePath,
      content: live.content,
      specMode: "live",
    };
  }

  throw new Error(
    `No draft or live spec found for delivery unit: ${toSlug(deliveryUnit)}. Run /to-spec first.`
  );
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @param {string} deliveryUnit
 * @returns {{
 *   specPath: string,
 *   specMode: "draft" | "live",
 *   specContent: string,
 *   acceptance: ReturnType<typeof collectAcceptanceCriteria>,
 *   trackerReadPlan: ReturnType<typeof buildTrackerAcReadPlan>,
 *   readOnly: true
 * }}
 */
function loadReviewSpecContext(productHeroDir, config, deliveryUnit) {
  const target = resolveReviewSpecTarget(productHeroDir, config, deliveryUnit);
  const acceptance = collectAcceptanceCriteria(target.content, config);

  return {
    specPath: target.relativePath,
    specMode: target.specMode,
    specContent: target.content,
    acceptance,
    trackerReadPlan: buildTrackerAcReadPlan(config, acceptance.trackerRefs),
    readOnly: true,
  };
}

/**
 * @param {string} ref
 * @returns {{ provider: string, id: string }}
 */
function parseTrackerRef(ref) {
  const separator = ref.indexOf(":");
  if (separator === -1) {
    throw new Error(`Invalid tracker ref: ${ref}`);
  }

  return {
    provider: ref.slice(0, separator),
    id: ref.slice(separator + 1),
  };
}

/**
 * @param {Record<string, unknown>} config
 * @param {string[]} trackerRefs
 * @returns {{
 *   provider: string,
 *   readOnly: true,
 *   summary: string,
 *   commands: string[]
 * }}
 */
function buildTrackerAcReadPlan(config, trackerRefs) {
  if (isMdOnlyMode(config)) {
    return {
      provider: "none",
      readOnly: true,
      summary:
        "md-only mode: compare implementation against spec acceptance criteria and embedded vertical slices.",
      commands: [],
    };
  }

  const provider = getIssueTrackerProvider(config);
  /** @type {string[]} */
  const commands = [];

  if (provider === "github") {
    for (const ref of trackerRefs) {
      const parsed = parseTrackerRef(ref);
      commands.push(`gh issue view ${parsed.id} --comments`);
    }

    if (commands.length === 0) {
      commands.push("gh issue list --state open --json number,title,body,labels");
    }
  } else if (provider === "jira") {
    const plan = buildJiraReadPlan(config, {
      refs: trackerRefs,
      purpose: "review-spec acceptance criteria cross-check",
    });

    return {
      ...plan,
      summary: interpolate(
        "Connected tracker ({{issue_tracker.provider}}) is read-only for /review-spec. Fetch tracker ACs to cross-check the authoritative spec MD. Never mutate issues without explicit HITL.",
        config
      ),
    };
  } else if (provider === "linear") {
    const plan = buildLinearReadPlan(config, {
      refs: trackerRefs,
      purpose: "review-spec acceptance criteria cross-check",
    });

    return {
      ...plan,
      summary: interpolate(
        "Connected tracker ({{issue_tracker.provider}}) is read-only for /review-spec. Fetch tracker ACs to cross-check the authoritative spec MD. Never mutate issues without explicit HITL.",
        config
      ),
    };
  } else {
    for (const ref of trackerRefs) {
      commands.push(`Read tracker issue ${ref} (read-only).`);
    }
  }

  return {
    provider,
    readOnly: true,
    summary: interpolate(
      "Connected tracker ({{issue_tracker.provider}}) is read-only for /review-spec. Fetch tracker ACs to cross-check the authoritative spec MD. Never mutate issues without explicit HITL.",
      config
    ),
    commands,
  };
}

/**
 * @param {Record<string, unknown>} config
 * @param {{ specPath: string, specMode: "draft" | "live" }} context
 * @returns {string}
 */
function buildReviewSpecBrief(config, context) {
  const deliveryUnit =
    getConfigValue(config, "core_entities.delivery_unit") || "delivery unit";
  const specDocumentName =
    getConfigValue(config, "vocabulary.spec_document_name") || "spec";

  const trackerNote = isTrackerConnected(config)
    ? "Also read tracker issue bodies for slice ACs and cross-check them against the spec MD."
    : "Use embedded vertical slice ACs from the draft spec when tracker is not connected.";

  return [
    `# Review ${deliveryUnit} implementation (Spec axis)`,
    "",
    `Compare the codebase and tracker acceptance criteria against the authoritative ${specDocumentName} at \`${context.specPath}\` (${context.specMode} mode).`,
    trackerNote,
    "",
    "For each criterion, record status: matched, gap (not implemented), or deviation (implemented differently).",
    "Unresolved gaps or deviations **block** `/ship-spec`. Resolve in code or update the spec via `/to-spec` first.",
    "",
    "Read-only toward external systems unless the user explicitly approves tracker updates via HITL.",
    "",
  ].join("\n");
}

/**
 * @param {Array<{ status: string, resolution?: string }>} findings
 * @returns {{
 *   matchedCount: number,
 *   gapCount: number,
 *   deviationCount: number,
 *   unresolvedDeviationCount: number,
 *   canShip: boolean,
 *   verdict: "pass" | "fail"
 * }}
 */
function summarizeSpecReview(findings) {
  const matchedCount = findings.filter(
    (finding) => finding.status === REVIEW_STATUS_MATCHED
  ).length;
  const gapCount = findings.filter((finding) => finding.status === REVIEW_STATUS_GAP).length;
  const deviations = findings.filter(
    (finding) => finding.status === REVIEW_STATUS_DEVIATION
  );
  const unresolvedDeviationCount = deviations.filter(
    (finding) => !finding.resolution || !finding.resolution.trim()
  ).length;

  const canShip = gapCount === 0 && unresolvedDeviationCount === 0;

  return {
    matchedCount,
    gapCount,
    deviationCount: deviations.length,
    unresolvedDeviationCount,
    canShip,
    verdict: canShip ? REVIEW_VERDICT_PASS : REVIEW_VERDICT_FAIL,
  };
}

/**
 * @param {ReturnType<typeof summarizeSpecReview>} summary
 * @returns {boolean}
 */
function canProceedToShip(summary) {
  return summary.canShip;
}

/**
 * @param {ReturnType<typeof summarizeSpecReview>} summary
 * @returns {string}
 */
function buildShipBlockedMessage(summary) {
  const parts = ["Cannot proceed to /ship-spec until all review findings are resolved."];

  if (summary.gapCount > 0) {
    parts.push(`${summary.gapCount} gap(s) — implementation missing for spec ACs.`);
  }

  if (summary.unresolvedDeviationCount > 0) {
    parts.push(
      `${summary.unresolvedDeviationCount} unresolved deviation(s) — implementation differs from the spec.`
    );
  }

  parts.push("Fix the implementation or update the spec via /to-spec, then re-run /review-spec.");
  return parts.join(" ");
}

/**
 * @param {ReturnType<typeof summarizeSpecReview>} summary
 */
function assertShipAllowed(summary) {
  if (!summary.canShip) {
    throw new Error(buildShipBlockedMessage(summary));
  }
}

/**
 * @param {ReturnType<typeof summarizeSpecReview>} summary
 * @returns {string | null}
 */
function suggestNextSkillAfterReview(summary) {
  return summary.canShip ? NEXT_SKILL_WHEN_CLEAR : null;
}

/**
 * @param {Array<{
 *   criterion: string,
 *   sourceLabel: string,
 *   status: string,
 *   evidence?: string,
 *   resolution?: string
 * }>} findings
 * @param {string} status
 * @returns {string}
 */
function formatFindingsByStatus(findings, status) {
  const filtered = findings.filter((finding) => finding.status === status);
  if (filtered.length === 0) {
    return "- None.";
  }

  return filtered
    .map((finding) => {
      const lines = [`- **${finding.criterion}**`, `  - Source: ${finding.sourceLabel}`];
      if (finding.evidence) {
        lines.push(`  - Evidence: ${finding.evidence}`);
      }
      if (finding.resolution) {
        lines.push(`  - Resolution: ${finding.resolution}`);
      }
      return lines.join("\n");
    })
    .join("\n");
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   deliveryUnit: string,
 *   parentUnit: string,
 *   specPath: string,
 *   specMode: "draft" | "live",
 *   findings: Array<{
 *     criterion: string,
 *     source: string,
 *     sourceLabel: string,
 *     status: string,
 *     evidence?: string,
 *     resolution?: string
 *   }>
 * }} options
 * @returns {string}
 */
function buildSpecReviewReport(options) {
  if (!Array.isArray(options.findings) || options.findings.length === 0) {
    throw new Error("At least one review finding is required.");
  }

  for (const finding of options.findings) {
    if (!REVIEW_STATUSES.includes(finding.status)) {
      throw new Error(`Invalid review status: ${finding.status}`);
    }
  }

  const summary = summarizeSpecReview(options.findings);
  const deliverySlug = toSlug(options.deliveryUnit);
  const specDocumentName =
    getConfigValue(options.config, "vocabulary.spec_document_name") || "spec";
  const verdictLabel = summary.verdict === REVIEW_VERDICT_PASS ? "PASS" : "FAIL";
  const shipLine =
    summary.verdict === REVIEW_VERDICT_PASS
      ? "Ready to proceed to `/ship-spec`."
      : "Cannot proceed to `/ship-spec` until gaps and unresolved deviations are cleared.";

  const sections = [
    `# Spec Review: ${deliverySlug}`,
    "",
    `**Verdict:** ${verdictLabel}`,
    shipLine,
    "",
    "## Spec target",
    `- ${specDocumentName}: \`${options.specPath}\``,
    `- Mode: ${options.specMode}`,
    `- Parent unit: ${toSlug(options.parentUnit)}`,
    "",
    "## Matched acceptance criteria",
    formatFindingsByStatus(options.findings, REVIEW_STATUS_MATCHED),
    "",
    "## Gaps (not implemented)",
    formatFindingsByStatus(options.findings, REVIEW_STATUS_GAP),
    "",
    "## Deviations (implementation differs from spec)",
    formatFindingsByStatus(options.findings, REVIEW_STATUS_DEVIATION),
    "",
    "## Summary",
    `- Matched: ${summary.matchedCount}`,
    `- Gaps: ${summary.gapCount}`,
    `- Deviations: ${summary.deviationCount} (${summary.unresolvedDeviationCount} unresolved)`,
    "",
    "## Recommended next step",
    summary.verdict === REVIEW_VERDICT_PASS
      ? NEXT_SKILL_WHEN_CLEAR
      : "Resolve findings or update the spec via /to-spec, then re-run /review-spec.",
    "",
  ];

  return sections.join("\n");
}

/**
 * @param {string} content
 * @returns {{
 *   deliveryUnit: string,
 *   verdict: "pass" | "fail",
 *   findings: Array<{ criterion: string, status: string, sourceLabel: string }>
 * }}
 */
function parseSpecReviewReport(content) {
  const titleMatch = content.match(/^# Spec Review:\s*(.+)$/m);
  const verdictMatch = content.match(/\*\*Verdict:\*\*\s*(PASS|FAIL)/);
  const findingPattern =
    /- \*\*(.+?)\*\*\n\s+- Source: (.+?)(?:\n\s+- Evidence: (.+?))?(?:\n\s+- Resolution: (.+?))?(?=\n- \*\*|\n## |\s*$)/gs;

  /** @type {Array<{ criterion: string, status: string, sourceLabel: string }>} */
  const findings = [];

  const matchedBlock = content.match(
    /## Matched acceptance criteria\n([\s\S]*?)\n\n## Gaps/
  );
  const gapBlock = content.match(
    /## Gaps \(not implemented\)\n([\s\S]*?)\n\n## Deviations/
  );
  const deviationBlock = content.match(
    /## Deviations \(implementation differs from spec\)\n([\s\S]*?)\n\n## Summary/
  );

  const parseBlock = (block, status) => {
    if (!block || block.includes("- None.")) {
      return;
    }

    let match;
    const pattern = findingPattern;
    pattern.lastIndex = 0;
    while ((match = pattern.exec(block)) !== null) {
      findings.push({
        criterion: match[1].trim(),
        sourceLabel: match[2].trim(),
        status,
      });
    }
  };

  parseBlock(matchedBlock ? matchedBlock[1] : "", REVIEW_STATUS_MATCHED);
  parseBlock(gapBlock ? gapBlock[1] : "", REVIEW_STATUS_GAP);
  parseBlock(deviationBlock ? deviationBlock[1] : "", REVIEW_STATUS_DEVIATION);

  return {
    deliveryUnit: titleMatch ? titleMatch[1].trim() : "",
    verdict: verdictMatch && verdictMatch[1] === "PASS" ? REVIEW_VERDICT_PASS : REVIEW_VERDICT_FAIL,
    findings,
  };
}

module.exports = {
  REVIEW_STATUS_MATCHED,
  REVIEW_STATUS_GAP,
  REVIEW_STATUS_DEVIATION,
  REVIEW_VERDICT_PASS,
  REVIEW_VERDICT_FAIL,
  REVIEW_STATUSES,
  NEXT_SKILL_WHEN_CLEAR,
  parseAcceptanceCriteria,
  collectAcceptanceCriteria,
  resolveReviewSpecTarget,
  loadReviewSpecContext,
  buildTrackerAcReadPlan,
  buildReviewSpecBrief,
  buildSpecReviewReport,
  parseSpecReviewReport,
  summarizeSpecReview,
  canProceedToShip,
  assertShipAllowed,
  suggestNextSkillAfterReview,
  buildShipBlockedMessage,
};
