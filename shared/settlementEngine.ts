import type { CurrencyCode } from "./currency";
import {
  createExpenseInputSchema,
  type CreateExpenseInput,
  type ExpenseRecord,
} from "./settlementSchema";

export interface MemberShare {
  memberId: string;
  amountMinor: number;
}

export interface MemberBalance {
  memberId: string;
  paidMinor: number;
  owedMinor: number;
  netBalanceMinor: number;
}

export interface SettlementTransfer {
  fromMemberId: string;
  toMemberId: string;
  amountMinor: number;
  currency: CurrencyCode;
}

export interface SettlementResult {
  currency: CurrencyCode;
  totalSpentMinor: number;
  balances: MemberBalance[];
  transfers: SettlementTransfer[];
}

export class SettlementValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SettlementValidationError";
  }
}

export class CurrencyMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CurrencyMismatchError";
  }
}

export class SettlementInvariantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SettlementInvariantError";
  }
}

export function calculateExpenseShares(
  rawInput: CreateExpenseInput
): MemberShare[] {
  const parsed = createExpenseInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message ?? "잘못된 지출 입력입니다.";
    throw new SettlementValidationError(firstMsg);
  }

  const input = parsed.data;
  let shares: MemberShare[];

  if (input.splitType === "equal") {
    const count = input.participantIds.length;
    const base = Math.floor(input.totalMinor / count);
    const remainder = input.totalMinor % count;

    shares = input.participantIds.map((memberId, index) => ({
      memberId,
      amountMinor: base + (index < remainder ? 1 : 0),
    }));
  } else if (input.splitType === "exact") {
    shares = input.splits.map((s) => ({
      memberId: s.memberId,
      amountMinor: s.amountMinor,
    }));
  } else {
    const totalBig = BigInt(input.totalMinor);
    const baseAmounts = input.splits.map((s) =>
      Number((totalBig * BigInt(s.percent)) / 100n)
    );
    const floorSum = baseAmounts.reduce((acc, v) => acc + v, 0);
    const remainder = input.totalMinor - floorSum;

    shares = input.splits.map((s, index) => ({
      memberId: s.memberId,
      amountMinor: baseAmounts[index] + (index < remainder ? 1 : 0),
    }));
  }

  const distributedSum = shares.reduce((acc, s) => acc + s.amountMinor, 0);
  if (distributedSum !== input.totalMinor) {
    throw new SettlementInvariantError(
      `배분 합계(${distributedSum})가 영수증 총액(${input.totalMinor})과 일치하지 않습니다.`
    );
  }

  return shares;
}

export function calculateSettlement(
  expenses: ExpenseRecord[],
  expectedCurrency?: CurrencyCode
): SettlementResult {
  if (expenses.length === 0) {
    return {
      currency: expectedCurrency ?? "KRW",
      totalSpentMinor: 0,
      balances: [],
      transfers: [],
    };
  }

  const baseCurrency = expectedCurrency ?? expenses[0].currency;
  const paidMap = new Map<string, number>();
  const owedMap = new Map<string, number>();
  const memberSet = new Set<string>();
  let totalSpentMinor = 0;

  for (const exp of expenses) {
    if (exp.currency !== baseCurrency) {
      throw new CurrencyMismatchError(
        `서로 다른 통화(${baseCurrency}, ${exp.currency})는 환율 변환 없이 합산할 수 없습니다.`
      );
    }
    if (!Number.isSafeInteger(exp.totalMinor) || exp.totalMinor <= 0) {
      throw new SettlementValidationError("영수증 금액은 양의 정수여야 합니다.");
    }

    const shareSum = exp.shares.reduce((acc, s) => acc + s.amountMinor, 0);
    if (shareSum !== exp.totalMinor) {
      throw new SettlementInvariantError(
        `영수증(${exp.id}) 배분 합계(${shareSum})가 총액(${exp.totalMinor})과 다릅니다.`
      );
    }

    totalSpentMinor += exp.totalMinor;
    memberSet.add(exp.payerId);
    paidMap.set(exp.payerId, (paidMap.get(exp.payerId) ?? 0) + exp.totalMinor);

    for (const share of exp.shares) {
      if (!Number.isSafeInteger(share.amountMinor) || share.amountMinor < 0) {
        throw new SettlementValidationError("배분 금액은 0 이상의 정수여야 합니다.");
      }
      memberSet.add(share.memberId);
      owedMap.set(share.memberId, (owedMap.get(share.memberId) ?? 0) + share.amountMinor);
    }
  }

  const sortedMemberIds = [...memberSet].sort();
  const balances: MemberBalance[] = sortedMemberIds.map((memberId) => {
    const paidMinor = paidMap.get(memberId) ?? 0;
    const owedMinor = owedMap.get(memberId) ?? 0;
    return { memberId, paidMinor, owedMinor, netBalanceMinor: paidMinor - owedMinor };
  });

  const netSum = balances.reduce((acc, b) => acc + b.netBalanceMinor, 0);
  if (netSum !== 0) {
    throw new SettlementInvariantError(
      `전체 참여자 순잔액 총합이 0이 아닙니다 (현재: ${netSum}).`
    );
  }

  const debtors = balances
    .filter((b) => b.netBalanceMinor < 0)
    .map((b) => ({ memberId: b.memberId, amount: -b.netBalanceMinor }))
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  const creditors = balances
    .filter((b) => b.netBalanceMinor > 0)
    .map((b) => ({ memberId: b.memberId, amount: b.netBalanceMinor }))
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const transferAmount = Math.min(debtor.amount, creditor.amount);

    if (transferAmount > 0) {
      transfers.push({
        fromMemberId: debtor.memberId,
        toMemberId: creditor.memberId,
        amountMinor: transferAmount,
        currency: baseCurrency,
      });
    }

    debtor.amount -= transferAmount;
    creditor.amount -= transferAmount;
    if (debtor.amount === 0) i++;
    if (creditor.amount === 0) j++;
  }

  return { currency: baseCurrency, totalSpentMinor, balances, transfers };
}
