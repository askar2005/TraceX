import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDownUp, ExternalLink, RotateCcw, Search, Trash2, Upload } from 'lucide-react';
import {
  dashboardApi,
  datasetsApi,
  transactionsApi,
  type DemoStatusResponse,
  type ResetDemoResponse,
} from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import type { Transaction } from '@/types';
import {
  DetailDrawer,
  EmptyState,
  ErrorState,
  FilterBar,
  FormattedAmount,
  LoadingSkeleton,
  SectionHeader,
  StatusBadge,
  SuccessNotice,
} from '@/components/common/UI';
import { ResetDemoModal } from '@/components/common/ResetDemoModal';

type SelectionMode = 'none' | 'page' | 'all_matching';

interface FilterSnapshot {
  search?: string;
  transaction_type?: string;
  min_amount?: string;
  start_date?: string;
  end_date?: string;
}

function extractErrorDetail(
  err: any,
  fallback: string,
): { message: string; demoResetAvailable: boolean } {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return { message: detail, demoResetAvailable: false };
  }
  if (detail && typeof detail === 'object') {
    const baseMsg =
      typeof detail.message === 'string' && detail.message.trim() ? detail.message : fallback;
    const suffix = detail.requires_admin
      ? ' Administrator authorization is required to reset a protected synthetic demo dataset.'
      : '';
    return {
      message: `${baseMsg}${suffix}`,
      demoResetAvailable: Boolean(detail.demo_reset_available),
    };
  }
  return { message: fallback, demoResetAvailable: false };
}

