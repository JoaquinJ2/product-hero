/**
 * @param {{
 *   action: string,
 *   ticketId: string,
 *   proposedChange: string,
 *   strategicReason: string
 * }} row
 * @returns {string}
 */
function formatHitlConsentRow(row) {
  return `| ${row.action} | ${row.ticketId} | ${row.proposedChange} | ${row.strategicReason} |`;
}

/**
 * @param {{
 *   platform: string,
 *   rows: Array<{
 *     action: string,
 *     ticketId: string,
 *     proposedChange: string,
 *     strategicReason: string
 *   }>
 * }} options
 * @returns {string}
 */
function buildHitlConsentTable(options) {
  const header =
    "| External action | Ticket / element ID | Proposed change | Strategic reason |";
  const divider = "|---|---|---|---|";
  const rows = options.rows.map(formatHitlConsentRow);

  return [
    header,
    divider,
    ...rows,
    "",
    "⚠️ Awaiting explicit consent. Reply [Y] to confirm and apply these changes on " +
      `${options.platform}, or describe adjustments needed.`,
  ].join("\n");
}

module.exports = {
  formatHitlConsentRow,
  buildHitlConsentTable,
};
