const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  mkdtempSync,
  rmSync,
  writeFileSync,
  mkdirSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const {
  JIRA_ENV_VARS,
  parseDotEnv,
  loadJiraEnv,
  getMissingJiraEnvVars,
  getJiraProjectKey,
  parseJiraTrackerRef,
  formatJiraTrackerRef,
  buildJiraReadIssueMcpCommand,
  buildJiraReadPlan,
  buildJiraReconciliationReadPlan,
  buildJiraIssueBody,
  plainTextToAdf,
  createJiraIssueRest,
  buildJiraWriteHitlPlan,
  buildJiraMutationHitlPlan,
  updateJiraIssueRest,
  transitionJiraIssueRest,
  normalizeJiraIssueForReconciliation,
  buildJiraMcpSetupGuide,
} = require("../lib/jira");

function jiraConfig() {
  const config = buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
  config.issue_tracker = {
    provider: "jira",
    sync_mode: "hybrid",
    priority_authority: "md",
    status_authority: "tracker",
    workspace_id: "ACME",
  };
  return config;
}

const SAMPLE_SLICE = {
  title: "Basic SSO redirect",
  scope: "End-to-end IdP redirect and session cookie.",
  blockedBy: null,
  acceptanceCriteria: [
    "Given an unauthenticated user, when they click Sign in with SSO, then they are redirected to the IdP.",
  ],
};

describe("parseDotEnv and loadJiraEnv", () => {
  let productHeroDir;

  before(() => {
    productHeroDir = mkdtempSync(join(tmpdir(), "product-hero-jira-env-"));
    writeFileSync(
      join(productHeroDir, ".env"),
      [
        `${JIRA_ENV_VARS.BASE_URL}=https://acme.atlassian.net`,
        `${JIRA_ENV_VARS.EMAIL}=pm@acme.com`,
        "# comment",
        `${JIRA_ENV_VARS.API_TOKEN}=secret-token`,
      ].join("\n"),
      "utf8"
    );
  });

  after(() => {
    rmSync(productHeroDir, { recursive: true, force: true });
  });

  it("parses dotenv lines and loads Jira credentials CLI-side only", () => {
    const parsed = parseDotEnv(
      `${JIRA_ENV_VARS.BASE_URL}=https://acme.atlassian.net\n# ignored\n${JIRA_ENV_VARS.EMAIL}=pm@acme.com`
    );
    assert.equal(parsed[JIRA_ENV_VARS.BASE_URL], "https://acme.atlassian.net");
    assert.equal(parsed[JIRA_ENV_VARS.EMAIL], "pm@acme.com");

    const env = loadJiraEnv(productHeroDir);
    assert.equal(env[JIRA_ENV_VARS.BASE_URL], "https://acme.atlassian.net");
    assert.equal(env[JIRA_ENV_VARS.EMAIL], "pm@acme.com");
    assert.equal(env[JIRA_ENV_VARS.API_TOKEN], "secret-token");
  });

  it("reports missing env vars without exposing values", () => {
    const missing = getMissingJiraEnvVars({
      JIRA_BASE_URL: "",
      JIRA_EMAIL: "pm@acme.com",
      JIRA_API_TOKEN: "token",
    });

    assert.deepEqual(missing, [JIRA_ENV_VARS.BASE_URL]);
  });
});

describe("Jira tracker refs", () => {
  it("parses and formats jira:ACME-142 refs", () => {
    assert.deepEqual(parseJiraTrackerRef("jira:ACME-142"), {
      provider: "jira",
      issueKey: "ACME-142",
    });
    assert.equal(formatJiraTrackerRef("acme-142"), "jira:ACME-142");
  });

  it("requires workspace_id project key in config", () => {
    const config = jiraConfig();
    assert.equal(getJiraProjectKey(config), "ACME");

    const broken = { issue_tracker: { provider: "jira", workspace_id: "" } };
    assert.throws(() => getJiraProjectKey(broken), /workspace_id/i);
  });
});

describe("buildJiraReadPlan", () => {
  it("builds MCP read commands for specific refs", () => {
    const plan = buildJiraReadPlan(jiraConfig(), {
      refs: ["jira:ACME-142", "jira:ACME-143"],
      purpose: "review-spec",
    });

    assert.equal(plan.provider, "jira");
    assert.equal(plan.readOnly, true);
    assert.equal(plan.projectKey, "ACME");
    assert.equal(plan.commands.length, 2);
    assert.match(plan.commands[0], /ACME-142/);
    assert.match(plan.commands[0], /read-only/i);
    assert.match(plan.commands[0], /acceptance criteria/i);
  });

  it("builds project search command when refs are omitted", () => {
    const plan = buildJiraReconciliationReadPlan(jiraConfig());

    assert.equal(plan.commands.length, 1);
    assert.match(plan.commands[0], /project = ACME/);
    assert.match(plan.commands[0], /read-only/i);
  });
});

