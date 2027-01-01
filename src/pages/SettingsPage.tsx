import React, { useEffect, useState } from 'react';
import { History, LogOut, RefreshCw, Save, Smartphone } from 'lucide-react';
import { useTrip } from '../context/TripContext';
import { fetchLatestKrwRates } from '../lib/exchangeRate';
import { isValidExchangeRate, MAX_EXCHANGE_RATE, MIN_EXCHANGE_RATE } from '../lib/settlement';
import { AuditLogModal } from '../components/AuditLogModal';

export const SettingsPage: React.FC = () => {
  const {
    trip,
    isTestMode,
    currentMember,
    members,
    updateTripRates,
    updateMyBankInfo,
    signOut
  } = useTrip();

  const [twdRate, setTwdRate] = useState('44');
  const [usdRate, setUsdRate] = useState('1400');
  const [bankInfo, setBankInfo] = useState('');
  const [fetchingRates, setFetchingRates] = useState(false);
  const [rateFetchedAt, setRateFetchedAt] = useState<string | null>(null);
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
    window.setTimeout(() => setToast(null), 2600);
  };

  const handleFetchLatestRates = async () => {
    setFetchingRates(true);
    try {
      const latest = await fetchLatestKrwRates();
      setTwdRate(String(latest.TWD));
      setUsdRate(String(latest.USD));
      setRateFetchedAt(latest.updatedAtLabel);
      showToast('최신 환율을 불러왔습니다. 확인 후 [기본 환율 저장]을 눌러 반영하세요.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '최신 환율을 불러오지 못했습니다.');
    } finally {
      setFetchingRates(false);
    }
  };

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextTwd = Number(twdRate);
    const nextUsd = Number(usdRate);
    if (!isValidExchangeRate(nextTwd) || !isValidExchangeRate(nextUsd)) {
      showToast(`환율은 ${MIN_EXCHANGE_RATE} 이상 ${MAX_EXCHANGE_RATE.toLocaleString()} 이하의 숫자로 입력해 주세요.`);
      return;
    }

    if (
      trip.default_rates &&
      Number(trip.default_rates.TWD) === nextTwd &&
      Number(trip.default_rates.USD) === nextUsd
    ) {
      showToast('변경된 환율이 없습니다.');
      return;
    }

    setSavingRates(true);
    try {
      await updateTripRates({
        KRW: 1,
        TWD: nextTwd,
        USD: nextUsd
      });
      setRateFetchedAt(null);
      showToast('기본 환율이 저장되어 모든 외화 정산에 반영되었습니다.');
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
      await updateMyBankInfo(bankInfo);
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
            {isTestMode
              ? '테스트 모드에서는 현재 브라우저 세션에만 임시 저장됩니다.'
              : 'DB에만 안전하게 저장되며, 정산 탭에서 친구들이 원탭으로 복사할 수 있습니다.'}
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

        {/* 여행 공통 적용 환율 (A-2) */}
        <form onSubmit={handleSaveRates} className="rounded-2xl border border-slate-100 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-slate-900">여행 공통 환율</h2>
            <button
              type="button"
              onClick={() => void handleFetchLatestRates()}
              disabled={fetchingRates || savingRates}
              className="inline-flex items-center gap-1 rounded-xl bg-triple-50 px-3 py-1.5 text-xs font-bold text-triple-600 hover:bg-triple-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${fetchingRates ? 'animate-spin' : ''}`} />
              <span>{fetchingRates ? '불러오는 중...' : '최신 환율 불러오기'}</span>
            </button>
          </div>
          <p className="text-xs leading-relaxed text-slate-500">
            저장하면 모든 외화 지출과 최종 정산 금액이 새 환율로 일괄 재계산되며, 수정 기록에 남습니다.
          </p>
          {rateFetchedAt && (
            <p className="rounded-xl bg-triple-50 px-3 py-1.5 text-[11px] font-semibold text-triple-600">
              최신 환율 기준 시각: {rateFetchedAt} (아래 [기본 환율 저장]을 눌러야 반영됩니다)
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-500">1 TWD (대만) = 원</label>
              <input
                type="number"
                step="any"
                min={MIN_EXCHANGE_RATE}
                max={MAX_EXCHANGE_RATE}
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
                min={MIN_EXCHANGE_RATE}
                max={MAX_EXCHANGE_RATE}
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
              <p className="text-xs text-slate-400">일정·지출·환율 변경 포함 최근 500건</p>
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
            <span>앱으로 설치하는 법</span>
          </div>
          <ul className="space-y-1.5 text-xs leading-relaxed text-slate-500">
            <li>• 아이폰(Safari): 하단 공유 버튼(□↑) → <strong>홈 화면에 추가</strong></li>
            <li>
              • 갤럭시(Chrome): 우측 상단 메뉴(⋮) → <strong>설치 및 바로가기 만들기</strong> → <strong>설치</strong>{' '}
              <span className="text-slate-400">(바로가기 만들기 아님)</span>
            </li>
          </ul>
        </div>

        {/* 로그아웃 / 테스트 모드 종료 */}
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-rose-100 bg-white py-3.5 text-sm font-bold text-rose-500 hover:bg-rose-50"
        >
          <LogOut className="h-4 w-4" />
          <span>{isTestMode ? '테스트 모드 종료' : '로그아웃'}</span>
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
