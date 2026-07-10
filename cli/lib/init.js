const { execSync } = require("child_process");
const {
  existsSync,
  mkdirSync,
  readdirSync,
  copyFileSync,
  symlinkSync,
  lstatSync,
} = require("fs");
const { join, relative } = require("path");
const { getPackageRoot } = require("./package-root");
const { ensureGitExclude, EXTERNAL_EXTRA_PATTERNS } = require("./git-exclude");
const { ensureExternalWorkspace } = require("./workspace");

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
 * Copy templates/product-hero/** to targetDir, skipping existing files.
 * @param {string} targetDir - Absolute path to destination root
 * @returns {{ created: string[], skipped: string[], warnedExisting: boolean }}
 */
function copyTemplatesTo(targetDir) {
  const packageRoot = getPackageRoot();
  const templatesDir = join(packageRoot, "templates", "product-hero");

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
 * Print Matt bootstrap hint when applicable.
 * @param {string} repoRoot
 * @returns {boolean}
 */
function printMattHint(repoRoot) {
  if (!hasMattSetup(repoRoot)) {
    return false;
  }

  console.log(
    "Matt (AI Hero) setup detected (docs/agents/issue-tracker.md). Run /ph-bootstrap to import tracker config."
  );
  return true;
}

/**
 * Copy templates and install Cursor rule.
 * @param {string} targetDir - Where .product-hero state lives
 * @param {string} repoRoot - Git repository root (for Cursor rule)
 */
function scaffoldProjectState(targetDir, repoRoot) {
  const copyResult = copyTemplatesTo(targetDir);
  const rulePath = installCursorRule(repoRoot);
  return { ...copyResult, rulePath };
}

/**
 * Run product-hero init in local mode.
 * @param {{ cwd?: string }} [options]
 */
function initLocal(options = {}) {
  const cwd = options.cwd || process.cwd();
  const repoRoot = getGitRoot(cwd);
  const targetDir = join(repoRoot, PRODUCT_HERO_DIR);

  const { created, skipped, warnedExisting, rulePath } = scaffoldProjectState(
    targetDir,
    repoRoot
  );

  if (warnedExisting) {
    console.warn(
      `Warning: ${PRODUCT_HERO_DIR}/ already exists. Skipping existing files; creating only missing paths.`
    );
  }

  const { added: excludeAdded } = ensureGitExclude(repoRoot);
  const mattDetected = printMattHint(repoRoot);

  console.log(`\nProduct Hero initialized in ${targetDir}/ (local mode)`);
  console.log(`  Files created: ${created.length}`);
  if (skipped.length > 0) {
    console.log(`  Files skipped (already exist): ${skipped.length}`);
  }
  console.log(`  Cursor rule: ${rulePath}`);
  console.log(
    `  Git exclude: ${excludeAdded ? "added" : "already present"} .product-hero/`
  );
  console.log("\nNext step: run /ph-bootstrap in Cursor to configure your project.");

  return {
    created,
    skipped,
    warnedExisting,
    rulePath,
    excludeAdded,
    mattDetected,
    mode: "local",
    targetDir,
  };
}

/**
 * Run product-hero init in external storage mode.
 * @param {{ cwd?: string }} [options]
 */
function initExternal(options = {}) {
  const cwd = options.cwd || process.cwd();
  const repoRoot = getGitRoot(cwd);
  const symlinkPath = join(repoRoot, PRODUCT_HERO_DIR);
  const { workspaceDir } = ensureExternalWorkspace(repoRoot);

  if (existsSync(symlinkPath)) {
    const stat = lstatSync(symlinkPath);
    if (!stat.isSymbolicLink()) {
      throw new Error(
        `${PRODUCT_HERO_DIR} already exists and is not a symlink. Remove it or use local mode.`
      );
    }
  }

  const { created, skipped, warnedExisting, rulePath } = scaffoldProjectState(
    workspaceDir,
    repoRoot
  );

  if (warnedExisting) {
    console.warn(
      `Warning: external workspace already exists. Skipping existing files; creating only missing paths.`
    );
  }

  if (!existsSync(symlinkPath)) {
    symlinkSync(workspaceDir, symlinkPath, "dir");
  }

  const { added: excludeAdded } = ensureGitExclude(repoRoot, {
    extraPatterns: EXTERNAL_EXTRA_PATTERNS,
  });
  const mattDetected = printMattHint(repoRoot);

  console.log(`\nProduct Hero initialized in external mode`);
  console.log(`  Workspace: ${workspaceDir}/`);
  console.log(`  Symlink: ${symlinkPath} -> ${workspaceDir}`);
  console.log(`  Files created: ${created.length}`);
  if (skipped.length > 0) {
    console.log(`  Files skipped (already exist): ${skipped.length}`);
  }
  console.log(`  Cursor rule: ${rulePath}`);
  console.log(
    `  Git exclude: ${excludeAdded ? "added" : "already present"} .product-hero, .cursor/`
  );
  console.log("\nNext step: run /ph-bootstrap in Cursor to configure your project.");

  return {
    created,
    skipped,
    warnedExisting,
    rulePath,
    excludeAdded,
    mattDetected,
    mode: "external",
    workspaceDir,
    symlinkPath,
  };
}

module.exports = {
  initLocal,
  initExternal,
  getGitRoot,
  copyTemplatesTo,
  installCursorRule,
  hasMattSetup,
  scaffoldProjectState,
  PRODUCT_HERO_DIR,
};