describe("buildJiraIssueBody and plainTextToAdf", () => {
  it("builds English slice bodies without local ticket files", () => {
    const body = buildJiraIssueBody(SAMPLE_SLICE, {
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      trackerParent: "jira:ACME-100",
    });

    assert.match(body, /jira:ACME-100/);
    assert.match(body, /Acceptance Criteria/);
    assert.match(body, /Sign in with SSO/);
  });

  it("converts plain text to Atlassian document format", () => {
    const adf = plainTextToAdf("Line one\n\nLine two");
    assert.equal(adf.type, "doc");
    assert.equal(adf.content.length, 2);
  });
});

describe("buildJiraWriteHitlPlan", () => {
  it("requires HITL before Jira writes", () => {
    const plan = buildJiraWriteHitlPlan(
      jiraConfig(),
      [{ title: "Slice 1: SSO redirect" }],
      "Create vertical slices for login-sso"
    );

    assert.equal(plan.requiresHitl, true);
    assert.match(plan.consentTable, /Create Jira issue/);
    assert.match(plan.consentTable, /Awaiting explicit consent/);
    assert.match(plan.summary, /English/i);
  });
});

describe("normalizeJiraIssueForReconciliation", () => {
  it("maps Jira payloads to tracker reconciliation refs", () => {
    const normalized = normalizeJiraIssueForReconciliation({
      key: "ACME-142",
      fields: {
        status: { name: "In Progress" },
        priority: { name: "High" },
      },
    });

    assert.equal(normalized.ref, "jira:ACME-142");
    assert.equal(normalized.status, "In Progress");
    assert.equal(normalized.priority, "High");
  });
});

describe("createJiraIssueRest", () => {
  it("creates issues via REST and returns the issue key", async () => {
    const originalFetch = global.fetch;
    /** @type {unknown[]} */
    const calls = [];

    global.fetch = async (url, init) => {
      calls.push({ url, init });
      return {
        ok: true,
        async json() {
          return { key: "ACME-201" };
        },
      };
    };

    try {
      const key = await createJiraIssueRest({
        baseUrl: "https://acme.atlassian.net",
        email: "pm@acme.com",
        apiToken: "token",
        projectKey: "ACME",
        summary: "Slice 1: Basic SSO redirect",
        description: "Acceptance criteria here",
        parentKey: "ACME-100",
      });

      assert.equal(key, "ACME-201");
      assert.equal(calls.length, 1);
      assert.match(String(calls[0].url), /\/rest\/api\/3\/issue$/);

      const payload = JSON.parse(String(calls[0].init.body));
      assert.equal(payload.fields.project.key, "ACME");
      assert.equal(payload.fields.parent.key, "ACME-100");
    } finally {
      global.fetch = originalFetch;
    }
  });
});

describe("buildJiraMutationHitlPlan", () => {
  it("requires HITL before Jira updates and transitions", () => {
    const plan = buildJiraMutationHitlPlan(jiraConfig(), [
      {
        action: "Update issue",
        ticketId: "ACME-142",
        proposedChange: "Set summary to revised English title",
        strategicReason: "Align tracker with live spec wording.",
      },
      {
        action: "Transition issue",
        ticketId: "ACME-142",
        proposedChange: "Move to Done",
        strategicReason: "Ship loop completed after /review-spec pass.",
      },
    ]);

    assert.equal(plan.requiresHitl, true);
    assert.match(plan.consentTable, /Update issue/);
    assert.match(plan.consentTable, /Transition issue/);
  });
});

describe("updateJiraIssueRest and transitionJiraIssueRest", () => {
  it("updates and transitions issues via REST", async () => {
    const originalFetch = global.fetch;
    /** @type {unknown[]} */
    const calls = [];

    global.fetch = async (url, init) => {
      calls.push({ url, init });
      return { ok: true, async json() { return {}; } };
    };

    try {
      await updateJiraIssueRest({
        baseUrl: "https://acme.atlassian.net",
        email: "pm@acme.com",
        apiToken: "token",
        issueKey: "ACME-142",
        fields: { summary: "Revised title" },
      });

      await transitionJiraIssueRest({
        baseUrl: "https://acme.atlassian.net",
        email: "pm@acme.com",
        apiToken: "token",
        issueKey: "ACME-142",
        transitionId: "31",
      });

      assert.equal(calls.length, 2);
      assert.match(String(calls[0].url), /\/issue\/ACME-142$/);
      assert.match(String(calls[1].url), /\/transitions$/);
    } finally {
      global.fetch = originalFetch;
    }
  });
});

describe("buildJiraMcpSetupGuide", () => {
  it("documents env var names and MCP setup without secret values", () => {
    const guide = buildJiraMcpSetupGuide(jiraConfig());

    assert.match(guide, /JIRA_BASE_URL/);
    assert.match(guide, /JIRA_EMAIL/);
    assert.match(guide, /JIRA_API_TOKEN/);
    assert.match(guide, /ACME/);
    assert.match(guide, /never read or write `.env`/i);
    assert.doesNotMatch(guide, /secret-token/);
  });
});
