#!/usr/bin/env node
/**
 * One-time migration: rename Product Hero skills to ph-* prefix.
 * Run from repo root: node scripts/migrate-ph-prefix.js
 */
const { readFileSync, writeFileSync, renameSync, existsSync, readdirSync, statSync } = require("fs");
const { join, dirname } = require("path");

const ROOT = join(__dirname, "..");

/** @type {readonly { from: string, to: string }[]} */
const DIR_RENAMES = [
  { from: "skills/setup/bootstrap", to: "skills/setup/ph-bootstrap" },
  { from: "skills/setup/setup-product", to: "skills/setup/ph-setup-product" },
  { from: "skills/setup/setup-tracker", to: "skills/setup/ph-setup-tracker" },
  { from: "skills/main-flow/to-spec", to: "skills/main-flow/ph-to-spec" },
  { from: "skills/main-flow/to-tickets", to: "skills/main-flow/ph-to-tickets" },
  { from: "skills/shaping/grill-with-docs", to: "skills/shaping/ph-grill-docs" },
  { from: "skills/shaping/grill-strategy", to: "skills/shaping/ph-grill-strategy" },
  { from: "skills/shaping/decision-map", to: "skills/shaping/ph-decision-map" },
  { from: "skills/shaping/prototype-flow", to: "skills/shaping/ph-prototype-flow" },
  { from: "skills/domain-modeling", to: "skills/ph-domain-modeling" },
  { from: "skills/upkeep/ask-hero", to: "skills/upkeep/ph" },
  { from: "skills/upkeep/handoff", to: "skills/upkeep/ph-handoff" },
  { from: "skills/upkeep/triage", to: "skills/upkeep/ph-triage" },
  { from: "skills/upkeep/capture-feedback", to: "skills/upkeep/ph-capture-feedback" },
  { from: "skills/upkeep/synthesis", to: "skills/upkeep/ph-synthesis" },
  { from: "skills/upkeep/prioritize", to: "skills/upkeep/ph-prioritize" },
  { from: "skills/upkeep/sync", to: "skills/upkeep/ph-sync" },
  { from: "skills/upkeep/backlog-health", to: "skills/upkeep/ph-backlog-health" },
  { from: "skills/upkeep/review-spec", to: "skills/upkeep/ph-review-spec" },
  { from: "skills/upkeep/ship-spec", to: "skills/upkeep/ph-ship-spec" },
  { from: "skills/upkeep/to-gtm", to: "skills/upkeep/ph-to-gtm" },
  { from: "skills/upkeep/escalate", to: "skills/upkeep/ph-escalate" },
  { from: "skills/upkeep/self-upgrade", to: "skills/upkeep/ph-self-upgrade" },
  { from: "skills/upkeep/rollback", to: "skills/upkeep/ph-rollback" },
];

/** Slash commands — longest first to avoid partial replacements */
/** @type {readonly { from: string, to: string }[]} */
const SLASH_REPLACEMENTS = [
  { from: "/grill-with-docs", to: "/ph-grill-docs" },
  { from: "/capture-feedback", to: "/ph-capture-feedback" },
  { from: "/backlog-health", to: "/ph-backlog-health" },
  { from: "/grill-strategy", to: "/ph-grill-strategy" },
  { from: "/setup-product", to: "/ph-setup-product" },
  { from: "/setup-tracker", to: "/ph-setup-tracker" },
  { from: "/prototype-flow", to: "/ph-prototype-flow" },
  { from: "/domain-modeling", to: "/ph-domain-modeling" },
  { from: "/decision-map", to: "/ph-decision-map" },
  { from: "/review-spec", to: "/ph-review-spec" },
  { from: "/self-upgrade", to: "/ph-self-upgrade" },
  { from: "/to-tickets", to: "/ph-to-tickets" },
  { from: "/ask-hero", to: "/ph" },
  { from: "/bootstrap", to: "/ph-bootstrap" },
  { from: "/to-spec", to: "/ph-to-spec" },
  { from: "/handoff", to: "/ph-handoff" },
  { from: "/prioritize", to: "/ph-prioritize" },
  { from: "/ship-spec", to: "/ph-ship-spec" },
  { from: "/to-gtm", to: "/ph-to-gtm" },
  { from: "/escalate", to: "/ph-escalate" },
  { from: "/rollback", to: "/ph-rollback" },
  { from: "/triage", to: "/ph-triage" },
  { from: "/synthesis", to: "/ph-synthesis" },
  { from: "/sync", to: "/ph-sync" },
];

