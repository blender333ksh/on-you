import type { CurrencyCode, ScheduleCategory } from '../types/models';

export const CATEGORY_META: Record<
  ScheduleCategory,
  { label: string; badgeClass: string; dotClass: string; emoji: string }
> = {
  restaurant: {
    label: '식당',
    badgeClass: 'bg-orange-50 text-orange-600 border-orange-200',
    dotClass: 'bg-orange-500',
    emoji: '🍜'
  },
  cafe: {
    label: '카페',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    dotClass: 'bg-amber-500',
    emoji: '🧋'
  },
  hotel: {
    label: '숙소',
    badgeClass: 'bg-indigo-50 text-indigo-600 border-indigo-200',
    dotClass: 'bg-indigo-500',
    emoji: '🏨'
  },
  sightseeing: {
    label: '관광지',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
    emoji: '📍'
  },
  transport: {
    label: '이동',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-500',
    emoji: '🚇'
  },
  flight: {
    label: '항공',
    badgeClass: 'bg-sky-50 text-sky-600 border-sky-200',
    dotClass: 'bg-sky-500',
    emoji: '✈'
  },
  etc: {
    label: '기타',
    badgeClass: 'bg-purple-50 text-purple-600 border-purple-200',
    dotClass: 'bg-purple-500',
    emoji: '✨'
  }
};

export const CURRENCY_META: Record<CurrencyCode, { label: string; symbol: string }> = {
  TWD: { label: '대만 달러 (TWD)', symbol: 'NT$' },
  KRW: { label: '원화 (KRW)', symbol: '₩' },
  USD: { label: '미국 달러 (USD)', symbol: '$' }
};

export function formatKrw(amount: number): string {
  return `${Math.round(amount).toLocaleString('ko-KR')}원`;
}

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  if (currency === 'KRW') {
    return formatKrw(amount);
  }
  const formatted = Number(amount).toLocaleString('ko-KR', {
    maximumFractionDigits: 2
  });
  return `${CURRENCY_META[currency].symbol}${formatted}`;
}

export function getDateList(startDate: string, endDate: string): string[] {
  if (!startDate || !endDate) {
    return [];
  }
  const result: string[] = [];
  const current = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);

  let guard = 0;
  while (current <= end && guard < 31) {
    const year = current.getFullYear();
    const month = String(current.getMonth() + 1).padStart(2, '0');
    const day = String(current.getDate()).padStart(2, '0');
    result.push(`${year}-${month}-${day}`);
    current.setDate(current.getDate() + 1);
    guard += 1;
  }

  return result;
}

const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];

export function formatShortDate(dateStr: string): string {
  const date = new Date(`${dateStr}T00:00:00`);
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const weekday = WEEKDAYS_KO[date.getDay()];
  return `${month}/${day}(${weekday})`;
}

export function formatDateTimeKo(isoStr: string): string {
  const date = new Date(isoStr);
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${month}/${day} ${hours}:${minutes}`;
}