export function TransactionsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [searchParams] = useSearchParams();
  const [items, setItems] = useState<Transaction[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [demoStatus, setDemoStatus] = useState<DemoStatusResponse | null>(null);
  const [resetOpen, setResetOpen] = useState(false);

  // Filter inputs
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [txType, setTxType] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [appliedFilters, setAppliedFilters] = useState<FilterSnapshot>({});
  const [sortBy, setSortBy] = useState<'transaction_time' | 'amount'>('transaction_time');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  // Status & drawers
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [demoResetSuggested, setDemoResetSuggested] = useState(false);
  const [success, setSuccess] = useState('');
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);

  // Selection & deletion state
  const [selectionMode, setSelectionMode] = useState<SelectionMode>('none');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [deleteAllConfirmText, setDeleteAllConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const hasActiveFilters = useMemo(() => {
    return Boolean(
      appliedFilters.search ||
        appliedFilters.transaction_type ||
        appliedFilters.min_amount ||
        appliedFilters.start_date ||
        appliedFilters.end_date
    );
  }, [appliedFilters]);

  const clearSelection = () => {
    setSelectionMode('none');
    setSelectedIds(new Set());
    setExcludedIds(new Set());
  };

  const fetchTransactions = async (
    targetPage = page,
    overrideSearch?: string,
    overrideSortBy = sortBy,
    overrideSortOrder = sortOrder,
    resetSelection = false
  ) => {
    setLoading(true);
    setError('');
    try {
      const q = overrideSearch !== undefined ? overrideSearch : search;
      const snapshot: FilterSnapshot = {
        search: q || undefined,
        transaction_type: txType || undefined,
        min_amount: minAmount || undefined,
        start_date: startDate ? new Date(startDate).toISOString() : undefined,
        end_date: endDate ? new Date(endDate).toISOString() : undefined,
      };
      setAppliedFilters(snapshot);

      const res = await transactionsApi.list({
        page: targetPage,
        page_size: 25,
        ...snapshot,
        sort_by: overrideSortBy,
        sort_order: overrideSortOrder,
      });
      setItems(res.items);
      setTotal(res.total);
      setPage(res.page);
      setTotalPages(res.total_pages);
      if (resetSelection) {
        clearSelection();
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load transactions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const q = searchParams.get('search') || '';
    setSearch(q);
    fetchTransactions(1, q, sortBy, sortOrder, true);
    datasetsApi.demoStatus().then(setDemoStatus).catch(() => {});
  }, [searchParams]);

  const toggleSort = (col: 'transaction_time' | 'amount') => {
    const nextOrder = sortBy === col && sortOrder === 'desc' ? 'asc' : 'desc';
    setSortBy(col);
    setSortOrder(nextOrder);
    fetchTransactions(1, undefined, col, nextOrder, false);
  };

  const isRowSelected = (id: string) => {
    if (selectionMode === 'all_matching') {
      return !excludedIds.has(id);
    }
    return selectedIds.has(id);
  };

  const totalSelectedCount =
    selectionMode === 'all_matching'
      ? Math.max(0, total - excludedIds.size)
      : selectedIds.size;

  const allOnPageSelected = items.length > 0 && items.every((t) => isRowSelected(t.id));
  const someOnPageSelected = items.some((t) => isRowSelected(t.id)) && !allOnPageSelected;

  const toggleSelectAllPage = () => {
    if (allOnPageSelected) {
      if (selectionMode === 'all_matching') {
        clearSelection();
      } else {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          items.forEach((t) => next.delete(t.id));
          if (next.size === 0) setSelectionMode('none');
          return next;
        });
      }
    } else {
      if (selectionMode === 'all_matching') {
        setExcludedIds((prev) => {
          const next = new Set(prev);
          items.forEach((t) => next.delete(t.id));
          return next;
        });
      } else {
        setSelectionMode('page');
        setSelectedIds((prev) => {
          const next = new Set(prev);
          items.forEach((t) => next.add(t.id));
          return next;
        });
      }
    }
  };

  const selectAllAcrossPages = () => {
    setSelectionMode('all_matching');
    setSelectedIds(new Set());
    setExcludedIds(new Set());
  };

  const toggleSelectOne = (id: string) => {
    if (selectionMode === 'all_matching') {
      setExcludedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        if (total - next.size <= 0) {
          setSelectionMode('none');
          return new Set();
        }
        return next;
      });
    } else {
      setSelectionMode('page');
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        if (next.size === 0) setSelectionMode('none');
        return next;
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setError('');
    setSuccess('');
    setDemoResetSuggested(false);
    try {
      await transactionsApi.delete(deleteTarget.id);
      const nextPage = items.length === 1 && page > 1 ? page - 1 : page;
      if (selectedTx?.id === deleteTarget.id) setSelectedTx(null);
      setDeleteTarget(null);
      await fetchTransactions(nextPage, undefined, sortBy, sortOrder, true);
      dashboardApi.summary().catch(() => {});
      setSuccess('Transaction deleted successfully.');
    } catch (err: any) {
      const parsed = extractErrorDetail(err, 'Failed to delete transaction. Please try again.');
      setErrorStatus(err?.response?.status ?? null);
      setError(parsed.message);
      setDemoResetSuggested(parsed.demoResetAvailable);
      setDeleteTarget(null);
      if (parsed.demoResetAvailable) {
        setResetOpen(true);
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (totalSelectedCount === 0 || deleting) return;
    setDeleting(true);
    setError('');
    setSuccess('');
    setDemoResetSuggested(false);
    try {
      const res =
        selectionMode === 'all_matching'
          ? await transactionsApi.bulkDelete({
              mode: hasActiveFilters ? 'all_matching' : 'all_active',
              excluded_ids: Array.from(excludedIds),
              filters: hasActiveFilters ? appliedFilters : undefined,
            })
          : await transactionsApi.bulkDelete({
              mode: 'selected_ids',
              transaction_ids: Array.from(selectedIds),
            });

      const nextPage =
        res.remaining_active_count === 0
          ? 1
          : res.deleted_count >= items.length && page > 1
          ? page - 1
          : page;

      setSelectedTx(null);
      setBulkDeleteOpen(false);
      clearSelection();
      await fetchTransactions(nextPage, undefined, sortBy, sortOrder, true);
      dashboardApi.summary().catch(() => {});
      setSuccess(res.message);
    } catch (err: any) {
      const parsed = extractErrorDetail(
        err,
        'Failed to delete selected transactions. Please try again.',
      );
      setErrorStatus(err?.response?.status ?? null);
      setError(parsed.message);
      setDemoResetSuggested(parsed.demoResetAvailable);
      setBulkDeleteOpen(false);
      if (parsed.demoResetAvailable) {
        setResetOpen(true);
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmDeleteAll = async () => {
    if (deleteAllConfirmText.trim().toUpperCase() !== 'DELETE ALL' || deleting) return;
    setDeleting(true);
    setError('');
    setSuccess('');
    setDemoResetSuggested(false);
    try {
      const res = await transactionsApi.bulkDelete({
        mode: hasActiveFilters ? 'all_matching' : 'all_active',
        filters: hasActiveFilters ? appliedFilters : undefined,
      });
      setSelectedTx(null);
      setDeleteAllOpen(false);
      setDeleteAllConfirmText('');
      clearSelection();
      await fetchTransactions(1, undefined, sortBy, sortOrder, true);
      dashboardApi.summary().catch(() => {});
      setSuccess(res.message);
    } catch (err: any) {
      const parsed = extractErrorDetail(err, 'Failed to delete transactions. Please try again.');
      setErrorStatus(err?.response?.status ?? null);
      setError(parsed.message);
      setDemoResetSuggested(parsed.demoResetAvailable);
      setDeleteAllOpen(false);
      setDeleteAllConfirmText('');
      if (parsed.demoResetAvailable) {
        setResetOpen(true);
      }
    } finally {
      setDeleting(false);
    }
  };

  const selectedPreviewItems = items.filter((t) => isRowSelected(t.id));

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Transactions"
        subtitle={`Inspect financial transfers, filter by account or amount, and trace counterparties (${total.toLocaleString()} records).`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && demoStatus?.demo_mode && (
              <button
                type="button"
                disabled={deleting}
                onClick={() => setResetOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-olive/50 text-olive hover:bg-olive/10 text-[13px] font-medium transition duration-150 disabled:opacity-40"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Demo Dataset
              </button>
            )}
            <button
              type="button"
              disabled={total === 0 || deleting}
              onClick={async () => {
                let latestStatus = demoStatus;
                try {
                  latestStatus = await datasetsApi.demoStatus();
                  setDemoStatus(latestStatus);
                } catch {
                  // Keep cached status if demo-status lookup fails
                }
                if (
                  !hasActiveFilters &&
                  isAdmin &&
                  latestStatus?.demo_mode &&
                  latestStatus.synthetic_transactions > 0 &&
                  latestStatus.real_transactions === 0
                ) {
                  setResetOpen(true);
                  return;
                }
                setDeleteAllConfirmText('');
                setDeleteAllOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-risk-critical/50 text-risk-critical hover:bg-risk-critical/10 text-[13px] font-medium transition duration-150 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete All
            </button>
            <Link to="/import" className="btn-olive">
              <Upload className="w-3.5 h-3.5" />
              Import CSV
            </Link>
          </div>
        }
      />

      {error && (
        <div className="space-y-2">
          <ErrorState
            message={error}
            onRetry={
              errorStatus === 409 || errorStatus === 403 ? undefined : () => fetchTransactions(page)
            }
          />
          {demoResetSuggested && isAdmin && demoStatus?.demo_mode && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-olive/40 bg-olive/10 text-[13px] text-ink-primary">
              <span>
                These transactions belong to a verified synthetic demo dataset. Reset the demo
                dataset to clear them and their generated analytics.
              </span>
              <button
                type="button"
                onClick={() => setResetOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-olive text-canvas hover:bg-olive/90 text-[12px] font-medium shrink-0 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Demo Dataset
              </button>
            </div>
          )}
        </div>
      )}
      {success && <SuccessNotice message={success} onDismiss={() => setSuccess('')} />}

      {totalSelectedCount > 0 && (
        <div className="card-elevated px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 border border-olive/40">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="text-ink-primary font-medium">
              {selectionMode === 'all_matching'
                ? excludedIds.size === 0
                  ? `All ${total.toLocaleString()} transactions selected.`
                  : `${totalSelectedCount.toLocaleString()} of ${total.toLocaleString()} transactions selected across all pages.`
                : `${totalSelectedCount.toLocaleString()} transaction${
                    totalSelectedCount === 1 ? '' : 's'
                  } selected on this page.`}
            </span>
            {selectionMode !== 'all_matching' && allOnPageSelected && total > items.length && (
              <button
                type="button"
                onClick={selectAllAcrossPages}
                className="text-olive hover:underline font-medium"
              >
                Select all {total.toLocaleString()} transactions across all pages.
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={clearSelection}
              className="btn-ghost py-1.5 px-3 text-xs"
            >
              Clear selection
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setBulkDeleteOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-risk-critical text-canvas hover:bg-risk-critical/90 text-xs font-medium transition duration-150 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Selected ({totalSelectedCount.toLocaleString()})
            </button>
          </div>
        </div>
      )}

      <FilterBar>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && fetchTransactions(1, undefined, sortBy, sortOrder, true)}
            placeholder="Search transaction ID, account, or channel..."
            className="input-fintech w-full pl-8"
          />
        </div>
        <select
          value={txType}
          onChange={(e) => setTxType(e.target.value)}
          aria-label="Filter by transaction type"
          className="input-fintech"
        >
          <option value="">All Types</option>
          <option value="WIRE">WIRE</option>
          <option value="TRANSFER">TRANSFER</option>
          <option value="INTERNAL">INTERNAL</option>
          <option value="SETTLEMENT">SETTLEMENT</option>
        </select>
        <input
          type="number"
          value={minAmount}
          onChange={(e) => setMinAmount(e.target.value)}
          placeholder="Min amount"
          aria-label="Minimum amount"
          className="input-fintech w-28"
        />
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          aria-label="Start date"
          className="input-fintech"
        />
        <input
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          aria-label="End date"
          className="input-fintech"
        />
        <button
          onClick={() => fetchTransactions(1, undefined, sortBy, sortOrder, true)}
          className="btn-ghost"
        >
          Apply
        </button>
      </FilterBar>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No transactions found."
          description={
            hasActiveFilters
              ? 'No transactions match the active filters. Adjust your search or clear filters.'
              : 'Import a CSV file to start a new transaction analysis.'
          }
          action={
            <Link to="/import" className="btn-olive">
              <Upload className="w-3.5 h-3.5" />
              Import CSV
            </Link>
          }
        />
      ) : (
        <div className="card-surface overflow-hidden">
          <div className="overflow-x-auto max-h-[600px]">
            <table className="w-full text-left text-[13px]">
              <thead className="sticky top-0 z-10 bg-surface-inset text-[11px] uppercase tracking-wider text-ink-muted border-b border-border">
                <tr>
                  <th className="pl-4 pr-2 py-3 w-10">
                    <input
                      type="checkbox"
                      checked={allOnPageSelected}
                      ref={(el) => {
                        if (el) el.indeterminate = someOnPageSelected;
                      }}
                      onChange={toggleSelectAllPage}
                      aria-label="Select all transactions on this page"
                      title="Select all on this page"
                      className="w-3.5 h-3.5 rounded border-border bg-surface-inset accent-olive cursor-pointer"
                    />
                  </th>
                  <th className="px-4 py-3 font-medium">Transaction ID</th>
                  <th className="px-4 py-3 font-medium">Sender</th>
                  <th className="px-4 py-3 font-medium">Receiver</th>
                  <th className="px-4 py-3 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('amount')}
                      className="inline-flex items-center gap-1 hover:text-ink-primary"
                    >
                      Amount <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('transaction_time')}
                      className="inline-flex items-center gap-1 hover:text-ink-primary"
                    >
                      Timestamp <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {items.map((tx) => {
                  const rowSelected = isRowSelected(tx.id);
                  return (
                    <tr
                      key={tx.id}
                      onClick={() => setSelectedTx(tx)}
                      className={`hover:bg-surface-hover/60 cursor-pointer transition-colors duration-100 ${
                        rowSelected ? 'bg-olive-deep/40' : ''
                      }`}
                    >
                      <td className="pl-4 pr-2 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={rowSelected}
                          onChange={() => toggleSelectOne(tx.id)}
                          aria-label={`Select transaction ${tx.external_tx_id}`}
                          className="w-3.5 h-3.5 rounded border-border bg-surface-inset accent-olive cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[12px] text-ink-muted">
                        {tx.external_tx_id}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[12px]">
                        <Link
                          to={`/accounts?selected=${tx.from_account_id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-ink-primary hover:text-olive hover:underline"
                        >
                          {tx.from_account_number}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[12px]">
                        <Link
                          to={`/accounts?selected=${tx.to_account_id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-ink-primary hover:text-olive hover:underline"
                        >
                          {tx.to_account_number}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <FormattedAmount amount={tx.amount} currency={tx.currency} />
                      </td>
                      <td className="px-4 py-2.5 text-[12px] text-ink-secondary tabular-nums">
                        {new Date(tx.transaction_time).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-[12px] text-ink-secondary">
                        {tx.transaction_type} · {tx.channel}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={tx.status} />
                      </td>
                      <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(tx)}
                          title="Delete transaction"
                          aria-label={`Delete transaction ${tx.external_tx_id}`}
                          className="inline-flex items-center justify-center p-1.5 rounded-lg text-risk-critical/85 hover:text-risk-critical hover:bg-risk-critical/15 transition duration-150"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 border-t border-border-subtle flex items-center justify-between text-[12px] text-ink-secondary">
            <span>
              Page {page} of {totalPages} ({total.toLocaleString()} total)
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => fetchTransactions(page - 1, undefined, sortBy, sortOrder, false)}
                className="btn-ghost py-1 px-2.5 text-xs"
              >
                Previous
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => fetchTransactions(page + 1, undefined, sortBy, sortOrder, false)}
                className="btn-ghost py-1 px-2.5 text-xs"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Selected Modal */}
      {bulkDeleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
          onClick={() => !deleting && setBulkDeleteOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-delete-tx-title"
            onClick={(e) => e.stopPropagation()}
            className="card-elevated p-6 w-full max-w-md space-y-4 border border-border"
          >
            <div>
              <h3 id="bulk-delete-tx-title" className="text-[16px] font-semibold text-ink-primary">
                Delete {totalSelectedCount.toLocaleString()} selected transaction
                {totalSelectedCount === 1 ? '' : 's'}?
              </h3>
              <p className="text-[13px] text-ink-secondary mt-1.5 leading-relaxed">
                {selectionMode === 'all_matching'
                  ? hasActiveFilters
                    ? 'All matching filtered transactions across every page will be removed from the active dataset.'
                    : 'All selected transactions across every page will be removed from the active dataset.'
                  : 'These transactions will be removed from the active dataset.'}{' '}
                Transactions linked to protected investigation evidence will be preserved.
              </p>
            </div>

            {selectionMode !== 'all_matching' && (
              <div className="card-inset p-3.5 space-y-1.5 text-[12px] max-h-44 overflow-y-auto">
                {selectedPreviewItems.slice(0, 6).map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-3">
                    <span className="font-mono text-ink-primary">{t.external_tx_id}</span>
                    <FormattedAmount amount={t.amount} currency={t.currency} />
                  </div>
                ))}
                {totalSelectedCount > 6 && (
                  <p className="text-ink-muted pt-1">
                    ...and {(totalSelectedCount - 6).toLocaleString()} more selected
                  </p>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setBulkDeleteOpen(false)}
                className="btn-ghost"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmBulkDelete}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-risk-critical text-canvas hover:bg-risk-critical/90 text-[13px] font-medium transition duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {deleting ? 'Deleting...' : `Delete Selected (${totalSelectedCount.toLocaleString()})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Delete All Modal (Requires typing DELETE ALL) */}
      {deleteAllOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
          onClick={() => !deleting && setDeleteAllOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-all-tx-title"
            onClick={(e) => e.stopPropagation()}
            className="card-elevated p-6 w-full max-w-md space-y-4 border border-risk-critical/35"
          >
            <div>
              <h3 id="delete-all-tx-title" className="text-[16px] font-semibold text-ink-primary">
                {hasActiveFilters
                  ? `Delete all ${total.toLocaleString()} matching transactions?`
                  : `Delete all ${total.toLocaleString()} transactions?`}
              </h3>
              <p className="text-[13px] text-ink-secondary mt-1.5 leading-relaxed">
                {hasActiveFilters
                  ? 'This action will remove all eligible transactions matching your active filters. Transactions linked to protected investigation evidence will be preserved.'
                  : 'This action will remove all eligible transactions from the active dataset. Transactions linked to protected investigation evidence will be preserved.'}
              </p>
            </div>

            {isAdmin &&
              demoStatus?.demo_mode &&
              !hasActiveFilters &&
              demoStatus.synthetic_transactions > 0 &&
              demoStatus.real_transactions === 0 && (
                <div className="rounded-lg border border-olive/35 bg-olive/10 p-3 text-[12px] text-ink-secondary flex items-center justify-between gap-2">
                  <span>
                    Synthetic dataset has linked alerts or investigations. Use Reset Demo Dataset to
                    clear all synthetic records cleanly.
                  </span>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => {
                      setDeleteAllOpen(false);
                      setDeleteAllConfirmText('');
                      setResetOpen(true);
                    }}
                    className="px-2.5 py-1 rounded bg-olive text-canvas hover:bg-olive/90 text-[11px] font-medium shrink-0"
                  >
                    Reset Demo
                  </button>
                </div>
              )}

            <div>
              <label
                htmlFor="confirm-delete-all-input"
                className="block text-[12px] text-ink-secondary mb-1.5"
              >
                Type <span className="font-mono font-semibold text-ink-primary">DELETE ALL</span> to
                confirm
              </label>
              <input
                id="confirm-delete-all-input"
                value={deleteAllConfirmText}
                onChange={(e) => setDeleteAllConfirmText(e.target.value)}
                placeholder="DELETE ALL"
                disabled={deleting}
                className="input-fintech w-full font-mono"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setDeleteAllOpen(false);
                  setDeleteAllConfirmText('');
                }}
                className="btn-ghost"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting || deleteAllConfirmText.trim().toUpperCase() !== 'DELETE ALL'}
                onClick={handleConfirmDeleteAll}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-risk-critical text-canvas hover:bg-risk-critical/90 text-[13px] font-medium transition duration-150 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {deleting ? 'Deleting...' : 'Delete All'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single Transaction Delete Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-tx-title"
            onClick={(e) => e.stopPropagation()}
            className="card-elevated p-6 w-full max-w-md space-y-4 border border-border"
          >
            <div>
              <h3 id="delete-tx-title" className="text-[16px] font-semibold text-ink-primary">
                Delete transaction?
              </h3>
              <p className="text-[13px] text-ink-secondary mt-1.5 leading-relaxed">
                This transaction will be removed from the active dataset. Related analytics may need
                to be recalculated.
              </p>
            </div>

            <div className="card-inset p-3.5 space-y-2 text-[12px]">
              <div className="flex justify-between gap-3">
                <span className="text-ink-muted">Transaction ID</span>
                <span className="font-mono text-ink-primary">{deleteTarget.external_tx_id}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-ink-muted">Sender account</span>
                <span className="font-mono text-ink-primary">
                  {deleteTarget.from_account_number}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-ink-muted">Receiver account</span>
                <span className="font-mono text-ink-primary">
                  {deleteTarget.to_account_number}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-ink-muted">Transaction amount</span>
                <FormattedAmount amount={deleteTarget.amount} currency={deleteTarget.currency} />
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-ink-muted">Transaction timestamp</span>
                <span className="text-ink-secondary tabular-nums">
                  {new Date(deleteTarget.transaction_time).toLocaleString()}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="btn-ghost"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-risk-critical text-canvas hover:bg-risk-critical/90 text-[13px] font-medium transition duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {deleting ? 'Deleting...' : 'Delete Transaction'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ResetDemoModal
        open={resetOpen}
        status={demoStatus}
        onClose={() => setResetOpen(false)}
        onSuccess={async (res: ResetDemoResponse) => {
          setResetOpen(false);
          setError('');
          setErrorStatus(null);
          setDemoResetSuggested(false);
          clearSelection();
          await fetchTransactions(1, undefined, sortBy, sortOrder, true);
          datasetsApi.demoStatus().then(setDemoStatus).catch(() => {});
          dashboardApi.summary().catch(() => {});
          setSuccess(res.message);
        }}
      />

      <DetailDrawer
        open={!!selectedTx}
        title={selectedTx?.external_tx_id || 'Transaction Detail'}
        subtitle="Verified ledger transfer record"
        onClose={() => setSelectedTx(null)}
      >
        {selectedTx && (
          <div className="space-y-4 text-[13px]">
            <div className="card-inset p-4 flex items-center justify-between">
              <span className="text-ink-secondary">Transfer Amount</span>
              <span className="text-lg">
                <FormattedAmount amount={selectedTx.amount} currency={selectedTx.currency} />
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-[12px]">
              <div className="card-inset p-3">
                <span className="text-ink-muted block">Sender Account</span>
                <Link
                  to={`/accounts?selected=${selectedTx.from_account_id}`}
                  className="font-mono text-olive hover:underline inline-flex items-center gap-1 mt-1"
                >
                  {selectedTx.from_account_number} <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
              <div className="card-inset p-3">
                <span className="text-ink-muted block">Receiver Account</span>
                <Link
                  to={`/accounts?selected=${selectedTx.to_account_id}`}
                  className="font-mono text-olive hover:underline inline-flex items-center gap-1 mt-1"
                >
                  {selectedTx.to_account_number} <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
              <div className="card-inset p-3">
                <span className="text-ink-muted block">Type / Channel</span>
                <span className="text-ink-primary mt-1 block">
                  {selectedTx.transaction_type} · {selectedTx.channel}
                </span>
              </div>
              <div className="card-inset p-3">
                <span className="text-ink-muted block">Timestamp</span>
                <span className="text-ink-primary mt-1 block tabular-nums">
                  {new Date(selectedTx.transaction_time).toLocaleString()}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-border-subtle text-[12px]">
              <span className="text-ink-muted">
                Dataset Classification: {selectedTx.is_synthetic ? 'Synthetic Demo' : 'Imported'}
              </span>
              <Link
                to={`/network?account=${selectedTx.from_account_number}`}
                className="text-olive hover:underline"
              >
                Trace in Graph Explorer →
              </Link>
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
