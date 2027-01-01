import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Calculator } from 'lucide-react';
import { useTrip } from '../context/TripContext';
import {
  buildCustomSplits,
  buildEqualSplits,
  resolveRateForCurrency
} from '../lib/settlement';
import { formatKrw } from '../lib/format';
import type { CurrencyCode, Expense, ExpenseSplitsMap, SplitMode } from '../types/models';

interface ExpenseFormModalProps {
  open: boolean;
  onClose: () => void;
  linkedScheduleId?: string | null;
  defaultTitle?: string;
  editingExpense?: Expense | null;
}

const CURRENCIES: CurrencyCode[] = ['TWD', 'KRW', 'USD'];

export const ExpenseFormModal: React.FC<ExpenseFormModalProps> = ({
  open,
  onClose,
  linkedScheduleId = null,
  defaultTitle = '',
  editingExpense = null
}) => {
  const { trip, members, currentMember, saveExpense } = useTrip();

  const [title, setTitle] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('TWD');
  const [memo, setMemo] = useState('');
  const [splitMode, setSplitMode] = useState<SplitMode>('equal');

  const [payerCheckedMap, setPayerCheckedMap] = useState<Record<string, boolean>>({});
  const [userCheckedMap, setUserCheckedMap] = useState<Record<string, boolean>>({});
  const [customPaidMap, setCustomPaidMap] = useState<Record<string, string>>({});
  const [customOwedMap, setCustomOwedMap] = useState<Record<string, string>>({});

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!open || !trip) return;

    const memberIds = members.map((m) => m.id);

    if (editingExpense) {
      setTitle(editingExpense.title);
      setAmountInput(String(editingExpense.amount));
      setCurrency(editingExpense.currency);
      setMemo(editingExpense.memo || '');
      setSplitMode(editingExpense.split_mode);

      const nextPayer: Record<string, boolean> = {};
      const nextUser: Record<string, boolean> = {};
      const nextCustomPaid: Record<string, string> = {};
      const nextCustomOwed: Record<string, string> = {};

      for (const id of memberIds) {
        const entry = editingExpense.splits?.[id];
        nextPayer[id] = Boolean(entry?.payerChecked);
        nextUser[id] = Boolean(entry?.userChecked);
        nextCustomPaid[id] = entry?.paidRaw ? String(entry.paidRaw) : '0';
        nextCustomOwed[id] = entry?.owedRaw ? String(entry.owedRaw) : '0';
      }

      setPayerCheckedMap(nextPayer);
      setUserCheckedMap(nextUser);
      setCustomPaidMap(nextCustomPaid);
      setCustomOwedMap(nextCustomOwed);
    } else {
      setTitle(defaultTitle);
      setAmountInput('');
      setCurrency('TWD');
      setMemo('');
      setSplitMode('equal');

      const nextPayer: Record<string, boolean> = {};
      const nextUser: Record<string, boolean> = {};
      const nextCustomPaid: Record<string, string> = {};
      const nextCustomOwed: Record<string, string> = {};

      for (const id of memberIds) {
        nextPayer[id] = id === currentMember?.id;
        nextUser[id] = true;
        nextCustomPaid[id] = '0';
        nextCustomOwed[id] = '0';
      }

      setPayerCheckedMap(nextPayer);
      setUserCheckedMap(nextUser);
      setCustomPaidMap(nextCustomPaid);
      setCustomOwedMap(nextCustomOwed);
    }

    setErrorMessage(null);
  }, [open, editingExpense, defaultTitle, trip, members, currentMember?.id]);

  const parsedAmount = Number(amountInput) || 0;
  const parsedRate = resolveRateForCurrency(
    currency,
    trip?.default_rates,
    currency === 'TWD' ? 44 : currency === 'USD' ? 1400 : 1
  );
  const memberIds = useMemo(() => members.map((m) => m.id), [members]);

  const equalPreview = useMemo(() => {
    const payerIds = memberIds.filter((id) => payerCheckedMap[id]);
    const userIds = memberIds.filter((id) => userCheckedMap[id]);
    try {
      const computed = buildEqualSplits(parsedAmount, parsedRate, memberIds, payerIds, userIds);
      return {
        amountKrw: computed.amountKrw,
        splits: computed.splits,
        overflowError: null as string | null
      };
    } catch (err) {
      return {
        amountKrw: null as number | null,
        splits: {} as ExpenseSplitsMap,
        overflowError:
          err instanceof Error ? err.message : '환산된 금액이 허용 범위를 초과했습니다.'
      };
    }
  }, [parsedAmount, parsedRate, memberIds, payerCheckedMap, userCheckedMap]);

  const liveTotalKrw = equalPreview.amountKrw;

  const customSums = useMemo(() => {
    let paidSum = 0;
    let owedSum = 0;
    for (const id of memberIds) {
      paidSum += Number(customPaidMap[id]) || 0;
      owedSum += Number(customOwedMap[id]) || 0;
    }
    return { paidSum, owedSum };
  }, [memberIds, customPaidMap, customOwedMap]);

  if (!open || !trip) {
    return null;
  }

  const handleCurrencyChange = (nextCurrency: CurrencyCode) => {
    setCurrency(nextCurrency);
  };

  const handleSwitchMode = (nextMode: SplitMode) => {
    if (nextMode === 'custom' && splitMode === 'equal') {
      const nextPaid: Record<string, string> = {};
      const nextOwed: Record<string, string> = {};
      for (const id of memberIds) {
        nextPaid[id] = String(equalPreview.splits[id]?.paidRaw || 0);
        nextOwed[id] = String(equalPreview.splits[id]?.owedRaw || 0);
      }
      setCustomPaidMap(nextPaid);
      setCustomOwedMap(nextOwed);
    }
    setSplitMode(nextMode);
    setErrorMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setErrorMessage(null);

    if (!title.trim()) {
      setErrorMessage('지출 항목명을 입력해 주세요.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMessage('총 금액은 0보다 커야 합니다.');
      return;
    }
    if (parsedRate <= 0) {
      setErrorMessage('올바른 공통 환율이 설정되어 있는지 확인해 주세요.');
      return;
    }
    if (equalPreview.overflowError) {
      setErrorMessage(equalPreview.overflowError);
      return;
    }

    let finalAmountKrw: number;
    let finalSplits: ExpenseSplitsMap;

    try {
      if (splitMode === 'equal') {
        const payerIds = memberIds.filter((id) => payerCheckedMap[id]);
        const userIds = memberIds.filter((id) => userCheckedMap[id]);

        if (payerIds.length === 0) {
          setErrorMessage('결제한 사람을 1명 이상 선택해 주세요.');
          return;
        }
        if (userIds.length === 0) {
          setErrorMessage('이용한 사람을 1명 이상 선택해 주세요.');
          return;
        }

        const computed = buildEqualSplits(parsedAmount, parsedRate, memberIds, payerIds, userIds);
        finalAmountKrw = computed.amountKrw;
        finalSplits = computed.splits;
      } else {
        if (Math.abs(customSums.paidSum - parsedAmount) > 0.01) {
          setErrorMessage(
            `결제 합계(${customSums.paidSum.toLocaleString()})가 총 금액(${parsedAmount.toLocaleString()})과 일치해야 합니다.`
          );
          return;
        }
        if (Math.abs(customSums.owedSum - parsedAmount) > 0.01) {
          setErrorMessage(
            `이용 합계(${customSums.owedSum.toLocaleString()})가 총 금액(${parsedAmount.toLocaleString()})과 일치해야 합니다.`
          );
          return;
        }

        const rawPaid: Record<string, number> = {};
        const rawOwed: Record<string, number> = {};
        for (const id of memberIds) {
          rawPaid[id] = Number(customPaidMap[id]) || 0;
          rawOwed[id] = Number(customOwedMap[id]) || 0;
        }

        const computed = buildCustomSplits(parsedAmount, parsedRate, memberIds, rawPaid, rawOwed);
        finalAmountKrw = computed.amountKrw;
        finalSplits = computed.splits;
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '금액 계산에 실패했습니다.');
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    try {
      await saveExpense(
        {
          schedule_id: editingExpense ? editingExpense.schedule_id : linkedScheduleId,
          title: title.trim(),
          amount: parsedAmount,
          currency,
          exchange_rate: parsedRate,
          amount_krw: finalAmountKrw,
          split_mode: splitMode,
          splits: finalSplits,
          memo: memo.trim()
        },
        editingExpense
      );
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '지출 저장에 실패했습니다.');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 sm:items-center">
      <div className="flex max-h-[92dvh] w-full max-w-[480px] flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-triple-500" />
            <h2 className="text-base font-bold text-slate-900">
              {editingExpense ? '정산 내역 수정' : '정산 등록하기'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-5 py-4 pb-safe">
          {/* 1. 항목명 */}
          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-500">항목명 *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예: 우육면 저녁 식사"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-triple-500"
            />
          </div>

          {/* 2. 통화 선택 + 금액 + 여행 공통 환율 표시 */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-200/70 p-1">
              {CURRENCIES.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleCurrencyChange(code)}
                  className={`rounded-lg py-1.5 text-xs font-bold transition ${
                    currency === code
                      ? 'bg-white text-triple-600 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {code === 'TWD' ? '대만 TWD' : code === 'KRW' ? '원화 KRW' : '달러 USD'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-500">
                  총 결제 금액 ({currency})
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-base font-bold outline-none focus:border-triple-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-500">
                  여행 공통 환율
                </label>
                <div className="flex h-[46px] flex-col justify-center rounded-xl border border-slate-200 bg-slate-100 px-3">
                  <span className="text-sm font-bold text-slate-700">
                    {currency === 'KRW'
                      ? '1 KRW = 1원'
                      : `1 ${currency} = ${parsedRate.toLocaleString()}원`}
                  </span>
                  {currency !== 'KRW' && (
                    <span className="text-[10px] font-medium text-slate-400">
                      설정 탭에서 일괄 변경
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-triple-50 px-3 py-2 text-xs">
              <span className="font-semibold text-triple-600">원화 환산 정산 금액</span>
              <span className={`text-sm font-extrabold ${equalPreview.overflowError ? 'text-rose-500' : 'text-triple-600'}`}>{liveTotalKrw === null ? '계산 범위 초과' : formatKrw(liveTotalKrw)}</span>
            </div>
          </div>

          {/* 3. 결제 / 이용 매트릭스 */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">결제 · 이용 멤버</span>
              <button
                type="button"
                onClick={() => handleSwitchMode(splitMode === 'equal' ? 'custom' : 'equal')}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                  splitMode === 'custom'
                    ? 'bg-triple-500 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {splitMode === 'custom' ? '체크박스 균등 분할로' : '직접 입력하기'}
              </button>
            </div>

            {splitMode === 'equal' ? (
              <div className="overflow-hidden rounded-xl border border-slate-100">
                <div className="grid grid-cols-[1fr_64px_64px_92px] bg-slate-50 px-3 py-2 text-center text-[11px] font-bold text-slate-500">
                  <span className="text-left">이름</span>
                  <span>결제</span>
                  <span>이용</span>
                  <span className="text-right">1인 부담</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {members.map((member) => {
                    const entry = equalPreview.splits[member.id];
                    return (
                      <div
                        key={member.id}
                        className="grid grid-cols-[1fr_64px_64px_92px] items-center px-3 py-2.5 text-sm"
                      >
                        <span className="font-bold text-slate-800">{member.name}</span>
                        <div className="flex justify-center">
                          <input
                            type="checkbox"
                            checked={Boolean(payerCheckedMap[member.id])}
                            onChange={(e) =>
                              setPayerCheckedMap((prev) => ({ ...prev, [member.id]: e.target.checked }))
                            }
                            className="h-5 w-5 accent-triple-500"
                          />
                        </div>
                        <div className="flex justify-center">
                          <input
                            type="checkbox"
                            checked={Boolean(userCheckedMap[member.id])}
                            onChange={(e) =>
                              setUserCheckedMap((prev) => ({ ...prev, [member.id]: e.target.checked }))
                            }
                            className="h-5 w-5 accent-triple-mint"
                          />
                        </div>
                        <span className="text-right text-xs font-semibold text-slate-600">
                          {formatKrw(entry?.owedKrw || 0)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-[68px_1fr_1fr] gap-2 px-1 text-center text-[11px] font-bold text-slate-500">
                  <span className="text-left">이름</span>
                  <span>결제액 ({currency})</span>
                  <span>이용액 ({currency})</span>
                </div>
                {members.map((member) => (
                  <div key={member.id} className="grid grid-cols-[68px_1fr_1fr] items-center gap-2">
                    <span className="truncate text-sm font-bold text-slate-800">{member.name}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={customPaidMap[member.id] ?? '0'}
                      onChange={(e) =>
                        setCustomPaidMap((prev) => ({ ...prev, [member.id]: e.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-right text-sm font-semibold outline-none focus:border-triple-500"
                    />
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={customOwedMap[member.id] ?? '0'}
                      onChange={(e) =>
                        setCustomOwedMap((prev) => ({ ...prev, [member.id]: e.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-right text-sm font-semibold outline-none focus:border-triple-500"
                    />
                  </div>
                ))}

                <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-500">결제 합계 / 총액</span>
                    <span
                      className={
                        Math.abs(customSums.paidSum - parsedAmount) <= 0.01
                          ? 'font-bold text-emerald-600'
                          : 'font-bold text-rose-500'
                      }
                    >
                      {customSums.paidSum.toLocaleString()} / {parsedAmount.toLocaleString()} {currency}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">이용 합계 / 총액</span>
                    <span
                      className={
                        Math.abs(customSums.owedSum - parsedAmount) <= 0.01
                          ? 'font-bold text-emerald-600'
                          : 'font-bold text-rose-500'
                      }
                    >
                      {customSums.owedSum.toLocaleString()} / {parsedAmount.toLocaleString()} {currency}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 4. 메모 */}
          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-500">메모 (선택)</label>
            <input
              type="text"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="예: 현금 결제, 맥주 추가한 사람 따로 계산"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-triple-500"
            />
          </div>

          {(errorMessage || equalPreview.overflowError) && <p className="text-xs font-semibold text-rose-500">{errorMessage || equalPreview.overflowError}</p>}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-2xl bg-triple-500 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-triple-600 disabled:opacity-50"
          >
            {saving ? '저장 중...' : editingExpense ? '정산 수정 저장' : '정산 저장하기'}
          </button>
        </form>
      </div>
    </div>
  );
};
