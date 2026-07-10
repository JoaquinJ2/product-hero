const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  mkdirSync,
  readdirSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const { buildSpecDocument, writeDraftSpec } = require("../lib/to-spec");
const {
  NEXT_SKILL_SUGGESTION,
  VERTICAL_SLICES_MARKER,
  isMdOnlyMode,
  isTrackerConnected,
  formatTrackerRef,
  buildGitHubIssueBody,
  buildTrackerIssueBody,
  buildHitlConsentTable,
  parseEmbeddedVerticalSlices,
  removeVerticalSlicesSection,
  updateSpecTrackerFrontmatter,
  prepareTrackerVerticalSlices,
  applyTrackerRefsToSpec,
  writeTrackerVerticalSlices,
  buildVerticalSlicesSection,
  embedVerticalSlicesInSpec,
  findDraftSpec,
  requireDraftSpec,
  writeEmbeddedVerticalSlices,
  buildTicketPublishGate,
  buildDevReadyTicketBody,
  specHasUncheckedOpenQuestions,
  evaluateSpecPublishReadiness,
} = require("../lib/to-tickets");

function sampleConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

const SAMPLE_SLICES = [
  {
    title: "Basic SSO redirect",
    scope:
      "End-to-end: login button → IdP redirect → session cookie → protected route access.",
    blockedBy: null,
    acceptanceCriteria: [
      "Given an unauthenticated user, when they click Sign in with SSO, then they are redirected to the IdP.",
      "Given a successful IdP callback, when the user lands on /dashboard, then they see their profile name.",
    ],
  },
  {
    title: "Logout and session expiry",
    scope:
      "End-to-end: logout action → session cleared → protected routes redirect to login.",
    blockedBy: "Slice 1",
    acceptanceCriteria: [
      "Given a signed-in user, when they click Log out, then the session cookie is cleared and /dashboard redirects to login.",
    ],
  },
];

function seedDraftSpec(repo) {
  const productHeroDir = join(repo, ".product-hero");
  mkdirSync(productHeroDir, { recursive: true });

  const config = sampleConfig();
  writeDraftSpec({
    productHeroDir,
    config,
    deliveryUnit: "login-sso",
    parentUnit: "acme-corp",
    title: "Login SSO",
    problemStatement: "Users need SSO.",
    promoteRoadmap: false,
  });

  return { productHeroDir, config };
}

describe("isMdOnlyMode", () => {
  it("returns true when issue_tracker.provider is none", () => {
    assert.equal(isMdOnlyMode(sampleConfig()), true);
  });

  it("returns false when a tracker provider is configured", () => {
    const config = sampleConfig();
    config.issue_tracker.provider = "github";
    assert.equal(isMdOnlyMode(config), false);
  });
});

