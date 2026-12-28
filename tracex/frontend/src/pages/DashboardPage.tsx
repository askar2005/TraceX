import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowLeftRight,
  ArrowUpRight,
  Briefcase,
  Play,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { dashboardApi, detectionApi } from '@/services/api';
import type { DashboardSummary, RiskDistribution } from '@/types';
import {
  ChartCard,
  DataCard,
  ErrorState,
  FormattedAmount,
  LoadingSkeleton,
  RiskBadge,
  SectionHeader,
  StatCard,
  StatusBadge,
} from '@/components/common/UI';
import { EChartBox } from '@/components/charts/EChartBox';
import {
  TRACEX_AXIS_LABEL,
  TRACEX_CHART_PALETTE,
  TRACEX_SPLIT_LINE,
  TRACEX_TOOLTIP_STYLE,
  type TraceXChartOption,
} from '@/components/charts/echartsTheme';

export function DashboardPage() {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [dist, setDist] = useState<RiskDistribution | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [runningDetection, setRunningDetection] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [s, d] = await Promise.all([
        dashboardApi.summary(),
        dashboardApi.riskDistribution(),
      ]);
      setSummary(s);
      setDist(d);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load investigation overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRunDetection = async () => {
    setRunningDetection(true);
    setError('');
    try {
      await detectionApi.run({ clear_existing_open_alerts: true });
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'AML detection run failed.');
    } finally {
      setRunningDetection(false);
    }
  };

  const activityOption: TraceXChartOption = useMemo(() => {
    const series = summary?.volume_series || [];
    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...TRACEX_TOOLTIP_STYLE,
        trigger: 'axis',
      },
      grid: { left: 52, right: 16, top: 18, bottom: 28 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: series.map((v) => v.date),
        axisLabel: TRACEX_AXIS_LABEL,
        axisLine: { lineStyle: { color: '#303630' } },
      },
      yAxis: {
        type: 'value',
        axisLabel: TRACEX_AXIS_LABEL,
        splitLine: TRACEX_SPLIT_LINE,
      },
      series: [
        {
          name: 'Transaction Volume',
          type: 'line',
          smooth: true,
          showSymbol: false,
          data: series.map((v) => v.volume),
          lineStyle: { color: '#A6B497', width: 2 },
          itemStyle: { color: '#A6B497' },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(166, 180, 151, 0.28)' },
                { offset: 1, color: 'rgba(166, 180, 151, 0.01)' },
              ],
            },
          },
        },
      ],
    };
  }, [summary]);

  const patternEntries = useMemo(() => {
    return Object.entries(dist?.by_pattern || {}).sort((a, b) => b[1] - a[1]);
  }, [dist]);

  const riskDonutOption: TraceXChartOption = useMemo(() => {
    const sev = dist?.by_severity || { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
    return {
      backgroundColor: 'transparent',
      tooltip: { ...TRACEX_TOOLTIP_STYLE, trigger: 'item' },
      series: [
        {
          name: 'Alert Severity',
          type: 'pie',
          radius: ['56%', '78%'],
          center: ['50%', '50%'],
          label: { show: false },
          itemStyle: { borderColor: '#171A17', borderWidth: 2 },
          data: [
            { name: 'CRITICAL', value: sev.CRITICAL || 0, itemStyle: { color: '#EF7777' } },
            { name: 'HIGH', value: sev.HIGH || 0, itemStyle: { color: '#E59A72' } },
            { name: 'MEDIUM', value: sev.MEDIUM || 0, itemStyle: { color: '#D8B66A' } },
            { name: 'LOW', value: sev.LOW || 0, itemStyle: { color: '#91B59A' } },
          ],
        },
      ],
    };
  }, [dist]);

  if (loading) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Investigation Overview"
        subtitle="Monitor financial activity, identify suspicious networks, and manage investigations."
        action={
          <>
            <button
              onClick={handleRunDetection}
              disabled={runningDetection}
              className="btn-ghost"
            >
              <Play className="w-3.5 h-3.5 text-olive" />
              {runningDetection ? 'Running Detection...' : 'Run Detection'}
            </button>
            <Link to="/investigations" className="btn-ghost">
              <Briefcase className="w-3.5 h-3.5" />
              View Investigations
            </Link>
            <Link to="/import" className="btn-olive">
              <Upload className="w-3.5 h-3.5" />
              Import Transactions
            </Link>
          </>
        }
      />

      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Total Transactions"
          value={(summary?.total_transactions ?? 0).toLocaleString()}
          sublabel={`${summary?.total_accounts ?? 0} monitored accounts`}
          icon={ArrowLeftRight}
          onClick={() => navigate('/transactions')}
        />
        <StatCard
          label="Suspicious Accounts"
          value={summary?.high_risk_accounts ?? 0}
          sublabel="HIGH or CRITICAL investigation candidates"
          icon={ShieldAlert}
          alertTone={(summary?.high_risk_accounts ?? 0) > 0}
          onClick={() => navigate('/accounts')}
        />
        <StatCard
          label="Active Investigations"
          value={summary?.open_investigations ?? 0}
          sublabel="Open, under review, or escalated cases"
          icon={Briefcase}
          onClick={() => navigate('/investigations')}
        />
        <StatCard
          label="Monitored Volume"
          value={<FormattedAmount amount={summary?.total_volume || 0} /> as unknown as string}
          sublabel={`${summary?.suspicious_alerts ?? 0} active alerts`}
          icon={AlertOctagon}
          onClick={() => navigate('/alerts')}
        />
      </div>

      {/* Main 12-Col Analytics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <ChartCard
          title="Transaction Activity"
          subtitle="Daily persisted transfer volume across monitored accounts"
          className="lg:col-span-8"
          rightSlot={
            <Link
              to="/network"
              className="text-[12px] text-olive hover:underline inline-flex items-center gap-1"
            >
              Open Graph Explorer <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          }
        >
          {summary?.volume_series.length ? (
            <EChartBox option={activityOption} height={265} />
          ) : (
            <div className="h-[265px] flex items-center justify-center text-[13px] text-ink-muted">
              No transaction time-series data yet. Import a CSV or generate synthetic data.
            </div>
          )}
        </ChartCard>

        <ChartCard
          title="Risk & Pattern Breakdown"
          subtitle="Alert severity distribution and triggered detectors"
          className="lg:col-span-4"
        >
          <EChartBox option={riskDonutOption} height={150} />
          <div className="mt-3 pt-3 border-t border-border-subtle divide-y divide-border-subtle">
            {patternEntries.length ? (
              patternEntries.slice(0, 5).map(([pattern, count], idx) => (
                <div key={pattern} className="py-2 flex items-center justify-between text-[12px]">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{
                        backgroundColor: TRACEX_CHART_PALETTE[idx % TRACEX_CHART_PALETTE.length],
                      }}
                    />
                    <span className="text-ink-secondary font-mono text-[11px]">{pattern}</span>
                  </div>
                  <span className="font-mono font-medium text-ink-primary tabular-nums">
                    {count}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-[12px] text-ink-muted py-3 text-center">
                Run AML detection to populate pattern breakdown.
              </p>
            )}
          </div>
        </ChartCard>
      </div>

      {/* Bottom 12-Col Grid: Recent Alerts & High-Priority Cases */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <DataCard
          title="Recent Investigation Alerts"
          subtitle="Latest explainable AML detections"
          className="lg:col-span-6"
          rightSlot={
            <Link to="/alerts" className="text-[12px] text-olive hover:underline">
              All Alerts
            </Link>
          }
        >
          {summary?.recent_alerts.length ? (
            <div className="divide-y divide-border-subtle">
              {summary.recent_alerts.map((a) => (
                <div
                  key={a.id}
                  onClick={() => navigate('/alerts')}
                  className="py-2.5 flex items-start justify-between gap-3 cursor-pointer hover:bg-surface-hover/50 px-2 -mx-2 rounded-lg transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-medium text-olive">
                        {a.pattern_type}
                      </span>
                      <RiskBadge level={a.severity} />
                    </div>
                    <p className="text-[12px] text-ink-secondary mt-1 line-clamp-1">
                      {a.description}
                    </p>
                  </div>
                  <span className="font-mono text-[13px] font-medium text-ink-primary tabular-nums shrink-0">
                    {a.risk_score.toFixed(1)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[12px] text-ink-muted py-6 text-center">
              No alerts recorded yet.
            </p>
          )}
        </DataCard>

        <DataCard
          title="High-Priority Cases"
          subtitle="Active investigation dossiers"
          className="lg:col-span-6"
          rightSlot={
            <Link to="/investigations" className="text-[12px] text-olive hover:underline">
              Case Workspace
            </Link>
          }
        >
          {summary?.recent_investigations.length ? (
            <div className="divide-y divide-border-subtle">
              {summary.recent_investigations.map((inv) => (
                <div
                  key={inv.id}
                  onClick={() => navigate('/investigations')}
                  className="py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-surface-hover/50 px-2 -mx-2 rounded-lg transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-risk-info">
                        {inv.case_number}
                      </span>
                      <RiskBadge level={inv.priority} />
                    </div>
                    <p className="text-[13px] font-medium text-ink-primary truncate mt-0.5">
                      {inv.title}
                    </p>
                  </div>
                  <StatusBadge status={inv.status} />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[12px] text-ink-muted py-6 text-center">
              No investigation cases created yet.
            </p>
          )}
        </DataCard>
      </div>
    </div>
  );
}
