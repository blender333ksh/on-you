import React, { useMemo, useState } from 'react';
import { Plus, History, Trash2, Link2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useTrip } from '../context/TripContext';
import { formatCurrency, formatDateTimeKo, formatKrw } from '../lib/format';
import { ExpenseFormModal } from '../components/ExpenseFormModal';
import { AuditLogModal } from '../components/AuditLogModal';
import type { CurrencyCode, Expense } from '../types/models';

export const ExpenseListPage: React.FC = () => {
  const { expenses, schedules, members, refreshData } = useTrip();

  const [formOpen, setFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [auditState, setAuditState] = useState<{ open: boolean; entityId?: string; title?: string }>({
    open: false
  });

  const scheduleMap = useMemo(() => new Map(schedules.map((s) => [s.id, s])), [schedules]);
  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m.name])), [members]);

  const summary = useMemo(() => {
    let totalKrw = 0;
    const byCurrency: Record<CurrencyCode, number> = { TWD: 0, KRW: 0, USD: 0 };

    for (const exp of expenses) {
      totalKrw += Number(exp.amount_krw || 0);
      byCurrency[exp.currency] = (byCurrency[exp.currency] || 0) + Number(exp.amount || 0);
    }
    return { totalKrw, byCurrency };
  }, [expenses]);

  const handleDeleteExpense = async (expense: Expense) => {
    if (!window.confirm(`"${expense.title}" 지출 내역을 삭제할까요?`)) {
      return;
    }
    const { error } = await supabase.from('expenses').delete().eq('id', expense.id);
    if (error) {
      window.alert(error.message);
      return;
    }
    await refreshData();
  };

  return (
    <div className="pb-28">
      <header className="bg-white px-5 pt-5 pb-4 border-b border-slate-100">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-extrabold text-slate-900">가계부</h1>
          <button
            type="button"
            onClick={() => {
              setEditingExpense(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-triple-500 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-triple-600"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>지출 추가</span>
          </button>
        </div>

        {/* 총 지출 요약 카드 */}
        <div className="mt-4 rounded-2xl bg-gradient-to-br from-triple-500 to-triple-600 p-4 text-white shadow-md shadow-triple-500/20">
          <p className="text-xs font-semibold text-white/80">전체 누적 지출 (원화 환산)</p>
          <p className="mt-1 text-2xl font-extrabold tracking-tight">
            {formatKrw(summary.totalKrw)}
          </p>
          <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold">
            {summary.byCurrency.TWD > 0 && (
              <span className="rounded-lg bg-white/15 px-2 py-1">
                TWD {formatCurrency(summary.byCurrency.TWD, 'TWD')}
              </span>
            )}
            {summary.byCurrency.KRW > 0 && (
              <span className="rounded-lg bg-white/15 px-2 py-1">
                KRW {formatKrw(summary.byCurrency.KRW)}
              </span>
            )}
            {summary.byCurrency.USD > 0 && (
              <span className="rounded-lg bg-white/15 px-2 py-1">
                USD {formatCurrency(summary.byCurrency.USD, 'USD')}
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="space-y-3 px-4 pt-4">
        {expenses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center">
            <p className="text-sm font-bold text-slate-500">아직 등록된 지출이 없습니다.</p>
            <p className="mt-1 text-xs text-slate-400">
              일정 카드 안이나 상단의 지출 추가 버튼으로 등록해 보세요.
            </p>
          </div>
        ) : (
          expenses.map((expense) => {
            const linkedSchedule = expense.schedule_id
              ? scheduleMap.get(expense.schedule_id)
              : null;

            const payers = Object.entries(expense.splits || {})
              .filter(([, entry]) => entry.payerChecked)
              .map(([id]) => memberMap.get(id) || '멤버');

            const users = Object.entries(expense.splits || {})
              .filter(([, entry]) => entry.userChecked)
              .map(([id]) => memberMap.get(id) || '멤버');

            return (
              <div
                key={expense.id}
                className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)]"
              >
                <div
                  onClick={() => {
                    setEditingExpense(expense);
                    setFormOpen(true);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setEditingExpense(expense);
                      setFormOpen(true);
                    }
                  }}
                  className="cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-[15px] font-extrabold text-slate-900">
                        {expense.title}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {formatDateTimeKo(expense.paid_at)}
                        {expense.split_mode === 'custom' ? ' · 직접 입력' : ' · 균등 분할'}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-base font-extrabold text-slate-900">
                        {formatKrw(expense.amount_krw)}
                      </p>
                      {expense.currency !== 'KRW' && (
                        <p className="text-[11px] font-semibold text-slate-400">
                          {formatCurrency(expense.amount, expense.currency)} (×{expense.exchange_rate})
                        </p>
                      )}
                    </div>
                  </div>

                  {linkedSchedule && (
                    <div className="mt-2 inline-flex items-center gap-1 rounded-lg bg-triple-50 px-2 py-0.5 text-[11px] font-bold text-triple-600">
                      <Link2 className="h-3 w-3" />
                      <span>{linkedSchedule.title}</span>
                    </div>
                  )}

                  <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span>
                      <strong className="text-slate-400">결제</strong> {payers.join(', ') || '-'}
                    </span>
                    <span>
                      <strong className="text-slate-400">이용</strong> {users.join(', ') || '-'}
                    </span>
                  </div>

                  {expense.memo && (
                    <p className="mt-1.5 text-xs text-slate-500">{expense.memo}</p>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-end gap-3 border-t border-slate-100 pt-2.5 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setAuditState({
                        open: true,
                        entityId: expense.id,
                        title: `"${expense.title}" 수정 기록`
                      })
                    }
                    className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-slate-800"
                  >
                    <History className="h-3.5 w-3.5" />
                    <span>수정 기록</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteExpense(expense)}
                    className="inline-flex items-center gap-1 font-semibold text-rose-500 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>삭제</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </main>

      <ExpenseFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingExpense(null);
        }}
        editingExpense={editingExpense}
      />

      <AuditLogModal
        open={auditState.open}
        onClose={() => setAuditState({ open: false })}
        entityId={auditState.entityId}
        title={auditState.title}
      />
    </div>
  );
};
