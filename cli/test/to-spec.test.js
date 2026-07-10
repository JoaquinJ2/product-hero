const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  mkdirSync,
  existsSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const {
  UNASSIGNED_BUCKET,
  NEXT_SKILL_SUGGESTION,
  toSlug,
  resolveParentUnit,
  resolveDraftSpecPath,
  buildSpecFrontmatter,
  parseSpecFrontmatter,
  buildSpecDocument,
  findLiveSpec,
  detectSpecAuthoringMode,
  promoteRoadmapNextToNow,
  writeDraftSpec,
} = require("../lib/to-spec");

function sampleConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

const SAMPLE_ROADMAP = `# Roadmap

## Now (in draft or development)

## Next (queued)

- [login-sso] parent: acme-corp | RICE: 520 | source: synthesis-2026-07-09

## Later (backlog)

## Shipped (live)
`;

describe("toSlug", () => {
  it("normalizes labels into filesystem slugs", () => {
    assert.equal(toSlug("Login SSO"), "login-sso");
    assert.equal(toSlug("  ACME Corp "), "acme-corp");
  });
});

describe("resolveParentUnit", () => {
  it("uses _unassigned only when parent is genuinely unclear", () => {
    assert.equal(
      resolveParentUnit({ parentUnit: "acme-corp", parentUnclear: false }),
      "acme-corp"
    );
    assert.equal(
      resolveParentUnit({ parentUnit: "ignored", parentUnclear: true }),
      UNASSIGNED_BUCKET
    );
  });

  it("requires a parent when it is known", () => {
    assert.throws(
      () => resolveParentUnit({ parentUnit: "", parentUnclear: false }),
      /parentUnit is required/i
    );
  });
});

describe("resolveDraftSpecPath", () => {
  it("uses folder_mapping from config without hardcoded paths", () => {
    const config = sampleConfig();
    config.folder_mapping.delivery_specs_draft = "deliverables/in-progress";

    const path = resolveDraftSpecPath(config, {
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      parentUnclear: false,
    });

    assert.equal(
      path,
      "deliverables/in-progress/acme-corp/login-sso.md"
    );
  });

  it("routes unclear parents to the _unassigned bucket", () => {
    const config = sampleConfig();
    const path = resolveDraftSpecPath(config, {
      deliveryUnit: "login-sso",
      parentUnclear: true,
    });

    assert.equal(path, "specs/draft/_unassigned/login-sso.md");
  });
});

describe("buildSpecFrontmatter", () => {
  it("builds valid YAML frontmatter in English field names", () => {
    const yaml = buildSpecFrontmatter({
      delivery_unit: "login-sso",
      parent_unit: "acme-corp",
      tracker_refs: ["github:42"],
    });

    assert.match(yaml, /^---\n/);
    assert.match(yaml, /delivery_unit: login-sso/);
    assert.match(yaml, /parent_unit: acme-corp/);
    assert.match(yaml, /tracker_refs:\n  - github:42/);
    assert.match(yaml, /\n---$/);
  });
});

describe("parseSpecFrontmatter", () => {
  it("round-trips frontmatter fields", () => {
    const doc = `${buildSpecFrontmatter({
      delivery_unit: "checkout",
      parent_unit: "retail",
      tracker_refs: [],
    })}\n\n# Spec body\n`;

    const parsed = parseSpecFrontmatter(doc);
    assert.equal(parsed.delivery_unit, "checkout");
    assert.equal(parsed.parent_unit, "retail");
    assert.deepEqual(parsed.tracker_refs, []);
  });
});

describe("buildSpecDocument", () => {
  it("uses config vocabulary instead of hardcoded PRD", () => {
    const config = sampleConfig();
    const doc = buildSpecDocument({
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Login SSO",
      problemStatement: "Users cannot sign in with SSO.",
    });

    assert.match(doc, /# spec: Login SSO/);
    assert.match(doc, /## Problem Statement/);
    assert.match(doc, /Users cannot sign in with SSO/);
    assert.doesNotMatch(doc, /\bPRD\b/);
    assert.doesNotMatch(doc, /\bFeature\b/);
  });

  it("replaces live baseline sections with updated draft content", () => {
    const config = sampleConfig();
    const liveDoc = `${buildSpecFrontmatter({
      delivery_unit: "login-sso",
      parent_unit: "acme-corp",
    })}\n\n# spec: Login SSO\n\n## Problem Statement\nExisting live problem.\n`;

    const doc = buildSpecDocument({
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Login SSO",
      liveBaseline: liveDoc,
      problemStatement: "Updated draft problem.",
    });

    assert.match(doc, /delivery_unit: login-sso/);
    assert.match(doc, /Updated draft problem/);
    assert.doesNotMatch(doc, /Existing live problem/);
  });
});

describe("findLiveSpec and detectSpecAuthoringMode", () => {
  it("detects iteration mode when a live spec exists", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-spec-live-"));
    const productHeroDir = join(repo, ".product-hero");
    const config = sampleConfig();
    const liveDir = join(productHeroDir, "specs", "live", "acme-corp");
    mkdirSync(liveDir, { recursive: true });

    const liveDoc = buildSpecDocument({
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Login SSO",
      problemStatement: "Live baseline.",
    });
    writeFileSync(join(liveDir, "login-sso.md"), liveDoc, "utf8");

    const found = findLiveSpec(productHeroDir, config, "login-sso");
    assert.ok(found);
    assert.match(found.relativePath, /specs\/live\/acme-corp\/login-sso\.md/);

    const mode = detectSpecAuthoringMode({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
    });
    assert.equal(mode.mode, "iterate");
    assert.ok(mode.liveBaseline);

    rmSync(repo, { recursive: true, force: true });
  });

  it("uses create mode when no live spec exists", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-spec-create-"));
    const productHeroDir = join(repo, ".product-hero");
    mkdirSync(join(productHeroDir, "specs", "live"), { recursive: true });

    const mode = detectSpecAuthoringMode({
      productHeroDir,
      config: sampleConfig(),
      deliveryUnit: "new-idea",
      parentUnit: "acme-corp",
    });

    assert.equal(mode.mode, "create");
    assert.equal(mode.liveBaseline, null);

    rmSync(repo, { recursive: true, force: true });
  });
});

