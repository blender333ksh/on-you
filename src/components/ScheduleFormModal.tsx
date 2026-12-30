import React, { useEffect, useState } from 'react';
import { X, Search, MapPin, Check } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useTrip } from '../context/TripContext';
import {
  buildFallbackGoogleMapsUrl,
  getGooglePlacePhotoUrl,
  isGooglePlacesConfigured,
  searchGooglePlaces
} from '../lib/googlePlaces';
import { CATEGORY_META, formatShortDate, getDateList } from '../lib/format';
import type { PlaceSearchResult, Schedule, ScheduleCategory } from '../types/models';

interface ScheduleFormModalProps {
  open: boolean;
  onClose: () => void;
  defaultDate: string;
  editingSchedule?: Schedule | null;
}

const CATEGORIES: ScheduleCategory[] = [
  'restaurant',
  'cafe',
  'sightseeing',
  'hotel',
  'transport',
  'etc'
];

export const ScheduleFormModal: React.FC<ScheduleFormModalProps> = ({
  open,
  onClose,
  defaultDate,
  editingSchedule
}) => {
  const { trip, currentMember, refreshData } = useTrip();

  const [category, setCategory] = useState<ScheduleCategory>('restaurant');
  const [travelDate, setTravelDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState('');
  const [title, setTitle] = useState('');
  const [address, setAddress] = useState('');
  const [googlePlaceId, setGooglePlaceId] = useState<string | null>(null);
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [googlePhotoName, setGooglePhotoName] = useState<string | null>(null);
  const [memo, setMemo] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<PlaceSearchResult[]>([]);

  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    if (editingSchedule) {
      setCategory(editingSchedule.category);
      setTravelDate(editingSchedule.travel_date);
      setStartTime(editingSchedule.start_time || '');
      setTitle(editingSchedule.title);
      setAddress(editingSchedule.address || '');
      setGooglePlaceId(editingSchedule.google_place_id);
      setGoogleMapsUrl(editingSchedule.google_maps_url || '');
      setGooglePhotoName(editingSchedule.google_photo_name);
      setMemo(editingSchedule.memo || '');
    } else {
      setCategory('restaurant');
      setTravelDate(defaultDate || trip?.start_date || '');
      setStartTime('');
      setTitle('');
      setAddress('');
      setGooglePlaceId(null);
      setGoogleMapsUrl('');
      setGooglePhotoName(null);
      setMemo('');
    }

    setSearchQuery('');
    setSearchResults([]);
    setSearchError(null);
    setSubmitError(null);
  }, [open, editingSchedule, defaultDate, trip?.start_date]);

  if (!open || !trip) {
    return null;
  }

  const tripDates = getDateList(trip.start_date, trip.end_date);

  const handlePlaceSearch = async () => {
    if (!searchQuery.trim()) {
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const results = await searchGooglePlaces(searchQuery);
      setSearchResults(results);
      if (results.length === 0) {
        setSearchError('검색 결과가 없습니다. 다른 키워드로 검색하거나 아래에 직접 입력해 주세요.');
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : '장소 검색에 실패했습니다.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectPlace = (place: PlaceSearchResult) => {
    setTitle(place.name);
    setAddress(place.address);
    setGooglePlaceId(place.placeId || null);
    setGoogleMapsUrl(place.googleMapsUrl);
    setGooglePhotoName(place.photoName);
    setSearchResults([]);
    setSearchError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setSubmitError('장소나 일정 이름을 입력해 주세요.');
      return;
    }

    setSaving(true);
    setSubmitError(null);

    const finalMapsUrl = googleMapsUrl.trim() || buildFallbackGoogleMapsUrl(title.trim(), address.trim());

    try {
      if (editingSchedule) {
        const { error } = await supabase
          .from('schedules')
          .update({
            category,
            travel_date: travelDate,
            start_time: startTime.trim() || null,
            title: title.trim(),
            address: address.trim(),
            google_place_id: googlePlaceId,
            google_maps_url: finalMapsUrl,
            google_photo_name: googlePhotoName,
            memo: memo.trim()
          })
          .eq('id', editingSchedule.id);

        if (error) throw error;
      } else {
        const { error } = await supabase.from('schedules').insert({
          trip_id: trip.id,
          category,
          travel_date: travelDate,
          start_time: startTime.trim() || null,
          title: title.trim(),
          address: address.trim(),
          google_place_id: googlePlaceId,
          google_maps_url: finalMapsUrl,
          google_photo_name: googlePhotoName,
          memo: memo.trim(),
          created_by: currentMember?.id || null
        });

        if (error) throw error;
      }

      await refreshData();
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : '저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const previewPhotoUrl = getGooglePlacePhotoUrl(googlePhotoName);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 sm:items-center">
      <div className="flex max-h-[90dvh] w-full max-w-[480px] flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-bold text-slate-900">
            {editingSchedule ? '일정 수정하기' : '새로운 일정 추가하기'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-5 py-4 pb-safe">
          {/* 1. 카테고리 선택 */}
          <div>
            <label className="mb-2 block text-xs font-bold text-slate-500">카테고리</label>
            <div className="grid grid-cols-3 gap-2">
              {CATEGORIES.map((cat) => {
                const meta = CATEGORY_META[cat];
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
                      active
                        ? 'border-triple-500 bg-triple-50 text-triple-600'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span>{meta.emoji}</span>
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. 구글 지도 장소 검색 (버튼 클릭 시에만 1회 호출 -> 할당량 방어) */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
            <label className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-600">
              <span>구글 지도에서 장소 검색</span>
              {!isGooglePlacesConfigured && (
                <span className="text-[11px] font-normal text-amber-600">API 키 미설정 (직접 입력 가능)</span>
              )}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handlePlaceSearch();
                  }
                }}
                placeholder="예: 딘타이펑 가오슝, 루이펑 야시장"
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-triple-500"
              />
              <button
                type="button"
                onClick={() => void handlePlaceSearch()}
                disabled={searching || !searchQuery.trim()}
                className="flex items-center gap-1 rounded-xl bg-triple-500 px-3.5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
              >
                <Search className="h-4 w-4" />
                <span>{searching ? '검색중' : '검색'}</span>
              </button>
            </div>

            {searchError && <p className="mt-2 text-xs text-rose-500">{searchError}</p>}

            {searchResults.length > 0 && (
              <ul className="mt-2.5 max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                {searchResults.map((place) => (
                  <li key={place.placeId || place.name}>
                    <button
                      type="button"
                      onClick={() => handleSelectPlace(place)}
                      className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left hover:bg-triple-50/60"
                    >
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-triple-500" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-800">{place.name}</p>
                        <p className="truncate text-xs text-slate-500">{place.address}</p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {previewPhotoUrl && (
              <div className="mt-3 flex items-center gap-3 rounded-xl bg-white p-2 border border-slate-200">
                <img
                  src={previewPhotoUrl}
                  alt={title}
                  loading="lazy"
                  className="h-12 w-12 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 text-xs font-bold text-emerald-600">
                    <Check className="h-3.5 w-3.5" />
                    구글 대표사진 & 지도 링크 연결됨
                  </p>
                  <p className="truncate text-[11px] text-slate-500">{address}</p>
                </div>
              </div>
            )}
          </div>

          {/* 3. 날짜 및 시간 */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-500">날짜</label>
              <select
                value={travelDate}
                onChange={(e) => setTravelDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium outline-none focus:border-triple-500"
              >
                {tripDates.map((d, idx) => (
                  <option key={d} value={d}>
                    Day {idx + 1} · {formatShortDate(d)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-500">시간 (선택)</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium outline-none focus:border-triple-500"
              />
            </div>
          </div>

          {/* 4. 장소명 / 주소 / 메모 */}
          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-500">장소 / 일정 이름 *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예: 항원우육면"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-triple-500"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-500">주소 (선택)</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="구글 검색 선택 시 자동 입력됩니다"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-triple-500"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-500">메모 / 여행 기록</label>
            <textarea
              rows={3}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="추천 메뉴, 예약 번호, 다녀온 후기 등을 자유롭게 남겨보세요"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-triple-500"
            />
          </div>

          {submitError && <p className="text-xs font-medium text-rose-500">{submitError}</p>}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-2xl bg-triple-500 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-triple-600 disabled:opacity-50"
          >
            {saving ? '저장 중...' : editingSchedule ? '수정 내용 저장' : '일정 추가하기'}
          </button>
        </form>
      </div>
    </div>
  );
};
