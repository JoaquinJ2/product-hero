/**
 * Resolve dotted config paths like "vocabulary.spec_document_name".
 * @param {Record<string, unknown>} config
 * @param {string} path
 * @returns {string | undefined}
 */
function getConfigValue(config, path) {
  const parts = path.split(".");
  let current = config;

  for (const part of parts) {
    if (current == null || typeof current !== "object" || !(part in current)) {
      return undefined;
    }
    current = current[part];
  }

  if (current == null) {
    return undefined;
  }

  return String(current);
}

/**
 * Replace {{dotted.path}} tokens using product-hero.config.json values.
 * @param {string} template
 * @param {Record<string, unknown>} config
 * @returns {string}
 */
function interpolate(template, config) {
  return template.replace(/\{\{([^}]+)\}\}/g, (match, rawPath) => {
    const path = rawPath.trim();
    const value = getConfigValue(config, path);
    return value === undefined ? match : value;
  });
}

module.exports = {
  interpolate,
  getConfigValue,
};
