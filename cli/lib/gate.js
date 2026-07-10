const { existsSync, readFileSync } = require("fs");
const { join } = require("path");
const { PRODUCT_HERO_DIR } = require("./init");
const { isBootstrapped } = require("./bootstrap");
const { findIncompleteContextFiles } = require("./context");
const { validateConfigFile } = require("./validate-config");
const { maybeRecordHighTokenGateWarning } = require("./telemetry");

/**
 * @typedef {{
 *   pass: boolean,
 *   redirect: string | null,
 *   message: string,
 *   incompleteContext?: string[],
 *   highTokenWarning?: string | null,
 *   telemetryRecorded?: boolean
 * }} GateResult
 */

/**
 * @param {string} repoRoot
 * @param {{
 *   chatMessageCount?: number
 * }} [options]
 * @returns {GateResult}
 */
function runPreconditionGate(repoRoot, options = {}) {
  const productHeroDir = join(repoRoot, PRODUCT_HERO_DIR);
  const configPath = join(productHeroDir, "product-hero.config.json");

  if (!existsSync(productHeroDir) || !existsSync(configPath)) {
    return {
      pass: false,
      redirect: "/ph-bootstrap",
      message: "Physical environment not initialized. Run npx product-hero init, then /ph-bootstrap.",
    };
  }

  const validation = validateConfigFile(configPath);
  if (!validation.valid) {
    return {
      pass: false,
      redirect: "/ph-bootstrap",
      message: `Invalid product-hero.config.json: ${validation.errors.join("; ")}`,
    };
  }

  const config = JSON.parse(readFileSync(configPath, "utf8"));
  if (!isBootstrapped(config)) {
    return {
      pass: false,
      redirect: "/ph-bootstrap",
      message: "Project config not bootstrapped. Run /ph-bootstrap to complete polymorphic setup.",
    };
  }

  const incompleteContext = findIncompleteContextFiles(productHeroDir);
  if (incompleteContext.length > 0) {
    return {
      pass: false,
      redirect: "/ph-setup-product",
      message: "Product memory incomplete. Run /ph-setup-product to fill context pillars.",
      incompleteContext,
    };
  }

  const gateResult = {
    pass: true,
    redirect: null,
    message: "Preconditions met.",
  };

  if (typeof options.chatMessageCount === "number") {
    const telemetry = maybeRecordHighTokenGateWarning({
      productHeroDir,
      chatMessageCount: options.chatMessageCount,
      sourceSkill: "precondition-gate",
    });

    gateResult.highTokenWarning = telemetry.warning;
    gateResult.telemetryRecorded = telemetry.recorded;
  }

  return gateResult;
}

module.exports = {
  runPreconditionGate,
};
