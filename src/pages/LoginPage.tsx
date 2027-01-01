import React, { useState } from 'react';
import { Lock, User, KeyRound, FlaskConical, Check } from 'lucide-react';
import { useTrip } from '../context/TripContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { getLastTripCode } from '../lib/storage';

const QUICK_TRIP_CODES = [{ code: 'KAO27', label: '가오슝' }] as const;

export const LoginPage: React.FC = () => {
  const { signIn, enterTestMode } = useTrip();

  const [tripCode, setTripCode] = useState(() => getLastTripCode() || 'KAO27');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const normalizedCode = tripCode.trim().toUpperCase();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!tripCode.trim() || !name.trim() || !password) {
      setErrorMessage('여행 코드, 이름, 비밀번호를 모두 입력해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn({
        tripCode,
        name,
        password,
        rememberMe
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '로그인에 실패했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#F7F8FA] px-5 py-10">
      <div className="w-full max-w-[400px] rounded-3xl border border-slate-100 bg-white p-7 shadow-sm">
        <div className="mb-7 text-center">
          <img
            src={`${import.meta.env.BASE_URL}pwa-192x192.png`}
            alt="잘먹었다 앱 로고"
            className="mx-auto mb-3 h-16 w-16 rounded-2xl object-cover shadow-md shadow-slate-900/10"
          />
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">여행 입장하기</h1>
          <p className="mt-1 text-xs text-slate-500">
            공유받은 여행 코드, 이름, 비밀번호를 입력해 주세요.
          </p>
        </div>

        {!isSupabaseConfigured && (
          <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            환경변수(<code>VITE_SUPABASE_URL</code>, <code>VITE_SUPABASE_ANON_KEY</code>)가 아직 설정되지 않았습니다. 아래 <strong>테스트 모드</strong>는 바로 체험할 수 있습니다.
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-500">여행 코드</label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                autoComplete="off"
                value={tripCode}
                onChange={(e) => setTripCode(e.target.value)}
                placeholder="예: KAO27"
                className="w-full rounded-2xl border border-slate-200 py-2.5 pl-10 pr-3.5 text-sm font-medium outline-none focus:border-triple-500"
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {QUICK_TRIP_CODES.map((preset) => {
                const selected = normalizedCode === preset.code;
                return (
                  <button
                    key={preset.code}
                    type="button"
                    onClick={() => setTripCode(preset.code)}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold transition ${
                      selected
                        ? 'border-triple-500 bg-triple-50 text-triple-600'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {selected && <Check className="h-3 w-3" />}
                    <span>
                      {preset.code} · {preset.label}
                    </span>
                  </button>
                );
              })}
              {tripCode && (
                <button
                  type="button"
                  onClick={() => setTripCode('')}
                  className="rounded-full px-2.5 py-1 text-[11px] font-semibold text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  직접 입력
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-500">이름</label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="미리 등록된 본인 이름"
                className="w-full rounded-2xl border border-slate-200 py-2.5 pl-10 pr-3.5 text-sm font-medium outline-none focus:border-triple-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-500">비밀번호</label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="공통 비밀번호"
                className="w-full rounded-2xl border border-slate-200 py-2.5 pl-10 pr-3.5 text-sm font-medium outline-none focus:border-triple-500"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs font-medium text-slate-600">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded accent-triple-500"
            />
            <span>이 기기 기억하기 (매번 로그인 생략)</span>
          </label>

          {errorMessage && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
              {errorMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 w-full rounded-2xl bg-triple-500 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-triple-600 disabled:opacity-50"
          >
            {submitting ? '입장 중...' : '입장하기'}
          </button>
        </form>

        <div className="mt-4 border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              if (!submitting) enterTestMode();
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-amber-200 bg-amber-50 py-3 text-xs font-extrabold text-amber-700 hover:bg-amber-100 disabled:opacity-50"
          >
            <FlaskConical className="h-4 w-4" />
            <span>테스트 모드로 체험하기 (엄준식)</span>
          </button>
          <p className="mt-1.5 text-center text-[11px] text-slate-400">
            브라우저 세션 안에서만 동작하며 실제 DB에 영향을 주지 않습니다.
          </p>
        </div>

        <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-400">
          아이폰은 사파리에서 먼저 <strong>홈 화면에 추가</strong>한 뒤
          <br />
          바탕화면 아이콘으로 열어 로그인하면 계속 유지됩니다.
        </p>
      </div>
    </div>
  );
};
