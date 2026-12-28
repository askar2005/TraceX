import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Info } from 'lucide-react';
import { accountsApi, dashboardApi } from '@/services/api';
import type { AccountSummary, RiskDistribution } from '@/types';
import {
  ChartCard,
  DataCard,
  ErrorState,
  LoadingSkeleton,
  RiskBadge,
  SectionHeader,
} from '@/components/common/UI';
import { EChartBox } from '@/components/charts/EChartBox';
import {
  TRACEX_AXIS_LABEL,
  TRACEX_CHART_PALETTE,
  TRACEX_SPLIT_LINE,
  TRACEX_TOOLTIP_STYLE,
  type TraceXChartOption,
} from '@/components/charts/echartsTheme';

export function RiskAnalyticsPage() {
  const [dist, setDist] = useState<RiskDistribution | null>(null);
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [d, accRes] = await Promise.all([
        dashboardApi.riskDistribution(),
        accountsApi.list({ page_size: 20 }),
      ]);
      setDist(d);
      setAccounts(accRes.items);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load risk analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const patternBarOption: TraceXChartOption = useMemo(() => {
    const entries = Object.entries(dist?.by_pattern || {});
    return {
      backgroundColor: 'transparent',
      tooltip: { ...TRACEX_TOOLTIP_STYLE, trigger: 'axis' },
      grid: { left: 120, right: 24, top: 12, bottom: 24 },
      xAxis: {
        type: 'value',
        axisLabel: TRACEX_AXIS_LABEL,
        splitLine: TRACEX_SPLIT_LINE,
      },
      yAxis: {
        type: 'category',
        data: entries.map(([k]) => k),
        axisLabel: { ...TRACEX_AXIS_LABEL, fontFamily: 'JetBrains Mono' },
        axisLine: { lineStyle: { color: '#303630' } },
      },
      series: [
        {
          type: 'bar',
          barWidth: 16,
          data: entries.map(([, v], idx) => ({
            value: v,
            itemStyle: {
              color: TRACEX_CHART_PALETTE[idx % TRACEX_CHART_PALETTE.length],
              borderRadius: [0, 4, 4, 0],
            },
          })),
        },
      ],
    };
  }, [dist]);

  const accountTierOption: TraceXChartOption = useMemo(() => {
    const tiers = dist?.account_risk_tiers || { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
    return {
      backgroundColor: 'transparent',
      tooltip: { ...TRACEX_TOOLTIP_STYLE, trigger: 'item' },
      legend: { bottom: 0, textStyle: { color: '#9CA3AA', fontSize: 11 } },
      series: [
        {
          name: 'Account Risk Tiers',
          type: 'pie',
          radius: ['52%', '74%'],
          center: ['50%', '44%'],
          label: { show: false },
          itemStyle: { borderColor: '#171A17', borderWidth: 2 },
          data: [
            { name: 'CRITICAL', value: tiers.CRITICAL || 0, itemStyle: { color: '#EF7777' } },
            { name: 'HIGH', value: tiers.HIGH || 0, itemStyle: { color: '#E59A72' } },
            { name: 'MEDIUM', value: tiers.MEDIUM || 0, itemStyle: { color: '#D8B66A' } },
            { name: 'LOW', value: tiers.LOW || 0, itemStyle: { color: '#91B59A' } },
          ],
        },
      ],
    };
  }, [dist]);

  if (loading) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Risk Analytics"
        subtitle="Detection pattern frequencies, account risk tiers, and explainable investigation priority scores."
      />

      {error && <ErrorState message={error} onRetry={load} />}

      <div className="card-inset px-4 py-3 flex items-start gap-2.5 text-[12px] text-ink-secondary">
        <Info className="w-4 h-4 text-risk-info shrink-0 mt-0.5" />
        <span>
          Risk scores (0–100) and Isolation Forest anomaly indicators prioritize accounts for human
          investigation. They are not calibrated probabilities of money laundering or proof of
          wrongdoing.
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <ChartCard
          title="Detection Pattern Frequency"
          subtitle="Layering, circular cycles, rapid movement, fan-in/out, and statistical anomalies"
          className="lg:col-span-7"
        >
          {Object.keys(dist?.by_pattern || {}).length ? (
            <EChartBox option={patternBarOption} height={260} />
          ) : (
            <div className="h-[260px] flex items-center justify-center text-[13px] text-ink-muted">
              No detection results yet. Run the AML detection engine from Overview or Alerts.
            </div>
          )}
        </ChartCard>

        <ChartCard
          title="Account Risk Tier Distribution"
          subtitle="Monitored accounts grouped by composite severity"
          className="lg:col-span-5"
        >
          <EChartBox option={accountTierOption} height={260} />
        </ChartCard>
      </div>

      <DataCard
        title="Top Investigation Candidates"
        subtitle="Accounts ranked by composite risk score"
        rightSlot={
          <Link to="/accounts" className="text-[12px] text-olive hover:underline">
            Explore All Accounts
          </Link>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="text-[11px] uppercase tracking-wider text-ink-muted border-b border-border">
              <tr>
                <th className="py-2.5 pr-4">Account</th>
                <th className="py-2.5 pr-4">Holder</th>
                <th className="py-2.5 pr-4">Institution</th>
                <th className="py-2.5 pr-4">Severity</th>
                <th className="py-2.5 text-right">Priority Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {accounts.map((acc) => (
                <tr key={acc.id} className="hover:bg-surface-hover/50 transition">
                  <td className="py-2.5 pr-4 font-mono text-[12px]">
                    <Link
                      to={`/accounts?selected=${acc.id}`}
                      className="text-olive hover:underline"
                    >
                      {acc.account_number}
                    </Link>
                  </td>
                  <td className="py-2.5 pr-4 text-ink-primary">{acc.account_holder_name}</td>
                  <td className="py-2.5 pr-4 text-ink-secondary">
                    {acc.bank_name} ({acc.country})
                  </td>
                  <td className="py-2.5 pr-4">
                    <RiskBadge level={acc.risk_level} />
                  </td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-ink-primary">
                    {Number(acc.risk_score).toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DataCard>
    </div>
  );
}
