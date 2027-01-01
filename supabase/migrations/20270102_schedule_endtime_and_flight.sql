-- 일정 끝 시간(end_time) 컬럼 및 항공(flight) 카테고리 추가 (멱등 실행 가능)

alter table public.schedules
  add column if not exists end_time text;

alter table public.schedules
  drop constraint if exists schedules_category_check;

alter table public.schedules
  add constraint schedules_category_check
  check (category in ('restaurant', 'cafe', 'hotel', 'sightseeing', 'transport', 'flight', 'etc'));
