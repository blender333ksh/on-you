CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. members(id, trip_id) 복합 외래키 참조용 유니크 제약 (멱등)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'members_id_trip_id_key'
      AND conrelid = 'public.members'::regclass
  ) THEN
    ALTER TABLE public.members
      ADD CONSTRAINT members_id_trip_id_key UNIQUE (id, trip_id);
  END IF;
END;
$$;

-- 2. 정수 기반 정산 지출 테이블 (JS Number.MAX_SAFE_INTEGER = 9007199254740991 상한)
CREATE TABLE IF NOT EXISTS public.settlement_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 120),
  currency text NOT NULL CHECK (currency IN ('KRW', 'JPY', 'USD', 'EUR')),
  total_minor bigint NOT NULL CHECK (total_minor > 0 AND total_minor <= 9007199254740991),
  payer_id uuid NOT NULL,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, trip_id),
  FOREIGN KEY (payer_id, trip_id) REFERENCES public.members(id, trip_id)
);

-- 3. 정산 분담 내역 테이블 (지출-여행, 멤버-여행 복합 FK 결합)
CREATE TABLE IF NOT EXISTS public.settlement_expense_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id uuid NOT NULL,
  trip_id uuid NOT NULL,
  member_id uuid NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0 AND amount_minor <= 9007199254740991),
  UNIQUE (expense_id, member_id),
  FOREIGN KEY (expense_id, trip_id)
    REFERENCES public.settlement_expenses(id, trip_id) ON DELETE CASCADE,
  FOREIGN KEY (member_id, trip_id)
    REFERENCES public.members(id, trip_id)
);

