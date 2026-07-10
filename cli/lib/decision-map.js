const { writeFileSync, readFileSync, existsSync, mkdirSync } = require("fs");
const { join, posix } = require("path");
const { assertProductHeroWritePath } = require("./glossary");
const { toSlug, buildSpecFrontmatter, parseSpecFrontmatter } = require("./to-spec");

const TICKET_STATUS_OPEN = "open";
const TICKET_STATUS_RESOLVED = "resolved";
const PENDING_ANSWER = "(pending)";
const NEXT_SKILL_WHEN_OPEN = "/ph-handoff";
const NEXT_SKILL_WHEN_COMPLETE = "/ph-grill-strategy";

/**
 * @typedef {{
 *   id: string,
 *   title: string,
 *   blockedBy?: string | null,
 *   status: "open" | "resolved",
 *   type: string,
 *   question: string,
 *   answer?: string,
 *   nextAction?: string
 * }} DecisionTicket
 */

/**
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function getMapsFolder(config) {
  const mapping = config.folder_mapping;

  if (!mapping || typeof mapping !== "object") {
    throw new Error("Config is missing folder_mapping.");
  }

  const maps = mapping.maps;

  if (typeof maps !== "string" || !maps.trim()) {
    throw new Error("folder_mapping must include maps.");
  }

  return maps;
}

/**
 * @param {Record<string, unknown>} config
 * @param {string} initiativeSlug
 * @returns {string}
 */
function resolveMapPath(config, initiativeSlug) {
  const mapsFolder = getMapsFolder(config);
  return posix.join(mapsFolder, `${toSlug(initiativeSlug)}.md`);
}

/**
 * @param {string | null | undefined} blockedBy
 * @returns {string}
 */
function formatBlockedBy(blockedBy) {
  if (!blockedBy || !blockedBy.trim() || blockedBy.trim() === "—") {
    return "—";
  }

  return blockedBy.trim();
}

/**
 * @param {DecisionTicket} ticket
 * @returns {string}
 */
function buildDecisionTicketSection(ticket) {
  if (!ticket.id || !ticket.id.trim()) {
    throw new Error("Decision ticket id is required.");
  }

  if (!ticket.title || !ticket.title.trim()) {
    throw new Error("Decision ticket title is required.");
  }

  if (!ticket.question || !ticket.question.trim()) {
    throw new Error("Decision ticket question is required.");
  }

  const status = ticket.status === TICKET_STATUS_RESOLVED
    ? TICKET_STATUS_RESOLVED
    : TICKET_STATUS_OPEN;

  if (status === TICKET_STATUS_RESOLVED) {
    const resolvedAnswer = (ticket.answer || "").trim();
    if (!resolvedAnswer || resolvedAnswer === PENDING_ANSWER) {
      throw new Error("Resolved tickets require a concrete answer in English.");
    }
  }

  const answer =
    status === TICKET_STATUS_RESOLVED
      ? (ticket.answer || "").trim()
      : (ticket.answer || PENDING_ANSWER).trim();
  const nextAction =
    status === TICKET_STATUS_RESOLVED
      ? "—"
      : (ticket.nextAction || "Continue interviewing stakeholders on this question.").trim();

  const lines = [
    `## ${ticket.id.trim()}: ${ticket.title.trim()}`,
    `Blocked by: ${formatBlockedBy(ticket.blockedBy)}`,
    `Status: ${status}`,
    `Type: ${(ticket.type || "Grilling").trim()}`,
    "",
    "### Question",
    ticket.question.trim(),
    "",
    "### Answer",
    answer,
    "",
    "### Next action",
    nextAction,
    "",
  ];

  return lines.join("\n").trimEnd();
}

/**
 * @param {string} content
 * @returns {DecisionTicket[]}
 */
function parseDecisionTickets(content) {
  const body = content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
  const ticketPattern =
    /## ([^:\n]+):\s*([^\n]+)\nBlocked by:\s*([^\n]+)\nStatus:\s*(open|resolved)\nType:\s*([^\n]+)\n\n### Question\n([\s\S]*?)\n\n### Answer\n([\s\S]*?)\n\n### Next action\n([\s\S]*?)(?=\n## |\s*$)/g;

  /** @type {DecisionTicket[]} */
  const tickets = [];
  let match;

  while ((match = ticketPattern.exec(body)) !== null) {
    const blockedByRaw = match[3].trim();
    const answer = match[7].trim();
    const nextAction = match[8].trim();

    tickets.push({
      id: match[1].trim(),
      title: match[2].trim(),
      blockedBy: blockedByRaw === "—" ? null : blockedByRaw,
      status: match[4] === TICKET_STATUS_RESOLVED
        ? TICKET_STATUS_RESOLVED
        : TICKET_STATUS_OPEN,
      type: match[5].trim(),
      question: match[6].trim(),
      answer,
      nextAction: nextAction === "—" ? undefined : nextAction,
    });
  }

  return tickets;
}

