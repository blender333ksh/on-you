import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { buildMemberEmail } from '../lib/authEmail';
import { setLastTripCode, setRememberMePreference } from '../lib/storage';
import { resolveExpensesWithRates } from '../lib/settlement';
import {
  clearTestModeState,
  createInitialTestModeState,
  createLocalId,
  loadTestModeState,
  saveTestModeState,
  sortSchedulesList,
  type TestModeState
} from '../lib/testMode';
import type {
  AuditLog,
  CurrencyCode,
  DefaultRates,
  Expense,
  ExpenseSplitsMap,
  Member,
  Schedule,
  ScheduleCategory,
  SplitMode,
  Trip
} from '../types/models';

export interface SaveExpenseInput {
  schedule_id: string | null;
  title: string;
  amount: number;
  currency: CurrencyCode;
  exchange_rate: number;
  amount_krw: number;
  split_mode: SplitMode;
  splits: ExpenseSplitsMap;
  memo: string;
}

export interface SaveScheduleInput {
  category: ScheduleCategory;
  travel_date: string;
  start_time: string | null;
  end_time: string | null;
  title: string;
  address: string;
  google_place_id: string | null;
  google_maps_url: string;
  google_photo_name: string | null;
  memo: string;
}

interface TripContextValue {
  session: Session | null;
  isTestMode: boolean;
  currentMember: Member | null;
  trip: Trip | null;
  members: Member[];
  schedules: Schedule[];
  expenses: Expense[];
  testAuditLogs: AuditLog[];
  initializing: boolean;
  dataLoading: boolean;
  errorMessage: string | null;
  signIn: (params: {
    tripCode: string;
    name: string;
    password: string;
    rememberMe: boolean;
  }) => Promise<void>;
  enterTestMode: () => void;
  resetTestMode: () => void;
  signOut: () => Promise<void>;
  refreshData: () => Promise<void>;
  updateTripRates: (rates: DefaultRates) => Promise<void>;
  updateMyBankInfo: (bankInfo: string) => Promise<void>;
  saveExpense: (input: SaveExpenseInput, editingExpense?: Expense | null) => Promise<void>;
  deleteExpense: (expense: Expense) => Promise<void>;
  saveSchedule: (input: SaveScheduleInput, editingSchedule?: Schedule | null) => Promise<void>;
  deleteSchedule: (schedule: Schedule) => Promise<void>;
  updateScheduleImages: (schedule: Schedule, nextImagePaths: string[]) => Promise<void>;
}

const TripContext = createContext<TripContextValue | null>(null);

