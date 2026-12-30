import type {
  Expense,
  ExpenseSplitsMap,
  Member,
  MemberBalance,
  SettlementTransfer
} from '../types/models';

function distributeInteger(total: number, ids: string[]): Record<string, number> {
  const result: Record<string, number> = {};
  if (ids.length === 0) {
    return result;
  }

  const base = Math.floor(total / ids.length);
  const remainder = total - base * ids.length;

  ids.forEach((id, index) => {
    result[id] = base + (index < remainder ? 1 : 0);
  });

  return result;
}

function distributeRaw(total: number, ids: string[]): Record<string, number> {
  const result: Record<string, number> = {};
  if (ids.length === 0) {
    return result;
  }

  const totalCents = Math.round(total * 100);
  const distributedCents = distributeInteger(totalCents, ids);

  for (const id of ids) {
    result[id] = (distributedCents[id] || 0) / 100;
  }
  return result;
}

function convertRawSharesToExactKrw(
  rawByMember: Record<string, number>,
  totalKrw: number,
  memberIds: string[]
): Record<string, number> {
  const result: Record<string, number> = {};
  const totalRaw = memberIds.reduce((sum, id) => sum + (rawByMember[id] || 0), 0);

  if (totalRaw <= 0 || totalKrw <= 0) {
    for (const id of memberIds) {
      result[id] = 0;
    }
    return result;
  }

  const exactList = memberIds.map((id) => {
    const exact = ((rawByMember[id] || 0) / totalRaw) * totalKrw;
    const floored = Math.floor(exact);
    return {
      id,
      floored,
      fraction: exact - floored
    };
  });

  let allocated = exactList.reduce((sum, item) => sum + item.floored, 0);
  const remainder = totalKrw - allocated;

  const sortedByFraction = [...exactList].sort((a, b) => b.fraction - a.fraction);
  const bonusIds = new Set(sortedByFraction.slice(0, remainder).map((item) => item.id));

  for (const item of exactList) {
    result[item.id] = item.floored + (bonusIds.has(item.id) ? 1 : 0);
  }

  allocated = Object.values(result).reduce((sum, val) => sum + val, 0);
  if (allocated !== totalKrw && memberIds.length > 0) {
    result[memberIds[0]] += totalKrw - allocated;
  }

  return result;
}

export function buildEqualSplits(
  amountRaw: number,
  exchangeRate: number,
  memberIds: string[],
  payerIds: string[],
  userIds: string[]
): { amountKrw: number; splits: ExpenseSplitsMap } {
  const amountKrw = Math.round(amountRaw * exchangeRate);
  const paidRawMap = distributeRaw(amountRaw, payerIds);
  const owedRawMap = distributeRaw(amountRaw, userIds);
  const paidKrwMap = distributeInteger(amountKrw, payerIds);
  const owedKrwMap = distributeInteger(amountKrw, userIds);

  const payerSet = new Set(payerIds);
  const userSet = new Set(userIds);

  const splits: ExpenseSplitsMap = {};
  for (const id of memberIds) {
    splits[id] = {
      payerChecked: payerSet.has(id),
      userChecked: userSet.has(id),
      paidRaw: paidRawMap[id] || 0,
      owedRaw: owedRawMap[id] || 0,
      paidKrw: paidKrwMap[id] || 0,
      owedKrw: owedKrwMap[id] || 0
    };
  }

  return { amountKrw, splits };
}

export function buildCustomSplits(
  amountRaw: number,
  exchangeRate: number,
  memberIds: string[],
  rawPaidMap: Record<string, number>,
  rawOwedMap: Record<string, number>
): { amountKrw: number; splits: ExpenseSplitsMap } {
  const amountKrw = Math.round(amountRaw * exchangeRate);
  const paidKrwMap = convertRawSharesToExactKrw(rawPaidMap, amountKrw, memberIds);
  const owedKrwMap = convertRawSharesToExactKrw(rawOwedMap, amountKrw, memberIds);

  const splits: ExpenseSplitsMap = {};
  for (const id of memberIds) {
    const paidRaw = Number(rawPaidMap[id] || 0);
    const owedRaw = Number(rawOwedMap[id] || 0);
    splits[id] = {
      payerChecked: paidRaw > 0,
      userChecked: owedRaw > 0,
      paidRaw,
      owedRaw,
      paidKrw: paidKrwMap[id] || 0,
      owedKrw: owedKrwMap[id] || 0
    };
  }

  return { amountKrw, splits };
}

export function calculateSettlement(
  members: Member[],
  expenses: Expense[]
): {
  balances: MemberBalance[];
  transfers: SettlementTransfer[];
  totalKrw: number;
} {
  const paidTotals = new Map<string, number>();
  const owedTotals = new Map<string, number>();

  for (const member of members) {
    paidTotals.set(member.id, 0);
    owedTotals.set(member.id, 0);
  }

  let totalKrw = 0;

  for (const expense of expenses) {
    totalKrw += Number(expense.amount_krw || 0);
    const splits = expense.splits || {};
    for (const [memberId, entry] of Object.entries(splits)) {
      paidTotals.set(memberId, (paidTotals.get(memberId) || 0) + Number(entry.paidKrw || 0));
      owedTotals.set(memberId, (owedTotals.get(memberId) || 0) + Number(entry.owedKrw || 0));
    }
  }

  const balances: MemberBalance[] = members.map((member) => {
    const paidKrw = paidTotals.get(member.id) || 0;
    const owedKrw = owedTotals.get(member.id) || 0;
    return {
      member,
      paidKrw,
      owedKrw,
      netKrw: paidKrw - owedKrw
    };
  });

  // 탐욕 알고리즘으로 최소 이체 횟수 산출
  const creditors = balances
    .filter((b) => b.netKrw > 0)
    .map((b) => ({ member: b.member, amount: b.netKrw }))
    .sort((a, b) => b.amount - a.amount);

  const debtors = balances
    .filter((b) => b.netKrw < 0)
    .map((b) => ({ member: b.member, amount: -b.netKrw }))
    .sort((a, b) => b.amount - a.amount);

  const transfers: SettlementTransfer[] = [];
  let cIdx = 0;
  let dIdx = 0;

  while (cIdx < creditors.length && dIdx < debtors.length) {
    const creditor = creditors[cIdx];
    const debtor = debtors[dIdx];
    const transferAmount = Math.min(creditor.amount, debtor.amount);

    if (transferAmount > 0) {
      transfers.push({
        from: debtor.member,
        to: creditor.member,
        amountKrw: transferAmount
      });
    }

    creditor.amount -= transferAmount;
    debtor.amount -= transferAmount;

    if (creditor.amount === 0) {
      cIdx += 1;
    }
    if (debtor.amount === 0) {
      dIdx += 1;
    }
  }

  return { balances, transfers, totalKrw };
}
