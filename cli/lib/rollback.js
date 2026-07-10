const {
  readFileSync,
  existsSync,
  readdirSync,
  statSync,
  copyFileSync,
} = require("fs");
const { join } = require("path");
const { getConfigValue, interpolate } = require("./interpolate");
const { buildHitlConsentTable } = require("./hitl");
const { TELEMETRY_BACKUPS_RELATIVE_PATH } = require("./self-upgrade");
const { assertSkillWritePath } = require("./glossary");

/**
 * @typedef {{
 *   skillRelativePath: string,
 *   backupRelativePath: string
 * }} BackupManifestFile
 */

/**
 * @typedef {{
 *   timestamp: string,
 *   skills_root?: string,
 *   files: BackupManifestFile[]
 * }} BackupManifest
 */

/**
 * @typedef {{
 *   skillRelativePath: string,
 *   skillName: string,
 *   summary: string
 * }} BackupSkillListing
 */

/**
 * @typedef {{
 *   timestamp: string,
 *   skillCount: number,
 *   skills: BackupSkillListing[],
 *   summary: string
 * }} BackupListing
 */

/**
 * @param {string} skillRelativePath
 * @returns {string}
 */
function deriveSkillName(skillRelativePath) {
  const match = skillRelativePath.match(
    /^(?:upkeep|main-flow|shaping|setup)\/([^/]+)\/SKILL\.md$/
  );

  return match ? `/${match[1]}` : skillRelativePath;
}

/**
 * @param {string} backupDir
 * @returns {BackupManifest}
 */
function readBackupManifest(backupDir) {
  const manifestPath = join(backupDir, "manifest.json");

  if (!existsSync(manifestPath)) {
    return {
      timestamp: backupDir.split(/[/\\]/).pop() || "unknown",
      files: [],
    };
  }

  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

  return {
    timestamp:
      typeof manifest.timestamp === "string"
        ? manifest.timestamp
        : backupDir.split(/[/\\]/).pop() || "unknown",
    skills_root:
      typeof manifest.skills_root === "string" ? manifest.skills_root : undefined,
    files: Array.isArray(manifest.files) ? manifest.files : [],
  };
}

/**
 * @param {BackupManifest} manifest
 * @param {string} timestamp
 * @returns {BackupListing}
 */
function summarizeBackup(manifest, timestamp) {
  const skills = manifest.files.map((file) => ({
    skillRelativePath: file.skillRelativePath,
    skillName: deriveSkillName(file.skillRelativePath),
    summary: `Backup of ${file.skillRelativePath}`,
  }));

  return {
    timestamp,
    skillCount: skills.length,
    skills,
    summary:
      skills.length === 1
        ? "1 skill file"
        : skills.length > 1
          ? `${skills.length} skill files`
          : "No manifest entries",
  };
}

/**
 * @param {string} productHeroDir
 * @returns {BackupListing[]}
 */
function listAvailableBackups(productHeroDir) {
  const backupsDir = join(productHeroDir, "telemetry", "backups");

  if (!existsSync(backupsDir)) {
    return [];
  }

  const timestamps = readdirSync(backupsDir)
    .filter((entry) => {
      try {
        return statSync(join(backupsDir, entry)).isDirectory();
      } catch {
        return false;
      }
    })
    .sort((left, right) => right.localeCompare(left));

  return timestamps.map((timestamp) => {
    const manifest = readBackupManifest(join(backupsDir, timestamp));
    return summarizeBackup(manifest, timestamp);
  });
}

/**
 * @param {BackupListing[]} backups
 * @returns {string}
 */
function buildBackupListMarkdown(backups) {
  const lines = [
    "# Rollback backup inventory",
    "",
    "| Timestamp | Skills | Summary |",
    "|---|---|---|",
  ];

  if (backups.length === 0) {
    lines.push("| — | — | No backups found under `telemetry/backups/`. |");
  } else {
    for (const backup of backups) {
      const skillNames = backup.skills.map((skill) => skill.skillName).join(", ");
      lines.push(
        `| ${backup.timestamp} | ${skillNames || "—"} | ${backup.summary} |`
      );
    }
  }

  lines.push(
    "",
    "Select a timestamp and skill file to preview the restore diff. Reply `[Y]` after review to restore from backup."
  );

  return lines.join("\n");
}