CREATE INDEX IF NOT EXISTS idx_settlement_expenses_trip_created_id
  ON public.settlement_expenses (trip_id, created_at ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_settlement_shares_expense_id
  ON public.settlement_expense_shares (expense_id);

ALTER TABLE public.settlement_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlement_expense_shares ENABLE ROW LEVEL SECURITY;

-- 4. 활성 여행 멤버 여부 확인 (members.id = auth.uid())
CREATE OR REPLACE FUNCTION public.is_trip_member(target_trip_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.members
    WHERE id = auth.uid()
      AND trip_id = target_trip_id
      AND is_active = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_trip_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_trip_member(uuid) TO authenticated;

-- 5. RLS 정책: 직접 INSERT/UPDATE 차단(원자적 RPC 경유 강제), SELECT/DELETE만 멤버 허용
DROP POLICY IF EXISTS "settlement_expenses_member_all" ON public.settlement_expenses;
DROP POLICY IF EXISTS "settlement_expenses_member_select" ON public.settlement_expenses;
DROP POLICY IF EXISTS "settlement_expenses_member_delete" ON public.settlement_expenses;

CREATE POLICY "settlement_expenses_member_select"
  ON public.settlement_expenses
  FOR SELECT
  USING (public.is_trip_member(trip_id));

CREATE POLICY "settlement_expenses_member_delete"
  ON public.settlement_expenses
  FOR DELETE
  USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS "settlement_shares_member_all" ON public.settlement_expense_shares;
DROP POLICY IF EXISTS "settlement_shares_member_select" ON public.settlement_expense_shares;

CREATE POLICY "settlement_shares_member_select"
  ON public.settlement_expense_shares
  FOR SELECT
  USING (public.is_trip_member(trip_id));

-- 6. DB 경계 불변식: 커밋 시점에 모든 지출의 배분 합 === 총액 강제 (지연 제약 트리거)
CREATE OR REPLACE FUNCTION public.verify_settlement_expense_share_sum()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expense_ids uuid[];
  v_expense_id uuid;
  v_total_minor bigint;
  v_share_count integer;
  v_share_sum numeric;
BEGIN
  IF TG_TABLE_NAME = 'settlement_expenses' THEN
    v_expense_ids := ARRAY[NEW.id];
  ELSIF TG_OP = 'DELETE' THEN
    v_expense_ids := ARRAY[OLD.expense_id];
  ELSIF TG_OP = 'UPDATE' AND OLD.expense_id IS DISTINCT FROM NEW.expense_id THEN
    v_expense_ids := ARRAY[OLD.expense_id, NEW.expense_id];
  ELSE
    v_expense_ids := ARRAY[NEW.expense_id];
  END IF;

  FOREACH v_expense_id IN ARRAY v_expense_ids LOOP
    SELECT total_minor
    INTO v_total_minor
    FROM public.settlement_expenses
    WHERE id = v_expense_id;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    SELECT COUNT(*), COALESCE(SUM(amount_minor::numeric), 0)
    INTO v_share_count, v_share_sum
    FROM public.settlement_expense_shares
    WHERE expense_id = v_expense_id;

    IF v_share_count = 0 OR v_share_sum <> v_total_minor::numeric THEN
      RAISE EXCEPTION 'SHARE_SUM_MISMATCH';
    END IF;
  END LOOP;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_verify_expense_share_sum ON public.settlement_expenses;
CREATE CONSTRAINT TRIGGER trg_verify_expense_share_sum
  AFTER INSERT OR UPDATE ON public.settlement_expenses
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.verify_settlement_expense_share_sum();

DROP TRIGGER IF EXISTS trg_verify_shares_sum ON public.settlement_expense_shares;
CREATE CONSTRAINT TRIGGER trg_verify_shares_sum
  AFTER INSERT OR UPDATE OR DELETE ON public.settlement_expense_shares
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.verify_settlement_expense_share_sum();

-- 7. 원자적 지출 + 분담 저장 RPC (직접 INSERT 없이 검증된 경로로만 기록 + 누적 상한 원자적 검증)
CREATE OR REPLACE FUNCTION public.create_settlement_expense_atomic(
  p_trip_id uuid,
  p_title text,
  p_currency text,
  p_total_minor bigint,
  p_payer_id uuid,
  p_shares jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max_safe_minor CONSTANT numeric := 9007199254740991;
  v_expense_id uuid;
  v_share_sum numeric;
  v_existing_total numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_trip_member(p_trip_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_TRIP_ACCESS';
  END IF;

  IF p_total_minor IS NULL OR p_total_minor <= 0 OR p_total_minor::numeric > v_max_safe_minor THEN
    RAISE EXCEPTION 'INVALID_TOTAL_MINOR';
  END IF;

  IF p_shares IS NULL OR jsonb_typeof(p_shares) <> 'array' OR jsonb_array_length(p_shares) = 0 THEN
    RAISE EXCEPTION 'SHARE_SUM_MISMATCH';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.members
    WHERE id = p_payer_id
      AND trip_id = p_trip_id
      AND is_active = true
  ) THEN
    RAISE EXCEPTION 'INVALID_TRIP_MEMBER';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_shares) AS item
    WHERE (item->>'amountMinor') IS NULL
       OR (item->>'amountMinor')::numeric < 0
       OR (item->>'amountMinor')::numeric > v_max_safe_minor
       OR (item->>'amountMinor')::numeric <> trunc((item->>'amountMinor')::numeric)
  ) THEN
    RAISE EXCEPTION 'SHARE_SUM_MISMATCH';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_shares) AS item
    LEFT JOIN public.members m
      ON m.id = (item->>'memberId')::uuid
     AND m.trip_id = p_trip_id
     AND m.is_active = true
    WHERE m.id IS NULL
  ) THEN
    RAISE EXCEPTION 'INVALID_TRIP_MEMBER';
  END IF;

  SELECT COALESCE(SUM((item->>'amountMinor')::numeric), 0)
  INTO v_share_sum
  FROM jsonb_array_elements(p_shares) AS item;

  IF v_share_sum <> p_total_minor::numeric THEN
    RAISE EXCEPTION 'SHARE_SUM_MISMATCH';
  END IF;

  -- 동일 여행 동시 쓰기를 직렬화해 통화별 누적 안전정수 상한을 원자적으로 검증
  PERFORM 1
  FROM public.trips
  WHERE id = p_trip_id
  FOR UPDATE;

  SELECT COALESCE(SUM(total_minor::numeric), 0)
  INTO v_existing_total
  FROM public.settlement_expenses
  WHERE trip_id = p_trip_id
    AND currency = p_currency;

  IF v_existing_total + p_total_minor::numeric > v_max_safe_minor THEN
    RAISE EXCEPTION 'AGGREGATE_LIMIT_EXCEEDED';
  END IF;

  INSERT INTO public.settlement_expenses (
    trip_id, title, currency, total_minor, payer_id, created_by
  )
  VALUES (
    p_trip_id, trim(p_title), p_currency, p_total_minor, p_payer_id, auth.uid()
  )
  RETURNING id INTO v_expense_id;

  INSERT INTO public.settlement_expense_shares (
    expense_id, trip_id, member_id, amount_minor
  )
  SELECT
    v_expense_id,
    p_trip_id,
    (item->>'memberId')::uuid,
    (item->>'amountMinor')::bigint
  FROM jsonb_array_elements(p_shares) AS item;

  RETURN v_expense_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_settlement_expense_atomic(uuid, text, text, bigint, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_settlement_expense_atomic(uuid, text, text, bigint, uuid, jsonb) TO authenticated;
