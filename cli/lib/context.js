const { existsSync, readFileSync } = require("fs");
const { join } = require("path");

const CONTEXT_DIR = "context";

/** @type {readonly string[]} */
const CONTEXT_FILES = Object.freeze([
  "business-model.md",
  "user-personas.md",
  "product-principles.md",
  "current-okrs.md",
  "product-stack.md",
]);

/**
 * @param {string} content
 * @returns {boolean}
 */
function isContextComplete(content) {
  if (!content || content.trim().length === 0) {
    return false;
  }

  return !/\bTODO\b/i.test(content);
}

/**
 * @param {string} productHeroDir
 * @returns {string[]}
 */
function findIncompleteContextFiles(productHeroDir) {
  const contextDir = join(productHeroDir, CONTEXT_DIR);

  if (!existsSync(contextDir)) {
    return [...CONTEXT_FILES];
  }

  const incomplete = [];

  for (const file of CONTEXT_FILES) {
    const filePath = join(contextDir, file);

    if (!existsSync(filePath)) {
      incomplete.push(file);
      continue;
    }

    const content = readFileSync(filePath, "utf8");
    if (!isContextComplete(content)) {
      incomplete.push(file);
    }
  }

  return incomplete;
}

/**
 * @param {string} productHeroDir
 * @returns {boolean}
 */
function isProductMemoryComplete(productHeroDir) {
  return findIncompleteContextFiles(productHeroDir).length === 0;
}

module.exports = {
  CONTEXT_FILES,
  CONTEXT_DIR,
  isContextComplete,
  findIncompleteContextFiles,
  isProductMemoryComplete,
};
