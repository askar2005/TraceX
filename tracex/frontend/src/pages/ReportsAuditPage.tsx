import { useEffect, useState } from 'react';
import { Download, Shield } from 'lucide-react';
import { auditApi, investigationsApi } from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import type { AuditLogItem, Investigation } from '@/types';
import {
  DataCard,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  SectionHeader,
  StatusBadge,
} from '@/components/common/UI';

export function ReportsAuditPage({ mode = 'both' }: { mode?: 'reports' | 'audit' | 'both' }) {
  const { user } = useAuth();
  const [cases, setCases] = useState<Investigation[]>([]);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      if (mode !== 'audit') {
        const invRes = await investigationsApi.list({ page_size: 50 });
        setCases(invRes.items);
      }
      if (mode !== 'reports' && user?.role === 'ADMIN') {
        const auditRes = await auditApi.list({ page_size: 50 });
        setLogs(auditRes.items);
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load reports or audit logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.role, mode]);

  if (loading) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-6">
      <SectionHeader
        title={mode === 'audit' ? 'Audit Logs' : 'Investigation Reports'}
        subtitle={
          mode === 'audit'
            ? 'Immutable system activity trail for compliance and access review.'
            : 'Export structured ReportLab PDF dossiers for investigation cases.'
        }
      />

      {error && <ErrorState message={error} onRetry={load} />}

      {mode !== 'audit' && (
        <DataCard title="Case PDF Dossiers">
          {cases.length === 0 ? (
            <EmptyState
              title="No investigation cases"
              description="Create an investigation case to generate a downloadable PDF report."
            />
          ) : (
            <div className="divide-y divide-border-subtle">
              {cases.map((c) => (
                <div
                  key={c.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-[12px] text-risk-info">{c.case_number}</span>
                    <span className="font-medium text-ink-primary truncate">{c.title}</span>
                    <StatusBadge status={c.status} />
                  </div>
                  <button
                    onClick={() => investigationsApi.downloadPdf(c.id, c.case_number)}
                    className="btn-ghost text-xs py-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-olive" />
                    Download PDF
                  </button>
                </div>
              ))}
            </div>
          )}
        </DataCard>
      )}

      {mode !== 'reports' && (
        <DataCard
          title="System Audit Trail"
          rightSlot={<Shield className="w-4 h-4 text-olive" />}
        >
          {user?.role !== 'ADMIN' ? (
            <p className="text-[12px] text-ink-muted">
              Audit logs are restricted to ADMIN role accounts.
            </p>
          ) : logs.length === 0 ? (
            <p className="text-[12px] text-ink-muted">No audit events recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead className="text-[11px] uppercase tracking-wider text-ink-muted border-b border-border">
                  <tr>
                    <th className="py-2.5 pr-4">Timestamp</th>
                    <th className="py-2.5 pr-4">User</th>
                    <th className="py-2.5 pr-4">Action</th>
                    <th className="py-2.5">Entity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 pr-4 text-ink-secondary tabular-nums">
                        {new Date(l.created_at).toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-4 text-ink-primary">{l.user_email || 'System'}</td>
                      <td className="py-2.5 pr-4 font-mono text-olive">{l.action}</td>
                      <td className="py-2.5 text-ink-secondary font-mono">
                        {l.entity_type} {l.entity_id ? `(${l.entity_id.slice(0, 8)}...)` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DataCard>
      )}
    </div>
  );
}
