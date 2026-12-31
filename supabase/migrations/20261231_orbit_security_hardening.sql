-- ORBIT security hardening: keep internal coordination, reserve, proof and challenge tables service-only.
-- Existing RLS/no-policy posture already denies client access; make the privilege boundary explicit.
DO $$
DECLARE
  t text;
  internal_tables text[] := ARRAY[
    'orbit_economy_controls','orbit_etb_reserve_verifications','orbit_execution_coordinations',
    'orbit_execution_events','orbit_external_transfer_events','orbit_governance_assessments',
    'orbit_governance_controls','orbit_inbound_payment_events','orbit_independent_settlement_proofs',
    'orbit_issuance_approvals','orbit_issuance_approver_roles','orbit_issuance_audit',
    'orbit_issuance_control','orbit_issuance_requests','orbit_merchant_approver_roles',
    'orbit_merchants','orbit_payout_execution_attempts','orbit_reserve_assets',
    'orbit_self_authorization_events','orbit_settlement_proof_signers','orbit_shopify_integrations',
    'orbit_shopify_oauth_states','orbit_transfer_quotes','orbit_wallet_link_challenges',
    'orbit_x1_nonces','orbit_x1_transfer_authorizations'
  ];
BEGIN
  FOREACH t IN ARRAY internal_tables LOOP
    IF to_regclass(format('public.%I', t)) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    END IF;
  END LOOP;
END $$;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL PRIVILEGES ON TABLES FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.orbit_post_journal_entry(uuid,jsonb) IS
'Authenticated owner-scoped draft posting only; rejects generic ORB and all manual ETB journal posting.';
COMMENT ON FUNCTION public.orbit_transfer_etb(uuid,uuid,bigint,text,text) IS
'Authenticated owner-scoped internal ETB ledger transfer; does not perform external settlement.';
COMMENT ON FUNCTION public.orbit_transfer_orb(uuid,uuid,bigint,text,text) IS
'Authenticated owner-scoped internal ORB transfer; requires enabled economy controls and sufficient posted ledger balance.';
