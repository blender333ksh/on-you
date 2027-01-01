import React, { useMemo, useState } from 'react';
import { ArrowRight, Copy, Check } from 'lucide-react';
import { useTrip } from '../context/TripContext';
import { calculateSettlement } from '../lib/settlement';
import { formatKrw } from '../lib/format';

export const SettlementPage: React.FC = () => {
  const { trip, members, expenses } = useTrip();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const { balances, transfers, totalKrw } = useMemo(
    () => calculateSettlement(members, expenses, trip?.default_rates),
    [members, expenses, trip?.default_rates]
  );

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      window.alert(`복사 내용: ${text}`);
    }
  };

  return (
    <div className="pb-28">
      <header className="border-b border-slate-100 bg-white px-5 pt-5 pb-4">
        <h1 className="text-xl font-extrabold text-slate-900">최종 정산</h1>
        <p className="mt-1 text-xs text-slate-500">
          총 지출 <strong className="text-slate-800">{formatKrw(totalKrw)}</strong> 기준 최소 송금 계산 결과입니다.
        </p>
        {trip?.default_rates && (
          <p className="mt-1 text-[11px] font-semibold text-triple-600">
            적용 공통 환율: 1 TWD = {Number(trip.default_rates.TWD).toLocaleString()}원 · 1 USD ={' '}
            {Number(trip.default_rates.USD).toLocaleString()}원
          </p>
        )}
      </header>

      <main className="space-y-6 px-4 pt-5">
        {/* 1. 최소 이체 송금 가이드 */}
        <section>
          <h2 className="mb-2.5 px-1 text-sm font-extrabold text-slate-900">
            이렇게 보내면 정산 끝!
          </h2>

          {transfers.length === 0 ? (
            <div className="rounded-2xl border border-slate-100 bg-white py-10 text-center text-sm font-semibold text-slate-400">
              주고받을 정산 금액이 없습니다.
            </div>
          ) : (
            <div className="space-y-3">
              {transfers.map((item, idx) => {
                const amountKey = `amt-${idx}`;
                const bankKey = `bank-${idx}`;

                return (
                  <div
                    key={`${item.from.id}-${item.to.id}`}
                    className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                        <span className="rounded-lg bg-rose-50 px-2.5 py-1 text-rose-600">
                          {item.from.name}
                        </span>
                        <ArrowRight className="h-4 w-4 text-slate-400" />
                        <span className="rounded-lg bg-triple-50 px-2.5 py-1 text-triple-600">
                          {item.to.name}
                        </span>
                      </div>
                      <span className="text-lg font-extrabold text-slate-900">
                        {formatKrw(item.amountKrw)}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                      <span className="text-xs text-slate-500">
                        {item.to.bank_info
                          ? `${item.to.name} 계좌: ${item.to.bank_info}`
                          : `${item.to.name} 계좌 미등록 (설정 탭에서 입력)`}
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopy(amountKey, String(item.amountKrw))}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
                        >
                          {copiedKey === amountKey ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>금액 복사</span>
                        </button>
                        {item.to.bank_info && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(bankKey, item.to.bank_info)}
                            className="inline-flex items-center gap-1 rounded-lg bg-triple-50 px-2.5 py-1 text-[11px] font-bold text-triple-600 hover:bg-triple-100"
                          >
                            {copiedKey === bankKey ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>계좌 복사</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. 멤버별 상세 잔액 */}
        <section>
          <h2 className="mb-2.5 px-1 text-sm font-extrabold text-slate-900">멤버별 정산 현황</h2>
          <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white divide-y divide-slate-100">
            {balances.map(({ member, paidKrw, owedKrw, netKrw }) => (
              <div key={member.id} className="flex items-center justify-between px-4 py-3.5">
                <div>
                  <p className="text-sm font-extrabold text-slate-900">{member.name}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    낸 돈 {formatKrw(paidKrw)} · 쓴 돈 {formatKrw(owedKrw)}
                  </p>
                </div>
                <div className="text-right">
                  <p
                    className={`text-sm font-extrabold ${
                      netKrw > 0
                        ? 'text-triple-600'
                        : netKrw < 0
                          ? 'text-rose-500'
                          : 'text-slate-400'
                    }`}
                  >
                    {netKrw > 0
                      ? `+${formatKrw(netKrw)}`
                      : netKrw < 0
                        ? formatKrw(netKrw)
                        : '0원'}
                  </p>
                  <p className="text-[10px] font-semibold text-slate-400">
                    {netKrw > 0 ? '받을 돈' : netKrw < 0 ? '보낼 돈' : '정산 완료'}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
};
