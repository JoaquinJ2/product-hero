const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { interpolate } = require("../lib/interpolate");

const CONFIG = {
  vocabulary: {
    spec_document_name: "deliverable spec",
    user_target: "client",
  },
  core_entities: {
    delivery_unit: "page",
    parent_unit: "client",
    strategic_decision: "delivery decision record",
  },
};

describe("interpolate", () => {
  it("replaces vocabulary and core_entities placeholders", () => {
    const template =
      "Write a {{vocabulary.spec_document_name}} for each {{core_entities.delivery_unit}} under {{core_entities.parent_unit}}.";
    assert.equal(
      interpolate(template, CONFIG),
      "Write a deliverable spec for each page under client."
    );
  });

  it("leaves unknown placeholders unchanged", () => {
    const template = "Unknown {{missing.key}} stays.";
    assert.equal(interpolate(template, CONFIG), template);
  });

  it("does not hardcode PRD or Feature", () => {
    const template = "{{vocabulary.spec_document_name}} / {{core_entities.delivery_unit}}";
    const result = interpolate(template, CONFIG);
    assert.doesNotMatch(result, /\bPRD\b/);
    assert.doesNotMatch(result, /\bFeature\b/);
  });
});
