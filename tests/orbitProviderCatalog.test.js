import test from "node:test";
import assert from "node:assert/strict";
import {
  ORBIT_PROVIDER_CATALOG,
  getProviderDefinition,
  getExecutableProviderRoutes,
} from "../src/lib/orbitProviderCatalog.js";

test("catalog includes all requested Ethiopian provider categories without claiming live status", () => {
  for (const code of ["chapa", "telebirr", "mpesa_et", "licensed_bank"]) {
    const provider = getProviderDefinition(code);
    assert.ok(provider, code);
    assert.notEqual(provider.integrationState, "production_live");
  }
  assert.equal(ORBIT_PROVIDER_CATALOG.length, 4);
});

test("unknown provider is not silently accepted", () => {
  assert.equal(getProviderDefinition("unknown_wallet"), null);
});

test("router returns only eligible routes with installed adapters", () => {
  const registry = { get: (code) => code === "chapa" ? {} : null };
  const assertEligibleRoute = (route) => {
    if (route.route_status !== "enabled") throw new Error("disabled");
  };
  const routes = [
    { id: "a", provider_code: "chapa", route_status: "enabled" },
    { id: "b", provider_code: "telebirr", route_status: "enabled" },
    { id: "c", provider_code: "chapa", route_status: "disabled" },
  ];
  assert.deepEqual(
    getExecutableProviderRoutes({ routes, registry, assertEligibleRoute }).map((r) => r.id),
    ["a"],
  );
});

test("router fails closed when dependencies are missing", () => {
  assert.throws(
    () => getExecutableProviderRoutes({ routes: [] }),
    /provider_router_dependencies_required/,
  );
});
