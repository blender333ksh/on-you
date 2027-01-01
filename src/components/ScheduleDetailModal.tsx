import React, { useEffect, useState } from 'react';
import {
  X,
  MapPin,
  ExternalLink,
  Camera,
  Trash2,
  Pencil,
  History,
  Plus,
  Clock,
  Lock
} from 'lucide-react';
import { useTrip } from '../context/TripContext';
import { useSubmitLock } from '../hooks/useSubmitLock';
import {
  compressAndUploadPhoto,
  deletePhotoFromStorage,
  getSignedPhotoUrls
} from '../lib/imageUpload';
import { buildFallbackGoogleMapsUrl, getGooglePlacePhotoUrl } from '../lib/googlePlaces';
import {
  CATEGORY_META,
  formatCurrency,
  formatKrw,
  formatShortDate,
  formatTimeRange
} from '../lib/format';
import { CategoryIcon } from './CategoryIcon';
import type { Expense, Schedule } from '../types/models';

interface ScheduleDetailModalProps {
  schedule: Schedule | null;
  onClose: () => void;
  onEditSchedule: (schedule: Schedule) => void;
  onAddExpense: (schedule: Schedule) => void;
  onEditExpense: (expense: Expense) => void;
  onOpenAudit: (entityId: string, title: string) => void;
}