describe("buildVerticalSlicesSection", () => {
  it("writes English slice titles, scope, and acceptance criteria", () => {
    const section = buildVerticalSlicesSection(SAMPLE_SLICES);

    assert.match(section, /^## Vertical Slices/);
    assert.ok(section.includes(VERTICAL_SLICES_MARKER));
    assert.match(section, /### Slice 1: Basic SSO redirect/);
    assert.match(section, /End-to-end: login button/);
    assert.match(section, /\*\*Blocked by:\*\* None/);
    assert.match(section, /### Slice 2: Logout and session expiry/);
    assert.match(section, /\*\*Blocked by:\*\* Slice 1/);
    assert.match(section, /- \[ \] Given an unauthenticated user/);
  });
});

describe("embedVerticalSlicesInSpec", () => {
  it("inserts vertical slices before Out of Scope", () => {
    const config = sampleConfig();
    const spec = buildSpecDocument({
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Login SSO",
    });
    const section = buildVerticalSlicesSection(SAMPLE_SLICES);
    const updated = embedVerticalSlicesInSpec(spec, section);

    const slicesIndex = updated.indexOf("## Vertical Slices");
    const outOfScopeIndex = updated.indexOf("## Out of Scope");
    assert.ok(slicesIndex > -1);
    assert.ok(outOfScopeIndex > slicesIndex);
    assert.match(updated, /## Acceptance Criteria[\s\S]*## Vertical Slices/);
  });

  it("replaces an existing vertical slices section on re-run", () => {
    const config = sampleConfig();
    const spec = buildSpecDocument({
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Login SSO",
    });
    const first = embedVerticalSlicesInSpec(
      spec,
      buildVerticalSlicesSection([SAMPLE_SLICES[0]])
    );
    const second = embedVerticalSlicesInSpec(
      first,
      buildVerticalSlicesSection(SAMPLE_SLICES)
    );

    assert.equal((second.match(/## Vertical Slices/g) || []).length, 1);
    assert.match(second, /### Slice 2: Logout and session expiry/);
  });
});

describe("findDraftSpec and requireDraftSpec", () => {
  it("locates a draft spec by delivery unit slug", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-find-"));
    const { productHeroDir, config } = seedDraftSpec(repo);

    const found = findDraftSpec(productHeroDir, config, "login-sso");
    assert.ok(found);
    assert.match(found.relativePath, /login-sso\.md$/);

    rmSync(repo, { recursive: true, force: true });
  });

  it("requireDraftSpec throws when no draft exists", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-missing-"));
    const productHeroDir = join(repo, ".product-hero");
    mkdirSync(join(productHeroDir, "specs", "draft"), { recursive: true });

    assert.throws(
      () => requireDraftSpec(productHeroDir, sampleConfig(), "missing-unit"),
      /no draft spec found/i
    );

    rmSync(repo, { recursive: true, force: true });
  });
});

describe("writeEmbeddedVerticalSlices", () => {
  it("writes ## Vertical Slices inside the draft spec in md-only mode", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-write-"));
    const { productHeroDir, config } = seedDraftSpec(repo);

    const result = writeEmbeddedVerticalSlices({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      slices: SAMPLE_SLICES,
    });

    assert.equal(result.mode, "md-only");
    assert.equal(result.sliceCount, 2);
    assert.equal(result.nextSkill, NEXT_SKILL_SUGGESTION);

    const draft = readFileSync(
      join(productHeroDir, result.draftRelativePath),
      "utf8"
    );
    assert.match(draft, /## Vertical Slices/);
    assert.match(draft, /### Slice 1: Basic SSO redirect/);
    assert.match(draft, /End-to-end: login button/);
    assert.match(draft, /updated: \d{4}-\d{2}-\d{2}/);

    rmSync(repo, { recursive: true, force: true });
  });

  it("does not create separate local ticket files", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-no-tickets-"));
    const { productHeroDir, config } = seedDraftSpec(repo);

    writeEmbeddedVerticalSlices({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      slices: SAMPLE_SLICES,
    });

    const draftRoot = join(productHeroDir, "specs", "draft");
    const markdownFiles = readdirSync(
      join(draftRoot, "acme-corp"),
      { withFileTypes: false }
    ).filter((name) => name.endsWith(".md"));

    assert.deepEqual(markdownFiles, ["login-sso.md"]);

    rmSync(repo, { recursive: true, force: true });
  });

  it("rejects tracker-connected configs", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-tracker-"));
    const { productHeroDir, config } = seedDraftSpec(repo);
    config.issue_tracker.provider = "github";

    assert.throws(
      () =>
        writeEmbeddedVerticalSlices({
          productHeroDir,
          config,
          deliveryUnit: "login-sso",
          slices: SAMPLE_SLICES,
        }),
      /md-only mode/i
    );

    rmSync(repo, { recursive: true, force: true });
  });

  it("requires an existing draft spec", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-precond-"));
    const productHeroDir = join(repo, ".product-hero");
    mkdirSync(join(productHeroDir, "specs", "draft"), { recursive: true });

    assert.throws(
      () =>
        writeEmbeddedVerticalSlices({
          productHeroDir,
          config: sampleConfig(),
          deliveryUnit: "login-sso",
          slices: SAMPLE_SLICES,
        }),
      /no draft spec found/i
    );

    rmSync(repo, { recursive: true, force: true });
  });
});

function githubConfig() {
  const config = sampleConfig();
  config.issue_tracker = {
    provider: "github",
    sync_mode: "hybrid",
    priority_authority: "md",
    status_authority: "tracker",
    workspace_id: "acme/login-app",
  };
  return config;
}

function jiraConfig() {
  const config = sampleConfig();
  config.issue_tracker = {
    provider: "jira",
    sync_mode: "hybrid",
    priority_authority: "md",
    status_authority: "tracker",
    workspace_id: "ACME",
  };
  return config;
}

function linearConfig() {
  const config = sampleConfig();
  config.issue_tracker = {
    provider: "linear",
    sync_mode: "hybrid",
    priority_authority: "md",
    status_authority: "tracker",
    workspace_id: "ENG",
  };
  return config;
}

describe("isTrackerConnected", () => {
  it("returns false for md-only provider", () => {
    assert.equal(isTrackerConnected(sampleConfig()), false);
  });

  it("returns true when github is configured", () => {
    assert.equal(isTrackerConnected(githubConfig()), true);
  });
});

describe("formatTrackerRef", () => {
  it("formats github refs as github:<number>", () => {
    assert.equal(formatTrackerRef("github", 42), "github:42");
  });
});

describe("buildGitHubIssueBody", () => {
  it("writes English scope and acceptance criteria", () => {
    const body = buildGitHubIssueBody(SAMPLE_SLICES[0], {
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
    });

    assert.match(body, /## Parent/);
    assert.match(body, /Delivery unit: login-sso/);
    assert.match(body, /End-to-end: login button/);
    assert.match(body, /- \[ \] Given an unauthenticated user/);
  });
});

describe("buildHitlConsentTable", () => {
  it("builds a consent table with placeholder ticket IDs", () => {
    const table = buildHitlConsentTable({
      platform: "GitHub",
      rows: [
        {
          action: "Create issue",
          ticketId: "(new)",
          proposedChange: "Title: Basic SSO redirect",
          strategicReason: "Vertical tracer bullet 1 for login-sso",
        },
      ],
    });

    assert.match(table, /\| External action \| Ticket \/ element ID \| Proposed change \| Strategic reason \|/);
    assert.match(table, /Create issue/);
    assert.match(table, /\(new\)/);
    assert.match(table, /Awaiting explicit consent/);
    assert.match(table, /Reply \[Y\]/);
  });
});

describe("parseEmbeddedVerticalSlices", () => {
  it("reads slices from an embedded ## Vertical Slices section", () => {
    const section = buildVerticalSlicesSection(SAMPLE_SLICES);
    const slices = parseEmbeddedVerticalSlices(section);

    assert.equal(slices.length, 2);
    assert.equal(slices[0].title, "Basic SSO redirect");
    assert.match(slices[0].scope, /End-to-end: login button/);
    assert.equal(slices[0].blockedBy, null);
    assert.equal(slices[0].acceptanceCriteria.length, 2);
    assert.equal(slices[1].blockedBy, "Slice 1");
  });

  it("returns an empty array when no embedded section exists", () => {
    assert.deepEqual(parseEmbeddedVerticalSlices("## Out of Scope\n- none"), []);
  });
});

describe("removeVerticalSlicesSection", () => {
  it("removes the embedded section and md-only marker", () => {
    const config = sampleConfig();
    const spec = embedVerticalSlicesInSpec(
      buildSpecDocument({
        config,
        deliveryUnit: "login-sso",
        parentUnit: "acme-corp",
        title: "Login SSO",
      }),
      buildVerticalSlicesSection(SAMPLE_SLICES)
    );

    const cleaned = removeVerticalSlicesSection(spec);
    assert.doesNotMatch(cleaned, /## Vertical Slices/);
    assert.doesNotMatch(cleaned, new RegExp(VERTICAL_SLICES_MARKER));
    assert.match(cleaned, /## Out of Scope/);
  });
});

describe("updateSpecTrackerFrontmatter", () => {
  it("writes tracker_refs and tracker_parent into YAML frontmatter", () => {
    const config = sampleConfig();
    const spec = buildSpecDocument({
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Login SSO",
    });

    const updated = updateSpecTrackerFrontmatter(spec, {
      trackerParent: "github:6",
      trackerRefs: ["github:101", "github:102"],
    });

    assert.match(updated, /tracker_parent: github:6/);
    assert.match(updated, /tracker_refs:\n  - github:101\n  - github:102/);
    assert.match(updated, /updated: \d{4}-\d{2}-\d{2}/);
  });
});

describe("prepareTrackerVerticalSlices", () => {
  it("returns a HITL consent plan without mutating spec or tracker", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-prepare-"));
    const { productHeroDir } = seedDraftSpec(repo);
    const config = githubConfig();
    const before = readFileSync(
      join(productHeroDir, "specs", "draft", "acme-corp", "login-sso.md"),
      "utf8"
    );

    const result = prepareTrackerVerticalSlices({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      slices: SAMPLE_SLICES,
      strategicReason: "Break login-sso into executable tracer bullets",
    });

    assert.equal(result.mode, "tracker");
    assert.equal(result.status, "pending-consent");
    assert.equal(result.sliceCount, 2);
    assert.match(result.consentTable, /Create issue/);
    assert.match(result.consentTable, /\(new\)/);
    assert.match(result.consentTable, /Awaiting explicit consent/);

    const after = readFileSync(
      join(productHeroDir, "specs", "draft", "acme-corp", "login-sso.md"),
      "utf8"
    );
    assert.equal(before, after);

    rmSync(repo, { recursive: true, force: true });
  });

  it("returns a Jira HITL consent plan when provider is jira", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-jira-prepare-"));
    const { productHeroDir } = seedDraftSpec(repo);

    const result = prepareTrackerVerticalSlices({
      productHeroDir,
      config: jiraConfig(),
      deliveryUnit: "login-sso",
      slices: SAMPLE_SLICES,
      strategicReason: "Break login-sso into executable tracer bullets",
    });

    assert.equal(result.mode, "tracker");
    assert.match(result.consentTable, /Create Jira issue/);
    assert.match(result.consentTable, /Jira/);

    rmSync(repo, { recursive: true, force: true });
  });

  it("returns a Linear HITL consent plan when provider is linear", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-linear-prepare-"));
    const { productHeroDir } = seedDraftSpec(repo);

    const result = prepareTrackerVerticalSlices({
      productHeroDir,
      config: linearConfig(),
      deliveryUnit: "login-sso",
      slices: SAMPLE_SLICES,
      strategicReason: "Break login-sso into executable tracer bullets",
    });

    assert.equal(result.mode, "tracker");
    assert.match(result.consentTable, /Create Linear issue/);
    assert.match(result.consentTable, /Linear/);

    rmSync(repo, { recursive: true, force: true });
  });
});

describe("buildTrackerIssueBody", () => {
  it("builds issue bodies with parent ref and acceptance criteria", () => {
    const body = buildTrackerIssueBody(SAMPLE_SLICES[0], {
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      trackerParent: "jira:ACME-100",
    });

    assert.match(body, /jira:ACME-100/);
    assert.match(body, /Acceptance Criteria/);
    assert.match(body, /## Parent/);
  });
});

describe("writeTrackerVerticalSlices", () => {
  it("requires explicit [Y] approval before creating issues", async () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-approve-"));
    const { productHeroDir } = seedDraftSpec(repo);
    const trackerConfig = githubConfig();

    await assert.rejects(
      () =>
        writeTrackerVerticalSlices({
          productHeroDir,
          config: trackerConfig,
          deliveryUnit: "login-sso",
          slices: SAMPLE_SLICES,
          approved: false,
          createGitHubIssue: () => 101,
        }),
      /explicit \[Y\] consent/i
    );

    rmSync(repo, { recursive: true, force: true });
  });

  it("creates GitHub issues and updates spec frontmatter on approval", async () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-tracker-write-"));
    const { productHeroDir } = seedDraftSpec(repo);
    const config = githubConfig();
    const created = [];

    const result = await writeTrackerVerticalSlices({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      slices: SAMPLE_SLICES,
      trackerParent: "github:6",
      approved: true,
      createGitHubIssue: ({ title, body }) => {
        created.push({ title, body });
        return 100 + created.length;
      },
    });

    assert.equal(result.mode, "tracker");
    assert.equal(result.sliceCount, 2);
    assert.equal(result.nextSkill, NEXT_SKILL_SUGGESTION);
    assert.deepEqual(result.trackerRefs, ["github:101", "github:102"]);
    assert.equal(result.trackerParent, "github:6");
    assert.equal(created.length, 2);
    assert.match(created[0].title, /Basic SSO redirect/);
    assert.match(created[0].body, /Given an unauthenticated user/);

    const draft = readFileSync(
      join(productHeroDir, result.draftRelativePath),
      "utf8"
    );
    assert.match(draft, /tracker_parent: github:6/);
    assert.match(draft, /tracker_refs:\n  - github:101\n  - github:102/);
    assert.doesNotMatch(draft, /## Vertical Slices/);

    const draftRoot = join(productHeroDir, "specs", "draft");
    const markdownFiles = readdirSync(join(draftRoot, "acme-corp")).filter((name) =>
      name.endsWith(".md")
    );
    assert.deepEqual(markdownFiles, ["login-sso.md"]);

    rmSync(repo, { recursive: true, force: true });
  });

  it("migrates embedded slices to tracker issues and removes the local section", async () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-migrate-"));
    const { productHeroDir, config } = seedDraftSpec(repo);

    writeEmbeddedVerticalSlices({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      slices: SAMPLE_SLICES,
    });

    const migratedConfig = githubConfig();
    const created = [];

    const result = await writeTrackerVerticalSlices({
      productHeroDir,
      config: migratedConfig,
      deliveryUnit: "login-sso",
      approved: true,
      createGitHubIssue: ({ title }) => {
        created.push(title);
        return 200 + created.length;
      },
    });

    assert.equal(result.sliceCount, 2);
    assert.deepEqual(result.trackerRefs, ["github:201", "github:202"]);

    const draft = readFileSync(
      join(productHeroDir, result.draftRelativePath),
      "utf8"
    );
    assert.doesNotMatch(draft, /## Vertical Slices/);
    assert.doesNotMatch(draft, new RegExp(VERTICAL_SLICES_MARKER));
    assert.match(draft, /tracker_refs:\n  - github:201\n  - github:202/);

    rmSync(repo, { recursive: true, force: true });
  });

  it("records Jira refs via applyTrackerRefsToSpec after MCP create", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-jira-apply-"));
    const { productHeroDir } = seedDraftSpec(repo);
    const config = jiraConfig();

    const result = applyTrackerRefsToSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      slices: SAMPLE_SLICES,
      trackerParent: "jira:ACME-100",
      trackerRefs: ["jira:ACME-101", "jira:ACME-102"],
      approved: true,
    });

    assert.equal(result.mode, "tracker");
    assert.deepEqual(result.trackerRefs, ["jira:ACME-101", "jira:ACME-102"]);
    assert.equal(result.trackerParent, "jira:ACME-100");

    const draft = readFileSync(
      join(productHeroDir, result.draftRelativePath),
      "utf8"
    );
    assert.match(draft, /tracker_parent: jira:ACME-100/);
    assert.match(draft, /tracker_refs:\n  - jira:ACME-101\n  - jira:ACME-102/);
    assert.doesNotMatch(draft, /## Vertical Slices/);

    rmSync(repo, { recursive: true, force: true });
  });

  it("records Linear refs via applyTrackerRefsToSpec after MCP create", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-linear-apply-"));
    const { productHeroDir } = seedDraftSpec(repo);
    const config = linearConfig();

    const result = applyTrackerRefsToSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      slices: SAMPLE_SLICES,
      trackerParent: "linear:LIN-100",
      trackerRefs: ["linear:LIN-101", "linear:LIN-102"],
      approved: true,
    });

    assert.equal(result.mode, "tracker");
    assert.deepEqual(result.trackerRefs, ["linear:LIN-101", "linear:LIN-102"]);
    assert.equal(result.trackerParent, "linear:LIN-100");

    const draft = readFileSync(
      join(productHeroDir, result.draftRelativePath),
      "utf8"
    );
    assert.match(draft, /tracker_parent: linear:LIN-100/);
    assert.match(draft, /tracker_refs:\n  - linear:LIN-101\n  - linear:LIN-102/);

    rmSync(repo, { recursive: true, force: true });
  });

  it("requires trackerRefs for non-GitHub providers", async () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-jira-norefs-"));
    const { productHeroDir } = seedDraftSpec(repo);
    const config = jiraConfig();

    await assert.rejects(
      () =>
        writeTrackerVerticalSlices({
          productHeroDir,
          config,
          deliveryUnit: "login-sso",
          slices: SAMPLE_SLICES,
          approved: true,
        }),
      /issue-tracker\.md/
    );

    rmSync(repo, { recursive: true, force: true });
  });

  it("rejects md-only configs", async () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-tickets-tracker-mdonly-"));
    const { productHeroDir, config } = seedDraftSpec(repo);

    await assert.rejects(
      () =>
        writeTrackerVerticalSlices({
          productHeroDir,
          config,
          deliveryUnit: "login-sso",
          slices: SAMPLE_SLICES,
          approved: true,
          createGitHubIssue: () => 1,
        }),
      /connected issue tracker/i
    );

    rmSync(repo, { recursive: true, force: true });
  });
});

