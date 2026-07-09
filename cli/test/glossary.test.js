const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  formatGlossaryTerm,
  upsertGlossaryTerm,
  hasGlossaryTerm,
  assertProductHeroWritePath,
  PRODUCT_HERO_GLOSSARY_PATH,
} = require("../lib/glossary");

const SAMPLE_CONTEXT = `# Product Glossary

Domain vocabulary for this project.

## Core entities

**Parent Unit**:
Groups related delivery units.
_Avoid_: Epic, Project

**Delivery Unit**:
Minimum unit through the full cycle.
_Avoid_: Feature, Ticket
`;

describe("formatGlossaryTerm", () => {
  it("formats a term with definition and avoid list", () => {
    const formatted = formatGlossaryTerm({
      name: "Workspace",
      definition: "A tenant-scoped environment for one customer organization.",
      avoid: ["Account", "Org"],
    });

    assert.match(formatted, /\*\*Workspace\*\*:/);
    assert.match(formatted, /tenant-scoped environment/);
    assert.match(formatted, /_Avoid_: Account, Org/);
  });

  it("omits avoid line when empty", () => {
    const formatted = formatGlossaryTerm({
      name: "Roadmap",
      definition: "Strategic ordered backlog view.",
      avoid: [],
    });

    assert.doesNotMatch(formatted, /_Avoid_:/);
  });
});

describe("hasGlossaryTerm", () => {
  it("detects existing glossary entries case-insensitively", () => {
    assert.equal(hasGlossaryTerm(SAMPLE_CONTEXT, "Parent Unit"), true);
    assert.equal(hasGlossaryTerm(SAMPLE_CONTEXT, "parent unit"), true);
    assert.equal(hasGlossaryTerm(SAMPLE_CONTEXT, "Workspace"), false);
  });
});

describe("upsertGlossaryTerm", () => {
  it("appends a new term when it does not exist", () => {
    const updated = upsertGlossaryTerm(SAMPLE_CONTEXT, {
      name: "Workspace",
      definition: "A tenant-scoped environment for one customer organization.",
      avoid: ["Account"],
    });

    assert.equal(hasGlossaryTerm(updated, "Workspace"), true);
    assert.match(updated, /tenant-scoped environment/);
    assert.equal(hasGlossaryTerm(updated, "Parent Unit"), true);
  });

  it("replaces an existing term in place", () => {
    const updated = upsertGlossaryTerm(SAMPLE_CONTEXT, {
      name: "Delivery Unit",
      definition: "Smallest shippable product increment for this repo.",
      avoid: ["Story"],
    });

    assert.match(updated, /Smallest shippable product increment/);
    assert.doesNotMatch(updated, /Minimum unit through the full cycle/);
    assert.match(updated, /_Avoid_: Story/);
  });

  it("maps non-English chat labels to canonical English term names", () => {
    const updated = upsertGlossaryTerm(SAMPLE_CONTEXT, {
      name: "Unidad de entrega",
      canonicalName: "Delivery Unit",
      definition: "Smallest shippable product increment for this repo.",
      avoid: ["Historia", "Ticket"],
    });

    assert.equal(hasGlossaryTerm(updated, "Delivery Unit"), true);
    assert.equal(hasGlossaryTerm(updated, "Unidad de entrega"), false);
    assert.doesNotMatch(updated, /Minimum unit through the full cycle/);
  });
});

describe("assertProductHeroWritePath", () => {
  it("allows writes under .product-hero/", () => {
    assert.doesNotThrow(() =>
      assertProductHeroWritePath(".product-hero/CONTEXT.md")
    );
    assert.doesNotThrow(() =>
      assertProductHeroWritePath(".product-hero/context/business-model.md")
    );
  });

  it("blocks Matt paths and repo-root glossary", () => {
    for (const path of [
      "CONTEXT.md",
      "docs/agents/issue-tracker.md",
      ".scratch/notes.md",
      "../CONTEXT.md",
    ]) {
      assert.throws(() => assertProductHeroWritePath(path), /Matt coexistence/i);
    }
  });

  it("exports the canonical glossary path", () => {
    assert.equal(PRODUCT_HERO_GLOSSARY_PATH, ".product-hero/CONTEXT.md");
  });
});
