const { readFileSync, writeFileSync, existsSync } = require("fs");
const { join } = require("path");

const EXCLUDE_PATTERNS = [".product-hero/", ".product-hero"];
const EXCLUDE_ENTRY = ".product-hero";
const EXTERNAL_EXTRA_PATTERNS = [".cursor/"];

/**
 * Normalize an exclude line for comparison.
 * @param {string} line
 * @returns {string}
 */
function normalizeExcludeLine(line) {
  return line.trim();
}

/**
 * Check whether exclude content contains any Product Hero pattern.
 * @param {string} content
 * @returns {boolean}
 */
function hasExcludeEntry(content) {
  const normalized = content.split("\n").map(normalizeExcludeLine);
  return EXCLUDE_PATTERNS.some((pattern) => normalized.includes(pattern));
}

/**
 * Append Product Hero exclude patterns to .git/info/exclude if not already present.
 * @param {string} repoRoot - Absolute path to git repository root
 * @param {{ extraPatterns?: string[] }} [options]
 * @returns {{ added: boolean, path: string }}
 */
function ensureGitExclude(repoRoot, options = {}) {
  const excludePath = join(repoRoot, ".git", "info", "exclude");
  const extraPatterns = options.extraPatterns || [];

  if (!existsSync(excludePath)) {
    throw new Error(
      `Git exclude file not found at ${excludePath}. Is this a git repository?`
    );
  }

  const content = readFileSync(excludePath, "utf8");
  const normalized = content.split("\n").map(normalizeExcludeLine);
  const patternsToAdd = [];

  if (!hasExcludeEntry(content)) {
    patternsToAdd.push(EXCLUDE_ENTRY);
  }

  for (const pattern of extraPatterns) {
    if (!normalized.includes(pattern)) {
      patternsToAdd.push(pattern);
    }
  }

  if (patternsToAdd.length === 0) {
    return { added: false, path: excludePath };
  }

  const suffix = content.endsWith("\n") || content.length === 0 ? "" : "\n";
  const additions = patternsToAdd.map((p) => `${p}\n`).join("");
  writeFileSync(excludePath, `${content}${suffix}${additions}`, "utf8");

  return { added: true, path: excludePath };
}

/**
 * Remove Product Hero exclude patterns from .git/info/exclude.
 * @param {string} repoRoot - Absolute path to git repository root
 * @returns {{ removed: boolean, path: string }}
 */
function removeGitExclude(repoRoot) {
  const excludePath = join(repoRoot, ".git", "info", "exclude");

  if (!existsSync(excludePath)) {
    throw new Error(
      `Git exclude file not found at ${excludePath}. Is this a git repository?`
    );
  }

  const content = readFileSync(excludePath, "utf8");
  const lines = content.split("\n");
  const filtered = lines.filter((line) => {
    const normalized = normalizeExcludeLine(line);
    return !EXCLUDE_PATTERNS.includes(normalized);
  });

  const removed = filtered.length !== lines.length;
  const nextContent =
    filtered.length === 0
      ? ""
      : filtered.join("\n").replace(/\n+$/, "") + "\n";

  if (removed) {
    writeFileSync(excludePath, nextContent, "utf8");
  }

  return { removed, path: excludePath };
}

module.exports = {
  ensureGitExclude,
  removeGitExclude,
  hasExcludeEntry,
  EXCLUDE_ENTRY,
  EXCLUDE_PATTERNS,
  EXTERNAL_EXTRA_PATTERNS,
};
