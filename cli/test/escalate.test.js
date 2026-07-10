const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  writeFileSync,
  mkdtempSync,
  rmSync,
  mkdirSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const {
  loadSlackEnv,
  getMissingSlackEnvVars,
  buildSlackReadPlan,
  buildSlackPostMcpCommand,
} = require("../lib/slack");
const {
  ESCALATION_URGENCY,
  CANVAS_MIN_ITEMS_FOR_ESCALATE,
  getEscalateVocabulary,
  getTier1VipAccounts,
  loadEscalationContext,
  extractChurnKeywords,
  extractProductStackKeywords,
  normalizeSlackMessages,
  scoreEscalationSignal,
  buildEscalationClassificationRows,
  buildEscalationSummaryMarkdown,
  buildEscalateBrief,
  buildSlackEscalationReadPlan,
  buildEscalationHitlPlan,
  recordEscalationMutations,
  resolveEscalationFollowUpSkill,
  runEscalate,
} = require("../lib/escalate");

function slackConfig() {
  const config = buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
  config.issue_tracker = {
    provider: "github",
    sync_mode: "hybrid",
    priority_authority: "md",
    status_authority: "tracker",
    workspace_id: "acme/login-app",
  };
  config.client_tiers = {
    tier_1_vip: ["Acme Corp", "Globex"],
    alert_threshold_mrr: 50000,
  };
  config.slack_monitoring = {
    enabled: true,
    support_channels: ["#vip-support", "#customer-success"],
    alert_channel: "#product-alerts",
  };
  return config;
}

const SAMPLE_SLACK_MESSAGES = [
  {
    ts: "1719900000.000100",
    channel: "C001",
    channel_name: "#vip-support",
    text: "Acme Corp is furious — SSO keeps failing and they are evaluating competitors before renewal.",
    user: "U001",
    username: "acme-admin",
    permalink: "https://slack.example.com/archives/C001/p1719900000000100",
  },
  {
    ts: "1719890000.000200",
    channel: "C002",
    channel_name: "#customer-success",
    text: "Need a clearer billing export sample before we can help the team reproduce.",
    user: "U002",
    username: "cs-lead",
    permalink: "https://slack.example.com/archives/C002/p1719890000000200",
  },
  {
    ts: "1719880000.000300",
    channel: "C001",
    channel_name: "#vip-support",
    text: "Globex asked whether our Salesforce integration supports custom objects.",
    user: "U003",
    username: "globex-pm",
    permalink: "https://slack.example.com/archives/C001/p1719880000000300",
  },
];

function sampleProductHeroDir(root) {
  const productHeroDir = join(root, ".product-hero");
  mkdirSync(join(productHeroDir, "context"), { recursive: true });

  writeFileSync(
    join(productHeroDir, "context", "user-personas.md"),
    "# User Personas\n\n## Primary persona\n\nEnterprise admin at strategic VIP accounts.\n"
  );

  writeFileSync(
    join(productHeroDir, "context", "business-model.md"),
    "# Business model\n\nVIP enterprise accounts drive renewal revenue. Churn risk spikes when SSO or billing breaks.\n"
  );

  writeFileSync(
    join(productHeroDir, "context", "product-stack.md"),
    "# Product stack\n\n## Integrations\n\n- Salesforce CRM sync\n- SSO via SAML\n"
  );

  writeFileSync(
    join(productHeroDir, ".env"),
    "SLACK_BOT_TOKEN=xoxb-test-token\nSLACK_TEAM_ID=T123\n"
  );

  return productHeroDir;
}

describe("slack env helpers", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-slack-env-"));
    sampleProductHeroDir(tempDir);
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("loads Slack credentials without exposing values in plans", () => {
    const env = loadSlackEnv(join(tempDir, ".product-hero"));

    assert.equal(env.SLACK_BOT_TOKEN, "xoxb-test-token");
    assert.equal(getMissingSlackEnvVars(env).length, 0);
  });

  it("builds MCP read plans for configured support channels", () => {
    const plan = buildSlackReadPlan(slackConfig(), { purpose: "VIP churn monitoring" });

    assert.equal(plan.provider, "slack");
    assert.equal(plan.readOnly, true);
    assert.equal(plan.commands.length, 2);
    assert.match(plan.commands[0], /#vip-support/i);
    assert.match(plan.commands[0], /MCP/i);
    assert.doesNotMatch(plan.summary, /xoxb-/);
  });

  it("builds MCP post commands for alert channel messages", () => {
    const command = buildSlackPostMcpCommand("#product-alerts", "VIP churn risk detected for Acme Corp.");

    assert.match(command, /#product-alerts/);
    assert.match(command, /HITL/i);
    assert.match(command, /VIP churn risk/);
  });
});

describe("getEscalateVocabulary and VIP accounts", () => {
  it("uses config interpolation instead of hardcoded labels", () => {
    const vocabulary = getEscalateVocabulary(slackConfig());

    assert.equal(vocabulary.deliveryUnit, "feature");
    assert.equal(vocabulary.userTarget, "customer");
  });

  it("reads tier-1 VIP accounts from client_tiers with vip_context fallback", () => {
    const fromClientTiers = getTier1VipAccounts(slackConfig());
    assert.deepEqual(fromClientTiers, ["Acme Corp", "Globex"]);

    const legacyConfig = slackConfig();
    delete legacyConfig.client_tiers;
    legacyConfig.vip_context = { tier_1_vip: ["Legacy VIP"] };

    assert.deepEqual(getTier1VipAccounts(legacyConfig), ["Legacy VIP"]);
  });
});

describe("loadEscalationContext and keyword extraction", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-escalate-context-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("loads personas, business model, and product stack for scoring", () => {
    const productHeroDir = sampleProductHeroDir(tempDir);
    const context = loadEscalationContext(productHeroDir, slackConfig());

    assert.match(context.personasContent || "", /Enterprise admin/i);
    assert.match(context.businessModelContent || "", /Churn risk/i);
    assert.match(context.productStackContent || "", /Salesforce/i);
    assert.deepEqual(context.vipAccounts, ["Acme Corp", "Globex"]);
    assert.ok(context.churnKeywords.includes("churn"));
    assert.ok(context.productStackKeywords.includes("salesforce"));
  });

  it("extracts churn and product-stack keywords from context files", () => {
    const churn = extractChurnKeywords("renewal at risk and churn spikes", null);
    const stack = extractProductStackKeywords(null, "Salesforce CRM and SAML SSO");

    assert.ok(churn.includes("churn"));
    assert.ok(churn.includes("renewal"));
    assert.ok(stack.includes("salesforce"));
    assert.ok(stack.includes("saml"));
  });
});

