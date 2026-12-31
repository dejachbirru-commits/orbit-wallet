-- Atomic, service-role-only wallet-link challenge consumption.
create or replace function public.orbit_consume_wallet_link_phone_otp(
  p_owner_id uuid, p_link_id uuid, p_expected_hash text
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare c public.orbit_wallet_link_challenges%rowtype; v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then raise exception 'service role required' using errcode='42501'; end if;
  select * into c from public.orbit_wallet_link_challenges
   where owner_id=p_owner_id and link_id=p_link_id and consumed_at is null
   order by created_at desc limit 1 for update;
  if not found or c.expires_at <= v_now or c.attempts >= 5 then
    return jsonb_build_object('ok',false,'reason','challenge_missing_expired_or_locked');
  end if;
  if c.phone_code_hash is distinct from p_expected_hash then
    update public.orbit_wallet_link_challenges set attempts=least(attempts+1,5) where id=c.id;
    return jsonb_build_object('ok',false,'reason','invalid_otp');
  end if;
  update public.orbit_wallet_links set phone_verified_at=v_now,updated_at=v_now
   where id=p_link_id and owner_id=p_owner_id and status='PENDING';
  if not found then return jsonb_build_object('ok',false,'reason','pending_link_not_found'); end if;
  update public.orbit_wallet_link_challenges set attempts=5 where id=c.id;
  update public.orbit_wallet_links set status='VERIFIED',verified_at=v_now,updated_at=v_now
   where id=p_link_id and owner_id=p_owner_id and phone_verified_at is not null and telegram_verified_at is not null;
  return jsonb_build_object('ok',true,'status','PHONE_VERIFIED');
end;
$$;

create or replace function public.orbit_consume_wallet_link_telegram_token(
  p_owner_id uuid, p_token_hash text, p_telegram_user_id bigint
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare c public.orbit_wallet_link_challenges%rowtype; v_link public.orbit_wallet_links%rowtype; v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then raise exception 'service role required' using errcode='42501'; end if;
  if p_telegram_user_id is null or p_telegram_user_id <= 0 then return jsonb_build_object('ok',false,'reason','telegram_user_invalid'); end if;
  select * into c from public.orbit_wallet_link_challenges
   where telegram_code_hash=p_token_hash and consumed_at is null
   order by created_at desc limit 1 for update;
  if not found or c.expires_at <= v_now then return jsonb_build_object('ok',false,'reason','telegram_token_invalid_or_expired'); end if;
  select * into v_link from public.orbit_wallet_links
   where id=c.link_id and owner_id=p_owner_id and owner_id=c.owner_id and status='PENDING' for update;
  if not found then return jsonb_build_object('ok',false,'reason','pending_link_not_found'); end if;
  update public.orbit_wallet_links set telegram_user_id=p_telegram_user_id,telegram_verified_at=v_now,updated_at=v_now
   where id=v_link.id and owner_id=p_owner_id;
  update public.orbit_wallet_links set status='VERIFIED',verified_at=v_now,updated_at=v_now
   where id=v_link.id and owner_id=p_owner_id and phone_verified_at is not null;
  update public.orbit_wallet_link_challenges set consumed_at=v_now where id=c.id and consumed_at is null;
  if not found then raise exception 'telegram token concurrently consumed' using errcode='40001'; end if;
  return jsonb_build_object('ok',true,'status','TELEGRAM_VERIFIED','link_id',v_link.id);
end;
$$;

revoke all on function public.orbit_consume_wallet_link_phone_otp(uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.orbit_consume_wallet_link_telegram_token(uuid,text,bigint) from public, anon, authenticated;
grant execute on function public.orbit_consume_wallet_link_phone_otp(uuid,uuid,text) to service_role;
grant execute on function public.orbit_consume_wallet_link_telegram_token(uuid,text,bigint) to service_role;
