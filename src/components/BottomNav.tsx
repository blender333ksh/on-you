import React from 'react';
import { NavLink } from 'react-router-dom';
import { CalendarDays, Receipt, Calculator, Settings } from 'lucide-react';

const NAV_ITEMS = [
  { to: '/schedules', label: '일정', icon: CalendarDays },
  { to: '/expenses', label: '가계부', icon: Receipt },
  { to: '/settlement', label: '정산', icon: Calculator },
  { to: '/settings', label: '설정', icon: Settings }
];

export const BottomNav: React.FC = () => {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto grid max-w-[480px] grid-cols-4 pb-safe">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition-colors ${
                isActive ? 'text-triple-500' : 'text-slate-400 hover:text-slate-600'
              }`
            }
          >
            <Icon className="h-5 w-5" />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
};
