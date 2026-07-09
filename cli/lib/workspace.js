const { createHash } = require("crypto");
const { homedir } = require("os");
const { join, resolve } = require("path");
const { mkdirSync } = require("fs");

const WORKSPACES_ROOT = join(homedir(), ".product-hero", "workspaces");

/**
 * SHA-256 hash of the normalized absolute repository path.
 * @param {string} absolutePath
 * @returns {string}
 */
function hashRepoPath(absolutePath) {
  const normalized = resolve(absolutePath);
  return createHash("sha256").update(normalized).digest("hex");
}

/**
 * External workspace directory for a repository.
 * @param {string} repoRoot - Absolute path to git repository root
 * @returns {string}
 */
function getExternalWorkspaceDir(repoRoot) {
  const hash = hashRepoPath(repoRoot);
  return join(WORKSPACES_ROOT, hash);
}

/**
 * Ensure external workspace directory exists.
 * @param {string} repoRoot - Absolute path to git repository root
 * @returns {{ workspaceDir: string, hash: string }}
 */
function ensureExternalWorkspace(repoRoot) {
  const hash = hashRepoPath(repoRoot);
  const workspaceDir = join(WORKSPACES_ROOT, hash);
  mkdirSync(workspaceDir, { recursive: true });
  return { workspaceDir, hash };
}

module.exports = {
  hashRepoPath,
  getExternalWorkspaceDir,
  ensureExternalWorkspace,
  WORKSPACES_ROOT,
};
