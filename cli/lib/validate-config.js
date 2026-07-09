const { readFileSync, existsSync } = require("fs");
const { join } = require("path");
const Ajv = require("ajv");
const { getPackageRoot } = require("./package-root");

let _validate = null;

/**
 * Load and compile the Product Hero config JSON Schema.
 * @returns {import("ajv").ValidateFunction}
 */
function getValidator() {
  if (_validate) {
    return _validate;
  }

  const packageRoot = getPackageRoot();
  const schemaPath = join(packageRoot, "schemas", "product-hero.config.schema.json");
  const schema = JSON.parse(readFileSync(schemaPath, "utf8"));

  const ajv = new Ajv({ allErrors: true, strict: false });
  _validate = ajv.compile(schema);
  return _validate;
}

/**
 * Format AJV errors into readable English field-level messages.
 * @param {import("ajv").ErrorObject[] | null | undefined} errors
 * @returns {string[]}
 */
function formatAjvErrors(errors) {
  if (!errors || errors.length === 0) {
    return [];
  }

  return errors.map((err) => {
    const path = err.instancePath
      ? err.instancePath.replace(/^\//, "").replace(/\//g, ".")
      : "(root)";

    if (err.keyword === "required") {
      const missing = err.params?.missingProperty;
      const field = path === "(root)" ? missing : `${path}.${missing}`;
      return `${field}: is required`;
    }

    if (err.keyword === "enum") {
      const allowed = (err.params?.allowedValues || []).join(", ");
      return `${path}: must be one of [${allowed}]`;
    }

    if (err.keyword === "type") {
      return `${path}: must be ${err.params?.type}`;
    }

    return `${path}: ${err.message || "is invalid"}`;
  });
}

/**
 * Validate a parsed config object against the schema.
 * @param {unknown} config
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateConfig(config) {
  const validate = getValidator();
  const valid = validate(config);

  return {
    valid: Boolean(valid),
    errors: valid ? [] : formatAjvErrors(validate.errors),
  };
}

/**
 * Read and validate a config file.
 * @param {string} configPath - Absolute or relative path to product-hero.config.json
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateConfigFile(configPath) {
  if (!existsSync(configPath)) {
    return {
      valid: false,
      errors: [`Config file not found: ${configPath}`],
    };
  }

  let config;
  try {
    config = JSON.parse(readFileSync(configPath, "utf8"));
  } catch (err) {
    return {
      valid: false,
      errors: [`Invalid JSON in ${configPath}: ${err.message}`],
    };
  }

  return validateConfig(config);
}

module.exports = {
  validateConfig,
  validateConfigFile,
  formatAjvErrors,
  getValidator,
};