describe("specHasUncheckedOpenQuestions", () => {
  it("detects unchecked items in Open Questions section", () => {
    const spec = [
      "## Open Questions",
      "",
      "- [ ] Confirm Eden widget name",
      "- [x] Resolved item",
    ].join("\n");

    assert.equal(specHasUncheckedOpenQuestions(spec), true);
  });

  it("returns false when all open questions are checked", () => {
    const spec = ["## Open Questions", "", "- [x] Resolved only"].join("\n");
    assert.equal(specHasUncheckedOpenQuestions(spec), false);
  });
});

describe("buildTicketPublishGate", () => {
  it("recommends ready-for-agent and prs-triage when all checks pass", () => {
    const gate = buildTicketPublishGate({
      openQuestionsResolved: true,
      codebaseExplored: true,
      acceptanceCriteriaSplit: true,
      filterParityDocumented: true,
      filterParityRequired: true,
      prsOrigin: true,
    });

    assert.equal(gate.readyForDev, true);
    assert.deepEqual(gate.recommendedLabels, ["ready-for-agent", "prs-triage"]);
    assert.match(gate.summaryMarkdown, /READY-FOR-DEV CHECKLIST/);
  });

  it("blocks ready-for-agent when triage labels doc is not ready", () => {
    const gate = buildTicketPublishGate({
      openQuestionsResolved: true,
      codebaseExplored: true,
      acceptanceCriteriaSplit: true,
      labelsDocumentReady: false,
    });

    assert.equal(gate.readyForDev, false);
    assert.deepEqual(gate.recommendedLabels, ["needs-info"]);
  });

  it("blocks ready-for-agent when open questions remain", () => {
    const gate = buildTicketPublishGate({
      openQuestionsResolved: false,
      codebaseExplored: true,
      acceptanceCriteriaSplit: true,
      blockers: ["Open question: Eden widget name"],
    });

    assert.equal(gate.readyForDev, false);
    assert.deepEqual(gate.recommendedLabels, ["needs-info"]);
    assert.match(gate.summaryMarkdown, /needs-info/);
  });
});

