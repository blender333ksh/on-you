import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { buildMemberEmail } from '../lib/authEmail';
import { setRememberMePreference } from '../lib/storage';
import { resolveExpensesWithRates } from '../lib/settlement';
import type { Expense, Member, Schedule, Trip } from '../types/models';

interface TripContextValue {
  session: Session | null;
  currentMember: Member | null;
  trip: Trip | null;
  members: Member[];
  schedules: Schedule[];
  expenses: Expense[];
  initializing: boolean;
  dataLoading: boolean;
  errorMessage: string | null;
  signIn: (params: {
    tripCode: string;
    name: string;
    password: string;
    rememberMe: boolean;
  }) => Promise<void>;
  signOut: () => Promise<void>;
  refreshData: () => Promise<void>;
}

const TripContext = createContext<TripContextValue | null>(null);

export const TripProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [currentMember, setCurrentMember] = useState<Member | null>(null);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [rawExpenses, setRawExpenses] = useState<Expense[]>([]);
  const [initializing, setInitializing] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const expenses = useMemo(
    () => resolveExpensesWithRates(rawExpenses, trip?.default_rates, members),
    [rawExpenses, trip?.default_rates, members]
  );

  const clearTripState = useCallback(() => {
    setCurrentMember(null);
    setTrip(null);
    setMembers([]);
    setSchedules([]);
    setRawExpenses([]);
  }, []);

  const loadTripData = useCallback(
    async (userId: string) => {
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

        setCurrentMember(myMember as Member);
        setTrip(tripRes.data as Trip);
        setMembers((membersRes.data || []) as Member[]);
        setSchedules((schedulesRes.data || []) as Schedule[]);
        setRawExpenses((expensesRes.data || []) as Expense[]);
      } catch (err) {
        const message = err instanceof Error ? err.message : '여행 데이터를 불러오지 못했습니다.';
        setErrorMessage(message);
      } finally {
        setDataLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let isMounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      setSession(data.session);
      if (data.session?.user?.id) {
        loadTripData(data.session.user.id).finally(() => {
          if (isMounted) setInitializing(false);
        });
      } else {
        setInitializing(false);
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) return;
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
  }, [clearTripState, loadTripData]);

  // 친구들이 추가/수정한 내용 실시간 반영
  useEffect(() => {
    if (!trip?.id || !session?.user?.id) {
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
  }, [trip?.id, session?.user?.id, loadTripData]);

  const signIn = useCallback(
    async (params: { tripCode: string; name: string; password: string; rememberMe: boolean }) => {
      setRememberMePreference(params.rememberMe);
      const email = buildMemberEmail(params.tripCode, params.name);

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: params.password
      });

      if (error || !data.user) {
        throw new Error('여행 코드, 이름 또는 비밀번호가 일치하지 않습니다.');
      }

      await loadTripData(data.user.id);
    },
    [loadTripData]
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    clearTripState();
  }, [clearTripState]);

  const refreshData = useCallback(async () => {
    if (session?.user?.id) {
      await loadTripData(session.user.id);
    }
  }, [session?.user?.id, loadTripData]);

  return (
    <TripContext.Provider
      value={{
        session,
        currentMember,
        trip,
        members,
        schedules,
        expenses,
        initializing,
        dataLoading,
        errorMessage,
        signIn,
        signOut,
        refreshData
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
