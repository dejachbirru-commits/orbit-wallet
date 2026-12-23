-- Autonomous velocity controls for member-to-member ORB transfers.
-- The trigger is evaluated inside the ledger posting transaction, so direct RPC
-- calls and alternate clients receive the same server-side protection.

create or replace function orbit_private.guard_orbit_transfer_velocity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_recent_count integer := 0;
  v_daily_count integer := 0;
  v_summary text;
begin
  if tg_op <> 'UPDATE'
     or old.status = 'posted'
     or new.status <> 'posted'
     or new.currency_code <> 'ORB'
     or new.reference not like 'ORB-XFER:%'
     or new.owner_id is null
     or new.owner_id is distinct from auth.uid()
  then
    return new;
  end if;

  -- Serialize this member's postings so parallel requests cannot race past
  -- the velocity thresholds.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('orbit-transfer-velocity:' || new.owner_id::text, 0)
  );

  select count(*)::integer
    into v_recent_count
  from public.orbit_journal_entries e
  where e.owner_id = new.owner_id
    and e.currency_code = 'ORB'
    and e.status = 'posted'
    and e.reference like 'ORB-XFER:%'
    and e.created_at >= pg_catalog.now() - interval '10 minutes';

  select count(*)::integer
    into v_daily_count
  from public.orbit_journal_entries e
  where e.owner_id = new.owner_id
    and e.currency_code = 'ORB'
    and e.status = 'posted'
    and e.reference like 'ORB-XFER:%'
    and e.created_at >= pg_catalog.now() - interval '24 hours';

  -- Conservative starter policy: at most 5 transfers per 10 minutes and
  -- 30 transfers per rolling 24 hours. Existing posted transfers are counted;
  -- idempotent retries return before reaching this trigger.
  if v_recent_count >= 5 then
    raise exception using
      errcode = 'P0001',
      message = 'ORBIT security hold: transfer velocity limit reached. Wait before trying another transfer.';
  end if;

  if v_daily_count >= 30 then
    raise exception using
      errcode = 'P0001',
      message = 'ORBIT security hold: daily transfer limit reached. Please try again later.';
  end if;

  -- Persist an early-warning incident on the transaction that reaches the
  -- warning threshold. The next request is blocked by the checks above.
  if v_recent_count >= 4 or v_daily_count >= 24 then
    v_summary := 'Automated transfer-velocity warning: this account is approaching its ORB transfer limit.';
    if not exists (
      select 1
      from public.orbit_security_events s
      where s.user_id = new.owner_id
        and s.event_type = 'account_protection'
        and s.details ->> 'control' = 'orb_transfer_velocity'
        and s.created_at >= pg_catalog.now() - interval '10 minutes'
    ) then
      insert into public.orbit_security_events
        (user_id, event_type, severity, summary, details)
      values
        (
          new.owner_id,
          'account_protection',
          'high',
          v_summary,
          pg_catalog.jsonb_build_object(
            'control', 'orb_transfer_velocity',
            'recent_transfers_10m', v_recent_count + 1,
            'transfers_24h', v_daily_count + 1,
            'policy', pg_catalog.jsonb_build_object(
              'max_transfers_10m', 5,
              'max_transfers_24h', 30
            ),
            'automated_action', 'warning'
          )
        );
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function orbit_private.guard_orbit_transfer_velocity() from public;
revoke all on function orbit_private.guard_orbit_transfer_velocity() from anon;
revoke all on function orbit_private.guard_orbit_transfer_velocity() from authenticated;

drop trigger if exists orbit_guard_transfer_velocity on public.orbit_journal_entries;
create trigger orbit_guard_transfer_velocity
before update of status on public.orbit_journal_entries
for each row
execute function orbit_private.guard_orbit_transfer_velocity();
