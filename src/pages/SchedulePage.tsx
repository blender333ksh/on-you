import React, { useEffect, useMemo, useState } from 'react';
import { Plus, ExternalLink, Image as ImageIcon, Lock } from 'lucide-react';
import { useTrip } from '../context/TripContext';
import {
  CATEGORY_META,
  formatCompactDate,
  formatKrw,
  formatShortDate,
  formatTimeRange,
  getDateList
} from '../lib/format';
import { buildFallbackGoogleMapsUrl, getGooglePlacePhotoUrl } from '../lib/googlePlaces';
import { getSignedPhotoUrls } from '../lib/imageUpload';
import { CategoryIcon } from '../components/CategoryIcon';
import { ScheduleFormModal } from '../components/ScheduleFormModal';
import { ScheduleDetailModal } from '../components/ScheduleDetailModal';
import { ExpenseFormModal } from '../components/ExpenseFormModal';
import { AuditLogModal } from '../components/AuditLogModal';
import type { Expense, Schedule } from '../types/models';

export const SchedulePage: React.FC = () => {
  const { trip, isTestMode, schedules, expenses } = useTrip();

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

  useEffect(() => {
    if (isTestMode) {
      setThumbUrls({});
      return;
    }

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
  }, [schedules, isTestMode]);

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
  const useScrollTabs = tripDates.length >= 6;

  return (
    <div className="pb-32">
      <header
        className={`sticky ${
          isTestMode ? 'top-10' : 'top-0'
        } z-20 border-b border-slate-100 bg-white/95 backdrop-blur`}
      >
        <div className="flex items-baseline justify-between gap-2 px-4 pt-2.5 pb-1.5">
          <h1 className="truncate text-[15px] font-extrabold tracking-tight text-slate-900">
            {trip.title}
          </h1>
          <span className="shrink-0 text-[11px] font-semibold text-slate-400">
            {formatCompactDate(trip.start_date)}~{formatCompactDate(trip.end_date)} ·{' '}
            {schedules.length}개
          </span>
        </div>

        <div
          className={useScrollTabs ? 'flex overflow-x-auto px-2 no-scrollbar' : 'grid px-2'}
          style={
            useScrollTabs
              ? undefined
              : { gridTemplateColumns: `repeat(${tripDates.length + 1}, minmax(0, 1fr))` }
          }
        >
          <button
            type="button"
            onClick={() => setSelectedDate('ALL')}
            className={`relative flex items-center justify-center py-2 text-xs font-extrabold transition ${
              useScrollTabs ? 'min-w-[60px] shrink-0 px-2.5' : ''
            } ${selectedDate === 'ALL' ? 'text-slate-900' : 'text-slate-400 hover:text-slate-600'}`}
          >
            <span>전체</span>
            {selectedDate === 'ALL' && (
              <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-full bg-slate-900" />
            )}
          </button>

          {tripDates.map((dateStr, idx) => {
            const active = selectedDate === dateStr;
            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => setSelectedDate(dateStr)}
                className={`relative flex flex-col items-center justify-center py-1.5 transition ${
                  useScrollTabs ? 'min-w-[66px] shrink-0 px-2.5' : ''
                } ${active ? 'text-triple-600' : 'text-slate-400 hover:text-slate-600'}`}
              >
                <span className="text-[11px] font-extrabold leading-tight">Day {idx + 1}</span>
                <span
                  className={`mt-0.5 text-[10px] font-semibold leading-none ${
                    active ? 'text-triple-500' : 'text-slate-400'
                  }`}
                >
                  {formatCompactDate(dateStr)}
                </span>
                {active && (
                  <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-full bg-triple-500" />
                )}
              </button>
            );
          })}
        </div>
      </header>

      <main className="space-y-6 px-4 pt-4">
        {visibleDates.map((dateStr) => {
          const dayIndex = tripDates.indexOf(dateStr);
          const daySchedules = schedules.filter((s) => s.travel_date === dateStr);

          return (
            <section key={dateStr}>
              <div className="mb-2.5 flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-extrabold text-slate-900">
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
                  className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-slate-200 bg-white py-5 text-xs font-semibold text-slate-400 hover:border-triple-500 hover:text-triple-500"
                >
                  <Plus className="h-4 w-4" />
                  <span>이 날의 첫 일정을 추가해 보세요</span>
                </button>
              ) : (
                <div className="relative space-y-2.5 pl-6">
                  <div className="absolute bottom-3.5 left-[9px] top-3.5 w-[2px] bg-slate-200" />

                  {daySchedules.map((item, idx) => {
                    const meta = CATEGORY_META[item.category] || CATEGORY_META.etc;
                    const expSummary = expenseSumBySchedule.get(item.id);
                    const timeRange = formatTimeRange(item.start_time, item.end_time);
                    const firstUserPhoto = item.image_paths?.[0] ? thumbUrls[item.image_paths[0]] : null;
                    const googleThumb = !firstUserPhoto
                      ? getGooglePlacePhotoUrl(item.google_photo_name)
                      : null;
                    const cardThumb = firstUserPhoto || googleThumb;
                    const mapsUrl =
                      item.google_maps_url || buildFallbackGoogleMapsUrl(item.title, item.address);

                    return (
                      <div key={item.id} className="relative">
                        <div
                          className={`absolute -left-6 top-3 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-extrabold text-white shadow-sm ${meta.dotClass}`}
                        >
                          {item.category === 'flight' ? (
                            <CategoryIcon category="flight" className="h-3 w-3" />
                          ) : (
                            idx + 1
                          )}
                        </div>

                        <div
                          onClick={() => setDetailScheduleId(item.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') setDetailScheduleId(item.id);
                          }}
                          className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-100 bg-white px-3 py-2.5 shadow-[0_1px_6px_rgba(15,23,42,0.03)] transition active:scale-[0.99]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span
                                  className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                                >
                                  <CategoryIcon category={item.category} className="h-3 w-3" />
                                  <span>{meta.label}</span>
                                </span>
                                {timeRange && (
                                  <span className="truncate text-[11px] font-bold text-slate-400">
                                    {timeRange}
                                  </span>
                                )}
                                {item.is_locked && (
                                  <Lock
                                    className="h-3 w-3 shrink-0 text-slate-400"
                                    aria-label="삭제 잠금 일정"
                                  />
                                )}
                                {item.image_paths.length > 0 && (
                                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                    <ImageIcon className="h-2.5 w-2.5" />
                                    <span>{item.image_paths.length}</span>
                                  </span>
                                )}
                              </div>

                              <a
                                href={mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 hover:bg-slate-200"
                              >
                                <ExternalLink className="h-2.5 w-2.5 text-triple-500" />
                                <span>지도</span>
                              </a>
                            </div>

                            <div className="mt-1 flex items-baseline justify-between gap-2">
                              <h3 className="truncate text-[14px] font-extrabold text-slate-900">
                                {item.title}
                              </h3>
                              {expSummary && (
                                <span className="shrink-0 text-[12px] font-extrabold text-triple-600">
                                  {formatKrw(expSummary.totalKrw)}
                                </span>
                              )}
                            </div>

                            {item.memo && (
                              <p className="mt-0.5 truncate text-[11px] text-slate-500">
                                {item.memo}
                              </p>
                            )}
                          </div>

                          {cardThumb && (
                            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-slate-100">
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

      <div
        className="pointer-events-none fixed left-0 right-0 z-20 flex justify-center px-4"
        style={{ bottom: 'calc(65px + env(safe-area-inset-bottom, 0px))' }}
      >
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
