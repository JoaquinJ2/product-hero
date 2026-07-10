const {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  copyFileSync,
} = require("fs");
const { join, dirname } = require("path");
const { getConfigValue, interpolate } = require("./interpolate");
const { buildHitlConsentTable } = require("./hitl");
const { MATT_WRITE_FORBIDDEN_PREFIXES, assertProductHeroWritePath } = require("./glossary");
const {
  readUsageMetrics,
  readEvolutionBacklog,
} = require("./telemetry");

const TELEMETRY_BACKUPS_RELATIVE_PATH = "telemetry/backups/";
const NEXT_SKILL_ROLLBACK = "/rollback";
const CANVAS_MIN_ITEMS_FOR_SELF_UPGRADE = 3;

/** @type {readonly string[]} */
const SKILL_PACKAGE_PREFIXES = Object.freeze([
  "upkeep",
  "main-flow",
  "shaping",
  "setup",
]);

/**
 * @typedef {{
 *   timestamp: string,
 *   slug: string,
 *   signal: string,
 *   skill: string,
 *   summary: string
 * }} EvolutionBacklogEntry
 */

/**
 * @typedef {{
 *   skill: string,
 *   warnCount: number,
 *   failCount: number,
 *   signals: string[],
 *   summaries: string[],
 *   frictionScore: number
 * }} FrictionCluster
 */

/**
 * @typedef {{
 *   id: string,
 *   skill: string,
 *   skillRelativePath: string,
 *   frictionCount: number,
 *   rationale: string,
 *   patchType: "append" | "replace",
 *   appendText?: string,
 *   search?: string,
 *   replace?: string
 * }} PromptImprovementProposal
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
function getSelfUpgradeVocabulary(config) {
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
 * @param {string} content
 * @returns {EvolutionBacklogEntry[]}
 */
