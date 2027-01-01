import { buildEqualSplits } from './settlement';
import type { AuditLog, DefaultRates, Expense, Member, Schedule, Trip } from '../types/models';

const TEST_MODE_STORAGE_KEY = 'triple:test-mode-session-v2';

export interface TestModeState {
  trip: Trip;
  members: Member[];
  currentMemberId: string;
  schedules: Schedule[];
  expenses: Expense[];
  auditLogs: AuditLog[];
}

export function createLocalId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function sortSchedulesList(list: Schedule[]): Schedule[] {
  return [...list].sort((a, b) => {
    const dateDiff = a.travel_date.localeCompare(b.travel_date);
    if (dateDiff !== 0) return dateDiff;

    const aHasTime = Boolean(a.start_time);
    const bHasTime = Boolean(b.start_time);
    if (aHasTime && bHasTime) {
      const timeDiff = (a.start_time || '').localeCompare(b.start_time || '');
      if (timeDiff !== 0) return timeDiff;
    } else if (aHasTime !== bHasTime) {
      return aHasTime ? -1 : 1;
    }

    if (a.sort_order !== b.sort_order) {
      return a.sort_order - b.sort_order;
    }
    return a.created_at.localeCompare(b.created_at);
  });
}

export function createInitialTestModeState(): TestModeState {
  const nowIso = new Date().toISOString();
  const tripId = 'test-trip-kao27';
  const defaultRates: DefaultRates = { KRW: 1, TWD: 45, USD: 1430 };

  const trip: Trip = {
    id: tripId,
    trip_code: 'KAO27',
    title: '가오슝 3박 4일 (테스트)',
    start_date: '2027-02-20',
    end_date: '2027-02-23',
    default_rates: defaultRates,
    created_at: nowIso
  };

  const members: Member[] = [
    {
      id: 'test-member-1',
      trip_id: tripId,
      name: '엄준식',
      bank_info: '카카오뱅크 3333-01-2345678',
      sort_order: 0,
      is_active: true,
      created_at: nowIso
    },
    {
      id: 'test-member-2',
      trip_id: tripId,
      name: '김민수',
      bank_info: '토스뱅크 1000-1234-5678',
      sort_order: 1,
      is_active: true,
      created_at: nowIso
    },
    {
      id: 'test-member-3',
      trip_id: tripId,
      name: '박지영',
      bank_info: '신한은행 110-123-456789',
      sort_order: 2,
      is_active: true,
      created_at: nowIso
    },
    {
      id: 'test-member-4',
      trip_id: tripId,
      name: '이서준',
      bank_info: '',
      sort_order: 3,
      is_active: true,
      created_at: nowIso
    }
  ];

  const memberIds = members.map((m) => m.id);

  const schedules: Schedule[] = sortSchedulesList([
    {
      id: 'test-sch-flight-in',
      trip_id: tripId,
      travel_date: '2027-02-20',
      start_time: '09:30',
      end_time: '11:45',
      title: '출국 항공편 (샘플)',
      category: 'flight',
      is_locked: true,
      address: 'Kaohsiung International Airport',
      google_place_id: null,
      google_maps_url:
        'https://www.google.com/maps/search/?api=1&query=Kaohsiung+International+Airport',
      google_photo_name: null,
      memo: '수하물 찾고 유심 수령 · 연착 시 시간 수정 가능',
      image_paths: [],
      sort_order: 0,
      created_by: 'test-member-1',
      created_at: nowIso,
      updated_at: nowIso
    },
    {
      id: 'test-sch-1',
      trip_id: tripId,
      travel_date: '2027-02-20',
      start_time: '12:30',
      end_time: '13:40',
      title: '항원우육면',
      category: 'restaurant',
      address: 'No. 55, Daren Rd, Yancheng District, Kaohsiung',
      google_place_id: null,
      google_maps_url:
        'https://www.google.com/maps/search/?api=1&query=%ED%95%AD%EC%9B%90%EC%9A%B0%EC%9C%A1%EB%A9%B4',
      google_photo_name: null,
      memo: '비빔우육면 + 국물우육면 반반 추천, 현금 결제',
      image_paths: [],
      sort_order: 1,
      created_by: 'test-member-1',
      created_at: nowIso,
      updated_at: nowIso
    },
    {
      id: 'test-sch-2',
      trip_id: tripId,
      travel_date: '2027-02-20',
      start_time: '15:00',
      end_time: '17:30',
      title: '보얼예술특구',
      category: 'sightseeing',
      address: 'No. 1, Dayong Rd, Yancheng District, Kaohsiung',
      google_place_id: null,
      google_maps_url:
        'https://www.google.com/maps/search/?api=1&query=%EB%B3%B4%EC%96%BC%EC%98%88%EC%88%A0%ED%8A%B9%EA%B5%AC',
      google_photo_name: null,
      memo: '서니힐 펑리수 무료 시식 들르기',
      image_paths: [],
      sort_order: 2,
      created_by: 'test-member-2',
      created_at: nowIso,
      updated_at: nowIso
    },
    {
      id: 'test-sch-3',
      trip_id: tripId,
      travel_date: '2027-02-20',
      start_time: '19:30',
      end_time: null,
      title: '루이펑 야시장',
      category: 'restaurant',
      address: 'YuCheng Rd, Zuoying District, Kaohsiung',
      google_place_id: null,
      google_maps_url:
        'https://www.google.com/maps/search/?api=1&query=%EB%A3%A8%EC%9D%B4%ED%8E%91+%EC%95%BC%EC%8B%9C%EC%9E%A5',
      google_photo_name: null,
      memo: '지파이, 고구마볼, 망고빙수',
      image_paths: [],
      sort_order: 3,
      created_by: 'test-member-1',
      created_at: nowIso,
      updated_at: nowIso
    },
    {
      id: 'test-sch-4',
      trip_id: tripId,
      travel_date: '2027-02-21',
      start_time: '10:30',
      end_time: '11:00',
      title: '치진섬 페리 선착장',
      category: 'transport',
      address: 'No. 1, Binhai 1st Rd, Gushan District, Kaohsiung',
      google_place_id: null,
      google_maps_url:
        'https://www.google.com/maps/search/?api=1&query=%EA%B5%AC%EC%82%B0+%ED%8E%98%EB%A6%AC+%EC%84%A0%EC%B0%A9%EC%9E%A5',
      google_photo_name: null,
      memo: '이지카드 태그 탑승, 전동 자전거 대여 예정',
      image_paths: [],
      sort_order: 0,
      created_by: 'test-member-3',
      created_at: nowIso,
      updated_at: nowIso
    },
    {
      id: 'test-sch-flight-out',
      trip_id: tripId,
      travel_date: '2027-02-23',
      start_time: '16:10',
      end_time: '19:55',
      title: '귀국 항공편 (샘플)',
      category: 'flight',
      is_locked: true,
      address: 'Kaohsiung International Airport',
      google_place_id: null,
      google_maps_url:
        'https://www.google.com/maps/search/?api=1&query=Kaohsiung+International+Airport',
      google_photo_name: null,
      memo: '출발 2시간 전 공항 도착 · 면세점 픽업',
      image_paths: [],
      sort_order: 9,
      created_by: 'test-member-1',
      created_at: nowIso,
      updated_at: nowIso
    }
  ]);

  const exp1Split = buildEqualSplits(960, defaultRates.TWD, memberIds, ['test-member-1'], memberIds);
  const exp2Split = buildEqualSplits(640, defaultRates.TWD, memberIds, ['test-member-2'], memberIds);
  const exp3Split = buildEqualSplits(
    42000,
    1,
    memberIds,
    ['test-member-3'],
    ['test-member-1', 'test-member-2', 'test-member-3']
  );

  const expenses: Expense[] = [
    {
      id: 'test-exp-1',
      trip_id: tripId,
      schedule_id: 'test-sch-1',
      title: '항원우육면 점심',
      amount: 960,
      currency: 'TWD',
      exchange_rate: defaultRates.TWD,
      amount_krw: exp1Split.amountKrw,
      split_mode: 'equal',
      splits: exp1Split.splits,
      memo: '4인 우육면 + 만두',
      paid_at: nowIso,
      created_by: 'test-member-1',
      created_at: nowIso,
      updated_at: nowIso
    },
    {
      id: 'test-exp-2',
      trip_id: tripId,
      schedule_id: 'test-sch-3',
      title: '루이펑 야시장 먹거리',
      amount: 640,
      currency: 'TWD',
      exchange_rate: defaultRates.TWD,
      amount_krw: exp2Split.amountKrw,
      split_mode: 'equal',
      splits: exp2Split.splits,
      memo: '공용 간식 모음',
      paid_at: nowIso,
      created_by: 'test-member-2',
      created_at: nowIso,
      updated_at: nowIso
    },
    {
      id: 'test-exp-3',
      trip_id: tripId,
      schedule_id: null,
      title: '인천공항 리무진 택시',
      amount: 42000,
      currency: 'KRW',
      exchange_rate: 1,
      amount_krw: exp3Split.amountKrw,
      split_mode: 'equal',
      splits: exp3Split.splits,
      memo: '서준이는 별도 합류',
      paid_at: nowIso,
      created_by: 'test-member-3',
      created_at: nowIso,
      updated_at: nowIso
    }
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'test-log-1',
      trip_id: tripId,
      entity_type: 'trip',
      entity_id: tripId,
      action: 'UPDATE',
      actor_id: 'test-member-1',
      before_data: { default_rates: { KRW: 1, TWD: 44, USD: 1400 } },
      after_data: { default_rates: defaultRates },
      created_at: nowIso
    },
    {
      id: 'test-log-2',
      trip_id: tripId,
      entity_type: 'expense',
      entity_id: 'test-exp-1',
      action: 'INSERT',
      actor_id: 'test-member-1',
      before_data: null,
      after_data: expenses[0] as unknown as Record<string, unknown>,
      created_at: nowIso
    }
  ];

  return {
    trip,
    members,
    currentMemberId: 'test-member-1',
    schedules,
    expenses,
    auditLogs
  };
}

export function loadTestModeState(): TestModeState | null {
  try {
    const raw = window.sessionStorage.getItem(TEST_MODE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TestModeState;
    if (!parsed?.trip?.id || !Array.isArray(parsed.members)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveTestModeState(state: TestModeState): void {
  try {
    window.sessionStorage.setItem(TEST_MODE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 스토리지 제한 시 메모리 상태만 유지
  }
}

export function clearTestModeState(): void {
  try {
    window.sessionStorage.removeItem(TEST_MODE_STORAGE_KEY);
  } catch {
    // 무시
  }
}
