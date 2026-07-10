const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  readFileSync,
  mkdtempSync,
  rmSync,
  existsSync,
} = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { buildBootstrapConfig } = require("../lib/bootstrap");
const {
  TICKET_STATUS_OPEN,
  TICKET_STATUS_RESOLVED,
  NEXT_SKILL_WHEN_COMPLETE,
  NEXT_SKILL_WHEN_OPEN,
  toSlug,
  getMapsFolder,
  resolveMapPath,
  buildDecisionTicketSection,
  parseDecisionTickets,
  summarizeDecisionMap,
  buildDecisionMapDocument,
  buildHandoffSummary,
  writeDecisionMap,
  updateDecisionTicket,
  suggestNextSkill,
} = require("../lib/decision-map");

function sampleConfig() {
  return buildBootstrapConfig({
    businessType: "saas",
    deliveryUnit: "feature",
    parentUnit: "initiative",
    domain: "hero.app",
  });
}

const SAMPLE_TICKET = {
  id: "auth-strategy",
  title: "SSO or magic links?",
  blockedBy: null,
  status: TICKET_STATUS_OPEN,
  type: "Grilling",
  question: "Which authentication method for the MVP?",
  answer: "(pending)",
  nextAction: "Interview engineering on SAML vendor constraints.",
};

const SAMPLE_RESOLVED_TICKET = {
  id: "billing-model",
  title: "Seat-based or usage-based pricing?",
  blockedBy: null,
  status: TICKET_STATUS_RESOLVED,
  type: "Grilling",
  question: "How should MVP pricing be structured?",
  answer: "Seat-based pricing for the MVP; usage metering deferred to v2.",
  nextAction: "—",
};

describe("getMapsFolder", () => {
  it("reads maps path from folder_mapping without hardcoding", () => {
    const config = sampleConfig();
    assert.equal(getMapsFolder(config), "maps");

    config.folder_mapping.maps = "planning/ph-decision-maps";
    assert.equal(getMapsFolder(config), "planning/ph-decision-maps");
  });

  it("requires folder_mapping.maps", () => {
    assert.throws(() => getMapsFolder({}), /folder_mapping/i);
    assert.throws(
      () => getMapsFolder({ folder_mapping: { maps: 42 } }),
      /maps/i
    );
  });
});

describe("resolveMapPath", () => {
  it("resolves initiative slug under configured maps folder", () => {
    const config = sampleConfig();
    config.folder_mapping.maps = "planning/maps";

    assert.equal(
      resolveMapPath(config, "Auth Overhaul"),
      "planning/maps/auth-overhaul.md"
    );
  });
});

