import { describe, expect, it } from "vitest";
import {
  CurrencyFormatError,
  CurrencyMismatchError,
  SettlementValidationError,
  calculateExpenseShares,
  calculateSettlement,
  formatMinorAmount,
  parseDisplayAmountToMinor,
  type ExpenseRecord,
} from "../../shared";

const TRIP_ID = "11111111-1111-4111-8111-111111111111";
const ALICE = "22222222-2222-4222-8222-222222222222";
const BOB = "33333333-3333-4333-8333-333333333333";
const CHARLIE = "44444444-4444-4444-8444-444444444444";
const DAVE = "55555555-5555-4555-8555-555555555555";
const EXP_1 = "66666666-6666-4666-8666-666666666666";
const EXP_2 = "77777777-7777-4777-8777-777777777777";

describe("1) $10 ÷ 3, $100 ÷ 3 나머지 배분 및 총액 일치", () => {
  it("$10.00(1000 cents) ÷ 3 => [334, 333, 333]", () => {
    const shares = calculateExpenseShares({
      tripId: TRIP_ID,
      title: "Coffee",
      currency: "USD",
      totalMinor: 1000,
      payerId: ALICE,
      splitType: "equal",
      participantIds: [ALICE, BOB, CHARLIE],
    });
    expect(shares.map((s) => s.amountMinor)).toEqual([334, 333, 333]);
    expect(shares.reduce((acc, s) => acc + s.amountMinor, 0)).toBe(1000);
  });

  it("$100.00(10000 cents) ÷ 3 => [3334, 3333, 3333]", () => {
    const shares = calculateExpenseShares({
      tripId: TRIP_ID,
      title: "Dinner",
      currency: "USD",
      totalMinor: 10000,
      payerId: ALICE,
      splitType: "equal",
      participantIds: [ALICE, BOB, CHARLIE],
    });
    expect(shares.map((s) => s.amountMinor)).toEqual([3334, 3333, 3333]);
    expect(shares.reduce((acc, s) => acc + s.amountMinor, 0)).toBe(10000);
  });
});

describe("2) 전체 참여자 순잔액(net balance) 총합 === 0", () => {
  it("여러 영수증과 비율 정산이 섞여도 순잔액 합은 항상 0", () => {
    const shares1 = calculateExpenseShares({
      tripId: TRIP_ID,
      title: "Ramen",
      currency: "JPY",
      totalMinor: 5000,
      payerId: ALICE,
      splitType: "equal",
      participantIds: [ALICE, BOB, CHARLIE],
    });
    const shares2 = calculateExpenseShares({
      tripId: TRIP_ID,
      title: "Taxi",
      currency: "JPY",
      totalMinor: 2500,
      payerId: BOB,
      splitType: "percentage",
      splits: [
        { memberId: BOB, percent: 34 },
        { memberId: CHARLIE, percent: 33 },
        { memberId: DAVE, percent: 33 },
      ],
    });

    const result = calculateSettlement(
      [
        { id: EXP_1, tripId: TRIP_ID, title: "Ramen", currency: "JPY", totalMinor: 5000, payerId: ALICE, shares: shares1 },
        { id: EXP_2, tripId: TRIP_ID, title: "Taxi", currency: "JPY", totalMinor: 2500, payerId: BOB, shares: shares2 },
      ],
      "JPY"
    );
    expect(result.balances.reduce((acc, b) => acc + b.netBalanceMinor, 0)).toBe(0);
    expect(result.totalSpentMinor).toBe(7500);
  });
});