/** @type {readonly { from: string, to: string }[]} */
const NAME_FIELD_REPLACEMENTS = [
  { from: "name: ask-hero", to: "name: ph" },
  { from: "name: grill-with-docs", to: "name: ph-grill-docs" },
  { from: "name: setup-product", to: "name: ph-setup-product" },
  { from: "name: setup-tracker", to: "name: ph-setup-tracker" },
  { from: "name: capture-feedback", to: "name: ph-capture-feedback" },
  { from: "name: backlog-health", to: "name: ph-backlog-health" },
  { from: "name: grill-strategy", to: "name: ph-grill-strategy" },
  { from: "name: prototype-flow", to: "name: ph-prototype-flow" },
  { from: "name: domain-modeling", to: "name: ph-domain-modeling" },
  { from: "name: decision-map", to: "name: ph-decision-map" },
  { from: "name: review-spec", to: "name: ph-review-spec" },
  { from: "name: self-upgrade", to: "name: ph-self-upgrade" },
  { from: "name: to-tickets", to: "name: ph-to-tickets" },
  { from: "name: bootstrap", to: "name: ph-bootstrap" },
  { from: "name: to-spec", to: "name: ph-to-spec" },
  { from: "name: handoff", to: "name: ph-handoff" },
  { from: "name: prioritize", to: "name: ph-prioritize" },
  { from: "name: ship-spec", to: "name: ph-ship-spec" },
  { from: "name: to-gtm", to: "name: ph-to-gtm" },
  { from: "name: escalate", to: "name: ph-escalate" },
  { from: "name: rollback", to: "name: ph-rollback" },
  { from: "name: triage", to: "name: ph-triage" },
  { from: "name: synthesis", to: "name: ph-synthesis" },
  { from: "name: sync", to: "name: ph-sync" },
];

/** @type {readonly string[]} */
const PATH_REPLACEMENTS_FROM_DIRS = DIR_RENAMES.map(({ from, to }) => ({
  from: from.replace("skills/", "skills/"),
  to: to.replace("skills/", "skills/"),
}));

/**
 * @param {string} dir
 * @returns {string[]}
 */
function walkFiles(dir) {
  /** @type {string[]} */
  const out = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === "node_modules" || entry === ".git") continue;
      out.push(...walkFiles(full));
    } else if (/\.(md|js|json|mdc)$/i.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

function applyReplacements(content) {
  let result = content;
  for (const { from, to } of SLASH_REPLACEMENTS) {
    result = result.split(from).join(to);
  }
  for (const { from, to } of NAME_FIELD_REPLACEMENTS) {
    result = result.split(from).join(to);
  }
  for (const { from, to } of PATH_REPLACEMENTS_FROM_DIRS) {
    result = result.split(from).join(to);
  }
  // skillPath segments in lock file (without skills/ prefix variations)
  result = result.replace(/skills\/upkeep\/ask-hero\//g, "skills/upkeep/ph/");
  result = result.replace(/skills\/shaping\/grill-with-docs\//g, "skills/shaping/ph-grill-docs/");
  return result;
}

function renameDirectories() {
  for (const { from, to } of DIR_RENAMES) {
    const fromPath = join(ROOT, from);
    const toPath = join(ROOT, to);
    if (!existsSync(fromPath)) {
      if (existsSync(toPath)) continue;
      throw new Error(`Missing directory: ${from}`);
    }
    if (existsSync(toPath)) {
      throw new Error(`Target already exists: ${to}`);
    }
    renameSync(fromPath, toPath);
    console.log(`renamed ${from} → ${to}`);
  }
}

function patchFiles() {
  const dirs = [
    join(ROOT, "skills"),
    join(ROOT, "cli"),
    join(ROOT, "docs"),
    join(ROOT, "rules"),
    join(ROOT, "templates"),
    ROOT,
  ];
  /** @type {string[]} */
  const files = [];
  for (const dir of dirs) {
    files.push(...walkFiles(dir));
  }
  const lock = join(ROOT, "skills-lock.json");
  if (existsSync(lock)) files.push(lock);

  let changed = 0;
  for (const file of files) {
    if (file.endsWith("migrate-ph-prefix.js")) continue;
    const original = readFileSync(file, "utf8");
    const updated = applyReplacements(original);
    if (updated !== original) {
      writeFileSync(file, updated, "utf8");
      changed++;
    }
  }
  console.log(`patched ${changed} files`);
}

function patchSkillsLockKeys() {
  const lockPath = join(ROOT, "skills-lock.json");
  if (!existsSync(lockPath)) return;
  const lock = JSON.parse(readFileSync(lockPath, "utf8"));
  /** @type {Record<string, unknown>} */
  const newSkills = {};
  const keyMap = {
    "ask-hero": "ph",
    "grill-with-docs": "ph-grill-docs",
    bootstrap: "ph-bootstrap",
    "setup-product": "ph-setup-product",
    "setup-tracker": "ph-setup-tracker",
    "to-spec": "ph-to-spec",
    "to-tickets": "ph-to-tickets",
    handoff: "ph-handoff",
    triage: "ph-triage",
    "capture-feedback": "ph-capture-feedback",
    synthesis: "ph-synthesis",
    prioritize: "ph-prioritize",
    sync: "ph-sync",
    "backlog-health": "ph-backlog-health",
    "review-spec": "ph-review-spec",
    "ship-spec": "ph-ship-spec",
    "to-gtm": "ph-to-gtm",
    escalate: "ph-escalate",
    "domain-modeling": "ph-domain-modeling",
    "self-upgrade": "ph-self-upgrade",
    rollback: "ph-rollback",
    "grill-strategy": "ph-grill-strategy",
    "decision-map": "ph-decision-map",
    "prototype-flow": "ph-prototype-flow",
  };
  for (const [oldKey, entry] of Object.entries(lock.skills || {})) {
    const newKey = keyMap[oldKey] || oldKey;
    newSkills[newKey] = entry;
  }
  lock.skills = newSkills;
  writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n", "utf8");
  console.log("updated skills-lock.json keys");
}

renameDirectories();
patchFiles();
patchSkillsLockKeys();
console.log("Migration complete.");
