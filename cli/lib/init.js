const { execSync } = require("child_process");
const {
  existsSync,
  mkdirSync,
  readdirSync,
  copyFileSync,
} = require("fs");
const { join, relative } = require("path");
const { getPackageRoot } = require("./package-root");
const { ensureGitExclude } = require("./git-exclude");

const PRODUCT_HERO_DIR = ".product-hero";
const MATT_TRACKER_PATH = join("docs", "agents", "issue-tracker.md");

/**
 * Resolve git repository root from cwd.
 * @param {string} cwd
 * @returns {string}
 */
function getGitRoot(cwd) {
  try {
    return execSync("git rev-parse --show-toplevel", {
      cwd,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    }).trim();
  } catch {
    throw new Error(
      "Not inside a git repository. Run `git init` first, then `product-hero init`."
    );
  }
}

/**
 * Recursively list all files under a directory.
 * @param {string} dir
 * @returns {string[]}
 */
function listFilesRecursive(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFilesRecursive(fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }

  return files;
}

/**
 * Copy templates/product-hero/** to .product-hero/, skipping existing files.
 * @param {string} repoRoot
 * @returns {{ created: string[], skipped: string[], warnedExisting: boolean }}
 */
function copyTemplates(repoRoot) {
  const packageRoot = getPackageRoot();
  const templatesDir = join(packageRoot, "templates", "product-hero");
  const targetDir = join(repoRoot, PRODUCT_HERO_DIR);

  if (!existsSync(templatesDir)) {
    throw new Error(`Templates not found at ${templatesDir}`);
  }

  const warnedExisting = existsSync(targetDir);
  if (!warnedExisting) {
    mkdirSync(targetDir, { recursive: true });
  }

  const created = [];
  const skipped = [];
  const templateFiles = listFilesRecursive(templatesDir);

  for (const srcFile of templateFiles) {
    const rel = relative(templatesDir, srcFile);
    const destFile = join(targetDir, rel);
    const destDir = join(destFile, "..");

    if (existsSync(destFile)) {
      skipped.push(rel);
      continue;
    }

    if (!existsSync(destDir)) {
      mkdirSync(destDir, { recursive: true });
    }

    copyFileSync(srcFile, destFile);
    created.push(rel);
  }

  return { created, skipped, warnedExisting };
}

/**
 * Install rules/product-hero.mdc to .cursor/rules/.
 * @param {string} repoRoot
 * @returns {string} path to installed rule
 */
function installCursorRule(repoRoot) {
  const packageRoot = getPackageRoot();
  const ruleSrc = join(packageRoot, "rules", "product-hero.mdc");
  const rulesDir = join(repoRoot, ".cursor", "rules");
  const ruleDest = join(rulesDir, "product-hero.mdc");

  if (!existsSync(ruleSrc)) {
    throw new Error(`Cursor rule not found at ${ruleSrc}`);
  }

  if (existsSync(ruleDest)) {
    return ruleDest;
  }

  if (!existsSync(rulesDir)) {
    mkdirSync(rulesDir, { recursive: true });
  }

  copyFileSync(ruleSrc, ruleDest);
  return ruleDest;
}

/**
 * Check for Matt (AI Hero) setup in the target repo.
 * @param {string} repoRoot
 */
function hasMattSetup(repoRoot) {
  return existsSync(join(repoRoot, MATT_TRACKER_PATH));
}

/**
 * Run product-hero init in local mode.
 * @param {{ cwd?: string }} [options]
 */
function initLocal(options = {}) {
  const cwd = options.cwd || process.cwd();
  const repoRoot = getGitRoot(cwd);

  const { created, skipped, warnedExisting } = copyTemplates(repoRoot);

  if (warnedExisting) {
    console.warn(
      `Warning: ${PRODUCT_HERO_DIR}/ already exists. Skipping existing files; creating only missing paths.`
    );
  }

  const rulePath = installCursorRule(repoRoot);
  const { added: excludeAdded } = ensureGitExclude(repoRoot);

  if (hasMattSetup(repoRoot)) {
    console.log(
      "Matt (AI Hero) setup detected (docs/agents/issue-tracker.md). Run /bootstrap to import tracker config."
    );
  }

  console.log(`\nProduct Hero initialized in ${join(repoRoot, PRODUCT_HERO_DIR)}/`);
  console.log(`  Files created: ${created.length}`);
  if (skipped.length > 0) {
    console.log(`  Files skipped (already exist): ${skipped.length}`);
  }
  console.log(`  Cursor rule: ${rulePath}`);
  console.log(
    `  Git exclude: ${excludeAdded ? "added" : "already present"} .product-hero/`
  );
  console.log("\nNext step: run /bootstrap in Cursor to configure your project.");

  return {
    created,
    skipped,
    warnedExisting,
    rulePath,
    excludeAdded,
    mattDetected: hasMattSetup(repoRoot),
  };
}

module.exports = {
  initLocal,
  getGitRoot,
  copyTemplates,
  installCursorRule,
  hasMattSetup,
  PRODUCT_HERO_DIR,
};
