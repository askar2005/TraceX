import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  Database,
  Download,
  FileSpreadsheet,
  Network,
  Play,
  RotateCcw,
  Upload,
} from 'lucide-react';
import {
  dashboardApi,
  datasetsApi,
  detectionApi,
  transactionsApi,
  type DemoStatusResponse,
  type ResetDemoResponse,
} from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import type { ImportBatchResult } from '@/types';
import {
  DataCard,
  ErrorState,
  SectionHeader,
  StatusBadge,
  SuccessNotice,
} from '@/components/common/UI';
import { ResetDemoModal } from '@/components/common/ResetDemoModal';

const SAMPLE_CSV_TEMPLATE =
  'transaction_id,sender_account,receiver_account,amount,currency,transaction_time,transaction_type,channel,status\n' +
  'DEMO-TX-001,SYN-ACC-0001,SYN-ACC-0002,250000.00,INR,2026-12-20T10:15:00Z,WIRE,RTGS,COMPLETED\n';

export function DataImportPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [runningAnalysis, setRunningAnalysis] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [result, setResult] = useState<ImportBatchResult | null>(null);
  const [demoStatus, setDemoStatus] = useState<DemoStatusResponse | null>(null);
  const [resetOpen, setResetOpen] = useState(false);

  const loadDemoStatus = () => {
    datasetsApi
      .demoStatus()
      .then(setDemoStatus)
      .catch(() => {});
  };

  useEffect(() => {
    loadDemoStatus();
  }, []);
  const [analysisSummary, setAnalysisSummary] = useState<{
    analysis_status: string;
    ml_warning?: string | null;
    accounts_identified?: number;
    graph_nodes?: number;
    graph_edges?: number;
    detected_patterns?: Record<string, number>;
    alerts_created?: number;
  } | null>(null);

  const processFile = async (file: File) => {
    setError('');
    setSuccess('');
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Only .csv files are supported.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError('File exceeds the 25 MB upload limit.');
      return;
    }
    setUploading(true);
    try {
      const res = await transactionsApi.importCsv(file);
      setResult(res);
      setAnalysisSummary({
        analysis_status: res.analysis_status || 'COMPLETED',
        ml_warning: res.ml_warning,
        accounts_identified: res.accounts_identified,
        graph_nodes: res.graph_nodes,
        graph_edges: res.graph_edges,
        detected_patterns: res.detected_patterns,
        alerts_created: res.alerts_created,
      });
      setSuccess(
        `Processed ${res.filename}: ${res.valid_records} imported, ${res.duplicate_records} duplicates, ${res.invalid_records} rejected.`
      );
      loadDemoStatus();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'CSV import failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([SAMPLE_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tracex_import_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerateSynthetic = async () => {
    if (generating) return;
    setGenerating(true);
    setError('');
    setSuccess('');
    try {
      const res = await transactionsApi.generateSynthetic(30, 130);
      setAnalysisSummary({
        analysis_status: res.analysis_status,
        ml_warning: res.ml_warning,
        accounts_identified: res.graph_nodes,
        graph_nodes: res.graph_nodes,
        graph_edges: res.graph_edges,
        detected_patterns: res.detected_patterns,
        alerts_created: res.alerts_created,
      });
      setSuccess(
        `Synthetic demo dataset ready: ${res.accounts_created} new accounts, ${res.transactions_created} new transactions, ${res.alerts_created} alerts generated.`
      );
      loadDemoStatus();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Synthetic generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleRunAnalysis = async () => {
    if (runningAnalysis) return;
    setRunningAnalysis(true);
    setError('');
    setSuccess('');
    try {
      const res = await detectionApi.run({ clear_existing_open_alerts: true });
      setAnalysisSummary({
        analysis_status: 'COMPLETED',
        ml_warning: res.ml_warning,
        accounts_identified: res.graph_nodes,
        graph_nodes: res.graph_nodes,
        graph_edges: res.graph_edges,
        detected_patterns: res.summary_by_pattern,
        alerts_created: res.alerts_created,
      });
      setSuccess(
        `AML analysis complete: ${res.alerts_created} alerts across ${res.graph_nodes} nodes and ${res.graph_edges} edges.`
      );
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'AML analysis failed.');
    } finally {
      setRunningAnalysis(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Data Import"
        subtitle="Ingest CSV transaction batches, run automatic graph & ML analysis, or load the synthetic demo dataset."
        action={
          <>
            <button onClick={handleDownloadTemplate} className="btn-ghost">
              <Download className="w-3.5 h-3.5" />
              CSV Template
            </button>
            <button onClick={() => transactionsApi.downloadDemoCsv()} className="btn-ghost">
              <Download className="w-3.5 h-3.5 text-olive" />
              Download Demo CSV
            </button>
            <button
              onClick={handleRunAnalysis}
              disabled={runningAnalysis}
              className="btn-ghost"
            >
              <Play className="w-3.5 h-3.5 text-olive" />
              {runningAnalysis ? 'Running Analysis...' : 'Run Analysis'}
            </button>
            <button
              onClick={handleGenerateSynthetic}
              disabled={generating}
              className="btn-olive"
            >
              <Database className="w-3.5 h-3.5" />
              {generating ? 'Generating & Analyzing...' : 'Generate Synthetic Demo Data'}
            </button>
            {isAdmin && (
              <button
                type="button"
                disabled={!demoStatus?.demo_mode}
                onClick={() => setResetOpen(true)}
                title={
                  demoStatus?.demo_mode
                    ? 'Reset verified synthetic demo dataset'
                    : 'Set DEMO_MODE=true on backend to enable demo reset'
                }
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-risk-critical/50 text-risk-critical hover:bg-risk-critical/10 text-[13px] font-medium transition duration-150 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Demo Dataset
              </button>
            )}
          </>
        }
      />

      <ResetDemoModal
        open={resetOpen}
        status={demoStatus}
        onClose={() => setResetOpen(false)}
        onSuccess={(res: ResetDemoResponse) => {
          setResetOpen(false);
          setResult(null);
          setAnalysisSummary(null);
          setError('');
          setSuccess(res.message);
          loadDemoStatus();
          dashboardApi.summary().catch(() => {});
        }}
      />

      {error && <ErrorState message={error} />}
      {success && <SuccessNotice message={success} onDismiss={() => setSuccess('')} />}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`card-surface p-10 border-dashed text-center transition duration-150 ${
          dragging ? 'border-olive bg-olive-deep/30' : 'border-border'
        }`}
      >
        <div className="w-11 h-11 rounded-xl bg-surface-elevated border border-border flex items-center justify-center mx-auto mb-3">
          <FileSpreadsheet className="w-5 h-5 text-olive" />
        </div>
        <p className="text-[14px] font-medium text-ink-primary">
          {uploading ? 'Validating, importing, and analyzing transactions...' : 'Drag and drop a CSV file here'}
        </p>
        <p className="text-[12px] text-ink-muted mt-1">
          Required columns: transaction_id, sender_account, receiver_account, amount, currency,
          transaction_time, transaction_type, channel, status (Max 25 MB)
        </p>
        <label className="btn-olive mt-4 cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          <span>Select CSV File</span>
          <input
            type="file"
            accept=".csv"
            className="hidden"
            disabled={uploading}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) processFile(f);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {(result || analysisSummary) && (
        <DataCard
          title={result ? `Import & Analysis Summary — ${result.filename}` : 'Dataset Analysis Summary'}
          rightSlot={
            <StatusBadge
              status={analysisSummary?.analysis_status || result?.import_status || 'COMPLETED'}
            />
          }
        >
          {result && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px] mb-4">
              <div className="card-inset p-3">
                <span className="text-ink-muted block">Total Records</span>
                <span className="text-lg font-mono text-ink-primary tabular-nums">
                  {result.total_records}
                </span>
              </div>
              <div className="card-inset p-3">
                <span className="text-ink-muted block">Imported</span>
                <span className="text-lg font-mono text-risk-success tabular-nums">
                  {result.valid_records}
                </span>
              </div>
              <div className="card-inset p-3">
                <span className="text-ink-muted block">Duplicates Skipped</span>
                <span className="text-lg font-mono text-risk-medium tabular-nums">
                  {result.duplicate_records}
                </span>
              </div>
              <div className="card-inset p-3">
                <span className="text-ink-muted block">Rejected</span>
                <span className="text-lg font-mono text-risk-critical tabular-nums">
                  {result.invalid_records}
                </span>
              </div>
            </div>
          )}

          {analysisSummary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px] mb-4">
              <div className="card-inset p-3">
                <span className="text-ink-muted block">Accounts Identified</span>
                <span className="text-lg font-mono text-ink-primary tabular-nums">
                  {analysisSummary.accounts_identified ?? 0}
                </span>
              </div>
              <div className="card-inset p-3">
                <span className="text-ink-muted block">Graph Nodes</span>
                <span className="text-lg font-mono text-olive tabular-nums">
                  {analysisSummary.graph_nodes ?? 0}
                </span>
              </div>
              <div className="card-inset p-3">
                <span className="text-ink-muted block">Graph Edges</span>
                <span className="text-lg font-mono text-olive tabular-nums">
                  {analysisSummary.graph_edges ?? 0}
                </span>
              </div>
              <div className="card-inset p-3">
                <span className="text-ink-muted block">Suspicious Alerts</span>
                <span className="text-lg font-mono text-risk-high tabular-nums">
                  {analysisSummary.alerts_created ?? 0}
                </span>
              </div>
            </div>
          )}

          {analysisSummary?.ml_warning && (
            <div className="card-inset p-3 mb-4 border-risk-medium/40 text-[12px] text-risk-medium">
              {analysisSummary.ml_warning}
            </div>
          )}

          {analysisSummary?.detected_patterns &&
            Object.keys(analysisSummary.detected_patterns).length > 0 && (
              <div className="flex flex-wrap gap-2 mb-4">
                {Object.entries(analysisSummary.detected_patterns).map(([pat, cnt]) => (
                  <span
                    key={pat}
                    className="px-2.5 py-1 rounded-full bg-surface-inset border border-border text-[11px] font-mono text-olive"
                  >
                    {pat}: {cnt}
                  </span>
                ))}
              </div>
            )}

          {/* Three Prominent Working Actions */}
          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-border-subtle">
            <button
              onClick={handleRunAnalysis}
              disabled={runningAnalysis}
              className="btn-ghost"
            >
              <Play className="w-3.5 h-3.5 text-olive" />
              {runningAnalysis ? 'Running Analysis...' : 'Run Analysis'}
            </button>
            <Link to="/network" className="btn-olive">
              <Network className="w-3.5 h-3.5" />
              View Transaction Graph
            </Link>
            <Link to="/alerts" className="btn-ghost">
              <AlertOctagon className="w-3.5 h-3.5 text-risk-high" />
              View Suspicious Alerts
            </Link>
          </div>

          {result?.error_report && result.error_report.length > 0 && (
            <div className="overflow-x-auto max-h-56 mt-4 pt-4 border-t border-border-subtle">
              <table className="w-full text-left text-[12px]">
                <thead className="text-ink-muted border-b border-border">
                  <tr>
                    <th className="py-2 pr-3">Row</th>
                    <th className="py-2 pr-3">Transaction ID</th>
                    <th className="py-2">Validation Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {result.error_report.map((err, idx) => (
                    <tr key={idx}>
                      <td className="py-2 pr-3 font-mono text-ink-muted">{err.row}</td>
                      <td className="py-2 pr-3 font-mono text-ink-primary">
                        {err.transaction_id || '—'}
                      </td>
                      <td className="py-2 text-risk-high">{err.error}</td>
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