/**
 * @param {DecisionTicket[]} tickets
 * @returns {{ openTickets: DecisionTicket[], resolvedTickets: DecisionTicket[], openCount: number, resolvedCount: number, nextAction: string }}
 */
function summarizeTickets(tickets) {
  const openTickets = tickets.filter((ticket) => ticket.status === TICKET_STATUS_OPEN);
  const resolvedTickets = tickets.filter(
    (ticket) => ticket.status === TICKET_STATUS_RESOLVED
  );

  const nextTicket = openTickets[0];
  const nextAction = nextTicket
    ? `Resolve ticket ${nextTicket.id}: ${nextTicket.title.trim()}`
    : "All decision tickets resolved. Recommend /ph-grill-strategy or /ph-to-spec.";

  return {
    openTickets,
    resolvedTickets,
    openCount: openTickets.length,
    resolvedCount: resolvedTickets.length,
    nextAction,
  };
}

/**
 * @param {string} content
 * @returns {{ openTickets: DecisionTicket[], resolvedTickets: DecisionTicket[], openCount: number, resolvedCount: number, nextAction: string }}
 */
function summarizeDecisionMap(content) {
  return summarizeTickets(parseDecisionTickets(content));
}

/**
 * @param {string} content
 * @returns {string}
 */
function buildHandoffSummary(content) {
  const initiativeMatch = content.match(/^# Decision Map:\s*(.+)$/m);
  const initiativeName = initiativeMatch ? initiativeMatch[1].trim() : "unknown initiative";
  const summary = summarizeDecisionMap(content);

  if (summary.openCount === 0) {
    return `Decision map "${initiativeName}" is complete (${summary.resolvedCount} resolved).`;
  }

  const openIds = summary.openTickets.map((ticket) => ticket.id).join(", ");
  return `Decision map "${initiativeName}" has ${summary.openCount} open ticket(s): ${openIds}. ${summary.nextAction}`;
}

/**
 * @param {{ openCount: number }} options
 * @returns {string}
 */
function suggestNextSkill(options) {
  return options.openCount > 0 ? NEXT_SKILL_WHEN_OPEN : NEXT_SKILL_WHEN_COMPLETE;
}

/**
 * @param {{
 *   initiativeName: string,
 *   initiativeSlug: string,
 *   tickets: DecisionTicket[],
 *   sessionFocus?: string | null
 * }} options
 * @returns {string}
 */
function buildDecisionMapDocument(options) {
  if (!options.initiativeName || !options.initiativeName.trim()) {
    throw new Error("initiativeName is required.");
  }

  if (!Array.isArray(options.tickets) || options.tickets.length === 0) {
    throw new Error("At least one decision ticket is required.");
  }

  const initiativeSlug = toSlug(options.initiativeSlug || options.initiativeName);
  const summary = summarizeTickets(options.tickets);
  const today = new Date().toISOString().slice(0, 10);
  const frontmatter = buildSpecFrontmatter({
    initiative: initiativeSlug,
    status: summary.openCount > 0 ? "in-progress" : "complete",
    open_tickets: summary.openCount,
    resolved_tickets: summary.resolvedCount,
    updated: today,
  });

  const sessionFocus = options.sessionFocus?.trim() || summary.openTickets[0]?.id || "—";
  const resumeWith =
    summary.openCount > 0
      ? summary.nextAction
      : "Proceed to /ph-grill-strategy or /ph-to-spec.";

  const ticketSections = options.tickets.map(buildDecisionTicketSection).join("\n\n");

  return `${frontmatter}

# Decision Map: ${options.initiativeName.trim()}

## Session handoff
Last session focus: ${sessionFocus}
Resume with: ${resumeWith}
Open tickets: ${summary.openCount}
Resolved tickets: ${summary.resolvedCount}
Next action: ${summary.nextAction}

${ticketSections}
`;
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @param {string} initiativeSlug
 * @returns {{ relativePath: string, content: string } | null}
 */
function findDecisionMap(productHeroDir, config, initiativeSlug) {
  const relativePath = resolveMapPath(config, initiativeSlug);
  const absolutePath = join(productHeroDir, relativePath);

  if (!existsSync(absolutePath)) {
    return null;
  }

  return {
    relativePath,
    content: readFileSync(absolutePath, "utf8"),
  };
}

/**
 * @param {string} productHeroDir
 * @param {Record<string, unknown>} config
 * @param {string} initiativeSlug
 * @returns {{ relativePath: string, content: string }}
 */
function requireDecisionMap(productHeroDir, config, initiativeSlug) {
  const map = findDecisionMap(productHeroDir, config, initiativeSlug);
  if (!map) {
    throw new Error(
      `No decision map found for initiative: ${toSlug(initiativeSlug)}. Run /ph-decision-map first.`
    );
  }

  return map;
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   initiativeName: string,
 *   initiativeSlug?: string,
 *   tickets: DecisionTicket[],
 *   sessionFocus?: string | null
 * }} options
 * @returns {{
 *   mapRelativePath: string,
 *   openCount: number,
 *   resolvedCount: number,
 *   nextSkill: string
 * }}
 */
function writeDecisionMap(options) {
  const initiativeSlug = toSlug(options.initiativeSlug || options.initiativeName);
  const mapRelativePath = resolveMapPath(options.config, initiativeSlug);
  const productHeroRelativePath = `.product-hero/${mapRelativePath}`;
  assertProductHeroWritePath(productHeroRelativePath);

  const document = buildDecisionMapDocument({
    initiativeName: options.initiativeName,
    initiativeSlug,
    tickets: options.tickets,
    sessionFocus: options.sessionFocus,
  });

  const absolutePath = join(options.productHeroDir, mapRelativePath);
  mkdirSync(join(absolutePath, ".."), { recursive: true });
  writeFileSync(absolutePath, document, "utf8");

  const summary = summarizeDecisionMap(document);

  return {
    mapRelativePath,
    openCount: summary.openCount,
    resolvedCount: summary.resolvedCount,
    nextSkill: suggestNextSkill({ openCount: summary.openCount }),
  };
}

/**
 * @param {{
 *   productHeroDir: string,
 *   config: Record<string, unknown>,
 *   initiativeSlug: string,
 *   ticketId: string,
 *   updates: Partial<Pick<DecisionTicket, "status" | "answer" | "nextAction" | "blockedBy" | "type" | "question" | "title">>,
 *   sessionFocus?: string | null
 * }} options
 * @returns {{
 *   mapRelativePath: string,
 *   openCount: number,
 *   resolvedCount: number,
 *   nextSkill: string
 * }}
 */
function updateDecisionTicket(options) {
  const map = requireDecisionMap(
    options.productHeroDir,
    options.config,
    options.initiativeSlug
  );
  const tickets = parseDecisionTickets(map.content);
  const ticketId = toSlug(options.ticketId);
  const index = tickets.findIndex((ticket) => toSlug(ticket.id) === ticketId);

  if (index === -1) {
    throw new Error(`Decision ticket not found: ${ticketId}`);
  }

  const current = tickets[index];
  const nextStatus = options.updates.status || current.status;
  const updated = {
    ...current,
    ...options.updates,
    status: nextStatus,
    answer:
      nextStatus === TICKET_STATUS_RESOLVED
        ? (options.updates.answer || current.answer || "").trim()
        : options.updates.answer ?? current.answer,
  };

  if (updated.status === TICKET_STATUS_RESOLVED && (!updated.answer || updated.answer === PENDING_ANSWER)) {
    throw new Error("Resolved tickets require a concrete answer in English.");
  }

  tickets[index] = updated;

  const parsedFrontmatter = parseSpecFrontmatter(map.content);
  const initiativeNameMatch = map.content.match(/^# Decision Map:\s*(.+)$/m);
  const initiativeName = initiativeNameMatch
    ? initiativeNameMatch[1].trim()
    : typeof parsedFrontmatter.initiative === "string"
      ? parsedFrontmatter.initiative
      : options.initiativeSlug;

  const document = buildDecisionMapDocument({
    initiativeName,
    initiativeSlug: options.initiativeSlug,
    tickets,
    sessionFocus: options.sessionFocus || updated.id,
  });

  const productHeroRelativePath = `.product-hero/${map.relativePath}`;
  assertProductHeroWritePath(productHeroRelativePath);
  writeFileSync(join(options.productHeroDir, map.relativePath), document, "utf8");

  const summary = summarizeDecisionMap(document);

  return {
    mapRelativePath: map.relativePath,
    openCount: summary.openCount,
    resolvedCount: summary.resolvedCount,
    nextSkill: suggestNextSkill({ openCount: summary.openCount }),
  };
}

module.exports = {
  TICKET_STATUS_OPEN,
  TICKET_STATUS_RESOLVED,
  PENDING_ANSWER,
  NEXT_SKILL_WHEN_OPEN,
  NEXT_SKILL_WHEN_COMPLETE,
  toSlug,
  getMapsFolder,
  resolveMapPath,
  buildDecisionTicketSection,
  parseDecisionTickets,
  summarizeTickets,
  summarizeDecisionMap,
  buildHandoffSummary,
  suggestNextSkill,
  buildDecisionMapDocument,
  findDecisionMap,
  requireDecisionMap,
  writeDecisionMap,
  updateDecisionTicket,
};
