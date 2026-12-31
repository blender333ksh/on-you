CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.settlement_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 120),
  currency text NOT NULL CHECK (currency IN ('KRW', 'JPY', 'USD', 'EUR')),
  total_minor bigint NOT NULL CHECK (total_minor > 0),
  payer_id uuid NOT NULL,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.settlement_expense_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id uuid NOT NULL REFERENCES public.settlement_expenses(id) ON DELETE CASCADE,
  trip_id uuid NOT NULL,
  member_id uuid NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  UNIQUE (expense_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_settlement_expenses_trip_id
  ON public.settlement_expenses (trip_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_settlement_shares_expense_id
  ON public.settlement_expense_shares (expense_id);

ALTER TABLE public.settlement_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlement_expense_shares ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_trip_member(target_trip_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  has_member boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'members'
      AND column_name = 'trip_id'
  ) THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.members WHERE user_id = $1 AND trip_id = $2)'
      INTO has_member
      USING auth.uid(), target_trip_id;
    RETURN has_member;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.members WHERE user_id = auth.uid()
  ) INTO has_member;

  RETURN has_member;
END;
$$;

DROP POLICY IF EXISTS "settlement_expenses_member_all" ON public.settlement_expenses;
CREATE POLICY "settlement_expenses_member_all"
  ON public.settlement_expenses
  FOR ALL
  USING (public.is_trip_member(trip_id))
  WITH CHECK (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS "settlement_shares_member_all" ON public.settlement_expense_shares;
CREATE POLICY "settlement_shares_member_all"
  ON public.settlement_expense_shares
  FOR ALL
  USING (public.is_trip_member(trip_id))
  WITH CHECK (public.is_trip_member(trip_id));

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
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_expense_id uuid;
  v_share_sum bigint;
BEGIN
  IF NOT public.is_trip_member(p_trip_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_TRIP_ACCESS';
  END IF;

  IF p_total_minor IS NULL OR p_total_minor <= 0 THEN
    RAISE EXCEPTION 'INVALID_TOTAL_MINOR';
  END IF;

  SELECT COALESCE(SUM((item->>'amountMinor')::bigint), 0)
  INTO v_share_sum
  FROM jsonb_array_elements(p_shares) AS item;

  IF v_share_sum <> p_total_minor THEN
    RAISE EXCEPTION 'SHARE_SUM_MISMATCH';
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
