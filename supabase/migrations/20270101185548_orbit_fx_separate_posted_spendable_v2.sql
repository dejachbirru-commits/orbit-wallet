-- ORBIT FX v2: bucket-specific conversion and correct ETB santim denomination.
-- Applied to production as migration 20270101185548_orbit_fx_separate_posted_spendable_v2.
alter table public.orbit_fx_conversions
  add column if not exists source_bucket text not null default 'LEGACY_MIXED';
alter table public.orbit_fx_conversions
  drop constraint if exists orbit_fx_conversions_source_bucket_check;
alter table public.orbit_fx_conversions
  add constraint orbit_fx_conversions_source_bucket_check
  check (source_bucket in ('POSTED','SPENDABLE','LEGACY_MIXED'));

create or replace function public.orbit_convert_orb_to_etb_v2(
 p_source_account_id uuid,p_destination_account_id uuid,p_orb_amount_minor bigint,
 p_source_bucket text,p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_owner uuid:=auth.uid();
 v_source public.orbit_accounts%rowtype;
 v_destination public.orbit_accounts%rowtype;
 v_bucket public.orbit_wallet_bucket_state%rowtype;
 v_has_bucket boolean:=false;
 v_orb_clearing uuid;
 v_etb_clearing uuid;
 v_posted numeric:=0;
 v_spendable numeric:=0;
 v_reserved numeric:=0;
 v_available numeric:=0;
 v_etb_amount numeric;
 v_orb_entry uuid;
 v_etb_entry uuid;
 v_conversion public.orbit_fx_conversions%rowtype;
begin
 if v_owner is null then raise exception 'authenticated_user_required' using errcode='42501'; end if;
 if p_source_account_id is null or p_destination_account_id is null
 or p_source_account_id=p_destination_account_id or p_orb_amount_minor is null or p_orb_amount_minor<=0
 or p_source_bucket is null or p_source_bucket not in ('POSTED','SPENDABLE')
 or p_idempotency_key is null or length(trim(p_idempotency_key))<16 or length(p_idempotency_key)>128 then
  raise exception 'invalid_fx_conversion_request' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('orbit-fx:'||v_owner::text,0));
 select * into v_conversion from public.orbit_fx_conversions where owner_id=v_owner and idempotency_key=p_idempotency_key;
 if found then
  if v_conversion.source_account_id<>p_source_account_id or v_conversion.destination_account_id<>p_destination_account_id
   or v_conversion.orb_amount_minor<>p_orb_amount_minor
   or (v_conversion.source_bucket<>'LEGACY_MIXED' and v_conversion.source_bucket<>p_source_bucket) then
   raise exception 'fx_idempotency_conflict' using errcode='23505';
  end if;
  return pg_catalog.jsonb_build_object('ok',true,'replay',true,'conversion_id',v_conversion.id,
   'currency_from','ORB','currency_to','ETB','rate','2.50','orb_amount_minor',v_conversion.orb_amount_minor,
   'etb_amount_minor',v_conversion.etb_amount_minor,'source_bucket',v_conversion.source_bucket,
   'orb_journal_entry_id',v_conversion.orb_journal_entry_id,'etb_journal_entry_id',v_conversion.etb_journal_entry_id,
   'status',v_conversion.status,'external_settlement',false);
 end if;
 perform 1 from public.orbit_accounts where id in (p_source_account_id,p_destination_account_id) order by id for update;
 select * into v_source from public.orbit_accounts where id=p_source_account_id and owner_id=v_owner
  and status='active' and currency_code='ORB' and account_type='personal' and account_class='liability' and normal_balance='credit';
 if not found then raise exception 'active_owned_personal_orb_wallet_required' using errcode='42501'; end if;
 select * into v_destination from public.orbit_accounts where id=p_destination_account_id and owner_id=v_owner
  and status='active' and currency_code='ETB' and account_type='personal' and account_class='liability' and normal_balance='credit';
 if not found then raise exception 'active_owned_personal_etb_wallet_required' using errcode='42501'; end if;
 select coalesce(sum(l.credit_minor::numeric-l.debit_minor::numeric),0) into v_posted
  from public.orbit_ledger_lines l join public.orbit_journal_entries j on j.id=l.entry_id
  where l.account_id=p_source_account_id and j.owner_id=v_owner and j.currency_code='ORB' and j.status='posted';
 select * into v_bucket from public.orbit_wallet_bucket_state where account_id=p_source_account_id and owner_id=v_owner for update;
 v_has_bucket:=found;
 if v_has_bucket then v_spendable:=v_bucket.spendable_verified_minor; v_reserved:=v_bucket.reserved_minor; end if;
 if v_posted<0 or v_spendable<0 or v_reserved<0 or v_spendable>v_posted then
  raise exception 'source_wallet_ledger_bucket_reconciliation_failed' using errcode='23514';
 end if;
 if p_source_bucket='POSTED' then v_available:=v_posted-v_spendable;
 else v_available:=v_spendable-v_reserved; end if;
 if p_orb_amount_minor::numeric>v_available then raise exception 'insufficient_orb_balance' using errcode='23514'; end if;
 -- ORB whole units -> ETB santim: 1 ORB = 250 santim.
 v_etb_amount:=p_orb_amount_minor::numeric*250;
 if v_etb_amount<=0 or v_etb_amount>9223372036854775807 then raise exception 'fx_result_out_of_range' using errcode='22003'; end if;
 if p_source_bucket='SPENDABLE' then
  if not v_has_bucket then raise exception 'spendable_bucket_not_initialized' using errcode='23514'; end if;
  update public.orbit_wallet_bucket_state set spendable_verified_minor=spendable_verified_minor-p_orb_amount_minor,
   version=version+1,updated_at=pg_catalog.now()
   where account_id=p_source_account_id and owner_id=v_owner and spendable_verified_minor-p_orb_amount_minor>=reserved_minor;
  if not found then raise exception 'reserved_spendable_balance_cannot_be_converted' using errcode='23514'; end if;
 end if;
 select id into v_orb_clearing from public.orbit_accounts where owner_id=v_owner and currency_code='ORB'
  and metadata->>'purpose'='orbit_fx_orb_clearing' limit 1 for update;
 if v_orb_clearing is null then
  insert into public.orbit_accounts(owner_id,name,account_type,currency_code,status,account_class,normal_balance,metadata)
  values(v_owner,'ORBIT Internal ORB FX Clearing','custom','ORB','active','liability','credit',
   pg_catalog.jsonb_build_object('purpose','orbit_fx_orb_clearing','external_asset',false,
   'description','Internal ledger clearing only; not an external reserve.')) returning id into v_orb_clearing;
 end if;
 select id into v_etb_clearing from public.orbit_accounts where owner_id=v_owner and currency_code='ETB'
  and metadata->>'purpose'='orbit_fx_etb_conversion_expense' limit 1 for update;
 if v_etb_clearing is null then
  insert into public.orbit_accounts(owner_id,name,account_type,currency_code,status,account_class,normal_balance,metadata)
  values(v_owner,'ORBIT Internal ETB FX Conversion Contra','custom','ETB','active','expense','debit',
   pg_catalog.jsonb_build_object('purpose','orbit_fx_etb_conversion_expense','external_asset',false,
   'description','Internal indicative conversion contra; not bank cash or reserve.')) returning id into v_etb_clearing;
 end if;
 insert into public.orbit_journal_entries(owner_id,reference,description,currency_code,status)
 values(v_owner,'ORB-FX:'||pg_catalog.md5(p_idempotency_key)||':ORB',
  'Internal ORB-to-ETB conversion at 1 ORB = 2.50 ETB; source bucket '||p_source_bucket||'.','ORB','draft')
 returning id into v_orb_entry;
 insert into public.orbit_ledger_lines(entry_id,account_id,debit_minor,credit_minor,memo)
 values(v_orb_entry,p_source_account_id,p_orb_amount_minor,0,'ORB source debit: '||p_source_bucket),
 (v_orb_entry,v_orb_clearing,0,p_orb_amount_minor,'Internal ORB FX clearing; no external reserve implied');
 update public.orbit_journal_entries set status='posted',posted_at=pg_catalog.now() where id=v_orb_entry and owner_id=v_owner and status='draft';
 insert into public.orbit_journal_entries(owner_id,reference,description,currency_code,status)
 values(v_owner,'ORB-FX:'||pg_catalog.md5(p_idempotency_key)||':ETB',
  'Internal ORB-to-ETB conversion at 1 ORB = 2.50 ETB; ETB credit in santim. Not external settlement.','ETB','draft')
 returning id into v_etb_entry;
 insert into public.orbit_ledger_lines(entry_id,account_id,debit_minor,credit_minor,memo)
 values(v_etb_entry,v_etb_clearing,v_etb_amount::bigint,0,'Internal ETB conversion contra; not cash'),
 (v_etb_entry,p_destination_account_id,0,v_etb_amount::bigint,'ETB posted wallet credit; santim');
 update public.orbit_journal_entries set status='posted',posted_at=pg_catalog.now() where id=v_etb_entry and owner_id=v_owner and status='draft';
 insert into public.orbit_fx_conversions(owner_id,idempotency_key,source_account_id,destination_account_id,
  orb_amount_minor,etb_amount_minor,fx_rate,orb_journal_entry_id,etb_journal_entry_id,status,external_settlement,source_bucket)
 values(v_owner,p_idempotency_key,p_source_account_id,p_destination_account_id,p_orb_amount_minor,
  v_etb_amount::bigint,2.5,v_orb_entry,v_etb_entry,'INTERNAL_LEDGER_POSTED',false,p_source_bucket)
 returning * into v_conversion;
 return pg_catalog.jsonb_build_object('ok',true,'replay',false,'conversion_id',v_conversion.id,
  'currency_from','ORB','currency_to','ETB','rate','2.50','orb_amount_minor',p_orb_amount_minor,
  'etb_amount_minor',v_etb_amount::bigint,'source_bucket',p_source_bucket,
  'orb_journal_entry_id',v_orb_entry,'etb_journal_entry_id',v_etb_entry,
  'status','INTERNAL_LEDGER_POSTED','external_settlement',false,'etb_bucket_status','POSTED_NOT_SPENDABLE',
  'note','Internal ledger conversion only; not bank cash, verified reserves, or external settlement.');
end;
$$;
revoke all on function public.orbit_convert_orb_to_etb_v2(uuid,uuid,bigint,text,text) from public,anon;
grant execute on function public.orbit_convert_orb_to_etb_v2(uuid,uuid,bigint,text,text) to authenticated;
create or replace function public.orbit_convert_orb_to_etb(uuid,uuid,bigint,text)
returns jsonb language sql security definer set search_path=''
as $$ select public.orbit_convert_orb_to_etb_v2($1,$2,$3,'POSTED',$4); $$;
revoke all on function public.orbit_convert_orb_to_etb(uuid,uuid,bigint,text) from public,anon;
grant execute on function public.orbit_convert_orb_to_etb(uuid,uuid,bigint,text) to authenticated;
