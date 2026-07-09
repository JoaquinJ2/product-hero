#!/usr/bin/env node

const { readFileSync } = require("fs");
const { join, resolve } = require("path");
const { initLocal, initExternal } = require("../lib/init");
const { trackProject } = require("../lib/track");
const { validateConfigFile } = require("../lib/validate-config");

const pkg = JSON.parse(
  readFileSync(join(__dirname, "../../package.json"), "utf8")
);

const args = process.argv.slice(2);

function printHelp() {
  console.log(`product-hero — AI Product Hero CLI

Install the skills package, then initialize project state in your repo:

  npx skills add JoaquinJ2/product-hero -y
  npx product-hero init

Usage:
  product-hero [command] [options]

Commands:
  init       Initialize .product-hero/ project state
  track      Make .product-hero/ committable (tracked storage mode)
  validate   Validate product-hero.config.json against the schema

Options:
  --external   Store project state outside the repo (init only)
  -h, --help   Show this help message
  -V, --version Show version number

Storage modes:
  local (default)   product-hero init
                    State in .product-hero/; excluded via .git/info/exclude

  tracked           product-hero track
                    State in .product-hero/; committable by the team
                    (.env and telemetry/ should stay in .gitignore)

  external          product-hero init --external
                    State in ~/.product-hero/workspaces/<hash>/
                    Symlink .product-hero in repo; excluded from git`);
}

function runValidate() {
  const pathArg = args[1];
  const configPath = resolve(pathArg || ".product-hero/product-hero.config.json");
  const result = validateConfigFile(configPath);

  if (!result.valid) {
    for (const error of result.errors) {
      console.error(error);
    }
    process.exit(1);
  }

  console.log("Config is valid.");
  process.exit(0);
}

if (args.includes("--version") || args.includes("-V")) {
  console.log(pkg.version);
  process.exit(0);
}

if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
  printHelp();
  process.exit(0);
}

const command = args[0];

try {
  if (command === "init") {
    if (args.includes("--external")) {
      initExternal();
    } else {
      initLocal();
    }
    process.exit(0);
  }

  if (command === "track") {
    trackProject();
    process.exit(0);
  }

  if (command === "validate") {
    runValidate();
  }
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}

console.error(`Unknown argument: ${command}`);
console.error("Run product-hero --help for usage.");
process.exit(1);
