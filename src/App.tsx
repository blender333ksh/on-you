import React from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { FlaskConical, RotateCcw, LogOut } from 'lucide-react';
import { TripProvider, useTrip } from './context/TripContext';
import { BottomNav } from './components/BottomNav';
import { LoginPage } from './pages/LoginPage';
import { SchedulePage } from './pages/SchedulePage';
import { ExpenseListPage } from './pages/ExpenseListPage';
import { SettlementPage } from './pages/SettlementPage';
import { SettingsPage } from './pages/SettingsPage';

const AppShell: React.FC = () => {
  const {
    session,
    isTestMode,
    currentMember,
    trip,
    initializing,
    errorMessage,
    resetTestMode,
    signOut
  } = useTrip();

  if (initializing) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F7F8FA]">
        <p className="text-sm font-bold text-slate-400">불러오는 중...</p>
      </div>
    );
  }

  if (!session && !isTestMode) {
    return <LoginPage />;
  }

  if (!trip) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#F7F8FA] px-6 text-center">
        <p className="text-sm font-bold text-slate-700">
          {errorMessage || '여행 정보를 불러오는 중입니다...'}
        </p>
        {errorMessage && (
          <button
            type="button"
            onClick={() => void signOut()}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
          >
            다시 로그인하기
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-dvh max-w-[480px] bg-[#F7F8FA] shadow-sm">
      {isTestMode && (
        <div className="sticky top-0 z-30 flex items-center justify-between gap-2 bg-amber-500 px-3.5 py-2 text-white shadow-sm">
          <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-bold">
            <FlaskConical className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              테스트 모드 ({currentMember?.name || '엄준식'}) · 실제 DB 미저장
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                if (window.confirm('테스트 데이터를 처음 상태로 되돌릴까요?')) {
                  resetTestMode();
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-white/20 px-2 py-1 text-[11px] font-bold hover:bg-white/30"
            >
              <RotateCcw className="h-3 w-3" />
              <span>초기화</span>
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900/80 px-2 py-1 text-[11px] font-bold hover:bg-slate-900"
            >
              <LogOut className="h-3 w-3" />
              <span>종료</span>
            </button>
          </div>
        </div>
      )}
      <Routes>
        <Route path="/schedules" element={<SchedulePage />} />
        <Route path="/expenses" element={<ExpenseListPage />} />
        <Route path="/settlement" element={<SettlementPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/schedules" replace />} />
      </Routes>
      <BottomNav />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <HashRouter>
      <TripProvider>
        <AppShell />
      </TripProvider>
    </HashRouter>
  );
};

export default App;
