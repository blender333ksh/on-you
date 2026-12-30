import React, { useEffect, useMemo, useState } from 'react';
import { Plus, ExternalLink, Image as ImageIcon, Wallet } from 'lucide-react';
import { useTrip } from '../context/TripContext';
import { CATEGORY_META, formatKrw, formatShortDate, getDateList } from '../lib/format';
import { buildFallbackGoogleMapsUrl, getGooglePlacePhotoUrl } from '../lib/googlePlaces';
import { getSignedPhotoUrls } from '../lib/imageUpload';
import { ScheduleFormModal } from '../components/ScheduleFormModal';
import { ScheduleDetailModal } from '../components/ScheduleDetailModal';
import { ExpenseFormModal } from '../components/ExpenseFormModal';
import { AuditLogModal } from '../components/AuditLogModal';
import type { Expense, Schedule } from '../types/models';

export const SchedulePage: React.FC = () => {
  const { trip, schedules, expenses } = useTrip();

  const tripDates = useMemo(
    () => (trip ? getDateList(trip.start_date, trip.end_date) : []),
    [trip]
  );

  const [selectedDate, setSelectedDate] = useState<string>('ALL');
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});

  const [scheduleFormOpen, setScheduleFormOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<Schedule | null>(null);
  const [detailScheduleId, setDetailScheduleId] = useState<string | null>(null);

  const [expenseFormOpen, setExpenseFormOpen] = useState(false);
  const [expenseTargetSchedule, setExpenseTargetSchedule] = useState<Schedule | null>(null);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);

  const [auditState, setAuditState] = useState<{ open: boolean; entityId?: string; title?: string }>({
    open: false
  });

  // 각 일정의 첫 번째 업로드 사진만 썸네일 서명 URL 로드
  useEffect(() => {
    const firstPaths = schedules
      .map((s) => s.image_paths?.[0])
      .filter((p): p is string => Boolean(p));

    if (firstPaths.length === 0) {
      return;
    }

    let cancelled = false;
    getSignedPhotoUrls(firstPaths).then((urls) => {
      if (!cancelled) {
        setThumbUrls(urls);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [schedules]);

  if (!trip) {
    return null;
  }

  const expenseSumBySchedule = new Map<string, { count: number; totalKrw: number }>();
  for (const exp of expenses) {
    if (!exp.schedule_id) continue;
    const prev = expenseSumBySchedule.get(exp.schedule_id) || { count: 0, totalKrw: 0 };
    expenseSumBySchedule.set(exp.schedule_id, {
      count: prev.count + 1,
      totalKrw: prev.totalKrw + exp.amount_krw
    });
  }

  const visibleDates = selectedDate === 'ALL' ? tripDates : [selectedDate];
  const activeDetailSchedule = schedules.find((s) => s.id === detailScheduleId) || null;
  const defaultNewDate = selectedDate === 'ALL' ? tripDates[0] || trip.start_date : selectedDate;

  return (
    <div className="pb-28">
      {/* 트리플 스타일 상단 헤더 */}
      <header className="sticky top-0 z-20 border-b border-slate-100 bg-white/95 backdrop-blur">
        <div className="px-5 pt-4 pb-3">
          <div className="flex items-end justify-between">
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">{trip.title}</h1>
              <p className="mt-0.5 text-xs font-medium text-slate-400">
                {trip.start_date} ~ {trip.end_date}
              </p>
            </div>
            <span className="rounded-full bg-triple-50 px-2.5 py-1 text-[11px] font-bold text-triple-600">
              총 {schedules.length}개 일정
            </span>
          </div>
        </div>

        {/* Day별 가로 스크롤 탭 */}
        <div className="flex gap-2 overflow-x-auto px-5 pb-3 no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedDate('ALL')}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              selectedDate === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            전체
          </button>
          {tripDates.map((dateStr, idx) => {
            const active = selectedDate === dateStr;
            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => setSelectedDate(dateStr)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'bg-triple-500 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Day {idx + 1} · {formatShortDate(dateStr)}
              </button>
            );
          })}
        </div>
      </header>

      {/* Day별 세로 타임라인 */}
      <main className="space-y-7 px-4 pt-5">
        {visibleDates.map((dateStr) => {
          const dayIndex = tripDates.indexOf(dateStr);
          const daySchedules = schedules.filter((s) => s.travel_date === dateStr);

          return (
            <section key={dateStr}>
              <div className="mb-3 flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-slate-900">
                    Day {dayIndex >= 0 ? dayIndex + 1 : 1}
                  </span>
                  <span className="text-xs font-semibold text-slate-400">
                    {formatShortDate(dateStr)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(dateStr);
                    setEditingSchedule(null);
                    setScheduleFormOpen(true);
                  }}
                  className="text-xs font-bold text-triple-500 hover:text-triple-600"
                >
                  + 일정 추가
                </button>
              </div>

              {daySchedules.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(dateStr);
                    setEditingSchedule(null);
                    setScheduleFormOpen(true);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-slate-200 bg-white py-6 text-xs font-semibold text-slate-400 hover:border-triple-500 hover:text-triple-500"
                >
                  <Plus className="h-4 w-4" />
                  <span>이 날의 첫 일정을 추가해 보세요</span>
                </button>
              ) : (
                <div className="relative space-y-3 pl-7">
                  {/* 타임라인 세로 연결선 */}
                  <div className="absolute bottom-4 left-[11px] top-4 w-[2px] bg-slate-200" />

                  {daySchedules.map((item, idx) => {
                    const meta = CATEGORY_META[item.category];
                    const expSummary = expenseSumBySchedule.get(item.id);
                    const firstUserPhoto = item.image_paths?.[0] ? thumbUrls[item.image_paths[0]] : null;
                    const googleThumb = !firstUserPhoto
                      ? getGooglePlacePhotoUrl(item.google_photo_name)
                      : null;
                    const cardThumb = firstUserPhoto || googleThumb;
                    const mapsUrl =
                      item.google_maps_url || buildFallbackGoogleMapsUrl(item.title, item.address);

                    return (
                      <div key={item.id} className="relative">
                        {/* 트리플 스타일 번호 핀 */}
                        <div
                          className={`absolute -left-7 top-4 flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold text-white shadow-sm ${meta.dotClass}`}
                        >
                          {idx + 1}
                        </div>

                        <div
                          onClick={() => setDetailScheduleId(item.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') setDetailScheduleId(item.id);
                          }}
                          className="flex cursor-pointer items-stretch gap-3 rounded-2xl border border-slate-100 bg-white p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] transition active:scale-[0.99]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="mb-1 flex items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                              >
                                {meta.emoji} {meta.label}
                              </span>
                              {item.start_time && (
                                <span className="text-[11px] font-bold text-slate-400">
                                  {item.start_time}
                                </span>
                              )}
                            </div>

                            <h3 className="truncate text-[15px] font-extrabold text-slate-900">
                              {item.title}
                            </h3>

                            {item.memo && (
                              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                                {item.memo}
                              </p>
                            )}

                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                              <a
                                href={mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-200"
                              >
                                <ExternalLink className="h-3 w-3 text-triple-500" />
                                <span>구글지도</span>
                              </a>

                              {expSummary && (
                                <span className="inline-flex items-center gap-1 rounded-lg bg-triple-50 px-2 py-1 text-[11px] font-bold text-triple-600">
                                  <Wallet className="h-3 w-3" />
                                  <span>{formatKrw(expSummary.totalKrw)}</span>
                                </span>
                              )}

                              {item.image_paths.length > 0 && (
                                <span className="inline-flex items-center gap-0.5 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700">
                                  <ImageIcon className="h-3 w-3" />
                                  <span>{item.image_paths.length}</span>
                                </span>
                              )}
                            </div>
                          </div>

                          {/* 우측 대표사진 썸네일 */}
                          {cardThumb && (
                            <div className="h-20 w-20 shrink-0 self-center overflow-hidden rounded-xl bg-slate-100">
                              <img
                                src={cardThumb}
                                alt={item.title}
                                loading="lazy"
                                className="h-full w-full object-cover"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </main>

      {/* 하단 플로팅 '+ 새로운 일정 추가하기' 버튼 */}
      <div className="pointer-events-none fixed bottom-20 left-0 right-0 z-20 flex justify-center px-4 pb-safe">
        <button
          type="button"
          onClick={() => {
            setEditingSchedule(null);
            setScheduleFormOpen(true);
          }}
          className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-triple-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-triple-500/30 hover:bg-triple-600 active:scale-95"
        >
          <Plus className="h-4 w-4" />
          <span>새로운 일정 추가하기</span>
        </button>
      </div>

      {/* 모달들 */}
      <ScheduleFormModal
        open={scheduleFormOpen}
        onClose={() => {
          setScheduleFormOpen(false);
          setEditingSchedule(null);
        }}
        defaultDate={defaultNewDate}
        editingSchedule={editingSchedule}
      />

      <ScheduleDetailModal
        schedule={activeDetailSchedule}
        onClose={() => setDetailScheduleId(null)}
        onEditSchedule={(schedule) => {
          setEditingSchedule(schedule);
          setScheduleFormOpen(true);
        }}
        onAddExpense={(schedule) => {
          setEditingExpense(null);
          setExpenseTargetSchedule(schedule);
          setExpenseFormOpen(true);
        }}
        onEditExpense={(expense) => {
          setExpenseTargetSchedule(null);
          setEditingExpense(expense);
          setExpenseFormOpen(true);
        }}
        onOpenAudit={(entityId, title) => {
          setAuditState({ open: true, entityId, title });
        }}
      />

      <ExpenseFormModal
        open={expenseFormOpen}
        onClose={() => {
          setExpenseFormOpen(false);
          setExpenseTargetSchedule(null);
          setEditingExpense(null);
        }}
        linkedScheduleId={expenseTargetSchedule?.id || null}
        defaultTitle={expenseTargetSchedule?.title || ''}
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
