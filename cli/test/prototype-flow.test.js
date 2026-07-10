const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const {
  NEXT_SKILL_TO_SPEC,
  NEXT_SKILL_GRILL_WITH_DOCS,
  NEXT_SKILL_DECISION_MAP,
  CANVAS_FILE_EXTENSION,
  MIN_SCREENS_FOR_CANVAS,
  getPrototypeFlowVocabulary,
  buildPrototypeFlowBrief,
  parseFlowInput,
  buildFlowPrototypePlan,
  shouldPreferCanvasForFlow,
  buildCanvasVsChatGuidance,
  buildCanvasArtifactSpec,
  buildCanvasRenderHint,
  buildChatOnlyFlowOutline,
  formatPrototypeOutput,
  suggestNextSkill,
  runPrototypeFlow,
} = require("../lib/prototype-flow");

function saasConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

const SAMPLE_FLOW_INPUT = `Enterprise SSO onboarding for Acme admins

1. Admin lands on welcome screen and chooses IdP provider
2. Admin uploads SAML metadata or pastes SSO URL
3. Admin invites team members and reviews role defaults
4. Team member completes first login through IdP redirect

Open: Should self-serve teams keep email/password login?
Open: Is parent_unit always the customer account or the workspace?`;

describe("getPrototypeFlowVocabulary", () => {
  it("uses config interpolation instead of hardcoded PRD or Feature labels", () => {
    const vocabulary = getPrototypeFlowVocabulary(saasConfig());

    assert.equal(vocabulary.deliveryUnit, "feature");
    assert.equal(vocabulary.parentUnit, "initiative");
    assert.equal(vocabulary.userTarget, "customer");
    assert.equal(vocabulary.specDocumentName, "spec");
  });
});

describe("parseFlowInput and buildFlowPrototypePlan", () => {
  it("parses screen sequences and open questions from unstructured flow text", () => {
    const plan = buildFlowPrototypePlan(parseFlowInput(SAMPLE_FLOW_INPUT), {
      initiativeTitle: "Enterprise SSO onboarding",
    });

    assert.equal(plan.screens.length, 4);
    assert.equal(plan.screens[0].step, 1);
    assert.match(plan.screens[0].title, /welcome screen/i);
    assert.equal(plan.openQuestions.length, 2);
    assert.match(plan.openQuestions[0], /email\/password/i);
  });
});

describe("shouldPreferCanvasForFlow", () => {
  it("prefers Canvas for multi-screen wireframe exploration", () => {
    const plan = buildFlowPrototypePlan(parseFlowInput(SAMPLE_FLOW_INPUT), {
      initiativeTitle: "Enterprise SSO onboarding",
    });

    assert.equal(plan.screens.length >= MIN_SCREENS_FOR_CANVAS, true);
    assert.equal(shouldPreferCanvasForFlow(plan), true);
    assert.equal(shouldPreferCanvasForFlow(plan, { canvasAvailable: true }), true);
  });

  it("falls back to chat-only for a single-screen outline", () => {
    const plan = buildFlowPrototypePlan(
      parseFlowInput("- Landing page with pricing CTA only"),
      { initiativeTitle: "Pricing landing" }
    );

    assert.equal(plan.screens.length, 1);
    assert.equal(shouldPreferCanvasForFlow(plan), false);
  });
});

describe("buildCanvasVsChatGuidance", () => {
  it("documents when to use Canvas versus chat-only output", () => {
    const plan = buildFlowPrototypePlan(parseFlowInput(SAMPLE_FLOW_INPUT), {
      initiativeTitle: "Enterprise SSO onboarding",
    });
    const guidance = buildCanvasVsChatGuidance(plan);

    assert.match(guidance, /Canvas/i);
    assert.match(guidance, /chat-only/i);
    assert.match(guidance, /two or more screens/i);
    assert.match(guidance, /throwaway/i);
    assert.match(guidance, /\.canvas\.tsx/);
  });
});

describe("buildCanvasArtifactSpec", () => {
  it("describes a Cursor Canvas wireframe artifact with English labels", () => {
    const plan = buildFlowPrototypePlan(parseFlowInput(SAMPLE_FLOW_INPUT), {
      initiativeTitle: "Enterprise SSO onboarding",
    });
    const spec = buildCanvasArtifactSpec(plan, saasConfig());

    assert.match(spec.filename, /enterprise-sso-onboarding\.canvas\.tsx$/);
    assert.equal(spec.filename.endsWith(CANVAS_FILE_EXTENSION), true);
    assert.equal(spec.screenCount, 4);
    assert.equal(spec.englishLabels.length, 4);
    assert.match(spec.instructions, /English/i);
    assert.match(spec.instructions, /throwaway/i);
    assert.match(spec.instructions, /not production/i);
  });
});

