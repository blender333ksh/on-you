-- A-2 여행 공통 환율 변경 감사 로그 확장 (멱등 실행 가능)

-- 1. audit_logs.entity_type에 'trip' 추가
alter table public.audit_logs
  drop constraint if exists audit_logs_entity_type_check;

alter table public.audit_logs
  add constraint audit_logs_entity_type_check
  check (entity_type in ('schedule', 'expense', 'trip'));

-- 2. trips.default_rates가 실제로 변경될 때만 감사 로그 기록
create or replace function public.record_trip_rates_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (old.default_rates is distinct from new.default_rates) then
    insert into public.audit_logs (
      trip_id, entity_type, entity_id, action, actor_id, before_data, after_data
    ) values (
      new.id,
      'trip',
      new.id,
      'UPDATE',
      auth.uid(),
      jsonb_build_object('default_rates', old.default_rates),
      jsonb_build_object('default_rates', new.default_rates)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_audit_trip_rates on public.trips;
create trigger trg_audit_trip_rates
  after update of default_rates on public.trips
  for each row execute function public.record_trip_rates_audit_log();
