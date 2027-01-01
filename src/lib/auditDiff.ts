import type { AuditLog, CurrencyCode, ExpenseSplitsMap, Member, ScheduleCategory } from '../types/models';
import { CATEGORY_META, formatCurrency, formatKrw, formatTimeRange } from './format';

export function buildAuditSummaryLines(log: AuditLog, members: Member[]): string[] {
  const memberMap = new Map(members.map((m) => [m.id, m.name]));
  const before = log.before_data;
  const after = log.after_data;

  if (log.entity_type === 'trip') {
    const oldRates = (before?.default_rates as Record<string, number> | undefined) || {};
    const newRates = (after?.default_rates as Record<string, number> | undefined) || {};
    const rateLines: string[] = [];

    for (const code of ['TWD', 'USD'] as const) {
      const prevRate = Number(oldRates[code]);
      const nextRate = Number(newRates[code]);
      if (Number.isFinite(prevRate) && Number.isFinite(nextRate) && prevRate !== nextRate) {
        rateLines.push(
          `기본 환율 (1 ${code}): ${prevRate.toLocaleString('ko-KR', { maximumFractionDigits: 6 })}원 → ${nextRate.toLocaleString('ko-KR', { maximumFractionDigits: 6 })}원`
        );
      }
    }

    return rateLines.length > 0 ? rateLines : ['여행 기본 환율이 변경되었습니다.'];
  }

  if (log.action === 'INSERT' && after) {
    const title = String(after.title || '항목');
    if (log.entity_type === 'expense') {
      const amount = Number(after.amount || 0);
      const currency = (after.currency as CurrencyCode) || 'TWD';
      return [`"${title}" 지출 등록 (${formatCurrency(amount, currency)})`];
    }
    return [`"${title}" 일정 등록 (${String(after.travel_date || '')})`];
  }

  if (log.action === 'DELETE' && before) {
    const title = String(before.title || '항목');
    if (log.entity_type === 'expense') {
      const amountKrw = Number(before.amount_krw || 0);
      return [`"${title}" 지출 삭제 (${formatKrw(amountKrw)})`];
    }
    return [`"${title}" 일정 삭제`];
  }

  if (!before || !after) {
    return ['항목이 변경되었습니다.'];
  }

  const lines: string[] = [];

  if (log.entity_type === 'schedule') {
    if (before.title !== after.title) {
      lines.push(`장소명: "${String(before.title)}" → "${String(after.title)}"`);
    }
    if (before.category !== after.category) {
      const oldLabel =
        CATEGORY_META[(before.category as ScheduleCategory) || 'etc']?.label || String(before.category);
      const newLabel =
        CATEGORY_META[(after.category as ScheduleCategory) || 'etc']?.label || String(after.category);
      lines.push(`카테고리: ${oldLabel} → ${newLabel}`);
    }
    if (before.travel_date !== after.travel_date) {
      lines.push(`날짜: ${String(before.travel_date)} → ${String(after.travel_date)}`);
    }
    const oldTime = formatTimeRange(
      typeof before.start_time === 'string' ? before.start_time : null,
      typeof before.end_time === 'string' ? before.end_time : null
    );
    const newTime = formatTimeRange(
      typeof after.start_time === 'string' ? after.start_time : null,
      typeof after.end_time === 'string' ? after.end_time : null
    );
    if (oldTime !== newTime) {
      lines.push(`시간: ${oldTime || '미지정'} → ${newTime || '미지정'}`);
    }
    if ((before.memo || '') !== (after.memo || '')) {
      lines.push('메모 내용이 수정되었습니다.');
    }
    const oldPhotos = Array.isArray(before.image_paths) ? before.image_paths.length : 0;
    const newPhotos = Array.isArray(after.image_paths) ? after.image_paths.length : 0;
    if (oldPhotos !== newPhotos) {
      lines.push(`사진 개수: ${oldPhotos}장 → ${newPhotos}장`);
    }
  }

  if (log.entity_type === 'expense') {
    if (before.title !== after.title) {
      lines.push(`항목명: "${String(before.title)}" → "${String(after.title)}"`);
    }
    if (Number(before.amount) !== Number(after.amount) || before.currency !== after.currency) {
      const oldText = formatCurrency(Number(before.amount || 0), (before.currency as CurrencyCode) || 'TWD');
      const newText = formatCurrency(Number(after.amount || 0), (after.currency as CurrencyCode) || 'TWD');
      lines.push(`금액: ${oldText} → ${newText}`);
    }
    if (Number(before.exchange_rate) !== Number(after.exchange_rate)) {
      lines.push(`저장 시점 환율: ${Number(before.exchange_rate)} → ${Number(after.exchange_rate)}`);
    }
    if (before.split_mode !== after.split_mode) {
      lines.push(
        `분할 방식: ${before.split_mode === 'custom' ? '직접 입력' : '균등 분할'} → ${
          after.split_mode === 'custom' ? '직접 입력' : '균등 분할'
        }`
      );
    }

    const oldSplits = (before.splits || {}) as ExpenseSplitsMap;
    const newSplits = (after.splits || {}) as ExpenseSplitsMap;
    const allMemberIds = new Set([...Object.keys(oldSplits), ...Object.keys(newSplits)]);

    for (const memberId of allMemberIds) {
      const prev = oldSplits[memberId];
      const next = newSplits[memberId];
      const name = memberMap.get(memberId) || '멤버';

      if (
        prev?.paidKrw !== next?.paidKrw ||
        prev?.owedKrw !== next?.owedKrw ||
        prev?.payerChecked !== next?.payerChecked ||
        prev?.userChecked !== next?.userChecked
      ) {
        lines.push(
          `${name}: 결제 ${formatKrw(prev?.paidKrw || 0)}→${formatKrw(next?.paidKrw || 0)}, 이용 ${formatKrw(
            prev?.owedKrw || 0
          )}→${formatKrw(next?.owedKrw || 0)}`
        );
      }
    }

    if ((before.memo || '') !== (after.memo || '')) {
      lines.push('메모가 수정되었습니다.');
    }
  }

  return lines.length > 0 ? lines : ['세부 정보가 업데이트되었습니다.'];
}
