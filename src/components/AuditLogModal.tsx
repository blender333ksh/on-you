import React, { useEffect, useState } from 'react';
import { X, History } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useTrip } from '../context/TripContext';
import { buildAuditSummaryLines } from '../lib/auditDiff';
import { formatDateTimeKo } from '../lib/format';
import type { AuditLog } from '../types/models';

interface AuditLogModalProps {
  open: boolean;
  onClose: () => void;
  entityId?: string;
  title?: string;
}

const ACTION_BADGE: Record<AuditLog['action'], { text: string; className: string }> = {
  INSERT: { text: '등록', className: 'bg-emerald-50 text-emerald-700' },
  UPDATE: { text: '수정', className: 'bg-blue-50 text-blue-700' },
  DELETE: { text: '삭제', className: 'bg-rose-50 text-rose-700' }
};

const ENTITY_BADGE: Record<AuditLog['entity_type'], { text: string; className: string }> = {
  schedule: { text: '일정', className: 'bg-slate-200/70 text-slate-700' },
  expense: { text: '지출', className: 'bg-amber-50 text-amber-700' },
  trip: { text: '환율', className: 'bg-triple-50 text-triple-600' }
};

export const AuditLogModal: React.FC<AuditLogModalProps> = ({
  open,
  onClose,
  entityId,
  title = '수정 기록'
}) => {
  const { trip, isTestMode, testAuditLogs, members } = useTrip();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !trip) {
      return;
    }

    if (isTestMode) {
      const filtered = entityId
        ? testAuditLogs.filter((item) => item.entity_id === entityId)
        : testAuditLogs;
      setLogs(filtered);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    let query = supabase
      .from('audit_logs')
      .select('*')
      .eq('trip_id', trip.id)
      .order('created_at', { ascending: false })
      .limit(500);

    if (entityId) {
      query = query.eq('entity_id', entityId);
    }

    query.then(({ data }) => {
      if (!cancelled) {
        setLogs((data || []) as AuditLog[]);
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open, trip, entityId, isTestMode, testAuditLogs]);

  if (!open) {
    return null;
  }

  const memberMap = new Map(members.map((m) => [m.id, m.name]));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 sm:items-center">
      <div className="flex max-h-[82dvh] w-full max-w-[480px] flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-triple-500" />
            <h2 className="text-base font-bold text-slate-900">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 pb-safe">
          {loading ? (
            <p className="py-10 text-center text-sm text-slate-400">기록을 불러오는 중...</p>
          ) : logs.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-400">아직 수정 기록이 없습니다.</p>
          ) : (
            <ol className="space-y-4">
              {logs.map((log) => {
                const badge = ACTION_BADGE[log.action];
                const entityBadge = ENTITY_BADGE[log.entity_type];
                const actorName = log.actor_id ? memberMap.get(log.actor_id) || '멤버' : '시스템';
                const lines = buildAuditSummaryLines(log, members);

                return (
                  <li key={log.id} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${badge.className}`}>
                          {badge.text}
                        </span>
                        {entityBadge && (
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${entityBadge.className}`}
                          >
                            {entityBadge.text}
                          </span>
                        )}
                        <span className="text-sm font-bold text-slate-800">{actorName}</span>
                      </div>
                      <span className="text-xs text-slate-400">{formatDateTimeKo(log.created_at)}</span>
                    </div>
                    <ul className="space-y-1 text-xs leading-relaxed text-slate-600">
                      {lines.map((line, index) => (
                        <li key={index}>• {line}</li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
};