/**
 * @param {{
 *   productHeroDir: string,
 *   timestamp: string,
 *   skillRelativePath: string
 * }} options
 * @returns {string}
 */
function readBackupSkillContent(options) {
  const backupPath = join(
    options.productHeroDir,
    "telemetry",
    "backups",
    options.timestamp,
    options.skillRelativePath
  );

  if (!existsSync(backupPath)) {
    throw new Error(
      `Backup skill file not found: ${options.timestamp}/${options.skillRelativePath}`
    );
  }

  return readFileSync(backupPath, "utf8");
}

/**
 * @param {{
 *   skillsRoot: string,
 *   skillRelativePath: string
 * }} options
 * @returns {string}
 */
function readCurrentSkillContent(options) {
  const currentPath = join(options.skillsRoot, options.skillRelativePath);

  if (!existsSync(currentPath)) {
    throw new Error(`Installed skill file not found: ${options.skillRelativePath}`);
  }

  return readFileSync(currentPath, "utf8");
}

/**
 * @param {string} currentContent
 * @param {string} backupContent
 * @returns {string}
 */
function buildUnifiedLineDiff(currentContent, backupContent) {
  const currentLines = currentContent.split("\n");
  const backupLines = backupContent.split("\n");
  const maxLines = Math.max(currentLines.length, backupLines.length);
  /** @type {string[]} */
  const lines = ["--- current", "+++ backup"];

  for (let index = 0; index < maxLines; index += 1) {
    const currentLine = currentLines[index];
    const backupLine = backupLines[index];

    if (currentLine === backupLine) {
      if (currentLine !== undefined) {
        lines.push(` ${currentLine}`);
      }
      continue;
    }

    if (currentLine !== undefined) {
      lines.push(`-${currentLine}`);
    }
    if (backupLine !== undefined) {
      lines.push(`+${backupLine}`);
    }
  }

  return lines.join("\n");
}

/**
 * @param {{
 *   skillRelativePath: string,
 *   backupContent: string,
 *   currentContent: string
 * }} options
 * @returns {string}
 */
function buildRestoreDiffPreview(options) {
  if (options.backupContent === options.currentContent) {
    return `# Restore preview: ${options.skillRelativePath}\n\nNo differences — backup matches the installed skill file.`;
  }

  return [
    `# Restore preview: ${options.skillRelativePath}`,
    "",
    "```diff",
    buildUnifiedLineDiff(options.currentContent, options.backupContent),
    "```",
  ].join("\n");
}

/**
 * @param {{
 *   timestamp: string,
 *   skillRelativePath: string,
 *   skillName: string,
 *   diffPreview: string
 * }} options
 * @returns {{
 *   requiresHitl: true,
 *   consentTable: string,
 *   diffPreview: string
 * }}
 */
function buildRollbackHitlPlan(options) {
  return {
    requiresHitl: true,
    consentTable: buildHitlConsentTable({
      platform: "installed Product Hero skills",
      rows: [
        {
          action: "Restore skill prompt from backup",
          ticketId: options.skillRelativePath,
          proposedChange: `Restore ${options.skillName} from backup ${options.timestamp}`,
          strategicReason:
            "Revert degraded prompt behavior after `/ph-self-upgrade` by restoring a known-good snapshot.",
        },
      ],
    }),
    diffPreview: options.diffPreview,
  };
}

/**
 * @param {{
 *   productHeroDir: string,
 *   skillsRoot: string,
 *   timestamp: string,
 *   skillRelativePath: string
 * }} options
 * @returns {{
 *   restored: true,
 *   skillRelativePath: string,
 *   timestamp: string,
 *   confirmation: string
 * }}
 */
