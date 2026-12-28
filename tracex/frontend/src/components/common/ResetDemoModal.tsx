import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { datasetsApi, type DemoStatusResponse, type ResetDemoResponse } from '@/services/api';
import { ErrorState } from '@/components/common/UI';

export function ResetDemoModal({
  open,
  status,
  onClose,
  onSuccess,
}: {
  open: boolean;
  status: DemoStatusResponse | null;
  onClose: () => void;
  onSuccess: (res: ResetDemoResponse) => void;
}) {
  const [confirmText, setConfirmText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const isConfirmed = confirmText.trim().toUpperCase() === 'RESET DEMO';

  const handleReset = async () => {
    if (!isConfirmed || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await datasetsApi.resetDemo(confirmText.trim());
      setConfirmText('');
      onSuccess(res);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to reset demo dataset.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
      onClick={() => !submitting && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-demo-title"
        onClick={(e) => e.stopPropagation()}
        className="card-elevated p-6 w-full max-w-md space-y-4 border border-risk-critical/35"
      >
        <div>
          <h3 id="reset-demo-title" className="text-[16px] font-semibold text-ink-primary">
            Reset Demo Dataset?
          </h3>
          <p className="text-[13px] text-ink-secondary mt-1.5 leading-relaxed">
            Verified synthetic transactions and generated demo dependencies (alerts, synthetic
            accounts, and demo investigations) will be permanently deleted from Neon PostgreSQL.
            Real investigation evidence, audit logs, AI Copilot history, and user accounts will be
            preserved.
          </p>
        </div>

        {status && (
          <div className="card-inset p-3.5 space-y-1.5 text-[12px]">
            <div className="flex justify-between">
              <span className="text-ink-muted">Synthetic transactions</span>
              <span className="font-mono text-risk-critical tabular-nums">
                {status.synthetic_transactions.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-muted">Synthetic accounts</span>
              <span className="font-mono text-ink-primary tabular-nums">
                {status.synthetic_accounts.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-muted">Generated alerts</span>
              <span className="font-mono text-ink-primary tabular-nums">
                {status.synthetic_alerts.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-muted">Demo investigations</span>
              <span className="font-mono text-ink-primary tabular-nums">
                {status.investigations.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between pt-1 border-t border-border-subtle">
              <span className="text-ink-muted">Real transactions preserved</span>
              <span className="font-mono text-risk-success tabular-nums">
                {status.real_transactions.toLocaleString()}
              </span>
            </div>
          </div>
        )}

        {error && <ErrorState message={error} />}

        <div>
          <label
            htmlFor="reset-demo-confirm-input"
            className="block text-[12px] text-ink-secondary mb-1.5"
          >
            Type <span className="font-mono font-semibold text-ink-primary">RESET DEMO</span> to
            confirm
          </label>
          <input
            id="reset-demo-confirm-input"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="RESET DEMO"
            disabled={submitting}
            className="input-fintech w-full font-mono"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              setConfirmText('');
              setError('');
              onClose();
            }}
            className="btn-ghost"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!isConfirmed || submitting}
            onClick={handleReset}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-risk-critical text-canvas hover:bg-risk-critical/90 text-[13px] font-medium transition duration-150 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {submitting ? 'Resetting...' : 'Reset Demo Dataset'}
          </button>
        </div>
      </div>
    </div>
  );
}
