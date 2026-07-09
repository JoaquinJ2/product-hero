#!/usr/bin/env node

const { readFileSync } = require("fs");
const { join } = require("path");
const { initLocal } = require("../lib/init");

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
  init    Initialize .product-hero/ project state (local mode, default)

Options:
  -h, --help       Show this help message
  -V, --version    Show version number`);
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

if (command === "init") {
  try {
    initLocal();
    process.exit(0);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

console.error(`Unknown argument: ${command}`);
console.error("Run product-hero --help for usage.");
process.exit(1);
