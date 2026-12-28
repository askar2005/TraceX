import { useEffect, useState } from 'react';
import { Briefcase, FlaskConical, Play } from 'lucide-react';
import { detectionApi, investigationsApi } from '@/services/api';
import type { AlertItem, AlertStatus } from '@/types';
import {
  EmptyState,
  ErrorState,
  EvidenceCard,
  FilterBar,
  LoadingSkeleton,
  RiskBadge,
  SectionHeader,
  StatusBadge,
  SuccessNotice,
} from '@/components/common/UI';

export function AlertsPage() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [patternFilter, setPatternFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [selectedAlert, setSelectedAlert] = useState<AlertItem | null>(null);
  const [whatIfResult, setWhatIfResult] = useState<any>(null);
  const [caseModalAlert, setCaseModalAlert] = useState<AlertItem | null>(null);
  const [caseTitle, setCaseTitle] = useState('');
  const [caseDesc, setCaseDesc] = useState('');

  const loadAlerts = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await detectionApi.listAlerts({
        pattern_type: patternFilter || undefined,
        severity: severityFilter || undefined,
        page_size: 50,
      });
      setAlerts(res.items);
      if (res.items.length > 0 && !selectedAlert) {
        setSelectedAlert(res.items[0]);
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load alerts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
  }, []);

  const handleRunDetection = async () => {
    setError('');
    try {
      const res = await detectionApi.run({ clear_existing_open_alerts: true });
      setSuccess(`Detection complete: ${res.alerts_created} alerts generated across ${res.accounts_scored} accounts.`);
      await loadAlerts();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Detection run failed.');
    }
  };

  const handleStatusChange = async (alertId: string, status: AlertStatus) => {
    try {
      await detectionApi.updateAlertStatus(alertId, status);
      await loadAlerts();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Status update failed.');
    }
  };

  const handleWhatIf = async (alert: AlertItem) => {
    const txIds = (alert.evidence?.transaction_ids as string[]) || [];
    if (txIds.length === 0) return;
    try {
      const res = await detectionApi.whatIf([txIds[0]], alert.primary_account_id);
      setWhatIfResult(res);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'What-If simulation failed.');
    }
  };

  const handleCreateCase = async () => {
    if (!caseModalAlert || !caseTitle.trim()) return;
    try {
      const created = await investigationsApi.create({
        title: caseTitle.trim(),
        description: caseDesc.trim() || caseModalAlert.description,
        priority: caseModalAlert.severity,
        alert_ids: [caseModalAlert.id],
      });
      setCaseModalAlert(null);
      setCaseTitle('');
      setCaseDesc('');
      setSuccess(`Investigation case ${created.case_number} created and linked.`);
      await loadAlerts();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to create investigation case.');
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Suspicious Alerts"
        subtitle="Review explainable AML indicators, inspect supporting transaction IDs, and escalate to cases."
        action={
          <button onClick={handleRunDetection} className="btn-olive">
            <Play className="w-3.5 h-3.5" />
            Run Detection Engine
          </button>
        }
      />

      {error && <ErrorState message={error} onRetry={loadAlerts} />}
      {success && <SuccessNotice message={success} onDismiss={() => setSuccess('')} />}

      <FilterBar>
        <select
          value={patternFilter}
          onChange={(e) => setPatternFilter(e.target.value)}
          aria-label="Filter by pattern"
          className="input-fintech"
        >
          <option value="">All Patterns</option>
          <option value="LAYERING">LAYERING</option>
          <option value="CIRCULAR">CIRCULAR</option>
          <option value="RAPID_MOVEMENT">RAPID_MOVEMENT</option>
          <option value="FAN_IN">FAN_IN</option>
          <option value="FAN_OUT">FAN_OUT</option>
          <option value="ANOMALY">ANOMALY</option>
        </select>
        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          aria-label="Filter by severity"
          className="input-fintech"
        >
          <option value="">All Severities</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </select>
        <button onClick={loadAlerts} className="btn-ghost">
          Apply
        </button>
      </FilterBar>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : alerts.length === 0 ? (
        <EmptyState
          title="No suspicious alerts"
          description="Run the AML Detection Engine to scan transactions for layering, cycles, rapid movement, fan-in/out, and anomalies."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-2.5">
            {alerts.map((a) => (
              <div
                key={a.id}
                onClick={() => {
                  setSelectedAlert(a);
                  setWhatIfResult(null);
                }}
                className={`rounded-card p-4 border cursor-pointer transition duration-150 ${
                  selectedAlert?.id === a.id
                    ? 'bg-surface-elevated border-olive/50'
                    : a.severity === 'CRITICAL'
                    ? 'bg-surface-alert border-risk-critical/25 hover:border-risk-critical/45'
                    : 'bg-surface border-border hover:border-ink-muted/60'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[12px] font-medium text-olive">
                      {a.pattern_type}
                    </span>
                    <RiskBadge level={a.severity} />
                    <StatusBadge status={a.status} />
                  </div>
                  <span className="font-mono text-[13px] font-medium text-ink-primary tabular-nums">
                    {Number(a.risk_score).toFixed(1)}
                  </span>
                </div>
                <p className="text-[12px] text-ink-secondary mt-2 leading-relaxed">
                  {a.description}
                </p>
                <div
                  className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2.5 border-t border-border-subtle text-[11px] text-ink-muted"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span>
                    Primary:{' '}
                    <span className="font-mono text-ink-primary">
                      {a.primary_account_number || 'N/A'}
                    </span>{' '}
                    · {a.algorithm_version}
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => handleWhatIf(a)}
                      className="text-risk-medium hover:underline inline-flex items-center gap-1"
                    >
                      <FlaskConical className="w-3 h-3" /> What-If
                    </button>
                    <button
                      onClick={() => {
                        setCaseModalAlert(a);
                        setCaseTitle(
                          `Investigate ${a.pattern_type} (${a.primary_account_number || 'Network'})`
                        );
                        setCaseDesc(a.description);
                      }}
                      className="text-olive hover:underline inline-flex items-center gap-1"
                    >
                      <Briefcase className="w-3 h-3" /> Open Case
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5">
            <div className="card-surface p-5 space-y-4 sticky top-20">
              <h2 className="text-[15px] font-semibold text-ink-primary border-b border-border-subtle pb-2.5">
                Explainable Evidence
              </h2>
              {selectedAlert ? (
                <div className="space-y-3.5 text-[12px]">
                  <EvidenceCard
                    pattern={selectedAlert.pattern_type}
                    accounts={(selectedAlert.evidence?.accounts as string[]) || []}
                    transactionIds={(selectedAlert.evidence?.transaction_ids as string[]) || []}
                    reason={selectedAlert.description}
                    meta={selectedAlert.algorithm_version}
                  />

                  <div>
                    <span className="text-ink-muted block mb-1">Missing Information</span>
                    <ul className="list-disc list-inside text-ink-secondary space-y-1">
                      {((selectedAlert.evidence?.missing_information as string[]) || []).map(
                        (m, i) => (
                          <li key={i}>{m}</li>
                        )
                      )}
                    </ul>
                  </div>

                  <div>
                    <span className="text-ink-muted block mb-1">
                      Plausible Legitimate Explanations
                    </span>
                    <ul className="list-disc list-inside text-ink-secondary space-y-1">
                      {((selectedAlert.evidence?.legitimate_explanations as string[]) || []).map(
                        (l, i) => (
                          <li key={i}>{l}</li>
                        )
                      )}
                    </ul>
                  </div>

                  <div>
                    <label className="text-ink-muted block mb-1">Alert Status</label>
                    <select
                      value={selectedAlert.status}
                      onChange={(e) =>
                        handleStatusChange(selectedAlert.id, e.target.value as AlertStatus)
                      }
                      className="input-fintech w-full"
                    >
                      <option value="OPEN">OPEN</option>
                      <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                      <option value="ESCALATED">ESCALATED</option>
                      <option value="DISMISSED">DISMISSED</option>
                      <option value="RESOLVED">RESOLVED</option>
                    </select>
                  </div>

                  {whatIfResult && (
                    <div className="card-inset p-3 border-risk-medium/40 space-y-1">
                      <p className="font-medium text-risk-medium">What-If Simulation Result</p>
                      <p className="text-ink-secondary">
                        Excluded: {(whatIfResult.excluded_transaction_ids || []).join(', ')}
                      </p>
                      {(whatIfResult.comparisons || []).slice(0, 3).map((c: any) => (
                        <p key={c.account_number} className="font-mono text-[11px] text-ink-primary">
                          {c.account_number}: {c.original_score} → {c.simulated_score} (Δ{' '}
                          {c.score_delta})
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-[12px] text-ink-muted">
                  Select an alert to inspect transaction evidence, missing info, and legitimate
                  alternatives.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {caseModalAlert && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" className="card-elevated p-6 w-full max-w-md space-y-4">
            <h3 className="text-[16px] font-semibold text-ink-primary">
              Create Investigation Case
            </h3>
            <input
              value={caseTitle}
              onChange={(e) => setCaseTitle(e.target.value)}
              placeholder="Case title"
              className="input-fintech w-full"
            />
            <textarea
              value={caseDesc}
              onChange={(e) => setCaseDesc(e.target.value)}
              rows={3}
              placeholder="Case description"
              className="input-fintech w-full"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setCaseModalAlert(null)} className="btn-ghost">
                Cancel
              </button>
              <button onClick={handleCreateCase} className="btn-olive">
                Create Case
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
