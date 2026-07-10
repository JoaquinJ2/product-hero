const { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync } = require("fs");
const { join, posix } = require("path");
const { getConfigValue } = require("./interpolate");
const { assertProductHeroWritePath } = require("./glossary");

const UNASSIGNED_BUCKET = "_unassigned";
const NEXT_SKILL_SUGGESTION = "/ph-to-tickets";

/**
 * @param {string} value
 * @returns {string}
 */
function toSlug(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * @param {Record<string, unknown>} config
 * @returns {{ delivery_specs_draft: string, delivery_specs_live: string }}
 */
function getSpecFolders(config) {
  const mapping = config.folder_mapping;

  if (!mapping || typeof mapping !== "object") {
    throw new Error("Config is missing folder_mapping.");
  }

  const draft = mapping.delivery_specs_draft;
  const live = mapping.delivery_specs_live;

  if (typeof draft !== "string" || typeof live !== "string") {
    throw new Error("folder_mapping must include delivery_specs_draft and delivery_specs_live.");
  }

  return {
    delivery_specs_draft: draft,
    delivery_specs_live: live,
  };
}

/**
 * @param {{ parentUnit?: string, parentUnclear?: boolean }} options
 * @returns {string}
 */
function resolveParentUnit({ parentUnit, parentUnclear = false }) {
  if (parentUnclear) {
    return UNASSIGNED_BUCKET;
  }

  if (!parentUnit || !parentUnit.trim()) {
    throw new Error("parentUnit is required when parent is known.");
  }

  return toSlug(parentUnit);
}

/**
 * @param {Record<string, unknown>} config
 * @param {{
 *   deliveryUnit: string,
 *   parentUnit?: string,
 *   parentUnclear?: boolean
 * }} options
 * @returns {string}
 */
function resolveDraftSpecPath(config, options) {
  const { delivery_specs_draft } = getSpecFolders(config);
  const parent = resolveParentUnit(options);
  const delivery = toSlug(options.deliveryUnit);

  return posix.join(delivery_specs_draft, parent, `${delivery}.md`);
}

/**
 * @param {Record<string, unknown>} config
 * @param {{ deliveryUnit: string, parentUnit: string }} options
 * @returns {string}
 */
function resolveLiveSpecPath(config, options) {
  const { delivery_specs_live } = getSpecFolders(config);
  const parent = toSlug(options.parentUnit);
  const delivery = toSlug(options.deliveryUnit);

  return posix.join(delivery_specs_live, parent, `${delivery}.md`);
}

/**
 * @param {Record<string, string | string[] | null | undefined>} fields
 * @returns {string}
 */
function buildSpecFrontmatter(fields) {
  const lines = ["---"];

  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) {
      continue;
    }

    if (Array.isArray(value)) {
      lines.push(`${key}:`);
      for (const item of value) {
        lines.push(`  - ${item}`);
      }
      continue;
    }

    if (value === null) {
      lines.push(`${key}: null`);
      continue;
    }

    lines.push(`${key}: ${value}`);
  }

  lines.push("---");
  return lines.join("\n");
}

/**
 * @param {string} content
 * @returns {Record<string, string | string[]>}
 */
function parseSpecFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    return {};
  }

  /** @type {Record<string, string | string[]>} */
  const result = {};
  let currentListKey = null;

  for (const line of match[1].split("\n")) {
    const listItem = line.match(/^\s+-\s+(.+)$/);
    if (listItem && currentListKey) {
      const items = Array.isArray(result[currentListKey])
        ? result[currentListKey]
        : [];
      items.push(listItem[1].trim());
      result[currentListKey] = items;
      continue;
    }

    const pair = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!pair) {
      currentListKey = null;
      continue;
    }

    const [, key, rawValue] = pair;
    if (rawValue === "") {
      result[key] = [];
      currentListKey = key;
      continue;
    }

    currentListKey = null;
    result[key] = rawValue.trim();
  }

  return result;
}

/**
 * @param {{
 *   config: Record<string, unknown>,
 *   deliveryUnit: string,
 *   parentUnit: string,
 *   title: string,
 *   problemStatement?: string,
 *   solution?: string,
 *   userStories?: string[],
 *   acceptanceCriteria?: string[],
 *   outOfScope?: string[],
 *   liveBaseline?: string | null,
 *   trackerRefs?: string[]
 * }} options
 * @returns {string}
 */