export const ScheduleDetailModal: React.FC<ScheduleDetailModalProps> = ({
  schedule,
  onClose,
  onEditSchedule,
  onAddExpense,
  onEditExpense,
  onOpenAudit
}) => {
  const { trip, isTestMode, expenses, deleteSchedule, updateScheduleImages } = useTrip();
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const { isSubmitting: deleting, runLocked: runDeleteLocked } = useSubmitLock();

  useEffect(() => {
    if (!schedule || schedule.image_paths.length === 0 || isTestMode) {
      setSignedUrls({});
      return;
    }

    let cancelled = false;
    getSignedPhotoUrls(schedule.image_paths).then((urls) => {
      if (!cancelled) {
        setSignedUrls(urls);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [schedule, isTestMode]);

  if (!schedule || !trip) {
    return null;
  }

  const categoryMeta = CATEGORY_META[schedule.category] || CATEGORY_META.etc;
  const timeRange = formatTimeRange(schedule.start_time, schedule.end_time);
  const linkedExpenses = expenses.filter((exp) => exp.schedule_id === schedule.id);
  const linkedTotalKrw = linkedExpenses.reduce((sum, exp) => sum + exp.amount_krw, 0);
  const googlePhotoUrl = getGooglePlacePhotoUrl(schedule.google_photo_name);
  const mapsUrl =
    schedule.google_maps_url || buildFallbackGoogleMapsUrl(schedule.title, schedule.address);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isTestMode) {
      window.alert('테스트 모드에서는 실제 스토리지 보호를 위해 사진 업로드를 지원하지 않습니다.');
      e.target.value = '';
      return;
    }

    const files = e.target.files;
    if (!files || files.length === 0) {
      return;
    }

    setUploading(true);
    try {
      const uploadedPaths: string[] = [];
      for (const file of Array.from(files)) {
        const path = await compressAndUploadPhoto(file, trip.id, schedule.id);
        uploadedPaths.push(path);
      }

      const nextPaths = [...schedule.image_paths, ...uploadedPaths];
      await updateScheduleImages(schedule, nextPaths);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : '사진 업로드에 실패했습니다.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDeletePhoto = async (photoPath: string) => {
    if (!window.confirm('이 사진을 삭제할까요?')) {
      return;
    }
    try {
      if (!isTestMode) {
        await deletePhotoFromStorage(photoPath);
      }
      const nextPaths = schedule.image_paths.filter((p) => p !== photoPath);
      await updateScheduleImages(schedule, nextPaths);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : '사진 삭제에 실패했습니다.');
    }
  };

  const handleDeleteSchedule = async () => {
    if (deleting || schedule.is_locked) return;
    if (
      !window.confirm(
        `"${schedule.title}" 일정을 삭제할까요? 연결된 지출 내역은 가계부에 그대로 유지됩니다.`
      )
    ) {
      return;
    }
    await runDeleteLocked(async () => {
      try {
        await deleteSchedule(schedule);
        onClose();
      } catch (err) {
        window.alert(err instanceof Error ? err.message : '일정 삭제에 실패했습니다.');
      }
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/45 sm:items-center">
      <div className="flex max-h-[92dvh] w-full max-w-[480px] flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
          <div className="min-w-0 pr-2">
            <div className="mb-1 flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${categoryMeta.badgeClass}`}
              >
                <CategoryIcon category={schedule.category} className="h-3 w-3" />
                <span>{categoryMeta.label}</span>
              </span>
              {schedule.is_locked && (
                <span className="inline-flex items-center gap-0.5 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                  <Lock className="h-2.5 w-2.5" />
                  <span>삭제 잠금</span>
                </span>
              )}
              <span className="text-xs font-medium text-slate-400">
                {formatShortDate(schedule.travel_date)}
              </span>
              {timeRange && (
                <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-slate-500">
                  <Clock className="h-3 w-3" />
                  {timeRange}
                </span>
              )}
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">{schedule.title}</h2>
            {schedule.address && (
              <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="truncate">{schedule.address}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 pb-safe">
          <div className="grid grid-cols-3 gap-2">
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5 text-triple-500" />
              <span>구글지도</span>
            </a>
            <button
              type="button"
              onClick={() => onEditSchedule(schedule)}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Pencil className="h-3.5 w-3.5 text-slate-500" />
              <span>일정 수정</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenAudit(schedule.id, `"${schedule.title}" 수정 기록`)}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <History className="h-3.5 w-3.5 text-slate-500" />
              <span>수정 기록</span>
            </button>
          </div>

          <div className="rounded-2xl bg-slate-50 p-4">
            <p className="mb-1 text-xs font-bold text-slate-400">여행 메모</p>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
              {schedule.memo || '작성된 메모가 없습니다. 일정 수정을 눌러 기록을 남겨보세요.'}
            </p>
          </div>

          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                사진 기록 ({schedule.image_paths.length})
              </h3>
              {isTestMode ? (
                <button
                  type="button"
                  onClick={() =>
                    window.alert(
                      '테스트 모드에서는 실제 스토리지 보호를 위해 사진 업로드를 지원하지 않습니다.'
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-400"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>사진 추가</span>
                </button>
              ) : (
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-triple-50 px-3 py-1.5 text-xs font-bold text-triple-600 hover:bg-triple-100">
                  <Camera className="h-3.5 w-3.5" />
                  <span>{uploading ? '압축 업로드 중...' : '사진 추가'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={uploading}
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            {schedule.image_paths.length > 0 ? (
              <div className="grid grid-cols-2 gap-2.5">
                {schedule.image_paths.map((path) => (
                  <div
                    key={path}
                    className="group relative aspect-[4/3] overflow-hidden rounded-2xl bg-slate-100"
                  >
                    {signedUrls[path] ? (
                      <img
                        src={signedUrls[path]}
                        alt={schedule.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-slate-400">
                        로딩 중...
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeletePhoto(path)}
                      className="absolute right-2 top-2 rounded-full bg-slate-900/60 p-1.5 text-white"
                      aria-label="사진 삭제"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : googlePhotoUrl ? (
              <div className="overflow-hidden rounded-2xl border border-slate-100">
                <img
                  src={googlePhotoUrl}
                  alt={schedule.title}
                  loading="lazy"
                  className="h-40 w-full object-cover"
                />
                <p className="bg-slate-50 px-3 py-1.5 text-[11px] text-slate-400">
                  구글 지도 대표사진 (우리가 찍은 사진을 올리면 우리 사진이 먼저 표시됩니다)
                </p>
              </div>
            ) : (
              <p className="rounded-2xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                {isTestMode
                  ? '테스트 모드에서는 스토리지 보호를 위해 사진 업로드를 지원하지 않습니다.'
                  : '사진을 올리면 자동으로 용량을 줄여 빠르게 저장됩니다.'}
              </p>
            )}
          </div>

          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">이 일정의 지출</h3>
                {linkedExpenses.length > 0 && (
                  <p className="text-xs font-semibold text-triple-600">
                    합계 {formatKrw(linkedTotalKrw)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onAddExpense(schedule)}
                className="inline-flex items-center gap-1 rounded-xl bg-triple-500 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-triple-600"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>정산 등록하기</span>
              </button>
            </div>

            {linkedExpenses.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-200 py-5 text-center text-xs text-slate-400">
                아직 등록된 지출이 없습니다.
              </p>
            ) : (
              <div className="space-y-2">
                {linkedExpenses.map((exp) => (
                  <button
                    key={exp.id}
                    type="button"
                    onClick={() => onEditExpense(exp)}
                    className="flex w-full items-center justify-between rounded-2xl border border-slate-100 bg-slate-50 px-3.5 py-3 text-left hover:bg-slate-100"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate text-sm font-bold text-slate-800">{exp.title}</p>
                      <p className="text-xs text-slate-500">
                        {formatCurrency(exp.amount, exp.currency)}
                        {exp.split_mode === 'custom' ? ' · 직접 입력' : ' · 균등 분할'}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-extrabold text-slate-900">
                      {formatKrw(exp.amount_krw)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {schedule.is_locked ? (
            <div className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-50 py-2.5 text-xs font-semibold text-slate-400">
              <Lock className="h-3.5 w-3.5" />
              <span>고정된 항공 일정은 수정만 가능하며 삭제할 수 없습니다</span>
            </div>
          ) : (
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDeleteSchedule()}
              className="w-full rounded-xl py-2.5 text-xs font-bold text-rose-500 hover:bg-rose-50"
            >
              {deleting ? '삭제 중...' : '이 일정 삭제하기'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
