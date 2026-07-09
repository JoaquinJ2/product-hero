const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const {
  ROUTE_SYNTHESIS,
  ROUTE_TRACKER_BUG,
  NEXT_SKILL_AFTER_CAPTURE,
  getCaptureFeedbackVocabulary,
  stripImplementationInternals,
  buildCaptureFeedbackBrief,
  classifyFeedbackRoute,
  buildFeedbackItemUserFacingBody,
  buildSynthesisInputNotes,
  buildTrackerBugHitlPlan,
  runCaptureFeedback,
  writeTrackerFeedbackBugs,
} = require("../lib/capture-feedback");

function saasConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

function githubConfig() {
  const config = saasConfig();
  config.issue_tracker = {
    provider: "github",
    sync_mode: "hybrid",
    priority_authority: "md",
    status_authority: "tracker",
    workspace_id: "acme/login-app",
  };
  return config;
}

function linearConfig() {
  const config = saasConfig();
  config.issue_tracker = {
    provider: "linear",
    sync_mode: "hybrid",
    priority_authority: "md",
    status_authority: "tracker",
    workspace_id: "ENG",
  };
  return config;
}

function jiraConfig() {
  const config = saasConfig();
  config.issue_tracker = {
    provider: "jira",
    sync_mode: "hybrid",
    priority_authority: "md",
    status_authority: "tracker",
    workspace_id: "ACME",
  };
  return config;
}

function mdOnlyConfig() {
  const config = saasConfig();
  config.issue_tracker = {
    provider: "none",
    sync_mode: "md-only",
    priority_authority: "md",
    status_authority: "md",
  };
  return config;
}

const SAMPLE_BUG = {
  title: "SSO redirect fails after idle timeout",
  whatHappened:
    "applyPatch() throws on line 42 in cli/lib/sync.js when the enterprise admin returns after lunch.",
  whatExpected: "The enterprise admin should land on the dashboard after IdP re-authentication.",
  stepsToReproduce: [
    "Sign in via IdP as an enterprise admin",
    "Leave the session idle past the timeout in src/auth/session.ts:88",
    "Return and complete IdP login",
  ],
  kind: "bug",
};

const SAMPLE_OPPORTUNITY = {
  title: "Bulk invite from CSV",
  whatHappened: "Enterprise admins paste emails one at a time during onboarding.",
  whatExpected: "Admins could upload a CSV to invite their whole team at once.",
  kind: "opportunity",
};

describe("getCaptureFeedbackVocabulary", () => {
  it("uses config interpolation for delivery unit and user target", () => {
    const vocabulary = getCaptureFeedbackVocabulary(saasConfig());

    assert.equal(vocabulary.deliveryUnit, "feature");
    assert.equal(vocabulary.parentUnit, "initiative");
    assert.equal(vocabulary.userTarget, "customer");
  });
});

describe("stripImplementationInternals", () => {
  it("removes file paths, line numbers, and function calls from user-facing text", () => {
    const sanitized = stripImplementationInternals(SAMPLE_BUG.whatHappened);

    assert.doesNotMatch(sanitized, /cli\/lib\/sync\.js/);
    assert.doesNotMatch(sanitized, /line 42/);
    assert.doesNotMatch(sanitized, /applyPatch\(\)/);
    assert.match(sanitized, /enterprise admin/i);
  });

  it("sanitizes reproduction steps without losing domain language", () => {
    const sanitized = SAMPLE_BUG.stepsToReproduce.map(stripImplementationInternals);

    assert.doesNotMatch(sanitized.join("\n"), /src\/auth\/session\.ts/);
    assert.match(sanitized[0], /enterprise admin/i);
    assert.match(sanitized[1], /idle/i);
  });
});

describe("classifyFeedbackRoute", () => {
  it("routes reproducible bugs to tracker when a tracker is connected", () => {
    assert.equal(classifyFeedbackRoute(SAMPLE_BUG, githubConfig()), ROUTE_TRACKER_BUG);
  });

  it("routes opportunities to synthesis input", () => {
    assert.equal(
      classifyFeedbackRoute(SAMPLE_OPPORTUNITY, saasConfig()),
      ROUTE_SYNTHESIS
    );
  });

  it("falls back to synthesis when tracker is md-only", () => {
    assert.equal(classifyFeedbackRoute(SAMPLE_BUG, mdOnlyConfig()), ROUTE_SYNTHESIS);
  });

  it("respects an explicit route override", () => {
    assert.equal(
      classifyFeedbackRoute(
        { ...SAMPLE_OPPORTUNITY, route: ROUTE_TRACKER_BUG },
        githubConfig()
      ),
      ROUTE_TRACKER_BUG
    );
  });
});