function restoreSkillFromBackup(options) {
  assertSkillWritePath(options.skillRelativePath);

  const backupPath = join(
    options.productHeroDir,
    "telemetry",
    "backups",
    options.timestamp,
    options.skillRelativePath
  );
  const targetPath = join(options.skillsRoot, options.skillRelativePath);

  if (!existsSync(backupPath)) {
    throw new Error(
      `Backup skill file not found: ${options.timestamp}/${options.skillRelativePath}`
    );
  }

  copyFileSync(backupPath, targetPath);

  return {
    restored: true,
    skillRelativePath: options.skillRelativePath,
    timestamp: options.timestamp,
    confirmation: `Restored ${options.skillRelativePath} successfully from backup ${options.timestamp}.`,
  };
}

/**
 * @param {{
 *   approved: boolean,
 *   productHeroDir: string,
 *   skillsRoot: string,
 *   timestamp: string,
 *   skillRelativePath: string
 * }} options
 * @returns {ReturnType<typeof restoreSkillFromBackup>}
 */
function recordRollbackRestore(options) {
  if (!options.approved) {
    throw new Error("Explicit [Y] consent required before recording rollback restore.");
  }

  return restoreSkillFromBackup(options);
}

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function buildRollbackBrief(config) {
  return [
    "# Rollback",
    "",
    interpolate(
      "Restore a prior installed {{core_entities.delivery_unit}} skill prompt from `telemetry/backups/` when `/ph-self-upgrade` degraded behavior.",
      config
    ),
    "",
    "Process:",
    "- List available backups with timestamp and skill name",
    "- Preview diff against the current installed `SKILL.md`",
    "- Present HITL consent table",
    "- On `[Y]`, restore from backup and confirm success",
    "",
    "Never restore or write Matt paths (`docs/agents/`, root `CONTEXT.md`, `.scratch/`).",
  ].join("\n");
}

/**
 * @param {{
 *   productHeroDir: string,
 *   skillsRoot: string,
 *   config: Record<string, unknown>,
 *   timestamp?: string,
 *   skillRelativePath?: string
 * }} options
 * @returns {{
 *   backups: BackupListing[],
 *   listing: string,
 *   requiresSelection: boolean,
 *   timestamp?: string,
 *   skillRelativePath?: string,
 *   skillName?: string,
 *   diffPreview?: string,
 *   hitlPlan?: ReturnType<typeof buildRollbackHitlPlan>
 * }}
 */
function runRollback(options) {
  const backups = listAvailableBackups(options.productHeroDir);
  const listing = buildBackupListMarkdown(backups);

  if (!options.timestamp || !options.skillRelativePath) {
    return {
      backups,
      listing,
      requiresSelection: true,
    };
  }

  const backupContent = readBackupSkillContent({
    productHeroDir: options.productHeroDir,
    timestamp: options.timestamp,
    skillRelativePath: options.skillRelativePath,
  });
  const currentContent = readCurrentSkillContent({
    skillsRoot: options.skillsRoot,
    skillRelativePath: options.skillRelativePath,
  });
  const diffPreview = buildRestoreDiffPreview({
    skillRelativePath: options.skillRelativePath,
    backupContent,
    currentContent,
  });
  const skillName = deriveSkillName(options.skillRelativePath);
  const hitlPlan = buildRollbackHitlPlan({
    timestamp: options.timestamp,
    skillRelativePath: options.skillRelativePath,
    skillName,
    diffPreview,
  });

  return {
    backups,
    listing,
    requiresSelection: false,
    timestamp: options.timestamp,
    skillRelativePath: options.skillRelativePath,
    skillName,
    diffPreview,
    hitlPlan,
  };
}

module.exports = {
  TELEMETRY_BACKUPS_RELATIVE_PATH,
  deriveSkillName,
  readBackupManifest,
  summarizeBackup,
  listAvailableBackups,
  buildBackupListMarkdown,
  readBackupSkillContent,
  readCurrentSkillContent,
  buildUnifiedLineDiff,
  buildRestoreDiffPreview,
  buildRollbackHitlPlan,
  restoreSkillFromBackup,
  recordRollbackRestore,
  buildRollbackBrief,
  runRollback,
};
