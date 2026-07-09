const { readFileSync, writeFileSync, existsSync } = require("fs");
const { join } = require("path");

const EXCLUDE_ENTRY = ".product-hero/";

/**
 * Append .product-hero/ to .git/info/exclude if not already present.
 * @param {string} repoRoot - Absolute path to git repository root
 * @returns {{ added: boolean, path: string }}
 */
function ensureGitExclude(repoRoot) {
  const excludePath = join(repoRoot, ".git", "info", "exclude");

  if (!existsSync(excludePath)) {
    throw new Error(
      `Git exclude file not found at ${excludePath}. Is this a git repository?`
    );
  }

  const content = readFileSync(excludePath, "utf8");
  const lines = content.split("\n");
  const normalized = lines.map((line) => line.trim());

  if (normalized.includes(EXCLUDE_ENTRY) || normalized.includes(".product-hero")) {
    return { added: false, path: excludePath };
  }

  const suffix = content.endsWith("\n") || content.length === 0 ? "" : "\n";
  writeFileSync(excludePath, `${content}${suffix}${EXCLUDE_ENTRY}\n`, "utf8");

  return { added: true, path: excludePath };
}

module.exports = { ensureGitExclude, EXCLUDE_ENTRY };
