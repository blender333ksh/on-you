-- ==============================================================================
-- on-you (잘먹었다) Supabase PostgreSQL Schema, RLS, Audit Triggers & Storage
-- Supabase 대시보드 > SQL Editor에 전체 복사 후 Run 하세요.
-- ==============================================================================

create extension if not exists "pgcrypto";

-- 1. 여행 정보 테이블
create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  trip_code text not null unique,
  title text not null,
  start_date date not null,
  end_date date not null,
  default_rates jsonb not null default '{"KRW": 1, "TWD": 44, "USD": 1400}'::jsonb,
  created_at timestamptz not null default now()
);

-- 2. 멤버 테이블 (auth.users.id와 1:1 매핑)
create table if not exists public.members (
  id uuid primary key references auth.users(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  name text not null,
  bank_info text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. 일정 및 여행 기록 통합 테이블 (트리플 타임라인 카드)
create table if not exists public.schedules (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  travel_date date not null,
  start_time text,
  end_time text,
  title text not null,
  category text not null default 'etc'
    check (category in ('restaurant', 'cafe', 'hotel', 'sightseeing', 'transport', 'flight', 'etc')),
  address text not null default '',
  google_place_id text,
  google_maps_url text not null default '',
  google_photo_name text,
  memo text not null default '',
  image_paths text[] not null default '{}',
  sort_order integer not null default 0,
  is_locked boolean not null default false,
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. 가계부 및 정산 테이블 (복수 결제자 + 선택 이용자 + 직접 입력 지원)
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  schedule_id uuid references public.schedules(id) on delete set null,
  title text not null,
  amount numeric(12, 2) not null check (amount >= 0),
  currency text not null default 'TWD' check (currency in ('TWD', 'KRW', 'USD')),
  exchange_rate numeric(10, 4) not null check (exchange_rate > 0),
  amount_krw integer not null check (amount_krw >= 0),
  split_mode text not null default 'equal' check (split_mode in ('equal', 'custom')),
  splits jsonb not null default '{}'::jsonb,
  memo text not null default '',
  paid_at timestamptz not null default now(),
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. 항목별 수정 역사 (Audit Log)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  entity_type text not null check (entity_type in ('schedule', 'expense', 'trip')),
  entity_id uuid not null,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  actor_id uuid references public.members(id) on delete set null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_schedules_trip_date on public.schedules (trip_id, travel_date, start_time);
create index if not exists idx_expenses_trip_paid on public.expenses (trip_id, paid_at desc);
create index if not exists idx_expenses_schedule on public.expenses (schedule_id);
create index if not exists idx_audit_logs_entity on public.audit_logs (entity_id, created_at desc);
create index if not exists idx_audit_logs_trip on public.audit_logs (trip_id, created_at desc);

-- 6. 현재 로그인 유저가 소속된 trip_id 반환 헬퍼 (RLS용)
create or replace function public.current_member_trip_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select trip_id
  from public.members
  where id = auth.uid()
    and is_active = true
  limit 1;
$$;

-- 7. updated_at 자동 갱신 트리거
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_schedules_updated_at on public.schedules;
create trigger trg_schedules_updated_at
  before update on public.schedules
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_expenses_updated_at on public.expenses;
create trigger trg_expenses_updated_at
  before update on public.expenses
  for each row execute function public.handle_updated_at();

-- 8. 수정 역사 자동 기록 트리거 (위변조 방지를 위해 SECURITY DEFINER로 삽입)
create or replace function public.record_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entity_type text := tg_argv[0];
begin
  if (tg_op = 'INSERT') then
    insert into public.audit_logs (
      trip_id, entity_type, entity_id, action, actor_id, before_data, after_data
    ) values (
      new.trip_id, v_entity_type, new.id, 'INSERT', auth.uid(), null, to_jsonb(new)
    );
    return new;
  elsif (tg_op = 'UPDATE') then
    insert into public.audit_logs (
      trip_id, entity_type, entity_id, action, actor_id, before_data, after_data
    ) values (
      new.trip_id, v_entity_type, new.id, 'UPDATE', auth.uid(), to_jsonb(old), to_jsonb(new)
    );
    return new;
  elsif (tg_op = 'DELETE') then
    insert into public.audit_logs (
      trip_id, entity_type, entity_id, action, actor_id, before_data, after_data
    ) values (
      old.trip_id, v_entity_type, old.id, 'DELETE', auth.uid(), to_jsonb(old), null
    );
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_audit_schedules on public.schedules;
create trigger trg_audit_schedules
  after insert or update or delete on public.schedules
  for each row execute function public.record_audit_log('schedule');

drop trigger if exists trg_audit_expenses on public.expenses;
create trigger trg_audit_expenses
  after insert or update or delete on public.expenses
  for each row execute function public.record_audit_log('expense');

-- 9. Row Level Security (RLS) 활성화 및 멤버 전용 정책
alter table public.trips enable row level security;
alter table public.members enable row level security;
alter table public.schedules enable row level security;
alter table public.expenses enable row level security;
alter table public.audit_logs enable row level security;

-- trips 정책
drop policy if exists "trips_member_select" on public.trips;
create policy "trips_member_select" on public.trips
  for select using (id = public.current_member_trip_id());

drop policy if exists "trips_member_update" on public.trips;
create policy "trips_member_update" on public.trips
  for update using (id = public.current_member_trip_id())
  with check (id = public.current_member_trip_id());

-- members 정책
drop policy if exists "members_member_select" on public.members;
create policy "members_member_select" on public.members
  for select using (trip_id = public.current_member_trip_id());

drop policy if exists "members_member_update" on public.members;
create policy "members_member_update" on public.members
  for update using (trip_id = public.current_member_trip_id())
  with check (trip_id = public.current_member_trip_id());

-- schedules 정책 (멤버 4명 누구나 등록/수정/삭제 가능)
drop policy if exists "schedules_member_all" on public.schedules;
create policy "schedules_member_all" on public.schedules
  for all using (trip_id = public.current_member_trip_id())
  with check (trip_id = public.current_member_trip_id());

-- expenses 정책 (멤버 4명 누구나 등록/수정/삭제 가능)
drop policy if exists "expenses_member_all" on public.expenses;
create policy "expenses_member_all" on public.expenses
  for all using (trip_id = public.current_member_trip_id())
  with check (trip_id = public.current_member_trip_id());

-- audit_logs 정책 (조회 전용, 직접 수정/삭제 불가)
drop policy if exists "audit_logs_member_select" on public.audit_logs;
create policy "audit_logs_member_select" on public.audit_logs
  for select using (trip_id = public.current_member_trip_id());

-- 10. Private 사진 스토리지 버킷 및 멤버 전용 접근 정책
insert into storage.buckets (id, name, public)
values ('trip-photos', 'trip-photos', false)
on conflict (id) do nothing;

drop policy if exists "trip_photos_member_select" on storage.objects;
create policy "trip_photos_member_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'trip-photos'
    and (storage.foldername(name))[1] = public.current_member_trip_id()::text
  );

drop policy if exists "trip_photos_member_insert" on storage.objects;
create policy "trip_photos_member_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'trip-photos'
    and (storage.foldername(name))[1] = public.current_member_trip_id()::text
  );

drop policy if exists "trip_photos_member_delete" on storage.objects;
create policy "trip_photos_member_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'trip-photos'
    and (storage.foldername(name))[1] = public.current_member_trip_id()::text
  );

-- 11. 실시간 동기화(Realtime) 테이블 등록
alter publication supabase_realtime add table public.trips;
alter publication supabase_realtime add table public.members;
alter publication supabase_realtime add table public.schedules;
alter publication supabase_realtime add table public.expenses;

-- 12. 여행 공통 환율 변경 감사 트리거 (A-2)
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
