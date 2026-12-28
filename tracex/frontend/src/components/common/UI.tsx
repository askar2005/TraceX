import React, { useEffect } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  RefreshCw,
  X,
} from 'lucide-react';
import type { RiskLevel } from '@/types';

const RISK_BADGE_MAP: Record<RiskLevel, { bg: string; dot: string }> = {
  CRITICAL: {
    bg: 'bg-risk-critical/10 text-risk-critical border-risk-critical/30',
    dot: 'bg-risk-critical',
  },
  HIGH: {
    bg: 'bg-risk-high/10 text-risk-high border-risk-high/30',
    dot: 'bg-risk-high',
  },
  MEDIUM: {
    bg: 'bg-risk-medium/10 text-risk-medium border-risk-medium/30',
    dot: 'bg-risk-medium',
  },
  LOW: {
    bg: 'bg-risk-low/10 text-risk-low border-risk-low/30',
    dot: 'bg-risk-low',
  },
};

export function RiskBadge({ level }: { level: RiskLevel }) {
  const style = RISK_BADGE_MAP[level] || RISK_BADGE_MAP.LOW;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border ${style.bg}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
      <span>{level}</span>
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toUpperCase();
  const tone =
    normalized === 'ESCALATED'
      ? 'bg-risk-critical/10 text-risk-critical border-risk-critical/25'
      : normalized === 'UNDER_REVIEW'
      ? 'bg-risk-medium/10 text-risk-medium border-risk-medium/25'
      : normalized === 'RESOLVED' || normalized === 'COMPLETED' || normalized === 'CLOSED'
      ? 'bg-risk-success/10 text-risk-success border-risk-success/25'
      : 'bg-surface-elevated text-ink-secondary border-border';

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${tone}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <h1 className="text-[26px] leading-tight font-semibold tracking-tight text-ink-primary">
          {title}
        </h1>
        {subtitle && <p className="text-[13px] text-ink-secondary mt-1">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sublabel,
  icon: Icon,
  onClick,
  alertTone = false,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick?: () => void;
  alertTone?: boolean;
}) {
  return (
    <div
      onClick={onClick}
      className={`rounded-card p-5 border transition-colors duration-150 ${
        alertTone
          ? 'bg-surface-alert border-risk-critical/25 hover:border-risk-critical/45'
          : 'bg-surface border-border hover:border-ink-muted/60'
      } ${onClick ? 'cursor-pointer' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-ink-secondary">{label}</span>
        <div className="flex items-center gap-1.5 text-ink-muted">
          <Icon className={`w-4 h-4 ${alertTone ? 'text-risk-critical' : 'text-olive'}`} />
          {onClick && <ArrowUpRight className="w-3.5 h-3.5" />}
        </div>
      </div>
      <div className="text-[30px] leading-tight font-medium text-ink-primary mt-2.5 tabular-nums tracking-tight">
        {value}
      </div>
      {sublabel && <p className="text-[11px] text-ink-muted mt-1.5 truncate">{sublabel}</p>}
    </div>
  );
}

export function ChartCard({
  title,
  subtitle,
  rightSlot,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`card-surface p-5 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="text-[16px] font-semibold text-ink-primary">{title}</h2>
          {subtitle && <p className="text-[12px] text-ink-muted mt-0.5">{subtitle}</p>}
        </div>
        {rightSlot}
      </div>
      {children}
    </div>
  );
}

export function DataCard({
  title,
  subtitle,
  rightSlot,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`card-surface p-5 ${className}`}>
      <div className="flex items-center justify-between gap-3 mb-3.5">
        <div>
          <h2 className="text-[16px] font-semibold text-ink-primary">{title}</h2>
          {subtitle && <p className="text-[12px] text-ink-muted mt-0.5">{subtitle}</p>}
        </div>
        {rightSlot}
      </div>
      {children}
    </div>
  );
}

export function FilterBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="card-surface p-3.5 flex flex-wrap items-center gap-2.5">{children}</div>
  );
}

export function EvidenceCard({
  pattern,
  accounts,
  transactionIds,
  reason,
  meta,
}: {
  pattern: string;
  accounts: string[];
  transactionIds: string[];
  reason?: string;
  meta?: string;
}) {
  return (
    <div className="card-inset p-3.5 space-y-2 text-[12px]">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono font-medium text-olive">{pattern}</span>
        {meta && <span className="text-[11px] text-ink-muted">{meta}</span>}
      </div>
      {reason && <p className="text-ink-secondary leading-relaxed">{reason}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
        <div>
          <span className="text-[11px] text-ink-muted block">Accounts</span>
          <span className="font-mono text-[11px] text-ink-primary">
            {accounts.length ? accounts.join(', ') : '—'}
          </span>
        </div>
        <div>
          <span className="text-[11px] text-ink-muted block">Transactions</span>
          <span className="font-mono text-[11px] text-risk-info">
            {transactionIds.length ? transactionIds.join(', ') : '—'}
          </span>
        </div>
      </div>
    </div>
  );
}

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-card bg-surface border border-border" />
        ))}
      </div>
      <div className="card-surface p-5 space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="h-9 rounded-lg bg-surface-elevated" />
        ))}
      </div>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-card border border-risk-critical/30 bg-surface-alert px-4 py-3.5 text-[13px] text-ink-primary flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <AlertTriangle className="w-4 h-4 text-risk-critical shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button onClick={onRetry} className="btn-ghost py-1 px-2.5 text-xs">
          <RefreshCw className="w-3.5 h-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}

export function SuccessNotice({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss?: () => void;
}) {
  return (
    <div className="rounded-card border border-risk-success/30 bg-risk-success/10 px-4 py-3 text-[13px] text-ink-primary flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <CheckCircle2 className="w-4 h-4 text-risk-success shrink-0" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          onClick={onDismiss}
          aria-label="Dismiss"
          className="text-ink-muted hover:text-ink-primary"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="card-surface p-10 text-center">
      <p className="text-[14px] font-semibold text-ink-primary">{title}</p>
      <p className="text-[12px] text-ink-secondary mt-1.5 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function DetailDrawer({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-surface border-l border-border h-full flex flex-col shadow-2xl"
      >
        <div className="px-5 py-4 border-b border-border flex items-start justify-between gap-3">
          <div>
            <h3 className="text-[16px] font-semibold text-ink-primary">{title}</h3>
            {subtitle && <p className="text-[12px] text-ink-muted mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close drawer"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-surface-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
      <div role="dialog" aria-modal="true" className="card-elevated p-6 w-full max-w-md space-y-4">
        <h3 className="text-[16px] font-semibold text-ink-primary">{title}</h3>
        <p className="text-[13px] text-ink-secondary">{description}</p>
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onCancel} className="btn-ghost">
            Cancel
          </button>
          <button onClick={onConfirm} className="btn-olive">
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function FormattedAmount({
  amount,
  currency = '',
}: {
  amount: string | number;
  currency?: string;
}) {
  const num = Number(amount || 0);
  const [whole, dec] = num
    .toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
    .split('.');
  return (
    <span className="font-mono tabular-nums">
      <span className="text-ink-primary">{whole}</span>
      <span className="text-ink-muted">.{dec}</span>
      {currency ? <span className="text-ink-secondary ml-1 text-[11px]">{currency}</span> : null}
    </span>
  );
}
