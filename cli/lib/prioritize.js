const { readFileSync, writeFileSync, existsSync } = require("fs");
const { join } = require("path");
const { getConfigValue, interpolate } = require("./interpolate");
const { buildJiraReadPlan } = require("./jira");
const { buildLinearReadPlan } = require("./linear");
const { defaultPrioritizationFramework } = require("./bootstrap");
const { CONTEXT_DIR } = require("./context");
const { assertProductHeroWritePath } = require("./glossary");

const NEXT_SKILL_AFTER_PRIORITIZE = "/sync";
const FRAMEWORK_RICE = "rice";
const FRAMEWORK_MOSCOW = "moscow";

/** @type {readonly string[]} */
const ROADMAP_PRIORITIZABLE_SECTIONS = Object.freeze(["now", "next", "later"]);

/** @type {readonly string[]} */
const MOSCOW_PRIORITIES = Object.freeze(["Must", "Should", "Could", "Won't"]);

/** @type {readonly { key: string, heading: string }[]} */
const ROADMAP_SECTION_DEFINITIONS = Object.freeze([
  {
    key: "now",
    heading: "## Now (in draft or development)",
  },
  {
    key: "next",
    heading: "## Next (queued)",
  },
  {
    key: "later",
    heading: "## Later (backlog)",
  },
  {
    key: "shipped",
    heading: "## Shipped (live)",
  },
]);

/** @type {Record<string, number>} */
const MOSCOW_SORT_ORDER = {
  must: 0,
  should: 1,
  could: 2,
  wont: 3,
  "won't": 3,
};

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function resolvePrioritizationFramework(config) {
  const explicit = getConfigValue(config, "prioritization_framework");
  if (explicit) {
    return explicit;
  }

  const businessType = getConfigValue(config, "business_type") || "other";
  return defaultPrioritizationFramework(businessType);
}

/**
 * @param {{
 *   reach: number,
 *   impact: number,
 *   confidence: number,
 *   effort: number
 * }} factors
 * @returns {number}
 */
function calculateRiceScore(factors) {
  const { reach, impact, confidence, effort } = factors;

  if (effort <= 0) {
    throw new Error("RICE effort must be greater than zero.");
  }

  return Math.round((reach * impact * confidence) / effort);
}

/**
 * @param {string} framework
 * @param {number | string} value
 * @returns {string}
 */
function formatScoreTag(framework, value) {
  if (framework === FRAMEWORK_RICE) {
    return `RICE: ${value}`;
  }

  if (framework === FRAMEWORK_MOSCOW) {
    return `MoSCoW: ${value}`;
  }

  throw new Error(`Unsupported prioritization framework: ${framework}`);
}

/**
 * @param {string} line
 * @returns {{
 *   slug: string,
 *   line: string,
 *   metadata: Record<string, string>
 * }}
 */
function parseRoadmapEntry(line) {
  const trimmed = line.trim();
  const match = trimmed.match(/^- \[([^\]]+)\](.*)$/);

  if (!match) {
    throw new Error(`Invalid roadmap entry: ${line}`);
  }

  const slug = match[1].trim();
  const tail = match[2].trim();
  /** @type {Record<string, string>} */
  const metadata = {};

  if (tail) {
    for (const part of tail.split("|")) {
      const segment = part.trim();
      const colonIndex = segment.indexOf(":");
      if (colonIndex === -1) {
        continue;
      }

      const key = segment.slice(0, colonIndex).trim().toLowerCase();
      const value = segment.slice(colonIndex + 1).trim();
      metadata[key] = value;
    }
  }

  return { slug, line: trimmed, metadata };
}

/**
 * @param {string} roadmapContent
 * @returns {{
 *   preamble: string,
 *   sections: Record<string, Array<{ slug: string, line: string, metadata: Record<string, string> }>>
 * }}
 */