function buildSpecDocument(options) {
  const {
    config,
    deliveryUnit,
    parentUnit,
    title,
    problemStatement = "TODO — describe the problem in English.",
    solution = "TODO — describe the proposed solution in English.",
    userStories = ["TODO — add user stories in English."],
    acceptanceCriteria = ["TODO — add acceptance criteria in English."],
    outOfScope = ["TODO — list out-of-scope items in English."],
    liveBaseline = null,
    trackerRefs = [],
  } = options;

  if (liveBaseline) {
    const parsed = parseSpecFrontmatter(liveBaseline);
    if (parsed.delivery_unit && parsed.delivery_unit !== toSlug(deliveryUnit)) {
      throw new Error("liveBaseline delivery_unit does not match deliveryUnit.");
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const frontmatter = buildSpecFrontmatter({
    delivery_unit: toSlug(deliveryUnit),
    parent_unit: toSlug(parentUnit),
    status: "draft",
    tracker_parent: null,
    tracker_refs: trackerRefs,
    created: today,
    updated: today,
  });

  const specDocumentName =
    getConfigValue(config, "vocabulary.spec_document_name") || "spec";
  const heading = `# ${specDocumentName}: ${title}`;

  const stories = userStories.map((story, index) => `${index + 1}. ${story}`).join("\n");
  const criteria = acceptanceCriteria.map((item) => `- [ ] ${item}`).join("\n");
  const excluded = outOfScope.map((item) => `- ${item}`).join("\n");

  return `${frontmatter}

${heading}

## Problem Statement
${problemStatement}

## Solution
${solution}

## User Stories
${stories}

## Acceptance Criteria
${criteria}

## Out of Scope
${excluded}
`;
}

/**
 * @param {string} dir
 * @returns {string[]}
 */
function listMarkdownFilesRecursive(dir) {
  if (!existsSync(dir)) {
    return [];
  }

  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listMarkdownFilesRecursive(fullPath));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      files.push(fullPath);
    }
  }

  return files;
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @param {string} deliveryUnitSlug
 * @returns {{ relativePath: string, content: string } | null}
 */
function findLiveSpec(productHeroDir, config, deliveryUnitSlug) {
  const { delivery_specs_live } = getSpecFolders(config);
  const liveRoot = join(productHeroDir, delivery_specs_live);
  const slug = toSlug(deliveryUnitSlug);

  for (const filePath of listMarkdownFilesRecursive(liveRoot)) {
    const content = readFileSync(filePath, "utf8");
    const parsed = parseSpecFrontmatter(content);
    const fileSlug = toSlug(filePath.split("/").pop().replace(/\.md$/, ""));

    if (parsed.delivery_unit === slug || fileSlug === slug) {
      const relativePath = posix.join(
        delivery_specs_live,
        filePath.slice(liveRoot.length + 1).replace(/\\/g, "/")
      );
      return { relativePath, content };
    }
  }

  return null;
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   deliveryUnit: string,
 *   parentUnit?: string,
 *   parentUnclear?: boolean
 * }} options
 * @returns {{ mode: "create" | "iterate", liveBaseline: string | null, liveRelativePath: string | null }}
 */
function detectSpecAuthoringMode(options) {
  const live = findLiveSpec(
    options.productHeroDir,
    options.config,
    options.deliveryUnit
  );

  if (live) {
    return {
      mode: "iterate",
      liveBaseline: live.content,
      liveRelativePath: live.relativePath,
    };
  }

  return {
    mode: "create",
    liveBaseline: null,
    liveRelativePath: null,
  };
}

/**
 * @param {string} roadmapContent
 * @param {{
 *   deliveryUnit: string,
 *   parentUnit: string,
 *   specPath: string
 * }} options
 * @returns {string}
 */