describe("normalizeSlackMessages and scoring", () => {
  it("normalizes MCP Slack payloads", () => {
    const messages = normalizeSlackMessages(SAMPLE_SLACK_MESSAGES);

    assert.equal(messages.length, 3);
    assert.equal(messages[0].channelName, "#vip-support");
    assert.match(messages[0].permalink, /slack\.example\.com/);
  });

  it("scores VIP churn signals with urgency levels", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "product-hero-escalate-score-"));
    try {
      const productHeroDir = sampleProductHeroDir(tempDir);
      const context = loadEscalationContext(productHeroDir, slackConfig());
      const messages = normalizeSlackMessages(SAMPLE_SLACK_MESSAGES);

      const acmeScore = scoreEscalationSignal(messages[0], context);
      const billingScore = scoreEscalationSignal(messages[1], context);
      const globexScore = scoreEscalationSignal(messages[2], context);

      assert.equal(acmeScore.vipElevated, true);
      assert.ok(acmeScore.churnSignals.length > 0);
      assert.ok(acmeScore.urgencyScore >= 60);
      assert.equal(acmeScore.urgencyLevel, ESCALATION_URGENCY.high);

      assert.equal(billingScore.vipElevated, false);
      assert.ok(billingScore.urgencyScore < acmeScore.urgencyScore);

      assert.equal(globexScore.vipElevated, true);
      assert.ok(globexScore.productStackSignals.includes("salesforce"));
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("strips implementation internals from escalation excerpts", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "product-hero-escalate-strip-"));
    try {
      const productHeroDir = sampleProductHeroDir(tempDir);
      const context = loadEscalationContext(productHeroDir, slackConfig());
      const messages = normalizeSlackMessages([
        {
          ...SAMPLE_SLACK_MESSAGES[0],
          text: "Acme Corp reports failure in src/auth/login.ts line 42 during SSO.",
        },
      ]);
      const rows = buildEscalationClassificationRows(messages, context);

      assert.doesNotMatch(rows[0].excerpt, /login\.ts/);
      assert.doesNotMatch(rows[0].excerpt, /line 42/i);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

describe("buildEscalationClassificationRows", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-escalate-rows-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("builds classification rows for escalation summary output", () => {
    const productHeroDir = sampleProductHeroDir(tempDir);
    const context = loadEscalationContext(productHeroDir, slackConfig());
    const rows = buildEscalationClassificationRows(
      normalizeSlackMessages(SAMPLE_SLACK_MESSAGES),
      context
    );

    assert.equal(rows.length, 3);
    assert.equal(rows.filter((row) => row.vipElevated).length, 2);
    assert.match(buildEscalationSummaryMarkdown(rows), /VIP churn escalation summary/i);
  });
});

describe("formatEscalateOutput", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-escalate-format-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("prefers Canvas when multiple signals are classified", () => {
    const productHeroDir = sampleProductHeroDir(tempDir);
    const result = runEscalate({
      repoRoot: tempDir,
      productHeroDir,
      config: slackConfig(),
      messages: SAMPLE_SLACK_MESSAGES,
      canvasAvailable: true,
    });

    assert.equal(result.output.format, "canvas-hint");
    assert.ok(result.rows.length >= CANVAS_MIN_ITEMS_FOR_ESCALATE);
  });

  it("falls back to markdown for a single signal", () => {
    const productHeroDir = sampleProductHeroDir(tempDir);
    const result = runEscalate({
      repoRoot: tempDir,
      productHeroDir,
      config: slackConfig(),
      messages: [SAMPLE_SLACK_MESSAGES[0]],
      canvasAvailable: true,
    });

    assert.equal(result.output.format, "markdown");
    assert.match(result.summary, /VIP churn escalation summary/i);
  });
});