describe("3) 결제자가 정산 대상에 포함된 경우 / 제외된 경우", () => {
  it("포함된 경우: 본인 부담분 제외 금액만 정산", () => {
    const shares = calculateExpenseShares({
      tripId: TRIP_ID,
      title: "BBQ",
      currency: "KRW",
      totalMinor: 40000,
      payerId: ALICE,
      splitType: "equal",
      participantIds: [ALICE, BOB],
    });
    const result = calculateSettlement([
      { id: EXP_1, tripId: TRIP_ID, title: "BBQ", currency: "KRW", totalMinor: 40000, payerId: ALICE, shares },
    ]);
    expect(result.transfers).toEqual([
      { fromMemberId: BOB, toMemberId: ALICE, amountMinor: 20000, currency: "KRW" },
    ]);
  });

  it("제외된 경우: 결제자가 전액을 정산받음", () => {
    const shares = calculateExpenseShares({
      tripId: TRIP_ID,
      title: "Gift",
      currency: "KRW",
      totalMinor: 30000,
      payerId: ALICE,
      splitType: "equal",
      participantIds: [BOB, CHARLIE],
    });
    const result = calculateSettlement([
      { id: EXP_1, tripId: TRIP_ID, title: "Gift", currency: "KRW", totalMinor: 30000, payerId: ALICE, shares },
    ]);
    expect(result.balances.find((b) => b.memberId === ALICE)?.netBalanceMinor).toBe(30000);
    expect(result.transfers.reduce((acc, t) => acc + t.amountMinor, 0)).toBe(30000);
  });
});

describe("4) KRW/JPY(0자리) vs USD(2자리) 및 통화 혼용 차단", () => {
  it("통화별 파싱·포맷팅 및 소수 자릿수 위반 거부", () => {
    expect(parseDisplayAmountToMinor("19.99", "USD")).toBe(1999);
    expect(formatMinorAmount(1999, "USD")).toBe("$19.99");
    expect(parseDisplayAmountToMinor("15000", "KRW")).toBe(15000);
    expect(formatMinorAmount(15000, "KRW")).toBe("₩15,000");
    expect(parseDisplayAmountToMinor("2400", "JPY")).toBe(2400);
    expect(formatMinorAmount(2400, "JPY")).toBe("¥2,400");
    expect(() => parseDisplayAmountToMinor("100.5", "KRW")).toThrow(CurrencyFormatError);
    expect(() => parseDisplayAmountToMinor("10.123", "USD")).toThrow(CurrencyFormatError);
  });

  it("다른 통화를 환율 변환 없이 합산하면 CurrencyMismatchError 발생", () => {
    const mixed: ExpenseRecord[] = [
      { id: EXP_1, tripId: TRIP_ID, title: "BBQ", currency: "KRW", totalMinor: 50000, payerId: ALICE, shares: [{ memberId: ALICE, amountMinor: 50000 }] },
      { id: EXP_2, tripId: TRIP_ID, title: "Coffee", currency: "USD", totalMinor: 1000, payerId: BOB, shares: [{ memberId: BOB, amountMinor: 1000 }] },
    ];
    expect(() => calculateSettlement(mixed)).toThrow(CurrencyMismatchError);
  });
});

describe("5) 음수, 0, NaN, 합계/비율 불일치 입력 거부", () => {
  it("음수, 0, NaN, 소수 입력 거부", () => {
    for (const bad of [-100, 0, Number.NaN, 12.34]) {
      expect(() =>
        calculateExpenseShares({
          tripId: TRIP_ID,
          title: "Bad",
          currency: "USD",
          totalMinor: bad,
          payerId: ALICE,
          splitType: "equal",
          participantIds: [ALICE, BOB],
        })
      ).toThrow(SettlementValidationError);
    }
  });

  it("직접 입력 합계 불일치 및 비율 100% 불일치 거부", () => {
    expect(() =>
      calculateExpenseShares({
        tripId: TRIP_ID,
        title: "Bad Exact",
        currency: "KRW",
        totalMinor: 10000,
        payerId: ALICE,
        splitType: "exact",
        splits: [
          { memberId: ALICE, amountMinor: 4000 },
          { memberId: BOB, amountMinor: 5000 },
        ],
      })
    ).toThrow(SettlementValidationError);

    expect(() =>
      calculateExpenseShares({
        tripId: TRIP_ID,
        title: "Bad Pct",
        currency: "KRW",
        totalMinor: 10000,
        payerId: ALICE,
        splitType: "percentage",
        splits: [
          { memberId: ALICE, percent: 40 },
          { memberId: BOB, percent: 50 },
        ],
      })
    ).toThrow(SettlementValidationError);
  });
});
