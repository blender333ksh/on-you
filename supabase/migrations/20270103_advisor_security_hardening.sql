-- Supabase Advisor 보안 경고 정리 (멱등 실행 가능)

-- 1. handle_updated_at search_path 고정 (lint 0011)
ALTER FUNCTION public.handle_updated_at() SET search_path = public;

-- 2. 트리거 전용 SECURITY DEFINER 함수는 직접 RPC 실행 권한 전면 회수 (트리거 동작에는 영향 없음)
REVOKE ALL ON FUNCTION public.record_audit_log() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_trip_rates_audit_log() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_settlement_expense_share_sum() FROM PUBLIC, anon, authenticated;

-- 3. Supabase 기본 이벤트 트리거 함수 권한 회수 (소유권 차이로 실패하지 않도록 예외 처리)
DO $$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated';
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipped public.rls_auto_enable() due to ownership';
END;
$$;

-- 4. public 테이블 RLS 정책을 authenticated 전용으로 제한 (anon의 RLS 헬퍼 호출 차단)
ALTER POLICY "audit_logs_member_select" ON public.audit_logs TO authenticated;
ALTER POLICY "expenses_member_all" ON public.expenses TO authenticated;
ALTER POLICY "members_member_select" ON public.members TO authenticated;
ALTER POLICY "members_member_update" ON public.members TO authenticated;
ALTER POLICY "schedules_member_all" ON public.schedules TO authenticated;
ALTER POLICY "settlement_shares_member_select" ON public.settlement_expense_shares TO authenticated;
ALTER POLICY "settlement_expenses_member_delete" ON public.settlement_expenses TO authenticated;
ALTER POLICY "settlement_expenses_member_select" ON public.settlement_expenses TO authenticated;
ALTER POLICY "trips_member_select" ON public.trips TO authenticated;
ALTER POLICY "trips_member_update" ON public.trips TO authenticated;

-- 5. RLS 헬퍼 및 RPC 함수의 비로그인(anon) 실행 권한 회수, 로그인(authenticated) 권한 유지
REVOKE ALL ON FUNCTION public.current_member_trip_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_member_trip_id() TO authenticated;

REVOKE ALL ON FUNCTION public.is_trip_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_trip_member(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.create_settlement_expense_atomic(uuid, text, text, bigint, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_settlement_expense_atomic(uuid, text, text, bigint, uuid, jsonb) TO authenticated;
