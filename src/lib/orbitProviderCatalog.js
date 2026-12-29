/**
 * ORBIT Universal Provider Catalog.
 *
 * Provider presence in this catalog means "supported integration target",
 * not that a production connection, contract, route, or payout capability exists.
 * Secrets and provider-specific credentials must remain server-side.
 */

export const ORBIT_PROVIDER_CATALOG = Object.freeze([
  Object.freeze({
    providerCode: "chapa",
    displayName: "Chapa",
    market: "ET",
    currencies: ["ETB"],
    payoutMethods: ["mobile_money", "bank_transfer"],
    integrationState: "adapter_present_route_unverified",
    credentialNames: ["CHAPA_SECRET_KEY"],
    documentationRequired: true,
  }),
  Object.freeze({
    providerCode: "telebirr",
    displayName: "Telebirr",
    market: "ET",
    currencies: ["ETB"],
    payoutMethods: ["mobile_money"],
    integrationState: "provider_spec_and_contract_required",
    credentialNames: ["TELEBIRR_CLIENT_ID", "TELEBIRR_CLIENT_SECRET"],
    documentationRequired: true,
  }),
  Object.freeze({
    providerCode: "mpesa_et",
    displayName: "M-PESA Ethiopia",
    market: "ET",
    currencies: ["ETB"],
    payoutMethods: ["mobile_money"],
    integrationState: "provider_spec_and_contract_required",
    credentialNames: ["MPESA_ET_CLIENT_ID", "MPESA_ET_CLIENT_SECRET"],
    documentationRequired: true,
  }),
  Object.freeze({
    providerCode: "licensed_bank",
    displayName: "Licensed bank connector",
    market: "ET",
    currencies: ["ETB"],
    payoutMethods: ["bank_transfer"],
    integrationState: "institution_specific_spec_and_contract_required",
    credentialNames: [],
    documentationRequired: true,
  }),
]);

export function getProviderDefinition(providerCode) {
  return ORBIT_PROVIDER_CATALOG.find((provider) => provider.providerCode === providerCode) || null;
}

/**
 * Return only routes that pass the transfer engine's eligibility gates and
 * have an installed adapter. This is a routing decision, not a settlement claim.
 */
export function getExecutableProviderRoutes({ routes = [], registry, assertEligibleRoute }) {
  if (!registry || typeof registry.get !== "function" || typeof assertEligibleRoute !== "function") {
    throw new Error("provider_router_dependencies_required");
  }

  return routes.filter((route) => {
    try {
      assertEligibleRoute(route);
      return Boolean(registry.get(route.provider_code));
    } catch {
      return false;
    }
  });
}
