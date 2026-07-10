const PRODUCT_HERO_GLOSSARY_PATH = ".product-hero/CONTEXT.md";

/** @type {readonly string[]} */
const MATT_WRITE_FORBIDDEN_PREFIXES = Object.freeze([
  "docs/agents/",
  ".scratch/",
]);

/**
 * @param {string} termName
 * @returns {string}
 */
function escapeRegExp(termName) {
  return termName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * @param {{
 *   name: string,
 *   definition: string,
 *   avoid?: string[]
 * }} term
 * @returns {string}
 */
function formatGlossaryTerm(term) {
  const avoid = term.avoid || [];
  const avoidLine = avoid.length > 0 ? `_Avoid_: ${avoid.join(", ")}\n` : "";
  return `**${term.name}**:\n${term.definition}\n${avoidLine}`;
}

/**
 * @param {string} content
 * @param {string} termName
 * @returns {boolean}
 */
function hasGlossaryTerm(content, termName) {
  const pattern = new RegExp(`\\*\\*${escapeRegExp(termName)}\\*\\*:`, "i");
  return pattern.test(content);
}

/**
 * @param {string} content
 * @param {string} termName
 * @returns {{ start: number, end: number } | null}
 */
function findGlossaryTermBlock(content, termName) {
  const headerPattern = new RegExp(
    `^\\*\\*${escapeRegExp(termName)}\\*\\*:\\s*$`,
    "im"
  );
  const match = headerPattern.exec(content);

  if (!match || match.index === undefined) {
    return null;
  }

  const start = match.index;
  let end = content.length;
  const rest = content.slice(start + match[0].length);
  const nextTerm = rest.search(/^\*\*[^*]+\*\*:\s*$/m);

  if (nextTerm !== -1) {
    end = start + match[0].length + nextTerm;
  }

  return { start, end };
}

/**
 * @param {string} relativePath
 * @returns {void}
 */
function assertProductHeroWritePath(relativePath) {
  const normalized = relativePath.replace(/\\/g, "/");

  if (normalized.includes("..")) {
    throw new Error(
      "Matt coexistence: path traversal is not allowed for Product Hero writes."
    );
  }

  if (!normalized.startsWith(".product-hero/")) {
    throw new Error(
      `Matt coexistence: Product Hero may only write under .product-hero/. Refusing: ${relativePath}`
    );
  }

  if (normalized === "CONTEXT.md") {
    throw new Error(
      "Matt coexistence: refusing write to repo root CONTEXT.md (engineering glossary)."
    );
  }

  for (const prefix of MATT_WRITE_FORBIDDEN_PREFIXES) {
    if (normalized.startsWith(prefix) || normalized.includes(`/${prefix}`)) {
      throw new Error(
        `Matt coexistence: refusing write to Matt path: ${relativePath}`
      );
    }
  }
}

/**
 * @param {string} relativePath
 */
function assertSkillWritePath(relativePath) {
  const normalized = relativePath.replace(/\\/g, "/");

  if (normalized.includes("..")) {
    throw new Error(
      "Skill write guard: path traversal is not allowed for skill prompt writes."
    );
  }

  for (const prefix of MATT_WRITE_FORBIDDEN_PREFIXES) {
    if (normalized.startsWith(prefix) || normalized.includes(`/${prefix}`)) {
      throw new Error(`Matt coexistence: refusing write to Matt path: ${relativePath}`);
    }
  }

  if (normalized === "CONTEXT.md" || normalized.endsWith("/CONTEXT.md")) {
    throw new Error(
      "Skill write guard: refusing write to repo root CONTEXT.md (engineering glossary)."
    );
  }

  if (!normalized.endsWith("/SKILL.md")) {
    throw new Error(
      `Skill write guard: only installed SKILL.md files may be patched. Refusing: ${relativePath}`
    );
  }
}

/**
 * @param {string} content
 * @param {{
 *   name: string,
 *   canonicalName?: string,
 *   definition: string,
 *   avoid?: string[]
 * }} term
 * @returns {string}
 */
function upsertGlossaryTerm(content, term) {
  const canonicalName = term.canonicalName || term.name;
  const entry = formatGlossaryTerm({
    name: canonicalName,
    definition: term.definition,
    avoid: term.avoid,
  });

  const existing = findGlossaryTermBlock(content, canonicalName);
  if (existing) {
    return `${content.slice(0, existing.start)}${entry}${content.slice(existing.end)}`.replace(
      /\n{3,}/g,
      "\n\n"
    );
  }

  const trimmed = content.trimEnd();
  const separator = trimmed.endsWith("\n") ? "\n" : "\n\n";
  return `${trimmed}${separator}${entry}`;
}

module.exports = {
  PRODUCT_HERO_GLOSSARY_PATH,
  MATT_WRITE_FORBIDDEN_PREFIXES,
  formatGlossaryTerm,
  hasGlossaryTerm,
  findGlossaryTermBlock,
  assertProductHeroWritePath,
  assertSkillWritePath,
  upsertGlossaryTerm,
};