describe("buildDevReadyTicketBody", () => {
  it("structures dev and QA acceptance criteria separately", () => {
    const body = buildDevReadyTicketBody({
      whatToBuild: "Show brand + model on minimal configurator cards.",
      codeSeams: [
        "webspark-revolution/.../ConfiguratorModelCardMainInfoPartial.php",
      ],
      devCriteria: ["Blade renders makeName when modelVersion is set"],
      qaCriteria: ["Eden Auto minimal card shows Omoda Jaecoo brand + model"],
      specRelativePath: ".product-hero/specs/draft/configurator/minimal-card.md",
      blockedBy: null,
    });

    assert.match(body, /## What to build/);
    assert.match(body, /## Code seams \(verified\)/);
    assert.match(body, /## Acceptance criteria — dev-verifiable/);
    assert.match(body, /## Acceptance criteria — human QA/);
    assert.match(body, /## Spec/);
    assert.match(body, /## Blocked by/);
    assert.match(body, /None/);
  });
});

describe("evaluateSpecPublishReadiness", () => {
  it("flags unresolved open questions", () => {
    const readiness = evaluateSpecPublishReadiness(
      "## Open Questions\n\n- [ ] Widget name unknown\n"
    );

    assert.equal(readiness.openQuestionsResolved, false);
    assert.equal(readiness.hasOpenQuestionsSection, true);
  });
});
