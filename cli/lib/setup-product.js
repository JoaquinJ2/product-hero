const { writeFileSync, readFileSync, existsSync } = require("fs");
const { join } = require("path");
const { CONTEXT_FILES, isContextComplete } = require("./context");

/** @type {readonly { file: string, pillar: string, topic: string }[]} */
const CONTEXT_PILLARS = Object.freeze([
  {
    pillar: "Finance",
    file: "business-model.md",
    topic: "revenue model, pricing, key metrics, and unit economics",
  },
  {
    pillar: "Archetypes",
    file: "user-personas.md",
    topic: "primary user archetypes, goals, pain points, and behaviors",
  },
  {
    pillar: "Principles",
    file: "product-principles.md",
    topic: "non-negotiable product principles and tradeoff heuristics",
  },
  {
    pillar: "OKRs",
    file: "current-okrs.md",
    topic: "current objectives, key results, and measurement windows",
  },
  {
    pillar: "Product stack",
    file: "product-stack.md",
    topic: "core product surfaces, integrations, and technical constraints for PM work",
  },
]);

/**
 * @param {string} productHeroDir
 * @returns {{ file: string, pillar: string, complete: boolean }[]}
 */
function auditContextPillars(productHeroDir) {
  return CONTEXT_PILLARS.map(({ file, pillar }) => {
    const filePath = join(productHeroDir, "context", file);
    const complete =
      existsSync(filePath) && isContextComplete(readFileSync(filePath, "utf8"));

    return { file, pillar, complete };
  });
}

/**
 * Write one context pillar file after interview content is translated to English.
 * @param {{
 *   productHeroDir: string,
 *   file: string,
 *   content: string
 * }} options
 */
function writeContextPillar({ productHeroDir, file, content }) {
  if (!CONTEXT_FILES.includes(file)) {
    throw new Error(`Unknown context file: ${file}`);
  }

  if (!isContextComplete(content)) {
    throw new Error(
      `Refusing to write incomplete context for ${file}. Remove TODO placeholders and add English prose.`
    );
  }

  const filePath = join(productHeroDir, "context", file);
  writeFileSync(filePath, content.endsWith("\n") ? content : `${content}\n`, "utf8");
}

module.exports = {
  CONTEXT_PILLARS,
  auditContextPillars,
  writeContextPillar,
};
