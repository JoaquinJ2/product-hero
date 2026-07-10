const { existsSync } = require("fs");
const { join } = require("path");
const { getGitRoot, PRODUCT_HERO_DIR } = require("./init");
const { removeGitExclude } = require("./git-exclude");
const { ensureTelemetryFiles } = require("./telemetry");

const RECOMMENDED_GITIGNORE = [
  ".product-hero/.env",
  ".product-hero/telemetry/",
];

/**
 * Check whether Product Hero state exists in the repo (directory or symlink).
 * @param {string} repoRoot
 * @returns {boolean}
 */
function hasProductHeroState(repoRoot) {
  const statePath = join(repoRoot, PRODUCT_HERO_DIR);
  return existsSync(statePath);
}

/**
 * Switch from local/external exclude mode to tracked (committable) mode.
 * @param {{ cwd?: string }} [options]
 */
function trackProject(options = {}) {
  const cwd = options.cwd || process.cwd();
  const repoRoot = getGitRoot(cwd);

  if (!hasProductHeroState(repoRoot)) {
    throw new Error(
      `${PRODUCT_HERO_DIR} not found. Run \`product-hero init\` first.`
    );
  }

  const { removed } = removeGitExclude(repoRoot);
  const productHeroDir = join(repoRoot, PRODUCT_HERO_DIR);
  const telemetryScaffold = ensureTelemetryFiles(productHeroDir);

  console.log(`Product Hero is now in tracked storage mode.`);
  console.log(`  Location: ${join(repoRoot, PRODUCT_HERO_DIR)}`);
  console.log(
    `  Git exclude: ${removed ? "removed" : "was not present"} .product-hero entries`
  );
  console.log(`\nRecommended .gitignore entries:`);
  for (const entry of RECOMMENDED_GITIGNORE) {
    console.log(`  ${entry}`);
  }
  console.log(
    `\nYour team can now commit context/, specs/, roadmap.md, CONTEXT.md, decisions/, and maps/.`
  );

  return { removed, repoRoot, telemetryScaffold };
}

module.exports = {
  trackProject,
  hasProductHeroState,
  RECOMMENDED_GITIGNORE,
  PRODUCT_HERO_DIR,
};
