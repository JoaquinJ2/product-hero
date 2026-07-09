const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, mkdirSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const {
  CONTEXT_PILLARS,
  auditContextPillars,
  writeContextPillar,
} = require("../lib/setup-product");

describe("setup-product helpers", () => {
  it("lists five pillars matching context-map", () => {
    assert.equal(CONTEXT_PILLARS.length, 5);
    assert.deepEqual(
      CONTEXT_PILLARS.map((pillar) => pillar.file),
      [
        "business-model.md",
        "user-personas.md",
        "product-principles.md",
        "current-okrs.md",
        "product-stack.md",
      ]
    );
  });

  it("audits incomplete scaffold pillars", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "product-hero-setup-audit-"));
    mkdirSync(join(tempDir, "context"), { recursive: true });

    writeContextPillar({
      productHeroDir: tempDir,
      file: "business-model.md",
      content: "# Business Model\n\nSubscription revenue with annual contracts.\n",
    });

    const audit = auditContextPillars(tempDir);
    assert.equal(audit.find((item) => item.file === "business-model.md")?.complete, true);
    assert.equal(audit.filter((item) => !item.complete).length, 4);

    rmSync(tempDir, { recursive: true, force: true });
  });

  it("refuses to persist TODO placeholders", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "product-hero-setup-refuse-"));
    mkdirSync(join(tempDir, "context"), { recursive: true });

    assert.throws(
      () =>
        writeContextPillar({
          productHeroDir: tempDir,
          file: "current-okrs.md",
          content: "# OKRs\n\nTODO\n",
        }),
      /incomplete context/i
    );

    rmSync(tempDir, { recursive: true, force: true });
  });

  it("writes complete English prose to context file", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "product-hero-setup-write-"));
    mkdirSync(join(tempDir, "context"), { recursive: true });

    const content = `# Product Stack

Core web app, GitHub issues, and Cursor for agent workflows.
`;

    writeContextPillar({
      productHeroDir: tempDir,
      file: "product-stack.md",
      content,
    });

    assert.equal(
      readFileSync(join(tempDir, "context", "product-stack.md"), "utf8"),
      content.endsWith("\n") ? content : `${content}\n`
    );

    rmSync(tempDir, { recursive: true, force: true });
  });
});
