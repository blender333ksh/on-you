export type CurrencyCode = 'TWD' | 'KRW' | 'USD';

export type ScheduleCategory =
  | 'restaurant'
  | 'cafe'
  | 'hotel'
  | 'sightseeing'
  | 'transport'
  | 'flight'
  | 'etc';

export type SplitMode = 'equal' | 'custom';

export interface DefaultRates {
  KRW: number;
  TWD: number;
  USD: number;
}

export interface Trip {
  id: string;
  trip_code: string;
  title: string;
  start_date: string;
  end_date: string;
  default_rates: DefaultRates;
  created_at: string;
}

export interface Member {
  id: string;
  trip_id: string;
  name: string;
  bank_info: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface Schedule {
  id: string;
  trip_id: string;
  travel_date: string;
  start_time: string | null;
  end_time: string | null;
  title: string;
  category: ScheduleCategory;
  address: string;
  google_place_id: string | null;
  google_maps_url: string;
  google_photo_name: string | null;
  memo: string;
  image_paths: string[];
  sort_order: number;
  is_locked?: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExpenseSplitEntry {
  payerChecked: boolean;
  userChecked: boolean;
  paidRaw: number;
  owedRaw: number;
  paidKrw: number;
  owedKrw: number;
}

export type ExpenseSplitsMap = Record<string, ExpenseSplitEntry>;

export interface Expense {
  id: string;
  trip_id: string;
  schedule_id: string | null;
  title: string;
  amount: number;
  currency: CurrencyCode;
  exchange_rate: number;
  amount_krw: number;
  split_mode: SplitMode;
  splits: ExpenseSplitsMap;
  memo: string;
  paid_at: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  trip_id: string;
  entity_type: 'schedule' | 'expense' | 'trip';
  entity_id: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  actor_id: string | null;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  created_at: string;
}

export interface PlaceSearchResult {
  placeId: string;
  name: string;
  address: string;
  googleMapsUrl: string;
  photoName: string | null;
}

export interface MemberBalance {
  member: Member;
  paidKrw: number;
  owedKrw: number;
  netKrw: number;
}

export interface SettlementTransfer {
  from: Member;
  to: Member;
  amountKrw: number;
}
