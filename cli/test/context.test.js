const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, writeFileSync, mkdirSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const {
  CONTEXT_FILES,
  isContextComplete,
  findIncompleteContextFiles,
  isProductMemoryComplete,
} = require("../lib/context");

describe("isContextComplete", () => {
  it("rejects empty content", () => {
    assert.equal(isContextComplete(""), false);
    assert.equal(isContextComplete("   \n"), false);
  });

  it("rejects content containing TODO", () => {
    assert.equal(isContextComplete("# Business Model\n\nTODO\n"), false);
    assert.equal(
      isContextComplete("<!-- TODO: fill this in -->\n\n## Revenue\n\nPaid plans."),
      false
    );
  });

  it("accepts concise English prose without placeholders", () => {
    const content = `# Business Model

## Revenue

Subscription tiers with annual contracts.

## Cost structure

Cloud hosting and support headcount.

## Key metrics

MRR, churn, and activation rate.
`;
    assert.equal(isContextComplete(content), true);
  });
});

describe("findIncompleteContextFiles", () => {
  /** @type {string} */
  let tempDir;

  it("lists all context files when scaffold is untouched", () => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-context-"));
    const contextDir = join(tempDir, "context");
    mkdirSync(contextDir, { recursive: true });

    for (const file of CONTEXT_FILES) {
      writeFileSync(join(contextDir, file), "# Section\n\nTODO\n");
    }

    const incomplete = findIncompleteContextFiles(tempDir);
    assert.deepEqual(incomplete, [...CONTEXT_FILES]);

    rmSync(tempDir, { recursive: true, force: true });
  });

  it("returns empty when all five pillars are complete", () => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-context-complete-"));
    const contextDir = join(tempDir, "context");
    mkdirSync(contextDir, { recursive: true });

    const complete = `# Pillar

Filled with non-empty English product memory.
`;

    for (const file of CONTEXT_FILES) {
      writeFileSync(join(contextDir, file), complete);
    }

    assert.deepEqual(findIncompleteContextFiles(tempDir), []);
    assert.equal(isProductMemoryComplete(tempDir), true);

    rmSync(tempDir, { recursive: true, force: true });
  });
});