export const TripProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [isTestMode, setIsTestMode] = useState(false);
  const isTestModeRef = useRef(false);

  const [currentMember, setCurrentMember] = useState<Member | null>(null);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [rawExpenses, setRawExpenses] = useState<Expense[]>([]);
  const [testAuditLogs, setTestAuditLogs] = useState<AuditLog[]>([]);
  const [initializing, setInitializing] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const expenses = useMemo(
    () => resolveExpensesWithRates(rawExpenses, trip?.default_rates, members),
    [rawExpenses, trip?.default_rates, members]
  );

  const applyTestModeState = useCallback((state: TestModeState) => {
    isTestModeRef.current = true;
    setIsTestMode(true);
    setErrorMessage(null);
    setTrip(state.trip);
    setMembers(state.members);
    setCurrentMember(
      state.members.find((m) => m.id === state.currentMemberId) || state.members[0] || null
    );
    setSchedules(state.schedules);
    setRawExpenses(state.expenses);
    setTestAuditLogs(state.auditLogs);
    saveTestModeState(state);
  }, []);

  const persistCurrentTestState = useCallback(
    (patch: Partial<TestModeState>) => {
      if (!trip || !currentMember) return;
      const nextState: TestModeState = {
        trip: patch.trip ?? trip,
        members: patch.members ?? members,
        currentMemberId: patch.currentMemberId ?? currentMember.id,
        schedules: patch.schedules ?? schedules,
        expenses: patch.expenses ?? rawExpenses,
        auditLogs: patch.auditLogs ?? testAuditLogs
      };
      applyTestModeState(nextState);
    },
    [trip, currentMember, members, schedules, rawExpenses, testAuditLogs, applyTestModeState]
  );

  const clearTripState = useCallback(() => {
    setCurrentMember(null);
    setTrip(null);
    setMembers([]);
    setSchedules([]);
    setRawExpenses([]);
    setTestAuditLogs([]);
  }, []);

  const loadTripData = useCallback(async (userId: string) => {
    setDataLoading(true);
    setErrorMessage(null);
    try {
      const { data: myMember, error: memberError } = await supabase
        .from('members')
        .select('*')
        .eq('id', userId)
        .eq('is_active', true)
        .single();

      if (memberError || !myMember) {
        throw new Error('등록된 여행 멤버 정보를 찾을 수 없습니다.');
      }

      const [tripRes, membersRes, schedulesRes, expensesRes] = await Promise.all([
        supabase.from('trips').select('*').eq('id', myMember.trip_id).single(),
        supabase
          .from('members')
          .select('*')
          .eq('trip_id', myMember.trip_id)
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
        supabase
          .from('schedules')
          .select('*')
          .eq('trip_id', myMember.trip_id)
          .order('travel_date', { ascending: true })
          .order('start_time', { ascending: true, nullsFirst: false })
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase
          .from('expenses')
          .select('*')
          .eq('trip_id', myMember.trip_id)
          .order('paid_at', { ascending: false })
      ]);

      if (tripRes.error) throw tripRes.error;
      if (membersRes.error) throw membersRes.error;
      if (schedulesRes.error) throw schedulesRes.error;
      if (expensesRes.error) throw expensesRes.error;

      if (isTestModeRef.current) return;

      setCurrentMember(myMember as Member);
      setTrip(tripRes.data as Trip);
      setMembers((membersRes.data || []) as Member[]);
      setSchedules((schedulesRes.data || []) as Schedule[]);
      setRawExpenses((expensesRes.data || []) as Expense[]);
    } catch (err) {
      if (isTestModeRef.current) return;
      const message = err instanceof Error ? err.message : '여행 데이터를 불러오지 못했습니다.';
      setErrorMessage(message);
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    const savedTest = loadTestModeState();
    if (savedTest) {
      applyTestModeState(savedTest);
      setInitializing(false);
    } else {
      supabase.auth.getSession().then(({ data }) => {
        if (!isMounted || isTestModeRef.current) return;
        setSession(data.session);
        if (data.session?.user?.id) {
          loadTripData(data.session.user.id).finally(() => {
            if (isMounted) setInitializing(false);
          });
        } else {
          setInitializing(false);
        }
      });
    }

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted || isTestModeRef.current) return;
      setSession(nextSession);
      if (nextSession?.user?.id) {
        void loadTripData(nextSession.user.id);
      } else {
        clearTripState();
      }
    });

    return () => {
      isMounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [applyTestModeState, clearTripState, loadTripData]);

  // 친구들이 추가/수정한 내용 실시간 반영 (테스트 모드에서는 비활성화)
  useEffect(() => {
    if (isTestMode || !trip?.id || !session?.user?.id) {
      return;
    }

    const userId = session.user.id;
    const channel = supabase
      .channel(`trip-sync-${trip.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'schedules', filter: `trip_id=eq.${trip.id}` },
        () => {
          void loadTripData(userId);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'expenses', filter: `trip_id=eq.${trip.id}` },
        () => {
          void loadTripData(userId);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trips', filter: `id=eq.${trip.id}` },
        () => {
          void loadTripData(userId);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'members', filter: `trip_id=eq.${trip.id}` },
        () => {
          void loadTripData(userId);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isTestMode, trip?.id, session?.user?.id, loadTripData]);

  const signIn = useCallback(
    async (params: { tripCode: string; name: string; password: string; rememberMe: boolean }) => {
      clearTestModeState();
      isTestModeRef.current = false;
      setIsTestMode(false);
      setRememberMePreference(params.rememberMe);
      const email = buildMemberEmail(params.tripCode, params.name);

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: params.password
      });

      if (error || !data.user) {
        throw new Error('여행 코드, 이름 또는 비밀번호가 일치하지 않습니다.');
      }

      setLastTripCode(params.tripCode);
      await loadTripData(data.user.id);
    },
    [loadTripData]
  );

  const enterTestMode = useCallback(() => {
    const initial = loadTestModeState() || createInitialTestModeState();
    applyTestModeState(initial);
  }, [applyTestModeState]);

  const resetTestMode = useCallback(() => {
    const fresh = createInitialTestModeState();
    applyTestModeState(fresh);
  }, [applyTestModeState]);

  const signOut = useCallback(async () => {
    if (isTestModeRef.current) {
      clearTestModeState();
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session) {
          await supabase.auth.signOut();
        }
      } catch {
        // 오프라인·미설정 환경에서도 테스트 모드 종료가 막히지 않도록 무시
      }
      isTestModeRef.current = false;
      setIsTestMode(false);
      setSession(null);
      clearTripState();
      return;
    }
    await supabase.auth.signOut();
    setSession(null);
    clearTripState();
  }, [clearTripState]);

  const refreshData = useCallback(async () => {
    if (isTestModeRef.current) {
      return;
    }
    if (session?.user?.id) {
      await loadTripData(session.user.id);
    }
  }, [session?.user?.id, loadTripData]);

  const updateTripRates = useCallback(
    async (nextRates: DefaultRates) => {
      if (!trip || !currentMember) return;

      if (isTestModeRef.current) {
        const prevRates = trip.default_rates;
        const nextTrip: Trip = { ...trip, default_rates: nextRates };
        const rateChanged =
          Number(prevRates.TWD) !== Number(nextRates.TWD) ||
          Number(prevRates.USD) !== Number(nextRates.USD);

        const nextLogs = rateChanged
          ? [
              {
                id: createLocalId('test-log'),
                trip_id: trip.id,
                entity_type: 'trip' as const,
                entity_id: trip.id,
                action: 'UPDATE' as const,
                actor_id: currentMember.id,
                before_data: { default_rates: prevRates },
                after_data: { default_rates: nextRates },
                created_at: new Date().toISOString()
              },
              ...testAuditLogs
            ]
          : testAuditLogs;

        persistCurrentTestState({ trip: nextTrip, auditLogs: nextLogs });
        return;
      }

      const { error } = await supabase
        .from('trips')
        .update({ default_rates: nextRates })
        .eq('id', trip.id);

      if (error) throw error;
      await refreshData();
    },
    [trip, currentMember, testAuditLogs, persistCurrentTestState, refreshData]
  );

  const updateMyBankInfo = useCallback(
    async (bankInfo: string) => {
      if (!currentMember) return;
      const trimmed = bankInfo.trim();

      if (isTestModeRef.current) {
        const nextMembers = members.map((m) =>
          m.id === currentMember.id ? { ...m, bank_info: trimmed } : m
        );
        persistCurrentTestState({ members: nextMembers });
        return;
      }

      const { error } = await supabase
        .from('members')
        .update({ bank_info: trimmed })
        .eq('id', currentMember.id);

      if (error) throw error;
      await refreshData();
    },
    [currentMember, members, persistCurrentTestState, refreshData]
  );

  const saveExpense = useCallback(
    async (input: SaveExpenseInput, editingExpense?: Expense | null) => {
      if (!trip) return;

      if (isTestModeRef.current) {
        const nowIso = new Date().toISOString();
        if (editingExpense) {
          const prevRaw = rawExpenses.find((e) => e.id === editingExpense.id) || editingExpense;
          const updated: Expense = {
            ...prevRaw,
            ...input,
            updated_at: nowIso
          };
          const nextExpenses = rawExpenses.map((e) => (e.id === updated.id ? updated : e));
          const log: AuditLog = {
            id: createLocalId('test-log'),
            trip_id: trip.id,
            entity_type: 'expense',
            entity_id: updated.id,
            action: 'UPDATE',
            actor_id: currentMember?.id || null,
            before_data: prevRaw as unknown as Record<string, unknown>,
            after_data: updated as unknown as Record<string, unknown>,
            created_at: nowIso
          };
          persistCurrentTestState({
            expenses: nextExpenses,
            auditLogs: [log, ...testAuditLogs]
          });
        } else {
          const created: Expense = {
            id: createLocalId('test-exp'),
            trip_id: trip.id,
            ...input,
            paid_at: nowIso,
            created_by: currentMember?.id || null,
            created_at: nowIso,
            updated_at: nowIso
          };
          const log: AuditLog = {
            id: createLocalId('test-log'),
            trip_id: trip.id,
            entity_type: 'expense',
            entity_id: created.id,
            action: 'INSERT',
            actor_id: currentMember?.id || null,
            before_data: null,
            after_data: created as unknown as Record<string, unknown>,
            created_at: nowIso
          };
          persistCurrentTestState({
            expenses: [created, ...rawExpenses],
            auditLogs: [log, ...testAuditLogs]
          });
        }
        return;
      }

      const payload = {
        trip_id: trip.id,
        ...input
      };

      if (editingExpense) {
        const { error } = await supabase
          .from('expenses')
          .update(payload)
          .eq('id', editingExpense.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('expenses').insert({
          ...payload,
          created_by: currentMember?.id || null
        });
        if (error) throw error;
      }

      await refreshData();
    },
    [trip, currentMember, rawExpenses, testAuditLogs, persistCurrentTestState, refreshData]
  );

  const deleteExpense = useCallback(
    async (expense: Expense) => {
      if (!trip) return;

      if (isTestModeRef.current) {
        const nowIso = new Date().toISOString();
        const prevRaw = rawExpenses.find((e) => e.id === expense.id) || expense;
        const nextExpenses = rawExpenses.filter((e) => e.id !== expense.id);
        const log: AuditLog = {
          id: createLocalId('test-log'),
          trip_id: trip.id,
          entity_type: 'expense',
          entity_id: expense.id,
          action: 'DELETE',
          actor_id: currentMember?.id || null,
          before_data: prevRaw as unknown as Record<string, unknown>,
          after_data: null,
          created_at: nowIso
        };
        persistCurrentTestState({
          expenses: nextExpenses,
          auditLogs: [log, ...testAuditLogs]
        });
        return;
      }

      const { error } = await supabase.from('expenses').delete().eq('id', expense.id);
      if (error) throw error;
      await refreshData();
    },
    [trip, currentMember, rawExpenses, testAuditLogs, persistCurrentTestState, refreshData]
  );

  const saveSchedule = useCallback(
    async (input: SaveScheduleInput, editingSchedule?: Schedule | null) => {
      if (!trip) return;

      if (isTestModeRef.current) {
        const nowIso = new Date().toISOString();
        if (editingSchedule) {
          const updated: Schedule = {
            ...editingSchedule,
            ...input,
            updated_at: nowIso
          };
          const nextSchedules = sortSchedulesList(
            schedules.map((s) => (s.id === updated.id ? updated : s))
          );
          const log: AuditLog = {
            id: createLocalId('test-log'),
            trip_id: trip.id,
            entity_type: 'schedule',
            entity_id: updated.id,
            action: 'UPDATE',
            actor_id: currentMember?.id || null,
            before_data: editingSchedule as unknown as Record<string, unknown>,
            after_data: updated as unknown as Record<string, unknown>,
            created_at: nowIso
          };
          persistCurrentTestState({
            schedules: nextSchedules,
            auditLogs: [log, ...testAuditLogs]
          });
        } else {
          const created: Schedule = {
            id: createLocalId('test-sch'),
            trip_id: trip.id,
            ...input,
            image_paths: [],
            sort_order: schedules.length,
            is_locked: false,
            created_by: currentMember?.id || null,
            created_at: nowIso,
            updated_at: nowIso
          };
          const log: AuditLog = {
            id: createLocalId('test-log'),
            trip_id: trip.id,
            entity_type: 'schedule',
            entity_id: created.id,
            action: 'INSERT',
            actor_id: currentMember?.id || null,
            before_data: null,
            after_data: created as unknown as Record<string, unknown>,
            created_at: nowIso
          };
          persistCurrentTestState({
            schedules: sortSchedulesList([...schedules, created]),
            auditLogs: [log, ...testAuditLogs]
          });
        }
        return;
      }

      if (editingSchedule) {
        const { error } = await supabase
          .from('schedules')
          .update(input)
          .eq('id', editingSchedule.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('schedules').insert({
          trip_id: trip.id,
          ...input,
          created_by: currentMember?.id || null
        });
        if (error) throw error;
      }

      await refreshData();
    },
    [trip, currentMember, schedules, testAuditLogs, persistCurrentTestState, refreshData]
  );

  const deleteSchedule = useCallback(
    async (schedule: Schedule) => {
      if (!trip) return;
      if (schedule.is_locked) {
        throw new Error('고정된 항공 일정은 삭제할 수 없습니다.');
      }

      if (isTestModeRef.current) {
        const nowIso = new Date().toISOString();
        const nextSchedules = schedules.filter((s) => s.id !== schedule.id);
        const nextExpenses = rawExpenses.map((e) =>
          e.schedule_id === schedule.id ? { ...e, schedule_id: null } : e
        );
        const log: AuditLog = {
          id: createLocalId('test-log'),
          trip_id: trip.id,
          entity_type: 'schedule',
          entity_id: schedule.id,
          action: 'DELETE',
          actor_id: currentMember?.id || null,
          before_data: schedule as unknown as Record<string, unknown>,
          after_data: null,
          created_at: nowIso
        };
        persistCurrentTestState({
          schedules: nextSchedules,
          expenses: nextExpenses,
          auditLogs: [log, ...testAuditLogs]
        });
        return;
      }

      const { error } = await supabase.from('schedules').delete().eq('id', schedule.id);
      if (error) throw error;
      await refreshData();
    },
    [trip, currentMember, schedules, rawExpenses, testAuditLogs, persistCurrentTestState, refreshData]
  );

  const updateScheduleImages = useCallback(
    async (schedule: Schedule, nextImagePaths: string[]) => {
      if (!trip) return;

      if (isTestModeRef.current) {
        const nowIso = new Date().toISOString();
        const updated: Schedule = {
          ...schedule,
          image_paths: nextImagePaths,
          updated_at: nowIso
        };
        const nextSchedules = schedules.map((s) => (s.id === schedule.id ? updated : s));
        const log: AuditLog = {
          id: createLocalId('test-log'),
          trip_id: trip.id,
          entity_type: 'schedule',
          entity_id: schedule.id,
          action: 'UPDATE',
          actor_id: currentMember?.id || null,
          before_data: schedule as unknown as Record<string, unknown>,
          after_data: updated as unknown as Record<string, unknown>,
          created_at: nowIso
        };
        persistCurrentTestState({
          schedules: nextSchedules,
          auditLogs: [log, ...testAuditLogs]
        });
        return;
      }

      const { error } = await supabase
        .from('schedules')
        .update({ image_paths: nextImagePaths })
        .eq('id', schedule.id);

      if (error) throw error;
      await refreshData();
    },
    [trip, currentMember, schedules, testAuditLogs, persistCurrentTestState, refreshData]
  );

  return (
    <TripContext.Provider
      value={{
        session,
        isTestMode,
        currentMember,
        trip,
        members,
        schedules,
        expenses,
        testAuditLogs,
        initializing,
        dataLoading,
        errorMessage,
        signIn,
        enterTestMode,
        resetTestMode,
        signOut,
        refreshData,
        updateTripRates,
        updateMyBankInfo,
        saveExpense,
        deleteExpense,
        saveSchedule,
        deleteSchedule,
        updateScheduleImages
      }}
    >
      {children}
    </TripContext.Provider>
  );
};

export function useTrip(): TripContextValue {
  const ctx = useContext(TripContext);
  if (!ctx) {
    throw new Error('useTrip must be used within TripProvider');
  }
  return ctx;
}