function promoteRoadmapNextToNow(roadmapContent, options) {
  const slug = toSlug(options.deliveryUnit);
  const entryPattern = new RegExp(
    `^- \\[${slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\][^\n]*\n?`,
    "m"
  );

  const nextMatch = roadmapContent.match(
    /## Next \(queued\)([\s\S]*?)(?=## |\s*$)/
  );

  if (!nextMatch) {
    return roadmapContent;
  }

  const nextSection = nextMatch[1];
  const entryMatch = nextSection.match(entryPattern);
  if (!entryMatch) {
    return roadmapContent;
  }

  const originalEntry = entryMatch[0].trimEnd();
  const withoutSpec = originalEntry.replace(/\s*\|\s*spec:[^\n|]*/i, "");
  const promotedEntry = `${withoutSpec} | spec: ${options.specPath}`;

  const nextWithoutEntry = nextSection.replace(entryPattern, "");
  const nowMatch = roadmapContent.match(
    /## Now \(in draft or development\)([\s\S]*?)(?=## |\s*$)/
  );
  const nowBody = nowMatch ? nowMatch[1] : "\n\n";
  const nowWithEntry = `${nowBody.trimEnd()}\n${promotedEntry}\n`;

  let updated = roadmapContent.replace(
    /## Now \(in draft or development\)([\s\S]*?)(?=## |\s*$)/,
    `## Now (in draft or development)\n\n${nowWithEntry.trim()}\n`
  );

  updated = updated.replace(
    /## Next \(queued\)([\s\S]*?)(?=## |\s*$)/,
    `## Next (queued)${nextWithoutEntry}`
  );

  return updated;
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   deliveryUnit: string,
 *   parentUnit?: string,
 *   parentUnclear?: boolean,
 *   title: string,
 *   problemStatement?: string,
 *   solution?: string,
 *   userStories?: string[],
 *   acceptanceCriteria?: string[],
 *   outOfScope?: string[],
 *   trackerRefs?: string[],
 *   promoteRoadmap?: boolean
 * }} options
 * @returns {{
 *   mode: "create" | "iterate",
 *   draftRelativePath: string,
 *   nextSkill: string,
 *   roadmapUpdated: boolean
 * }}
 */
function writeDraftSpec(options) {
  const parentSlug = resolveParentUnit({
    parentUnit: options.parentUnit,
    parentUnclear: options.parentUnclear,
  });

  const authoring = detectSpecAuthoringMode({
    productHeroDir: options.productHeroDir,
    config: options.config,
    deliveryUnit: options.deliveryUnit,
    parentUnit: options.parentUnit,
    parentUnclear: options.parentUnclear,
  });

  const draftRelativePath = resolveDraftSpecPath(options.config, {
    deliveryUnit: options.deliveryUnit,
    parentUnit: parentSlug,
    parentUnclear: options.parentUnclear,
  });

  const productHeroRelativePath = `.product-hero/${draftRelativePath}`;
  assertProductHeroWritePath(productHeroRelativePath);

  const document = buildSpecDocument({
    config: options.config,
    deliveryUnit: options.deliveryUnit,
    parentUnit: parentSlug,
    title: options.title,
    problemStatement: options.problemStatement,
    solution: options.solution,
    userStories: options.userStories,
    acceptanceCriteria: options.acceptanceCriteria,
    outOfScope: options.outOfScope,
    liveBaseline: authoring.liveBaseline,
    trackerRefs: options.trackerRefs,
  });

  const draftAbsolutePath = join(options.productHeroDir, draftRelativePath);
  mkdirSync(join(draftAbsolutePath, ".."), { recursive: true });
  writeFileSync(draftAbsolutePath, document, "utf8");

  let roadmapUpdated = false;
  if (options.promoteRoadmap !== false) {
    const roadmapPath = join(options.productHeroDir, "roadmap.md");
    if (existsSync(roadmapPath)) {
      const roadmapBefore = readFileSync(roadmapPath, "utf8");
      const roadmapAfter = promoteRoadmapNextToNow(roadmapBefore, {
        deliveryUnit: options.deliveryUnit,
        parentUnit: parentSlug,
        specPath: draftRelativePath,
      });

      if (roadmapAfter !== roadmapBefore) {
        assertProductHeroWritePath(".product-hero/roadmap.md");
        writeFileSync(roadmapPath, roadmapAfter, "utf8");
        roadmapUpdated = true;
      }
    }
  }

  return {
    mode: authoring.mode,
    draftRelativePath,
    nextSkill: NEXT_SKILL_SUGGESTION,
    roadmapUpdated,
  };
}

module.exports = {
  UNASSIGNED_BUCKET,
  NEXT_SKILL_SUGGESTION,
  toSlug,
  getSpecFolders,
  listMarkdownFilesRecursive,
  resolveParentUnit,
  resolveDraftSpecPath,
  resolveLiveSpecPath,
  buildSpecFrontmatter,
  parseSpecFrontmatter,
  buildSpecDocument,
  findLiveSpec,
  detectSpecAuthoringMode,
  promoteRoadmapNextToNow,
  writeDraftSpec,
};
