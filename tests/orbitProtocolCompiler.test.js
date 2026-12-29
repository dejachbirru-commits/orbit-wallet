import test from "node:test";
import assert from "node:assert/strict";
import { compileProviderSpecification, assertManifestNotLive } from "../src/lib/orbitProtocolCompiler.js";

function spec(overrides = {}) {
  return {
    openapi: "3.1.0",
    servers: [{ url: "https://api.provider.example/v1" }],
    security: [{ bearerAuth: [] }],
    components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } } },
    paths: {
      "/quote": { post: { operationId: "createQuote", "x-orbit-role": "quote", responses: { 200: { description: "ok" } } } },
      "/payout": { post: { operationId: "submitPayout", "x-orbit-role": "submit", responses: { 202: { description: "accepted" } } } },
      "/payout/{id}": { get: { operationId: "verifyPayout", "x-orbit-role": "verify", responses: { 200: { description: "ok" } } } }
    },
    ...overrides
  };
}

test("compiles an OpenAPI document into a review-only manifest", () => {
  const manifest = compileProviderSpecification(spec(), {
    providerCode: "test_provider",
    allowedHosts: ["api.provider.example"]
  });
  assert.deepEqual(manifest.operations.map((x) => x.role), ["quote", "submit", "verify"]);
  assert.equal(manifest.liveExecutionEnabled, false);
  assert.equal(manifest.activationState, "manifest_only_requires_review");\n  assert.deepEqual(manifest.serverOrigins, ["https://api.provider.example/v1"]);
  assert.equal(assertManifestNotLive(manifest), true);
});

test("rejects non-HTTPS provider endpoints", () => {
  const input = spec({ servers: [{ url: "http://api.provider.example" }] });
  assert.throws(() => compileProviderSpecification(input, { providerCode: "provider" }), /must_be_https/);
});

test("rejects hosts outside explicit allowlist", () => {
  assert.throws(() => compileProviderSpecification(spec(), {
    providerCode: "provider",
    allowedHosts: ["other.example"]
  }), /host_not_allowlisted/);
});

test("rejects a spec without declared authentication", () => {
  const input = spec({ security: [] });
  assert.throws(() => compileProviderSpecification(input, { providerCode: "provider" }), /security_missing/);
});

test("requires exactly one operation for each ORBIT lifecycle role", () => {
  const input = spec({ paths: { "/quote": { post: { operationId: "createQuote", "x-orbit-role": "quote", responses: { 200: {} } } } } });
  assert.throws(() => compileProviderSpecification(input, { providerCode: "provider" }), /role_must_be_defined_once/);
});

test("rejects malformed JSON and unsupported OpenAPI versions", () => {
  assert.throws(() => compileProviderSpecification("{broken", { providerCode: "provider" }), /json_invalid/);
  assert.throws(() => compileProviderSpecification({ openapi: "2.0" }, { providerCode: "provider" }), /openapi_3_spec_required/);
});

test("rejects embedded credentials and local endpoints", () => {
  assert.throws(() => compileProviderSpecification(spec({
    servers: [{ url: "https://user:pass@api.provider.example/v1" }]
  }), { providerCode: "provider" }), /without_embedded_credentials/);
  assert.throws(() => compileProviderSpecification(spec({
    servers: [{ url: "https://localhost/v1" }]
  }), { providerCode: "provider" }), /not_public/);
});

test("rejects operations referencing undefined security schemes", () => {
  const input = spec({ security: [{ missingAuth: [] }] });
  assert.throws(() => compileProviderSpecification(input, { providerCode: "provider" }), /security_scheme_undefined/);
});
