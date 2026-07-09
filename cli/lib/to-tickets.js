const { writeFileSync, readFileSync } = require("fs");
const { join, posix } = require("path");
const { assertProductHeroWritePath } = require("./glossary");
const {
  toSlug,
  getSpecFolders,
  parseSpecFrontmatter,
  buildSpecFrontmatter,
  listMarkdownFilesRecursive,
} = require("./to-spec");

const NEXT_SKILL_SUGGESTION = "/handoff";
const VERTICAL_SLICES_MARKER =
  "<!-- md-only mode only. Removed after tracker migration -->";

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
      `No draft spec found for delivery unit: ${toSlug(deliveryUnit)}. Run /to-spec first.`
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
  isMdOnlyMode,
  findDraftSpec,
  requireDraftSpec,
  buildVerticalSlicesSection,
  embedVerticalSlicesInSpec,
  writeEmbeddedVerticalSlices,
};
