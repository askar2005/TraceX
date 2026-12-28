import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, Search } from 'lucide-react';
import { accountsApi } from '@/services/api';
import type { AccountDetail, AccountSummary } from '@/types';
import {
  DataCard,
  EmptyState,
  ErrorState,
  FilterBar,
  FormattedAmount,
  LoadingSkeleton,
  RiskBadge,
  SectionHeader,
  StatusBadge,
} from '@/components/common/UI';

export function AccountsPage() {
  const [searchParams] = useSearchParams();
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [selected, setSelected] = useState<AccountDetail | null>(null);
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAccounts = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await accountsApi.list({
        search: search || undefined,
        risk_level: riskFilter || undefined,
        page_size: 50,
      });
      setAccounts(res.items);
      const paramId = searchParams.get('selected');
      if (paramId) {
        const detail = await accountsApi.getDetail(paramId);
        setSelected(detail);
      } else if (res.items.length > 0 && !selected) {
        const detail = await accountsApi.getDetail(res.items[0].id);
        setSelected(detail);
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load accounts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, []);

  const selectAccount = async (id: string) => {
    try {
      const detail = await accountsApi.getDetail(id);
      setSelected(detail);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load account intelligence.');
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Account Intelligence"
        subtitle="Inspect account risk profiles, incoming/outgoing volumes, counterparties, and activity timelines."
      />

      {error && <ErrorState message={error} onRetry={loadAccounts} />}

      <FilterBar>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadAccounts()}
            placeholder="Search account number, holder, or bank..."
            className="input-fintech w-full pl-8"
          />
        </div>
        <select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value)}
          aria-label="Filter by risk level"
          className="input-fintech"
        >
          <option value="">All Risk Levels</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </select>
        <button onClick={loadAccounts} className="btn-ghost">
          Apply
        </button>
      </FilterBar>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : accounts.length === 0 ? (
        <EmptyState
          title="No accounts found"
          description="Try clearing filters or import transaction data to register accounts."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 card-surface p-2.5 space-y-1.5 max-h-[640px] overflow-y-auto">
            {accounts.map((acc) => (
              <button
                key={acc.id}
                onClick={() => selectAccount(acc.id)}
                className={`w-full text-left p-3 rounded-lg border transition duration-150 ${
                  selected?.id === acc.id
                    ? 'bg-olive-deep border-olive/40'
                    : 'bg-surface-inset border-border-subtle hover:border-border'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[12px] font-medium text-ink-primary">
                    {acc.account_number}
                  </span>
                  <RiskBadge level={acc.risk_level} />
                </div>
                <p className="text-[12px] text-ink-secondary mt-1 truncate">
                  {acc.account_holder_name}
                </p>
                <div className="flex items-center justify-between text-[11px] text-ink-muted mt-1">
                  <span className="truncate">{acc.bank_name}</span>
                  <span className="font-mono tabular-nums">
                    {Number(acc.risk_score).toFixed(1)}
                  </span>
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 space-y-4">
            {selected ? (
              <>
                <div className="card-surface p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h2 className="text-[20px] font-semibold font-mono text-ink-primary">
                          {selected.account_number}
                        </h2>
                        <RiskBadge level={selected.risk_level} />
                      </div>
                      <p className="text-[12px] text-ink-secondary mt-1">
                        {selected.account_holder_name} · {selected.bank_name} ({selected.country})
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-[11px] text-ink-muted block">Investigation Score</span>
                      <span className="text-[24px] font-medium font-mono text-ink-primary tabular-nums">
                        {Number(selected.risk_score).toFixed(1)}
                        <span className="text-[13px] text-ink-muted"> / 100</span>
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-border-subtle text-[12px]">
                    <div className="card-inset p-3">
                      <span className="text-ink-muted block">Incoming ({selected.incoming_count})</span>
                      <span className="mt-1 block">
                        <FormattedAmount amount={selected.total_incoming_amount} />
                      </span>
                    </div>
                    <div className="card-inset p-3">
                      <span className="text-ink-muted block">Outgoing ({selected.outgoing_count})</span>
                      <span className="mt-1 block">
                        <FormattedAmount amount={selected.total_outgoing_amount} />
                      </span>
                    </div>
                    <div className="card-inset p-3">
                      <span className="text-ink-muted block">Counterparties</span>
                      <span className="font-mono font-medium text-ink-primary mt-1 block tabular-nums">
                        {selected.connected_accounts_count}
                      </span>
                    </div>
                    <div className="card-inset p-3 flex items-center justify-between">
                      <Link
                        to={`/network?account=${selected.account_number}`}
                        className="text-olive hover:underline font-medium inline-flex items-center gap-1"
                      >
                        Graph Explorer <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>

                <DataCard title={`Flagged Indicators (${selected.alerts.length})`}>
                  {selected.alerts.length ? (
                    <div className="divide-y divide-border-subtle">
                      {selected.alerts.map((a) => (
                        <div key={a.id} className="py-2.5 text-[12px] space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-medium text-olive">{a.pattern_type}</span>
                            <div className="flex items-center gap-2">
                              <StatusBadge status={a.status} />
                              <RiskBadge level={a.severity} />
                            </div>
                          </div>
                          <p className="text-ink-secondary">{a.description}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[12px] text-ink-muted">
                      No suspicious pattern alerts directly anchored to this account.
                    </p>
                  )}
                </DataCard>

                <DataCard title="Recent Activity Timeline">
                  <div className="divide-y divide-border-subtle max-h-60 overflow-y-auto text-[12px]">
                    {selected.recent_transactions.map((t) => (
                      <div key={t.id} className="py-2 flex items-center justify-between gap-3">
                        <div className="min-w-0 truncate">
                          <span
                            className={`font-medium mr-2 ${
                              t.direction === 'INCOMING' ? 'text-risk-low' : 'text-risk-high'
                            }`}
                          >
                            {t.direction}
                          </span>
                          <span className="font-mono text-ink-primary">{t.counterparty}</span>
                          <span className="text-ink-muted ml-2 font-mono text-[11px]">
                            {t.transaction_id}
                          </span>
                        </div>
                        <FormattedAmount amount={t.amount} currency={t.currency} />
                      </div>
                    ))}
                  </div>
                </DataCard>
              </>
            ) : (
              <EmptyState
                title="Select an account"
                description="Choose an account from the list to inspect its risk profile and transaction history."
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
