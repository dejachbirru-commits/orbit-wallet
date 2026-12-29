/**
 * ORBIT Adaptive Protocol Compiler (OAPC)
 *
 * Converts a provider-supplied OpenAPI 3.x JSON document into a validated,
 * reviewable connector manifest. It deliberately does NOT execute provider
 * code, fetch arbitrary URLs, or turn a manifest into a live route.
 *
 * Required operation extension:
 *   x-orbit-role: "quote" | "submit" | "verify"
 *
 * Production activation still requires human review, provider authorization,
 * server-side credentials, route compliance gates and settlement testing.
 */

const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete"]);
const ORBIT_ROLES = new Set(["quote", "submit", "verify"]);
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

function fail(code) {
  throw new Error(code);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateServerUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail("provider_server_url_invalid");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    fail("provider_server_url_must_be_https_without_embedded_credentials");
  }
  if (url.hostname === "localhost" || url.hostname.endsWith(".localhost") ||
      url.hostname === "127.0.0.1" || url.hostname === "::1") {
    fail("provider_server_url_not_public");
  }
  return url.origin + url.pathname.replace(/\/$/, "");
}

function operationSecurity(operation, rootSecurity, rootSecuritySchemes) {
  const security = operation.security ?? rootSecurity ?? [];
  if (!Array.isArray(security) || security.length === 0) {
    fail("provider_operation_security_missing");
  }
  return security.map((requirement) => {
    if (!isPlainObject(requirement) || Object.keys(requirement).length === 0) {
      fail("provider_security_requirement_invalid");
    }
    const names = Object.keys(requirement);
    for (const name of names) {
      if (!Object.prototype.hasOwnProperty.call(rootSecuritySchemes || {}, name)) {
        fail("provider_security_scheme_undefined");
      }
      const scopes = requirement[name];
      if (!Array.isArray(scopes) || scopes.some((scope) => typeof scope !== "string")) {
        fail("provider_security_scopes_invalid");
      }
    }
    return names.sort();
  });
}

/**
 * @param {object|string} input OpenAPI JSON object or JSON string.
 * @param {{providerCode:string, allowedHosts?:string[]}} options
 */
export function compileProviderSpecification(input, options = {}) {
  let spec = input;
  if (typeof input === "string") {
    try {
      spec = JSON.parse(input);
    } catch {
      fail("provider_spec_json_invalid");
    }
  }

  if (!isPlainObject(spec) || !/^3\.(0|1)\./.test(String(spec.openapi || ""))) {
    fail("openapi_3_spec_required");
  }
  const providerCode = options.providerCode;
  if (typeof providerCode !== "string" || !SAFE_NAME.test(providerCode)) {
    fail("provider_code_invalid");
  }
  if (!isPlainObject(spec.components?.securitySchemes)) {
    fail("provider_security_schemes_required");
  }
  if (!isPlainObject(spec.paths) || Object.keys(spec.paths).length === 0) {
    fail("provider_paths_required");
  }

  const servers = Array.isArray(spec.servers) ? spec.servers : [];
  if (servers.length === 0) fail("provider_server_required");
  const serverOrigins = [...new Set(servers.map((server) => validateServerUrl(server?.url)))];
  const allowedHosts = options.allowedHosts;
  if (Array.isArray(allowedHosts) && allowedHosts.length > 0) {
    const allowed = new Set(allowedHosts.map((host) => String(host).toLowerCase()));
    for (const server of servers) {
      const hostname = new URL(server.url).hostname.toLowerCase();
      if (!allowed.has(hostname)) fail("provider_server_host_not_allowlisted");
    }
  }

  const operations = [];
  const roleCounts = { quote: 0, submit: 0, verify: 0 };
  for (const [path, pathItem] of Object.entries(spec.paths)) {
    if (!path.startsWith("/") || path.includes("..") || !isPlainObject(pathItem)) {
      fail("provider_path_invalid");
    }
    for (const [method, operation] of Object.entries(pathItem)) {
      if (!HTTP_METHODS.has(method)) continue;
      if (!isPlainObject(operation)) fail("provider_operation_invalid");
      const role = operation["x-orbit-role"];
      if (!ORBIT_ROLES.has(role)) continue;
      if (!SAFE_NAME.test(String(operation.operationId || ""))) {
        fail("provider_operation_id_required");
      }
      const security = operationSecurity(operation, spec.security, spec.components.securitySchemes);
      roleCounts[role] += 1;
      operations.push(Object.freeze({
        role,
        operationId: operation.operationId,
        method: method.toUpperCase(),
        path,
        security,
        hasRequestBody: Boolean(operation.requestBody),
        responseCodes: Object.keys(operation.responses || {}).sort(),
      }));
    }
  }

  for (const role of ORBIT_ROLES) {
    if (roleCounts[role] !== 1) fail(`provider_role_must_be_defined_once:${role}`);
  }

  const schemeNames = Object.keys(spec.components.securitySchemes).sort();
  return Object.freeze({
    manifestVersion: 1,
    providerCode,
    specificationVersion: spec.openapi,
    serverOrigins,
    securitySchemeNames: schemeNames,
    operations: Object.freeze(operations.sort((a, b) => a.role.localeCompare(b.role))),
    generatedAt: new Date().toISOString(),
    activationState: "manifest_only_requires_review",
    liveExecutionEnabled: false,
  });
}

export function assertManifestNotLive(manifest) {
  if (!manifest || manifest.activationState !== "manifest_only_requires_review" ||
      manifest.liveExecutionEnabled !== false) {
    fail("provider_manifest_activation_state_invalid");
  }
  return true;
}
