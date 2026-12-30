import React from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { TripProvider, useTrip } from './context/TripContext';
import { BottomNav } from './components/BottomNav';
import { LoginPage } from './pages/LoginPage';
import { SchedulePage } from './pages/SchedulePage';
import { ExpenseListPage } from './pages/ExpenseListPage';
import { SettlementPage } from './pages/SettlementPage';
import { SettingsPage } from './pages/SettingsPage';

const AppShell: React.FC = () => {
  const { session, trip, initializing, errorMessage, signOut } = useTrip();

  if (initializing) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F7F8FA]">
        <p className="text-sm font-bold text-slate-400">불러오는 중...</p>
      </div>
    );
  }

  if (!session) {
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