describe("promoteRoadmapNextToNow", () => {
  it("moves a matching entry from Next to Now with spec path", () => {
    const updated = promoteRoadmapNextToNow(SAMPLE_ROADMAP, {
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      specPath: "specs/draft/acme-corp/login-sso.md",
    });

    assert.match(updated, /## Now \(in draft or development\)\n\n- \[login-sso\]/);
    assert.match(updated, /spec: specs\/draft\/acme-corp\/login-sso\.md/);
    assert.doesNotMatch(updated, /## Next \(queued\)[\s\S]*\[login-sso\]/);
  });
});

describe("writeDraftSpec", () => {
  it("writes draft only and suggests /ph-to-tickets", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-spec-write-"));
    const productHeroDir = join(repo, ".product-hero");
    mkdirSync(productHeroDir, { recursive: true });
    writeFileSync(join(productHeroDir, "roadmap.md"), SAMPLE_ROADMAP, "utf8");

    const config = sampleConfig();
    const result = writeDraftSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Login SSO",
      problemStatement: "Users need SSO.",
      promoteRoadmap: true,
    });

    assert.equal(result.mode, "create");
    assert.equal(result.nextSkill, NEXT_SKILL_SUGGESTION);
    assert.equal(result.roadmapUpdated, true);

    const draftPath = join(productHeroDir, result.draftRelativePath);
    assert.ok(existsSync(draftPath));

    const draft = readFileSync(draftPath, "utf8");
    assert.match(draft, /delivery_unit: login-sso/);
    assert.match(draft, /Users need SSO/);

    const livePath = join(productHeroDir, "specs", "live", "acme-corp", "login-sso.md");
    assert.equal(existsSync(livePath), false);

    const roadmap = readFileSync(join(productHeroDir, "roadmap.md"), "utf8");
    assert.match(roadmap, /## Now \(in draft or development\)[\s\S]*login-sso/);

    rmSync(repo, { recursive: true, force: true });
  });

  it("writes iteration changes to draft without touching live", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-spec-iterate-"));
    const productHeroDir = join(repo, ".product-hero");
    const config = sampleConfig();
    const liveDir = join(productHeroDir, "specs", "live", "acme-corp");
    mkdirSync(liveDir, { recursive: true });

    const liveDoc = buildSpecDocument({
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Login SSO",
      problemStatement: "Live baseline only.",
    });
    const livePath = join(liveDir, "login-sso.md");
    writeFileSync(livePath, liveDoc, "utf8");

    const result = writeDraftSpec({
      productHeroDir,
      config,
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Login SSO",
      problemStatement: "Draft iteration update.",
    });

    assert.equal(result.mode, "iterate");

    const draft = readFileSync(
      join(productHeroDir, result.draftRelativePath),
      "utf8"
    );
    assert.match(draft, /Draft iteration update/);

    const liveAfter = readFileSync(livePath, "utf8");
    assert.match(liveAfter, /Live baseline only/);

    rmSync(repo, { recursive: true, force: true });
  });

  it("promotes roadmap by default when an entry exists in Next", () => {
    const repo = mkdtempSync(join(tmpdir(), "product-hero-to-spec-roadmap-default-"));
    const productHeroDir = join(repo, ".product-hero");
    mkdirSync(productHeroDir, { recursive: true });
    writeFileSync(join(productHeroDir, "roadmap.md"), SAMPLE_ROADMAP, "utf8");

    const result = writeDraftSpec({
      productHeroDir,
      config: sampleConfig(),
      deliveryUnit: "login-sso",
      parentUnit: "acme-corp",
      title: "Login SSO",
      problemStatement: "Users need SSO.",
    });

    assert.equal(result.roadmapUpdated, true);
    rmSync(repo, { recursive: true, force: true });
  });
});
