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
  buildVerticalSlicesSection,
  embedVerticalSlicesInSpec,
  findDraftSpec,
  requireDraftSpec,
  writeEmbeddedVerticalSlices,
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
