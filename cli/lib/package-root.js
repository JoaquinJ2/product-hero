const { join } = require("path");

/**
 * Resolve the package root directory (where templates/ and rules/ live).
 */
function getPackageRoot() {
  return join(__dirname, "../..");
}

module.exports = { getPackageRoot };