describe("buildFeedbackItemUserFacingBody", () => {
  it("builds durable bug text without implementation internals", () => {
    const body = buildFeedbackItemUserFacingBody(SAMPLE_BUG);

    assert.match(body, /## What happened/);
    assert.match(body, /## What I expected/);
    assert.match(body, /## Steps to reproduce/);
    assert.doesNotMatch(body, /cli\/lib\/sync\.js/);
    assert.doesNotMatch(body, /applyPatch\(\)/);
    assert.match(body, /enterprise admin/i);
  });
});

describe("buildSynthesisInputNotes", () => {
  it("outputs structured English notes for future /synthesis", () => {
    const notes = buildSynthesisInputNotes(saasConfig(), [SAMPLE_OPPORTUNITY], {
      capturedAt: "2026-07-09",
    });

    assert.match(notes, /# Feedback capture notes/);
    assert.match(notes, /future `\/synthesis`/);
    assert.match(notes, /Bulk invite from CSV/);
    assert.match(notes, /opportunity/i);
    assert.match(notes, /customer/);
    assert.match(notes, /2026-07-09/);
  });
});

describe("buildTrackerBugHitlPlan", () => {
  it("presents a HITL consent table before tracker issue creation", () => {
    const plan = buildTrackerBugHitlPlan(githubConfig(), [SAMPLE_BUG]);

    assert.equal(plan.requiresHitl, true);
    assert.match(plan.consentTable, /External action/);
    assert.match(plan.consentTable, /Awaiting explicit consent/);
    assert.match(plan.consentTable, /Create bug issue/);
    assert.match(plan.consentTable, /SSO redirect fails after idle timeout/);
    assert.doesNotMatch(plan.consentTable, /cli\/lib\/sync\.js/);
  });
});

describe("buildCaptureFeedbackBrief", () => {
  it("frames a conversational session without requiring a pre-existing spec", () => {
    const brief = buildCaptureFeedbackBrief(saasConfig());

    assert.match(brief, /conversational/i);
    assert.match(brief, /No pre-existing spec is required/i);
    assert.match(brief, /English/i);
    assert.match(brief, /feature/);
    assert.match(brief, /synthesis/i);
    assert.match(brief, /HITL/i);
  });
});

describe("runCaptureFeedback", () => {
  it("splits mixed feedback into synthesis notes and tracker HITL plans", () => {
    const result = runCaptureFeedback(githubConfig(), {
      items: [SAMPLE_BUG, SAMPLE_OPPORTUNITY],
      capturedAt: "2026-07-09",
    });

    assert.equal(result.items.length, 2);
    assert.equal(result.items[0].route, ROUTE_TRACKER_BUG);
    assert.equal(result.items[1].route, ROUTE_SYNTHESIS);
    assert.match(result.synthesisNotes, /Bulk invite from CSV/);
    assert.equal(result.trackerHitlPlan.requiresHitl, true);
    assert.equal(result.nextSkill, NEXT_SKILL_AFTER_CAPTURE);
    assert.equal(result.requiresHitl, true);
  });

  it("returns synthesis-only output in md-only mode", () => {
    const result = runCaptureFeedback(mdOnlyConfig(), {
      items: [SAMPLE_BUG, SAMPLE_OPPORTUNITY],
      capturedAt: "2026-07-09",
    });

    assert.equal(result.trackerHitlPlan, null);
    assert.equal(result.requiresHitl, false);
    assert.match(result.synthesisNotes, /SSO redirect fails/);
    assert.match(result.synthesisNotes, /Bulk invite from CSV/);
  });
});

describe("writeTrackerFeedbackBugs", () => {
  it("creates Jira bug issues after explicit HITL approval", async () => {
    const created = [];

    const result = await writeTrackerFeedbackBugs({
      productHeroDir: "/tmp/.product-hero",
      config: jiraConfig(),
      items: [SAMPLE_BUG],
      approved: true,
      createJiraIssue: async ({ title, body, issueType }) => {
        created.push({ title, body, issueType });
        return "ACME-501";
      },
    });

    assert.deepEqual(result.trackerRefs, ["jira:ACME-501"]);
    assert.equal(created[0].issueType, "Bug");
    assert.doesNotMatch(created[0].body, /cli\/lib\/sync\.js/);
    assert.equal(result.nextSkill, NEXT_SKILL_AFTER_CAPTURE);
  });

  it("requires explicit [Y] approval before creating Jira bugs", async () => {
    await assert.rejects(
      () =>
        writeTrackerFeedbackBugs({
          productHeroDir: "/tmp/.product-hero",
          config: jiraConfig(),
          items: [SAMPLE_BUG],
          approved: false,
          createJiraIssue: async () => "ACME-501",
        }),
      /explicit \[Y\] consent/i
    );
  });

  it("creates Linear bug issues after explicit HITL approval", async () => {
    const created = [];

    const result = await writeTrackerFeedbackBugs({
      productHeroDir: "/tmp/.product-hero",
      config: linearConfig(),
      items: [SAMPLE_BUG],
      approved: true,
      createLinearIssue: async ({ title, body }) => {
        created.push({ title, body });
        return "LIN-501";
      },
    });

    assert.deepEqual(result.trackerRefs, ["linear:LIN-501"]);
    assert.equal(result.provider, "linear");
    assert.doesNotMatch(created[0].body, /cli\/lib\/sync\.js/);
  });
});
