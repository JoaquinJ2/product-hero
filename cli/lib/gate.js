const { existsSync, readFileSync } = require("fs");
const { join } = require("path");
const { PRODUCT_HERO_DIR } = require("./init");
const { isBootstrapped } = require("./bootstrap");
const { findIncompleteContextFiles } = require("./context");
const { validateConfigFile } = require("./validate-config");

/**
 * @typedef {{
 *   pass: boolean,
 *   redirect: string | null,
 *   message: string,
 *   incompleteContext?: string[]
 * }} GateResult
 */

/**
 * @param {string} repoRoot
 * @returns {GateResult}
 */
function runPreconditionGate(repoRoot) {
  const productHeroDir = join(repoRoot, PRODUCT_HERO_DIR);
  const configPath = join(productHeroDir, "product-hero.config.json");

  if (!existsSync(productHeroDir) || !existsSync(configPath)) {
    return {
      pass: false,
      redirect: "/bootstrap",
      message: "Physical environment not initialized. Run npx product-hero init, then /bootstrap.",
    };
  }

  const validation = validateConfigFile(configPath);
  if (!validation.valid) {
    return {
      pass: false,
      redirect: "/bootstrap",
      message: `Invalid product-hero.config.json: ${validation.errors.join("; ")}`,
    };
  }

  const config = JSON.parse(readFileSync(configPath, "utf8"));
  if (!isBootstrapped(config)) {
    return {
      pass: false,
      redirect: "/bootstrap",
      message: "Project config not bootstrapped. Run /bootstrap to complete polymorphic setup.",
    };
  }

  const incompleteContext = findIncompleteContextFiles(productHeroDir);
  if (incompleteContext.length > 0) {
    return {
      pass: false,
      redirect: "/setup-product",
      message: "Product memory incomplete. Run /setup-product to fill context pillars.",
      incompleteContext,
    };
  }

  return {
    pass: true,
    redirect: null,
    message: "Preconditions met.",
  };
}

module.exports = {
  runPreconditionGate,
};