describe("buildPrototypeFlowBrief", () => {
  it("frames the skill with config vocabulary and Canvas guidance", () => {
    const brief = buildPrototypeFlowBrief(saasConfig());

    assert.match(brief, /feature/);
    assert.match(brief, /initiative/);
    assert.match(brief, /Canvas/i);
    assert.match(brief, /English/i);
    assert.match(brief, /\/ph-to-spec/);
    assert.doesNotMatch(brief, /\bPRD\b/);
    assert.doesNotMatch(brief, /\bFeature\b/);
  });
});

describe("formatPrototypeOutput", () => {
  it("returns Canvas hints when multi-screen flows prefer visual exploration", () => {
    const plan = buildFlowPrototypePlan(parseFlowInput(SAMPLE_FLOW_INPUT), {
      initiativeTitle: "Enterprise SSO onboarding",
    });
    const output = formatPrototypeOutput({
      config: saasConfig(),
      plan,
      canvasAvailable: true,
    });

    assert.equal(output.format, "canvas");
    assert.ok(output.canvasSpec);
    assert.match(output.renderHint || "", /Canvas preferred/i);
    assert.match(output.content, /Enterprise SSO onboarding/);
  });

  it("returns chat-only markdown when Canvas is not appropriate", () => {
    const plan = buildFlowPrototypePlan(
      parseFlowInput("- Single welcome modal with CTA"),
      { initiativeTitle: "Welcome modal" }
    );
    const output = formatPrototypeOutput({
      config: saasConfig(),
      plan,
      canvasAvailable: true,
    });

    assert.equal(output.format, "markdown");
    assert.equal(output.canvasSpec, null);
    assert.match(output.content, /Welcome modal/);
  });
});

describe("suggestNextSkill", () => {
  it("routes to /ph-grill-docs when vocabulary gaps remain", () => {
    const plan = buildFlowPrototypePlan(parseFlowInput(SAMPLE_FLOW_INPUT), {
      initiativeTitle: "Enterprise SSO onboarding",
    });

    assert.equal(
      suggestNextSkill(plan, { vocabularyGaps: ["workspace vs account"] }),
      NEXT_SKILL_GRILL_WITH_DOCS
    );
  });

  it("routes to /ph-decision-map when multiple open strategic questions remain", () => {
    const plan = buildFlowPrototypePlan(parseFlowInput(SAMPLE_FLOW_INPUT), {
      initiativeTitle: "Enterprise SSO onboarding",
    });

    assert.equal(suggestNextSkill(plan), NEXT_SKILL_DECISION_MAP);
  });

  it("routes to /ph-to-spec when the flow is ready to shape", () => {
    const plan = buildFlowPrototypePlan(
      parseFlowInput(
        "1. Admin connects IdP\n2. Admin invites users\n3. User completes first SSO login"
      ),
      { initiativeTitle: "SSO onboarding" }
    );

    assert.equal(suggestNextSkill(plan), NEXT_SKILL_TO_SPEC);
  });
});

describe("runPrototypeFlow", () => {
  it("runs end-to-end from flow description to Canvas spec and next-skill routing", () => {
    const result = runPrototypeFlow({
      config: saasConfig(),
      input: SAMPLE_FLOW_INPUT,
      initiativeTitle: "Enterprise SSO onboarding",
      canvasAvailable: true,
    });

    assert.equal(result.plan.screens.length, 4);
    assert.equal(result.preferCanvas, true);
    assert.ok(result.canvasSpec);
    assert.match(result.guidance, /Canvas/i);
    assert.equal(result.nextSkill, NEXT_SKILL_DECISION_MAP);
    assert.match(result.output.content, /## Screens/);
  });
});

describe("buildChatOnlyFlowOutline", () => {
  it("builds an English markdown wireframe fallback without repo writes", () => {
    const plan = buildFlowPrototypePlan(parseFlowInput(SAMPLE_FLOW_INPUT), {
      initiativeTitle: "Enterprise SSO onboarding",
    });
    const outline = buildChatOnlyFlowOutline(plan, saasConfig());

    assert.match(outline, /# Flow prototype: Enterprise SSO onboarding/);
    assert.match(outline, /## Screens/);
    assert.match(outline, /## Open questions/);
    assert.doesNotMatch(outline, /TODO/);
  });
});

describe("buildCanvasRenderHint", () => {
  it("includes canvas file extension guidance for agents", () => {
    const plan = buildFlowPrototypePlan(parseFlowInput(SAMPLE_FLOW_INPUT), {
      initiativeTitle: "Enterprise SSO onboarding",
    });
    const hint = buildCanvasRenderHint({
      title: plan.initiativeTitle,
      plan,
    });

    assert.match(hint, /\.canvas\.tsx/);
    assert.match(hint, /canvases\//i);
  });
});