describe("buildEscalationHitlPlan", () => {
  it("builds HITL consent rows for Slack posts and tracker items", () => {
    const plan = buildEscalationHitlPlan(slackConfig(), {
      alertChannel: "#product-alerts",
      slackPosts: [
        {
          channel: "#product-alerts",
          message:
            "VIP churn risk: Acme Corp evaluating competitors before renewal (SSO failures).",
          signalId: "1719900000.000100",
        },
      ],
      trackerIssues: [
        {
          title: "VIP churn risk — Acme Corp SSO failures",
          body: "Escalation from #vip-support. Customer evaluating competitors before renewal.",
          labels: ["needs-triage"],
          signalId: "1719900000.000100",
        },
      ],
    });

    assert.equal(plan.requiresHitl, true);
    assert.match(plan.consentTable, /Awaiting explicit consent/i);
    assert.match(plan.consentTable, /#product-alerts/);
    assert.match(plan.consentTable, /Acme Corp/i);
    assert.ok(plan.commands.length >= 2);
    assert.match(plan.commands[0], /Slack/i);
    assert.match(plan.commands[1], /gh issue create/);
  });
});

describe("recordEscalationMutations", () => {
  it("records approved mutations without applying them automatically", () => {
    const recorded = recordEscalationMutations({
      config: slackConfig(),
      approved: true,
      plan: buildEscalationHitlPlan(slackConfig(), {
        alertChannel: "#product-alerts",
        slackPosts: [
          {
            channel: "#product-alerts",
            message: "VIP churn risk detected.",
            signalId: "1719900000.000100",
          },
        ],
        trackerIssues: [],
      }),
    });

    assert.equal(recorded.approved, true);
    assert.ok(recorded.commands.length >= 1);
  });

  it("rejects mutations without explicit HITL approval", () => {
    assert.throws(
      () =>
        recordEscalationMutations({
          config: slackConfig(),
          approved: false,
          plan: buildEscalationHitlPlan(slackConfig(), {
            alertChannel: "#product-alerts",
            slackPosts: [],
            trackerIssues: [],
          }),
        }),
      /Explicit \[Y\] consent required/
    );
  });
});

describe("resolveEscalationFollowUpSkill", () => {
  it("recommends /ph-triage for high-urgency VIP churn with a connected tracker", () => {
    const rows = [
      {
        urgencyLevel: ESCALATION_URGENCY.high,
        vipElevated: true,
      },
    ];

    assert.equal(resolveEscalationFollowUpSkill(rows, slackConfig()), "/ph-triage");
  });

  it("recommends /ph-handoff when no high-urgency tracker follow-up is needed", () => {
    const rows = [
      {
        urgencyLevel: ESCALATION_URGENCY.low,
        vipElevated: false,
      },
    ];

    assert.equal(resolveEscalationFollowUpSkill(rows, slackConfig()), "/ph-handoff");
  });
});

describe("buildEscalateBrief", () => {
  it("frames escalation with config vocabulary and HITL boundary", () => {
    const brief = buildEscalateBrief(slackConfig());

    assert.match(brief, /VIP churn/i);
    assert.match(brief, /business-model/i);
    assert.match(brief, /product-stack/i);
    assert.match(brief, /HITL/i);
    assert.match(brief, /feature/i);
  });
});

describe("buildSlackEscalationReadPlan", () => {
  /** @type {string} */
  let repoRoot;

  before(() => {
    repoRoot = mkdtempSync(join(tmpdir(), "product-hero-escalate-read-"));
    mkdirSync(join(repoRoot, "docs", "agents"), { recursive: true });
    writeFileSync(
      join(repoRoot, "docs", "agents", "slack-mcp.md"),
      "# Slack MCP\n"
    );
  });

  after(() => {
    rmSync(repoRoot, { recursive: true, force: true });
  });

  it("builds Slack MCP read commands for support channels", () => {
    const plan = buildSlackEscalationReadPlan(repoRoot, slackConfig());

    assert.equal(plan.provider, "slack");
    assert.equal(plan.readOnly, true);
    assert.match(plan.commands[0], /#vip-support/i);
    assert.match(plan.docPath, /slack-mcp\.md/);
  });
});

describe("runEscalate", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-escalate-run-"));
    mkdirSync(join(tempDir, "docs", "agents"), { recursive: true });
    writeFileSync(join(tempDir, "docs", "agents", "slack-mcp.md"), "# Slack MCP\n");
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("runs end-to-end Slack signal classification with follow-up routing", () => {
    const productHeroDir = sampleProductHeroDir(tempDir);
    const result = runEscalate({
      repoRoot: tempDir,
      productHeroDir,
      config: slackConfig(),
      messages: SAMPLE_SLACK_MESSAGES,
      canvasAvailable: false,
    });

    assert.equal(result.readPlan.provider, "slack");
    assert.ok(result.highUrgencyCount >= 1);
    assert.equal(result.nextSkill, "/ph-triage");
    assert.ok(result.summary.length > 0);
  });
});