function parseRoadmap(roadmapContent) {
  const sectionMatches = [...roadmapContent.matchAll(/^## .+$/gm)];
  const preambleEnd = sectionMatches[0]?.index ?? roadmapContent.length;
  const preamble = roadmapContent.slice(0, preambleEnd).trimEnd();

  /** @type {Record<string, Array<{ slug: string, line: string, metadata: Record<string, string> }>>} */
  const sections = Object.fromEntries(
    ROADMAP_SECTION_DEFINITIONS.map((section) => [section.key, []])
  );

  for (let index = 0; index < sectionMatches.length; index += 1) {
    const match = sectionMatches[index];
    const heading = match[0].trim();
    const definition = ROADMAP_SECTION_DEFINITIONS.find(
      (section) => section.heading === heading
    );

    if (!definition) {
      continue;
    }

    const bodyStart = match.index + match[0].length;
    const bodyEnd =
      index + 1 < sectionMatches.length
        ? sectionMatches[index + 1].index
        : roadmapContent.length;
    const body = roadmapContent.slice(bodyStart, bodyEnd);
    const lines = body
      .split("\n")
      .map((line) => line.trimEnd())
      .filter((line) => line.startsWith("- ["));

    sections[definition.key] = lines.map((line) => parseRoadmapEntry(line));
  }

  return { preamble, sections };
}

/**
 * @param {string} line
 * @param {string} framework
 * @param {number | string} value
 * @returns {string}
 */
function upsertScoreInEntry(line, framework, value) {
  const parsed = parseRoadmapEntry(line);
  const scoreKey = framework === FRAMEWORK_RICE ? "rice" : "moscow";
  const scoreTag = formatScoreTag(framework, value);

  delete parsed.metadata[scoreKey];
  parsed.metadata[scoreKey] = String(value);

  const metadataParts = Object.entries(parsed.metadata).map(([key, entryValue]) => {
    if (key === scoreKey) {
      return scoreTag;
    }

    const label = key === "parent" ? "parent" : key;
    return `${label}: ${entryValue}`;
  });

  if (!metadataParts.some((part) => part.startsWith(scoreTag.split(":")[0]))) {
    metadataParts.unshift(scoreTag);
  }

  const rebuiltMetadata = metadataParts.join(" | ");
  return `- [${parsed.slug}] ${rebuiltMetadata}`;
}

/**
 * @param {string | number} value
 * @param {string} framework
 * @returns {number}
 */
function sortValueForFramework(value, framework) {
  if (framework === FRAMEWORK_RICE) {
    return typeof value === "number" ? value : Number(value);
  }

  const normalized = String(value).trim().toLowerCase();
  return MOSCOW_SORT_ORDER[normalized] ?? Number.MAX_SAFE_INTEGER;
}

/**
 * @param {Array<{ slug: string, line: string, sortValue: number | string }>} entries
 * @param {string} framework
 * @returns {Array<{ slug: string, line: string, sortValue: number | string }>}
 */
function sortEntriesByFramework(entries, framework) {
  return [...entries].sort((left, right) => {
    const leftValue = sortValueForFramework(left.sortValue, framework);
    const rightValue = sortValueForFramework(right.sortValue, framework);

    if (framework === FRAMEWORK_RICE) {
      return rightValue - leftValue;
    }

    return leftValue - rightValue;
  });
}

/**
 * @param {{
 *   slug: string,
 *   rice?: { reach: number, impact: number, confidence: number, effort: number } | number,
 *   moscow?: string
 * }} score
 * @param {string} framework
 * @returns {{ sortValue: number | string, scoreLabel: string }}
 */
function resolveScoreDetails(score, framework) {
  if (framework === FRAMEWORK_RICE) {
    const riceValue =
      typeof score.rice === "number"
        ? score.rice
        : calculateRiceScore(score.rice);

    return {
      sortValue: riceValue,
      scoreLabel: formatScoreTag(FRAMEWORK_RICE, riceValue),
    };
  }

  if (!score.moscow) {
    throw new Error(`MoSCoW priority is required for slug ${score.slug}.`);
  }

  const normalized = score.moscow.trim();
  if (!MOSCOW_PRIORITIES.includes(normalized)) {
    throw new Error(`Invalid MoSCoW priority for ${score.slug}: ${score.moscow}`);
  }

  return {
    sortValue: normalized,
    scoreLabel: formatScoreTag(FRAMEWORK_MOSCOW, normalized),
  };
}

/**
 * @param {string} roadmapContent
 * @param {{
 *   framework: string,
 *   scores: Array<{
 *     slug: string,
 *     rice?: { reach: number, impact: number, confidence: number, effort: number } | number,
 *     moscow?: string
 *   }>
 * }} options
 * @returns {string}
 */
function applyPrioritizationToRoadmap(roadmapContent, options) {
  const parsed = parseRoadmap(roadmapContent);
  /** @type {Record<string, { sortValue: number | string, scoreLabel: string }>} */
  const scoreBySlug = {};

  for (const score of options.scores) {
    scoreBySlug[score.slug] = resolveScoreDetails(score, options.framework);
  }

  for (const sectionKey of ROADMAP_PRIORITIZABLE_SECTIONS) {
    const entries = parsed.sections[sectionKey].map((entry) => {
      const score = scoreBySlug[entry.slug];
      if (!score) {
        return {
          slug: entry.slug,
          line: entry.line,
          sortValue:
            options.framework === FRAMEWORK_RICE
              ? Number(entry.metadata.rice || 0)
              : entry.metadata.moscow || "Could",
        };
      }

      return {
        slug: entry.slug,
        line: upsertScoreInEntry(entry.line, options.framework, score.sortValue),
        sortValue: score.sortValue,
      };
    });

    parsed.sections[sectionKey] = sortEntriesByFramework(entries, options.framework).map(
      (entry) => parseRoadmapEntry(entry.line)
    );
  }

  return serializeRoadmap(parsed);
}

/**
 * @param {{
 *   preamble: string,
 *   sections: Record<string, Array<{ slug: string, line: string }>>
 * }} parsed
 * @returns {string}
 */
function serializeRoadmap(parsed) {
  const blocks = [parsed.preamble];

  for (const section of ROADMAP_SECTION_DEFINITIONS) {
    const entries = parsed.sections[section.key] || [];
    const body =
      entries.length > 0
        ? `\n\n${entries.map((entry) => entry.line).join("\n")}\n`
        : "\n\n";

    blocks.push(`${section.heading}${body}`.trimEnd());
  }

  return `${blocks.join("\n\n")}\n`;
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   framework: string,
 *   entries: Array<{
 *     slug: string,
 *     parentUnit: string,
 *     section: string,
 *     scoreLabel: string
 *   }>
 * }} options
 * @returns {string}
 */
function buildPrioritizationMatrix(options) {
  const deliveryUnit =
    getConfigValue(options.config, "core_entities.delivery_unit") || "delivery unit";
  const parentUnit =
    getConfigValue(options.config, "core_entities.parent_unit") || "parent unit";
  const frameworkLabel =
    options.framework === FRAMEWORK_RICE ? "RICE" : "MoSCoW";

  const rows = options.entries
    .map(
      (entry) =>
        `| ${entry.slug} | ${entry.parentUnit} | ${entry.section} | ${entry.scoreLabel} |`
    )
    .join("\n");

  return [
    `# Prioritization matrix (${frameworkLabel})`,
    "",
    `Each row is a ${deliveryUnit} under its ${parentUnit}. Review before rewriting roadmap.md.`,
    "",
    "| Slug | Parent | Section | Score |",
    "| --- | --- | --- | --- |",
    rows,
    "",
  ].join("\n");
}

/**
 * @param {Record<string, unknown>} config
 * @param {{ okrs?: string, businessModel?: string }} context
 * @returns {string}
 */
function buildPrioritizationBrief(config, context = {}) {
  const framework = resolvePrioritizationFramework(config);
  const deliveryUnit =
    getConfigValue(config, "core_entities.delivery_unit") || "delivery unit";
  const parentUnit =
    getConfigValue(config, "core_entities.parent_unit") || "parent unit";

  if (framework === FRAMEWORK_RICE) {
    return [
      `# Prioritize ${deliveryUnit} items (RICE)`,
      "",
      "Score each roadmap item using Reach, Impact, Confidence, and Effort.",
      "Anchor Reach and Impact against `context/current-okrs.md` and `context/business-model.md`.",
      context.okrs ? `OKR snapshot: ${context.okrs.trim()}` : "",
      context.businessModel ? `Business model snapshot: ${context.businessModel.trim()}` : "",
      "",
      "Rewrite only `.product-hero/roadmap.md` with `RICE: <score>` tags and reorder Now/Next/Later.",
      `Use config vocabulary for ${deliveryUnit} and ${parentUnit}; never hardcode static product terms.`,
      "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  return [
    `# Prioritize ${deliveryUnit} items (MoSCoW)`,
    "",
    `Classify each roadmap ${deliveryUnit} as Must, Should, Could, or Won't.`,
    "Align Must/Should tiers directly to objectives in `context/current-okrs.md`.",
    context.okrs ? `OKR snapshot: ${context.okrs.trim()}` : "",
    context.businessModel ? `Business model snapshot: ${context.businessModel.trim()}` : "",
    "",
    "Rewrite only `.product-hero/roadmap.md` with `MoSCoW: <priority>` tags and reorder Now/Next/Later.",
    `Use config vocabulary for ${deliveryUnit} and ${parentUnit}; never hardcode static product terms.`,
    "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * @param {string} productHeroDir
 * @returns {{
 *   okrs: string,
 *   businessModel: string,
 *   roadmap: string | null,
 *   framework: string,
 *   readOnly: true
 * }}
 */
function loadPrioritizeContext(productHeroDir) {
  const contextDir = join(productHeroDir, CONTEXT_DIR);
  const configPath = join(productHeroDir, "product-hero.config.json");
  const config = existsSync(configPath)
    ? JSON.parse(readFileSync(configPath, "utf8"))
    : {};

  const okrsPath = join(contextDir, "current-okrs.md");
  const businessModelPath = join(contextDir, "business-model.md");
  const roadmapPath = join(productHeroDir, "roadmap.md");

  return {
    okrs: existsSync(okrsPath) ? readFileSync(okrsPath, "utf8") : "",
    businessModel: existsSync(businessModelPath)
      ? readFileSync(businessModelPath, "utf8")
      : "",
    roadmap: existsSync(roadmapPath) ? readFileSync(roadmapPath, "utf8") : null,
    framework: resolvePrioritizationFramework(config),
    readOnly: true,
  };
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
function buildTrackerReadPlan(config) {
  const provider = getConfigValue(config, "issue_tracker.provider") || "none";

  if (provider === "none") {
    return {
      provider,
      readOnly: true,
      summary:
        "Issue tracker is md-only (provider: none). Prioritize using roadmap.md and context only.",
      commands: [],
    };
  }

  /** @type {Record<string, string[]>} */
  const commandsByProvider = {
    github: [
      "gh issue list --state open --json number,title,labels,body",
      "gh issue view <number> --comments",
    ],
  };

  if (provider === "jira") {
    const plan = buildJiraReadPlan(config, { purpose: "prioritization context" });

    return {
      ...plan,
      summary: interpolate(
        "Connected tracker ({{issue_tracker.provider}}) is read-only for /prioritize. Never create, update, or close issues without explicit HITL.",
        config
      ),
    };
  }

  if (provider === "linear") {
    const plan = buildLinearReadPlan(config, { purpose: "prioritization context" });

    return {
      ...plan,
      summary: interpolate(
        "Connected tracker ({{issue_tracker.provider}}) is read-only for /prioritize. Never create, update, or close issues without explicit HITL.",
        config
      ),
    };
  }

  const commands = commandsByProvider[provider] || [
    `Read open issues from ${provider} (read-only).`,
  ];

  return {
    provider,
    readOnly: true,
    summary: interpolate(
      "Connected tracker ({{issue_tracker.provider}}) is read-only for /prioritize. Never create, update, or close issues without explicit HITL.",
      config
    ),
    commands,
  };
}

/**
 * @param {string} productHeroDir
 * @param {string} roadmapContent
 * @returns {{ roadmapRelativePath: string, nextSkill: string }}
 */
function writePrioritizedRoadmap(productHeroDir, roadmapContent) {
  assertProductHeroWritePath(".product-hero/roadmap.md");
  const roadmapPath = join(productHeroDir, "roadmap.md");
  writeFileSync(roadmapPath, roadmapContent, "utf8");

  return {
    roadmapRelativePath: "roadmap.md",
    nextSkill: NEXT_SKILL_AFTER_PRIORITIZE,
  };
}

module.exports = {
  ROADMAP_PRIORITIZABLE_SECTIONS,
  MOSCOW_PRIORITIES,
  FRAMEWORK_RICE,
  FRAMEWORK_MOSCOW,
  resolvePrioritizationFramework,
  calculateRiceScore,
  formatScoreTag,
  parseRoadmap,
  parseRoadmapEntry,
  upsertScoreInEntry,
  sortEntriesByFramework,
  applyPrioritizationToRoadmap,
  buildPrioritizationMatrix,
  buildPrioritizationBrief,
  loadPrioritizeContext,
  buildTrackerReadPlan,
  writePrioritizedRoadmap,
  NEXT_SKILL_AFTER_PRIORITIZE,
};