describe("buildDecisionTicketSection", () => {
  it("matches PRD appendix B ticket format in English", () => {
    const section = buildDecisionTicketSection(SAMPLE_TICKET);

    assert.match(section, /^## auth-strategy: SSO or magic links\?/m);
    assert.match(section, /^Blocked by: —/m);
    assert.match(section, /^Status: open/m);
    assert.match(section, /^Type: Grilling/m);
    assert.match(section, /### Question\nWhich authentication method for the MVP\?/);
    assert.match(section, /### Answer\n\(pending\)/);
    assert.match(section, /### Next action\nInterview engineering on SAML vendor constraints\./);
  });

  it("renders resolved tickets with a concrete answer", () => {
    const section = buildDecisionTicketSection(SAMPLE_RESOLVED_TICKET);

    assert.match(section, /^Status: resolved/m);
    assert.match(section, /Seat-based pricing for the MVP/);
    assert.doesNotMatch(section, /\(pending\)/);
  });
});

describe("buildDecisionMapDocument", () => {
  it("includes handoff-friendly session summary and ticket sections", () => {
    const document = buildDecisionMapDocument({
      initiativeName: "Auth Overhaul",
      initiativeSlug: "auth-overhaul",
      tickets: [SAMPLE_TICKET],
    });

    assert.match(document, /^---/);
    assert.match(document, /initiative: auth-overhaul/);
    assert.match(document, /open_tickets: 1/);
    assert.match(document, /resolved_tickets: 0/);
    assert.match(document, /# Decision Map: Auth Overhaul/);
    assert.match(document, /## Session handoff/);
    assert.match(document, /Next action: Resolve ticket auth-strategy/);
    assert.match(document, /## auth-strategy: SSO or magic links\?/);
  });
});

describe("parseDecisionTickets and summarizeDecisionMap", () => {
  it("round-trips tickets from a map document", () => {
    const document = buildDecisionMapDocument({
      initiativeName: "Auth Overhaul",
      initiativeSlug: "auth-overhaul",
      tickets: [SAMPLE_TICKET, SAMPLE_RESOLVED_TICKET],
    });

    const tickets = parseDecisionTickets(document);
    assert.equal(tickets.length, 2);
    assert.equal(tickets[0].id, "auth-strategy");
    assert.equal(tickets[0].status, TICKET_STATUS_OPEN);
    assert.equal(tickets[1].id, "billing-model");
  });

  it("summarizes open vs resolved counts and next action", () => {
    const document = buildDecisionMapDocument({
      initiativeName: "Auth Overhaul",
      initiativeSlug: "auth-overhaul",
      tickets: [SAMPLE_TICKET, SAMPLE_RESOLVED_TICKET],
    });

    const summary = summarizeDecisionMap(document);
    assert.equal(summary.openCount, 1);
    assert.equal(summary.resolvedCount, 1);
    assert.equal(summary.openTickets[0].id, "auth-strategy");
    assert.match(summary.nextAction, /auth-strategy/i);
  });
});

describe("buildHandoffSummary", () => {
  it("produces a compact English summary for session-state", () => {
    const document = buildDecisionMapDocument({
      initiativeName: "Auth Overhaul",
      initiativeSlug: "auth-overhaul",
      tickets: [SAMPLE_TICKET],
    });

    const summary = buildHandoffSummary(document);
    assert.match(summary, /Auth Overhaul/);
    assert.match(summary, /1 open/i);
    assert.match(summary, /auth-strategy/i);
  });
});

describe("suggestNextSkill", () => {
  it("suggests handoff while open tickets remain", () => {
    assert.equal(suggestNextSkill({ openCount: 2 }), NEXT_SKILL_WHEN_OPEN);
  });

  it("suggests grill-strategy when all tickets are resolved", () => {
    assert.equal(suggestNextSkill({ openCount: 0 }), NEXT_SKILL_WHEN_COMPLETE);
  });
});

describe("writeDecisionMap", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-decision-map-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("writes maps under .product-hero using folder_mapping.maps", () => {
    const config = sampleConfig();
    config.folder_mapping.maps = "planning/maps";
    const productHeroDir = join(tempDir, ".product-hero");
    const result = writeDecisionMap({
      productHeroDir,
      config,
      initiativeName: "Auth Overhaul",
      initiativeSlug: "auth-overhaul",
      tickets: [SAMPLE_TICKET],
    });

    const mapPath = join(productHeroDir, "planning/maps/auth-overhaul.md");
    assert.equal(existsSync(mapPath), true);
    assert.equal(result.mapRelativePath, "planning/maps/auth-overhaul.md");
    assert.equal(result.openCount, 1);
    assert.equal(result.nextSkill, NEXT_SKILL_WHEN_OPEN);

    const written = readFileSync(mapPath, "utf8");
    assert.match(written, /# Decision Map: Auth Overhaul/);
    assert.match(written, /Status: open/);
  });

  it("refuses writes outside .product-hero", () => {
    const config = sampleConfig();

    assert.throws(
      () =>
        writeDecisionMap({
          productHeroDir: join(tempDir, ".product-hero"),
          config: {
            ...config,
            folder_mapping: { ...config.folder_mapping, maps: "../escape" },
          },
          initiativeName: "Bad",
          initiativeSlug: "bad",
          tickets: [SAMPLE_TICKET],
        }),
      /Matt coexistence/i
    );
  });
});

describe("updateDecisionTicket", () => {
  /** @type {string} */
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), "product-hero-decision-map-update-"));
  });

  after(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("resolves a ticket in place and updates handoff summary", () => {
    const config = sampleConfig();
    const productHeroDir = join(tempDir, ".product-hero");

    writeDecisionMap({
      productHeroDir,
      config,
      initiativeName: "Auth Overhaul",
      initiativeSlug: "auth-overhaul",
      tickets: [SAMPLE_TICKET],
    });

    const result = updateDecisionTicket({
      productHeroDir,
      config,
      initiativeSlug: "auth-overhaul",
      ticketId: "auth-strategy",
      updates: {
        status: TICKET_STATUS_RESOLVED,
        answer: "SSO via SAML for enterprise tier; magic links deferred to v2.",
      },
    });

    assert.equal(result.openCount, 0);
    assert.equal(result.resolvedCount, 1);
    assert.equal(result.nextSkill, NEXT_SKILL_WHEN_COMPLETE);

    const written = readFileSync(
      join(productHeroDir, result.mapRelativePath),
      "utf8"
    );
    assert.match(written, /Status: resolved/);
    assert.match(written, /resolved_tickets: 1/);
    assert.match(written, /open_tickets: 0/);
  });
});
