import React, { useEffect, useState } from 'react';
import { History, LogOut, Save, Smartphone } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useTrip } from '../context/TripContext';
import { AuditLogModal } from '../components/AuditLogModal';

export const SettingsPage: React.FC = () => {
  const { trip, currentMember, members, refreshData, signOut } = useTrip();

  const [twdRate, setTwdRate] = useState('44');
  const [usdRate, setUsdRate] = useState('1400');
  const [bankInfo, setBankInfo] = useState('');
  const [savingRates, setSavingRates] = useState(false);
  const [savingBank, setSavingBank] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);

  useEffect(() => {
    if (trip?.default_rates) {
      setTwdRate(String(trip.default_rates.TWD ?? 44));
      setUsdRate(String(trip.default_rates.USD ?? 1400));
    }
  }, [trip]);

  useEffect(() => {
    if (currentMember) {
      setBankInfo(currentMember.bank_info || '');
    }
  }, [currentMember]);

  if (!trip || !currentMember) {
    return null;
  }

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2000);
  };

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextTwd = Number(twdRate);
    const nextUsd = Number(usdRate);
    if (nextTwd <= 0 || nextUsd <= 0) {
      showToast('환율은 0보다 큰 숫자로 입력해 주세요.');
      return;
    }

    setSavingRates(true);
    try {
      const { error } = await supabase
        .from('trips')
        .update({
          default_rates: {
            KRW: 1,
            TWD: nextTwd,
            USD: nextUsd
          }
        })
        .eq('id', trip.id);

      if (error) throw error;
      await refreshData();
      showToast('기본 환율이 저장되었습니다.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '환율 저장에 실패했습니다.');
    } finally {
      setSavingRates(false);
    }
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBank(true);
    try {
      const { error } = await supabase
        .from('members')
        .update({ bank_info: bankInfo.trim() })
        .eq('id', currentMember.id);

      if (error) throw error;
      await refreshData();
      showToast('정산용 계좌 정보가 저장되었습니다.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '계좌 저장에 실패했습니다.');
    } finally {
      setSavingBank(false);
    }
  };

  return (
    <div className="pb-28">
      <header className="border-b border-slate-100 bg-white px-5 pt-5 pb-4">
        <h1 className="text-xl font-extrabold text-slate-900">설정</h1>
        <p className="mt-1 text-xs text-slate-500">
          현재 로그인: <strong className="text-triple-600">{currentMember.name}</strong> ({trip.title})
        </p>
      </header>

      <main className="space-y-4 px-4 pt-5">
        {toast && (
          <div className="rounded-xl bg-slate-900 px-4 py-2.5 text-center text-xs font-bold text-white">
            {toast}
          </div>
        )}

        {/* 내 정산 계좌번호 */}
        <form onSubmit={handleSaveBank} className="rounded-2xl border border-slate-100 bg-white p-4 space-y-3">
          <h2 className="text-sm font-extrabold text-slate-900">내 정산용 계좌번호</h2>
          <p className="text-xs text-slate-500">
            DB에만 안전하게 저장되며, 정산 탭에서 친구들이 원탭으로 복사할 수 있습니다.
          </p>
          <input
            type="text"
            value={bankInfo}
            onChange={(e) => setBankInfo(e.target.value)}
            placeholder="예: 카카오뱅크 3333-00-0000000"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-triple-500"
          />
          <button
            type="submit"
            disabled={savingBank}
            className="inline-flex items-center gap-1.5 rounded-xl bg-triple-500 px-4 py-2 text-xs font-bold text-white hover:bg-triple-600 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{savingBank ? '저장 중...' : '계좌 저장'}</span>
          </button>
        </form>

        {/* 여행 기본 환율 */}
        <form onSubmit={handleSaveRates} className="rounded-2xl border border-slate-100 bg-white p-4 space-y-3">
          <h2 className="text-sm font-extrabold text-slate-900">기본 적용 환율</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-500">1 TWD (대만) = 원</label>
              <input
                type="number"
                step="any"
                value={twdRate}
                onChange={(e) => setTwdRate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold outline-none focus:border-triple-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-500">1 USD (달러) = 원</label>
              <input
                type="number"
                step="any"
                value={usdRate}
                onChange={(e) => setUsdRate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold outline-none focus:border-triple-500"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingRates}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{savingRates ? '저장 중...' : '기본 환율 저장'}</span>
          </button>
        </form>

        {/* 전체 수정·삭제 역사 보기 */}
        <button
          type="button"
          onClick={() => setAuditOpen(true)}
          className="flex w-full items-center justify-between rounded-2xl border border-slate-100 bg-white p-4 text-left hover:bg-slate-50"
        >
          <div className="flex items-center gap-2.5">
            <History className="h-5 w-5 text-triple-500" />
            <div>
              <p className="text-sm font-extrabold text-slate-900">전체 수정 · 삭제 기록 보기</p>
              <p className="text-xs text-slate-400">삭제된 일정·지출 포함 최근 500건</p>
            </div>
          </div>
        </button>

        {/* 함께하는 멤버 */}
        <div className="rounded-2xl border border-slate-100 bg-white p-4">
          <h2 className="mb-2.5 text-sm font-extrabold text-slate-900">
            함께하는 멤버 ({members.length}명)
          </h2>
          <div className="flex flex-wrap gap-2">
            {members.map((m) => (
              <span
                key={m.id}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                  m.id === currentMember.id
                    ? 'bg-triple-50 text-triple-600'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {m.name}
                {m.id === currentMember.id ? ' (나)' : ''}
              </span>
            ))}
          </div>
        </div>

        {/* 홈 화면 추가 안내 */}
        <div className="rounded-2xl border border-slate-100 bg-white p-4">
          <div className="mb-1.5 flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
            <Smartphone className="h-4 w-4 text-triple-500" />
            <span>홈 화면에 추가하는 법</span>
          </div>
          <ul className="space-y-1 text-xs leading-relaxed text-slate-500">
            <li>• 아이폰(Safari): 하단 공유 버튼(□↑) → <strong>홈 화면에 추가</strong></li>
            <li>• 갤럭시(Chrome): 우측 상단 메뉴(⋮) → <strong>홈 화면에 추가</strong></li>
          </ul>
        </div>

        {/* 로그아웃 */}
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-rose-100 bg-white py-3.5 text-sm font-bold text-rose-500 hover:bg-rose-50"
        >
          <LogOut className="h-4 w-4" />
          <span>로그아웃</span>
        </button>
      </main>

      <AuditLogModal
        open={auditOpen}
        onClose={() => setAuditOpen(false)}
        title="전체 수정 · 삭제 기록"
      />
    </div>
  );
};
