-- 1. 일정 삭제 잠금 컬럼 추가 (기본값 false: 기존/신규 일정은 자유롭게 삭제 가능)
ALTER TABLE public.schedules
  ADD COLUMN IF NOT EXISTS is_locked boolean NOT NULL DEFAULT false;

-- 2. 잠긴 일정의 삭제 및 클라이언트 측 잠금 조작 차단 (수정은 허용)
CREATE OR REPLACE FUNCTION public.protect_locked_schedule()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'DELETE' AND OLD.is_locked THEN
      RAISE EXCEPTION 'LOCKED_SCHEDULE_CANNOT_BE_DELETED';
    END IF;
    IF TG_OP = 'INSERT' AND NEW.is_locked THEN
      RAISE EXCEPTION 'CANNOT_CREATE_LOCKED_SCHEDULE';
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.is_locked IS DISTINCT FROM NEW.is_locked THEN
      RAISE EXCEPTION 'CANNOT_CHANGE_SCHEDULE_LOCK';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_locked_schedule ON public.schedules;
CREATE TRIGGER trg_protect_locked_schedule
  BEFORE INSERT OR UPDATE OR DELETE ON public.schedules
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_locked_schedule();

-- 3. KAO27 왕복 항공편 2건 등록 (중복 방지 멱등 처리)
DO $$
DECLARE
  v_trip_id uuid;
BEGIN
  SELECT id INTO v_trip_id
  FROM public.trips
  WHERE trip_code = 'KAO27'
  LIMIT 1;

  IF v_trip_id IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.schedules
    WHERE trip_id = v_trip_id
      AND travel_date = '2027-02-20'
      AND category = 'flight'
      AND title LIKE '%7C 6121%'
  ) THEN
    INSERT INTO public.schedules (
      trip_id, travel_date, start_time, end_time, title, category,
      address, google_maps_url, memo, sort_order, is_locked
    ) VALUES (
      v_trip_id,
      '2027-02-20',
      '11:00',
      '13:15',
      '제주항공 7C 6121 (김포 → 가오슝)',
      'flight',
      '김포국제공항 (GMP) → 가오슝국제공항 (KHH)',
      'https://www.google.com/maps/search/?api=1&query=%EA%B9%80%ED%8F%AC%EA%B5%AD%EC%A0%9C%EA%B3%B5%ED%95%AD',
      E'예약번호 ZI6HRA · Economy · 2시간 15분\n출발: 2027.02.20(토) 11:00 김포국제공항 (GMP)\n도착: 2027.02.20(토) 13:15 가오슝국제공항 (KHH)',
      0,
      true
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.schedules
    WHERE trip_id = v_trip_id
      AND travel_date = '2027-02-23'
      AND category = 'flight'
      AND title LIKE '%7C 6122%'
  ) THEN
    INSERT INTO public.schedules (
      trip_id, travel_date, start_time, end_time, title, category,
      address, google_maps_url, memo, sort_order, is_locked
    ) VALUES (
      v_trip_id,
      '2027-02-23',
      '14:15',
      '17:55',
      '제주항공 7C 6122 (가오슝 → 김포)',
      'flight',
      '가오슝국제공항 (KHH) → 김포국제공항 (GMP)',
      'https://www.google.com/maps/search/?api=1&query=Kaohsiung+International+Airport',
      E'예약번호 NI887X · Economy · 2시간 40분\n출발: 2027.02.23(화) 14:15 가오슝국제공항 (KHH)\n도착: 2027.02.23(화) 17:55 김포국제공항 (GMP)',
      0,
      true
    );
  END IF;
END;
$$;
