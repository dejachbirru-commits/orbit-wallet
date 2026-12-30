create table if not exists public.orbit_settlement_proof_signers (
 signer_code text primary key, issuer_name text not null, source_type text not null, public_key_jwk jsonb not null,
 independent_of_payout_provider boolean not null default false, enabled boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint orbit_settlement_signer_code_chk check(signer_code ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
 constraint orbit_settlement_signer_source_chk check(source_type in ('bank_statement','bank_api','regulated_settlement_network','licensed_payment_institution'))
);
create table if not exists public.orbit_independent_settlement_proofs (
 id uuid primary key default gen_random_uuid(), signer_code text not null references public.orbit_settlement_proof_signers(signer_code),
 proof_id text not null, redemption_request_id uuid not null references public.orbit_redemption_requests(id),
 payout_attempt_id uuid not null references public.orbit_payout_execution_attempts(id), provider_code text not null,
 provider_reference text not null, amount_minor bigint not null check(amount_minor>0), currency_code text not null check(currency_code='ETB'),
 beneficiary_fingerprint text not null, issued_at timestamptz not null, settlement_status text not null check(settlement_status='SETTLED'),
 signature_base64url text not null, canonical_payload_sha256 text not null, signed_payload jsonb not null,
 verification_status text not null default 'verified' check(verification_status in ('verified','rejected','revoked')),
 verified_at timestamptz not null default now(), created_at timestamptz not null default now(),
 unique(signer_code,proof_id), unique(payout_attempt_id), unique(provider_code,provider_reference)
);
alter table public.orbit_settlement_proof_signers enable row level security;
alter table public.orbit_independent_settlement_proofs enable row level security;
revoke all on public.orbit_settlement_proof_signers from anon,authenticated;
revoke all on public.orbit_independent_settlement_proofs from anon,authenticated;
grant select,insert,update,delete on public.orbit_settlement_proof_signers to service_role;
grant select,insert,update,delete on public.orbit_independent_settlement_proofs to service_role;
create or replace function public.orbit_record_independent_settlement_proof(
 p_signer_code text,p_proof_id text,p_redemption_request_id uuid,p_payout_attempt_id uuid,p_provider_code text,
 p_provider_reference text,p_amount_minor bigint,p_currency_code text,p_beneficiary_fingerprint text,
 p_issued_at timestamptz,p_signature_base64url text,p_canonical_payload_sha256 text,p_signed_payload jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_signer public.orbit_settlement_proof_signers%rowtype; v_attempt public.orbit_payout_execution_attempts%rowtype;
 v_request public.orbit_redemption_requests%rowtype; v_proof_id uuid;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'Settlement proof service authorization required.' using errcode='42501'; end if;
 select * into v_signer from public.orbit_settlement_proof_signers where signer_code=p_signer_code and enabled and independent_of_payout_provider;
 if not found then raise exception 'Independent settlement signer is not enabled.'; end if;
 select * into v_attempt from public.orbit_payout_execution_attempts where id=p_payout_attempt_id for update;
 if not found then raise exception 'Payout attempt not found.'; end if;
 select * into v_request from public.orbit_redemption_requests where id=p_redemption_request_id for update;
 if not found then raise exception 'Redemption request not found.'; end if;
 if v_attempt.redemption_request_id<>v_request.id or v_attempt.provider_code<>p_provider_code or
 v_attempt.provider_reference<>p_provider_reference or v_attempt.amount_minor<>p_amount_minor or
 v_attempt.currency_code<>p_currency_code or v_attempt.status<>'provider_success' or
 v_request.status<>'approved_for_settlement' or v_request.amount_minor<>p_amount_minor or
 v_request.currency_code<>p_currency_code then
 raise exception 'Proof does not match a provider-successful, treasury-approved payout.' using errcode='23514'; end if;
 if p_provider_code=p_signer_code or p_currency_code<>'ETB' or p_amount_minor<=0 then
 raise exception 'Issuer independence or settlement amount/currency check failed.' using errcode='23514'; end if;
 if p_issued_at>now()+interval '2 minutes' or p_issued_at<now()-interval '7 days' then
 raise exception 'Proof timestamp outside accepted window.' using errcode='23514'; end if;
 insert into public.orbit_independent_settlement_proofs(signer_code,proof_id,redemption_request_id,payout_attempt_id,
 provider_code,provider_reference,amount_minor,currency_code,beneficiary_fingerprint,issued_at,settlement_status,
 signature_base64url,canonical_payload_sha256,signed_payload,verification_status)
 values(p_signer_code,p_proof_id,p_redemption_request_id,p_payout_attempt_id,p_provider_code,p_provider_reference,
 p_amount_minor,p_currency_code,p_beneficiary_fingerprint,p_issued_at,'SETTLED',p_signature_base64url,
 p_canonical_payload_sha256,p_signed_payload,'verified') returning id into v_proof_id;
 update public.orbit_payout_execution_attempts set status='settlement_proven',verified_at=now(),updated_at=now(),
 provider_message='Independent settlement proof verified: '||p_signer_code where id=v_attempt.id and status='provider_success';
 if not found then raise exception 'Payout attempt changed during proof acceptance.'; end if;
 update public.orbit_redemption_requests set status='settlement_proven',
 status_reason='Independently signed settlement proof verified by '||p_signer_code,settled_at=now(),updated_at=now()
 where id=v_request.id and status='approved_for_settlement';
 if not found then raise exception 'Redemption request changed during proof acceptance.'; end if;
 return jsonb_build_object('status','settlement_proven','proof_id',v_proof_id,'redemption_request_id',v_request.id,
 'payout_attempt_id',v_attempt.id,'provider_reference',p_provider_reference,'independent_signer',p_signer_code,'ledger_posted',false);
end; $$;
revoke all on function public.orbit_record_independent_settlement_proof(text,text,uuid,uuid,text,text,bigint,text,text,timestamptz,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.orbit_record_independent_settlement_proof(text,text,uuid,uuid,text,text,bigint,text,text,timestamptz,text,text,jsonb) to service_role;