function parseEvolutionBacklogEntries(content) {
  /** @type {EvolutionBacklogEntry[]} */
  const entries = [];
  const sections = content.split(/^## /m).slice(1);

  for (const section of sections) {
    const headingMatch = section.match(/^(.+?) — (.+?)\r?\n/);
    if (!headingMatch) {
      continue;
    }

    const signalMatch = section.match(/\*\*signal\*\*:\s*(.+)/);
    const skillMatch = section.match(/\*\*skill\*\*:\s*(.+)/);
    const summaryMatch = section.match(/\*\*summary\*\*:\s*(.+)/);

    if (!signalMatch || !skillMatch || !summaryMatch) {
      continue;
    }

    entries.push({
      timestamp: headingMatch[1].trim(),
      slug: headingMatch[2].trim(),
      signal: signalMatch[1].trim(),
      skill: skillMatch[1].trim(),
      summary: summaryMatch[1].trim(),
    });
  }

  return entries;
}

/**
 * @param {string} productHeroDir
 * @returns {{
 *   usageMetrics: ReturnType<typeof readUsageMetrics>,
 *   evolutionBacklog: string,
 *   evolutionEntries: EvolutionBacklogEntry[]
 * }}
 */
function loadSelfUpgradeTelemetry(productHeroDir) {
  const usageMetrics = readUsageMetrics(productHeroDir);
  const evolutionBacklog = readEvolutionBacklog(productHeroDir);
  const evolutionEntries = parseEvolutionBacklogEntries(evolutionBacklog);

  return {
    usageMetrics,
    evolutionBacklog,
    evolutionEntries,
  };
}

/**
 * @param {ReturnType<typeof readUsageMetrics>} usageMetrics
 * @param {EvolutionBacklogEntry[]} evolutionEntries
 * @returns {FrictionCluster[]}
 */
function clusterFrictionPatterns(usageMetrics, evolutionEntries) {
  /** @type {Map<string, FrictionCluster>} */
  const clusters = new Map();

  for (const entry of usageMetrics.entries) {
    if (entry.outcome !== "warned" && entry.outcome !== "failed") {
      continue;
    }

    const key = entry.skill;
    if (!clusters.has(key)) {
      clusters.set(key, {
        skill: key,
        warnCount: 0,
        failCount: 0,
        signals: [],
        summaries: [],
        frictionScore: 0,
      });
    }

    const cluster = clusters.get(key);
    if (!cluster) {
      continue;
    }

    if (entry.outcome === "warned") {
      cluster.warnCount += 1;
    }
    if (entry.outcome === "failed") {
      cluster.failCount += 1;
    }

    cluster.signals.push(`${entry.event}:${entry.outcome}`);
    if (typeof entry.event === "string") {
      cluster.summaries.push(`${entry.event} (${entry.outcome})`);
    }
  }

  for (const entry of evolutionEntries) {
    const key = entry.skill;
    if (!clusters.has(key)) {
      clusters.set(key, {
        skill: key,
        warnCount: 0,
        failCount: 0,
        signals: [],
        summaries: [],
        frictionScore: 0,
      });
    }

    const cluster = clusters.get(key);
    if (!cluster) {
      continue;
    }

    cluster.signals.push(entry.signal);
    cluster.summaries.push(entry.summary);
  }

  for (const cluster of clusters.values()) {
    cluster.frictionScore =
      cluster.warnCount + cluster.failCount * 2 + cluster.summaries.length;
  }

  return [...clusters.values()].sort(
    (left, right) => right.frictionScore - left.frictionScore
  );
}

/**
 * @param {string} skillRef
 * @param {string} [skillsRoot]
 * @returns {string | null}
 */
function resolveSkillRelativePath(skillRef, skillsRoot) {
  const normalized = String(skillRef).replace(/^\//, "");

  if (!normalized || normalized === "precondition-gate") {
    return null;
  }

  const candidates = SKILL_PACKAGE_PREFIXES.map(
    (prefix) => `${prefix}/${normalized}/SKILL.md`
  ).filter((candidate) => !candidate.includes(".."));

  if (skillsRoot) {
    for (const candidate of candidates) {
      if (existsSync(join(skillsRoot, candidate))) {
        return candidate;
      }
    }

    return null;
  }

  return candidates[0] || null;
}

/**
 * @param {string} relativePath
 */
function assertSkillWritePath(relativePath) {
  const normalized = relativePath.replace(/\\/g, "/");

  if (normalized.includes("..")) {
    throw new Error(
      "Self-upgrade: path traversal is not allowed for skill prompt writes."
    );
  }

  for (const prefix of MATT_WRITE_FORBIDDEN_PREFIXES) {
    if (normalized.startsWith(prefix) || normalized.includes(`/${prefix}`)) {
      throw new Error(`Matt coexistence: refusing write to Matt path: ${relativePath}`);
    }
  }

  if (normalized === "CONTEXT.md" || normalized.endsWith("/CONTEXT.md")) {
    throw new Error(
      "Self-upgrade: refusing write to repo root CONTEXT.md (engineering glossary)."
    );
  }

  if (!normalized.endsWith("/SKILL.md")) {
    throw new Error(
      `Self-upgrade: only installed SKILL.md files may be patched. Refusing: ${relativePath}`
    );
  }
}

/**
 * @param {FrictionCluster} cluster
 * @param {string} [skillsRoot]
 * @returns {PromptImprovementProposal | null}
 */
function buildProposalForCluster(cluster, skillsRoot) {
  const signalSet = [...new Set(cluster.signals)];
  let targetSkill = cluster.skill;

  if (targetSkill === "precondition-gate" || signalSet.includes("gate-warning")) {
    targetSkill = "/handoff";
  }

  const skillRelativePath = resolveSkillRelativePath(targetSkill, skillsRoot);
  if (!skillRelativePath) {
    return null;
  }

  const frictionCount = cluster.frictionScore;
  const id = `${targetSkill.replace(/^\//, "")}-${signalSet[0] || "friction"}`
    .replace(/[^\w-]+/g, "-")
    .toLowerCase();

  if (targetSkill === "/sync" || signalSet.includes("drift-detected")) {
    return {
      id,
      skill: "/sync",
      skillRelativePath,
      frictionCount,
      rationale: `Repeated friction (${frictionCount}) suggests clearer drift follow-up in the /sync prompt.`,
      patchType: "append",
      appendText:
        "## Drift follow-up\n\nWhen drift is detected repeatedly, recommend `/prioritize` after `/sync` and summarize the top mismatches in English.",
    };
  }

  if (targetSkill === "/handoff") {
    return {
      id,
      skill: "/handoff",
      skillRelativePath,
      frictionCount,
      rationale:
        "High-token gate warnings indicate users need earlier `/handoff` guidance in the prompt.",
      patchType: "append",
      appendText:
        "## Token window\n\nWhen chat history is long, proactively offer `/handoff` before continuing lengthy upkeep work.",
    };
  }

  return {
    id,
    skill: targetSkill,
    skillRelativePath,
    frictionCount,
    rationale: `Telemetry friction (${frictionCount}) suggests a targeted prompt clarification for ${targetSkill}.`,
    patchType: "append",
    appendText: `## Self-upgrade note\n\nAddress recurring friction (${signalSet.join(", ")}) with clearer process steps in English.`,
  };
}

/**
 * @param {FrictionCluster[]} clusters
 * @param {string} [skillsRoot]
 * @returns {PromptImprovementProposal[]}
 */
function buildPromptImprovementProposals(clusters, skillsRoot) {
  /** @type {PromptImprovementProposal[]} */
  const proposals = [];
  const seenSkills = new Set();

  for (const cluster of clusters) {
    const proposal = buildProposalForCluster(cluster, skillsRoot);
    if (!proposal || seenSkills.has(proposal.skillRelativePath)) {
      continue;
    }

    seenSkills.add(proposal.skillRelativePath);
    proposals.push(proposal);
  }

  return proposals;
}

/**
 * @param {PromptImprovementProposal} proposal
 * @returns {string}
 */
function buildPromptPatchDiff(proposal) {
  if (proposal.patchType === "replace") {
    return [
      `# Patch: ${proposal.skillRelativePath}`,
      "",
      "## Replace",
      "```diff",
      `- ${proposal.search || ""}`,
      `+ ${proposal.replace || ""}`,
      "```",
    ].join("\n");
  }

  return [
    `# Patch: ${proposal.skillRelativePath}`,
    "",
    "## Append",
    proposal.appendText || "",
  ].join("\n");
}

/**
 * @param {PromptImprovementProposal[]} proposals
 * @returns {string}
 */
function buildSelfUpgradeSummaryMarkdown(proposals) {
  const lines = [
    "# Self-upgrade proposal summary",
    "",
    "| Skill | Target file | Friction | Rationale |",
    "|---|---|---|---|",
  ];

  for (const proposal of proposals) {
    lines.push(
      `| ${proposal.skill} | ${proposal.skillRelativePath} | ${proposal.frictionCount} | ${proposal.rationale} |`
    );
  }

  if (proposals.length === 0) {
    lines.push("| — | — | 0 | No actionable friction clusters found. |");
  }

  lines.push(
    "",
    "Review each diff below. Reply `[Y]` to back up current prompts and apply patches, or describe adjustments."
  );

  return lines.join("\n");
}

/**
 * @param {{
 *   productHeroDir: string,
 *   skillsRoot: string,
 *   skillRelativePaths: string[],
 *   timestamp: string
 * }} options
 * @returns {{
 *   backupDir: string,
 *   timestamp: string,
 *   manifest: Array<{ skillRelativePath: string, backupRelativePath: string }>
 * }}
 */
function writeSkillBackups(options) {
  const relativeBackupRoot = `.product-hero/${TELEMETRY_BACKUPS_RELATIVE_PATH}${options.timestamp}`;
  assertProductHeroWritePath(relativeBackupRoot);

  const backupDir = join(
    options.productHeroDir,
    "telemetry",
    "backups",
    options.timestamp
  );
  mkdirSync(backupDir, { recursive: true });

  /** @type {Array<{ skillRelativePath: string, backupRelativePath: string }>} */
  const manifest = [];

  for (const skillRelativePath of options.skillRelativePaths) {
    assertSkillWritePath(skillRelativePath);
    const sourcePath = join(options.skillsRoot, skillRelativePath);
    const destinationPath = join(backupDir, skillRelativePath);

    if (!existsSync(sourcePath)) {
      throw new Error(`Cannot back up missing skill file: ${skillRelativePath}`);
    }

    mkdirSync(dirname(destinationPath), { recursive: true });
    copyFileSync(sourcePath, destinationPath);

    manifest.push({
      skillRelativePath,
      backupRelativePath: join(
        TELEMETRY_BACKUPS_RELATIVE_PATH,
        options.timestamp,
        skillRelativePath
      ).replace(/\\/g, "/"),
    });
  }

  writeFileSync(
    join(backupDir, "manifest.json"),
    `${JSON.stringify(
      {
        timestamp: options.timestamp,
        skills_root: options.skillsRoot,
        files: manifest,
      },
      null,
      2
    )}\n`,
    "utf8"
  );

  return {
    backupDir,
    timestamp: options.timestamp,
    manifest,
  };
}

/**
 * @param {PromptImprovementProposal[]} proposals
 * @returns {{
 *   requiresHitl: true,
 *   consentTable: string,
 *   diffSummary: string,
 *   proposals: PromptImprovementProposal[]
 * }}
 */
function buildSelfUpgradeHitlPlan(proposals) {
  const consentRows = proposals.map((proposal) => ({
    action: "Patch installed skill prompt",
    ticketId: proposal.skillRelativePath,
    proposedChange: `${proposal.patchType} — ${proposal.rationale}`,
    strategicReason: `Reduce telemetry friction for ${proposal.skill} (${proposal.frictionCount} score).`,
  }));

  const diffSummary = proposals.map(buildPromptPatchDiff).join("\n\n---\n\n");

  return {
    requiresHitl: true,
    consentTable: buildHitlConsentTable({
      platform: "installed Product Hero skills",
      rows: consentRows.length
        ? consentRows
        : [
            {
              action: "No patch",
              ticketId: "—",
              proposedChange: "No actionable proposals",
              strategicReason: "Continue collecting telemetry before upgrading prompts.",
            },
          ],
    }),
    diffSummary,
    proposals,
  };
}

/**
 * @param {{
 *   skillsRoot: string,
 *   proposals: PromptImprovementProposal[]
 * }} options
 */
function applyPromptPatches(options) {
  for (const proposal of options.proposals) {
    assertSkillWritePath(proposal.skillRelativePath);
    const absolutePath = join(options.skillsRoot, proposal.skillRelativePath);
    let content = readFileSync(absolutePath, "utf8");

    if (proposal.patchType === "append") {
      const appendText = proposal.appendText || "";
      if (content.includes(appendText.trim())) {
        continue;
      }
      content = `${content.trimEnd()}\n\n${appendText}\n`;
    } else if (proposal.patchType === "replace") {
      if (!proposal.search || !content.includes(proposal.search)) {
        throw new Error(
          `Patch search block not found in ${proposal.skillRelativePath}`
        );
      }
      content = content.replace(proposal.search, proposal.replace || "");
    }

    writeFileSync(absolutePath, content, "utf8");
  }
}

/**
 * @param {{
 *   approved: boolean,
 *   productHeroDir: string,
 *   skillsRoot: string,
 *   proposals: PromptImprovementProposal[],
 *   timestamp?: string
 * }} options
 * @returns {{
 *   approved: true,
 *   backup: ReturnType<typeof writeSkillBackups>,
 *   appliedCount: number
 * }}
 */
function recordSelfUpgradeMutations(options) {
  if (!options.approved) {
    throw new Error(
      "Explicit [Y] consent required before recording self-upgrade mutations."
    );
  }

  if (!options.proposals.length) {
    throw new Error("recordSelfUpgradeMutations requires at least one proposal.");
  }

  const timestamp = options.timestamp || new Date().toISOString().replace(/[:.]/g, "-");
  const skillRelativePaths = [
    ...new Set(options.proposals.map((proposal) => proposal.skillRelativePath)),
  ];

  const backup = writeSkillBackups({
    productHeroDir: options.productHeroDir,
    skillsRoot: options.skillsRoot,
    skillRelativePaths,
    timestamp,
  });

  applyPromptPatches({
    skillsRoot: options.skillsRoot,
    proposals: options.proposals,
  });

  return {
    approved: true,
    backup,
    appliedCount: options.proposals.length,
  };
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function buildSelfUpgradeBrief(config) {
  return [
    "# Self-upgrade",
    "",
    interpolate(
      "Analyze telemetry for recurring friction and propose targeted {{core_entities.delivery_unit}} skill prompt patches.",
      config
    ),
    "",
    "Read:",
    "- `telemetry/usage-metrics.json`",
    "- `telemetry/evolution-backlog.md`",
    "",
    "Before any mutation:",
    "- Cluster friction into actionable proposals",
    "- Write timestamped backups under `telemetry/backups/`",
    "- Present diff summary and HITL consent table",
    "",
    "On `[Y]`, patch installed `SKILL.md` files only — never Matt paths.",
    "If behavior degrades after upgrade, recommend `/rollback`.",
  ].join("\n");
}

/**
 * @param {{
 *   productHeroDir: string,
 *   skillsRoot: string,
 *   config: Record<string, unknown>,
 * }} options
 * @returns {{
 *   telemetry: ReturnType<typeof loadSelfUpgradeTelemetry>,
 *   clusters: FrictionCluster[],
 *   proposals: PromptImprovementProposal[],
 *   summary: string,
 *   hitlPlan: ReturnType<typeof buildSelfUpgradeHitlPlan>,
 *   nextSkillOnDegradation: string,
 *   backupRequiredBeforeApply: true
 * }}
 */
function runSelfUpgrade(options) {
  const telemetry = loadSelfUpgradeTelemetry(options.productHeroDir);
  const clusters = clusterFrictionPatterns(
    telemetry.usageMetrics,
    telemetry.evolutionEntries
  );
  const proposals = buildPromptImprovementProposals(clusters, options.skillsRoot);
  const summary = buildSelfUpgradeSummaryMarkdown(proposals);
  const hitlPlan = buildSelfUpgradeHitlPlan(proposals);

  return {
    telemetry,
    clusters,
    proposals,
    summary,
    hitlPlan,
    nextSkillOnDegradation: NEXT_SKILL_ROLLBACK,
    backupRequiredBeforeApply: true,
  };
}

module.exports = {
  TELEMETRY_BACKUPS_RELATIVE_PATH,
  NEXT_SKILL_ROLLBACK,
  CANVAS_MIN_ITEMS_FOR_SELF_UPGRADE,
  getSelfUpgradeVocabulary,
  parseEvolutionBacklogEntries,
  loadSelfUpgradeTelemetry,
  clusterFrictionPatterns,
  resolveSkillRelativePath,
  assertSkillWritePath,
  buildPromptImprovementProposals,
  buildPromptPatchDiff,
  buildSelfUpgradeSummaryMarkdown,
  writeSkillBackups,
  buildSelfUpgradeHitlPlan,
  applyPromptPatches,
  recordSelfUpgradeMutations,
  buildSelfUpgradeBrief,
  runSelfUpgrade,
};
