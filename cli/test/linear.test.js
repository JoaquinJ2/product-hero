const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  mkdtempSync,
  rmSync,
  writeFileSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const {
  LINEAR_ENV_VARS,
  loadLinearEnv,
  getMissingLinearEnvVars,
  getLinearWorkspaceId,
  parseLinearTrackerRef,
  formatLinearTrackerRef,
  buildLinearReadIssueMcpCommand,
  buildLinearReadPlan,
  buildLinearReconciliationReadPlan,
  buildLinearIssueBody,
  resolveLinearTeamId,
  createLinearIssueRest,
  updateLinearIssueRest,
  transitionLinearIssueRest,
  buildLinearWriteHitlPlan,
  buildLinearMutationHitlPlan,
  normalizeLinearIssueForReconciliation,
  buildLinearMcpSetupGuide,
} = require("../lib/linear");

function linearConfig() {
  const config = buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
  config.issue_tracker = {
    provider: "linear",
    sync_mode: "hybrid",
    priority_authority: "md",
    status_authority: "tracker",
    workspace_id: "ENG",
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

describe("loadLinearEnv", () => {
  let productHeroDir;

  before(() => {
    productHeroDir = mkdtempSync(join(tmpdir(), "product-hero-linear-env-"));
    writeFileSync(
      join(productHeroDir, ".env"),
      `${LINEAR_ENV_VARS.API_KEY}=lin_api_secret\n`,
      "utf8"
    );
  });

  after(() => {
    rmSync(productHeroDir, { recursive: true, force: true });
  });

  it("loads Linear API key CLI-side only", () => {
    const env = loadLinearEnv(productHeroDir);
    assert.equal(env[LINEAR_ENV_VARS.API_KEY], "lin_api_secret");
    assert.deepEqual(getMissingLinearEnvVars({ LINEAR_API_KEY: "" }), [
      LINEAR_ENV_VARS.API_KEY,
    ]);
  });
});

describe("Linear tracker refs and workspace", () => {
  it("parses and formats linear:LIN-456 refs", () => {
    assert.deepEqual(parseLinearTrackerRef("linear:LIN-456"), {
      provider: "linear",
      identifier: "LIN-456",
      teamKey: "LIN",
      number: 456,
    });
    assert.equal(formatLinearTrackerRef("lin-456"), "linear:LIN-456");
  });

  it("requires workspace_id team key or UUID in config", () => {
    assert.equal(getLinearWorkspaceId(linearConfig()), "ENG");
    assert.throws(() => getLinearWorkspaceId({ issue_tracker: { workspace_id: "" } }), /workspace_id/i);
  });
});

describe("buildLinearReadPlan", () => {
  it("builds MCP read commands for specific refs", () => {
    const plan = buildLinearReadPlan(linearConfig(), {
      refs: ["linear:LIN-142"],
      purpose: "review-spec",
    });

    assert.equal(plan.provider, "linear");
    assert.equal(plan.workspaceId, "ENG");
    assert.match(plan.commands[0], /LIN-142/);
    assert.match(plan.commands[0], /read-only/i);
  });

  it("builds team search command when refs are omitted", () => {
    const plan = buildLinearReconciliationReadPlan(linearConfig());
    assert.match(plan.commands[0], /ENG/);
    assert.match(plan.commands[0], /read-only/i);
  });
});

describe("buildLinearIssueBody", () => {
  it("builds English markdown bodies for vertical slices", () => {
    const body = buildLinearIssueBody(SAMPLE_SLICE, {
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      trackerParent: "linear:LIN-100",
    });

    assert.match(body, /linear:LIN-100/);
    assert.match(body, /## Acceptance Criteria/);
  });
});

describe("resolveLinearTeamId", () => {
  it("returns UUID workspace ids directly", async () => {
    const teamId = "11111111-1111-4111-8111-111111111111";
    assert.equal(await resolveLinearTeamId("token", teamId), teamId);
  });

  it("resolves team keys via GraphQL", async () => {
    const originalFetch = global.fetch;
    global.fetch = async () => ({
      ok: true,
      async json() {
        return {
          data: {
            teams: {
              nodes: [
                { id: "team-uuid", key: "ENG" },
                { id: "other-uuid", key: "OPS" },
              ],
            },
          },
        };
      },
    });

    try {
      assert.equal(await resolveLinearTeamId("token", "ENG"), "team-uuid");
    } finally {
      global.fetch = originalFetch;
    }
  });
});

describe("Linear write HITL plans", () => {
  it("requires HITL before Linear writes", () => {
    const plan = buildLinearWriteHitlPlan(
      linearConfig(),
      [{ title: "Slice 1: SSO redirect" }],
      "Create vertical slices for login-sso"
    );

    assert.equal(plan.requiresHitl, true);
    assert.match(plan.consentTable, /Create Linear issue/);
    assert.match(plan.summary, /English/i);
  });

  it("requires HITL before updates and transitions", () => {
    const plan = buildLinearMutationHitlPlan(linearConfig(), [
      {
        action: "Update issue",
        ticketId: "LIN-142",
        proposedChange: "Revise English title",
        strategicReason: "Align with live spec.",
      },
    ]);

    assert.match(plan.consentTable, /Update issue/);
  });
});

describe("createLinearIssueRest and mutations", () => {
  it("creates, updates, and transitions issues via GraphQL", async () => {
    const originalFetch = global.fetch;
    /** @type {unknown[]} */
    const calls = [];

    global.fetch = async (_url, init) => {
      calls.push(JSON.parse(String(init.body)));
      const query = calls[calls.length - 1].query;
      if (query.includes("issueCreate")) {
        return {
          ok: true,
          async json() {
            return { data: { issueCreate: { success: true, issue: { identifier: "LIN-201" } } } };
          },
        };
      }
      return {
        ok: true,
        async json() {
          return { data: { issueUpdate: { success: true, issue: { identifier: "LIN-201" } } } };
        },
      };
    };

    try {
      const created = await createLinearIssueRest({
        apiKey: "token",
        teamId: "team-uuid",
        title: "Slice 1: SSO redirect",
        description: "Acceptance criteria",
      });
      assert.equal(created, "LIN-201");

      await updateLinearIssueRest({
        apiKey: "token",
        issueId: "issue-uuid",
        title: "Updated title",
      });

      await transitionLinearIssueRest({
        apiKey: "token",
        issueId: "issue-uuid",
        stateId: "done-state",
      });

      assert.equal(calls.length, 3);
    } finally {
      global.fetch = originalFetch;
    }
  });
});

describe("normalizeLinearIssueForReconciliation", () => {
  it("maps Linear payloads to tracker reconciliation refs", () => {
    const normalized = normalizeLinearIssueForReconciliation({
      identifier: "LIN-142",
      state: { name: "In Progress" },
      priorityLabel: "High",
    });

    assert.equal(normalized.ref, "linear:LIN-142");
    assert.equal(normalized.status, "In Progress");
    assert.equal(normalized.priority, "High");
  });
});

describe("buildLinearMcpSetupGuide", () => {
  it("documents env var names and MCP setup without secret values", () => {
    const guide = buildLinearMcpSetupGuide(linearConfig());

    assert.match(guide, /LINEAR_API_KEY/);
    assert.match(guide, /ENG/);
    assert.match(guide, /never read or write `.env`/i);
    assert.doesNotMatch(guide, /lin_api_secret/);
  });
});
