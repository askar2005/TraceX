import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  Check,
  Copy,
  History,
  Info,
  MessageSquarePlus,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Square,
  Trash2,
} from 'lucide-react';
import { accountsApi, detectionApi, investigationsApi } from '@/services/api';
import { useCopilot } from '@/hooks/useCopilot';
import type {
  AccountSummary,
  AlertItem,
  ConversationSummary,
  CopilotResponse,
  Investigation,
} from '@/types';
import {
  ConfirmationDialog,
  ErrorState,
  FormattedAmount,
  SectionHeader,
} from '@/components/common/UI';
import { TransactionGraph } from '@/components/graph/TransactionGraph';
import { EChartBox } from '@/components/charts/EChartBox';
import {
  TRACEX_AXIS_LABEL,
  TRACEX_SPLIT_LINE,
  TRACEX_TOOLTIP_STYLE,
} from '@/components/charts/echartsTheme';

const SUGGESTED_PROMPTS = [
  'Hi',
  'How many transactions are there?',
  'Compare the top 5 risky accounts.',
  'Show me the transaction graph.',
  'What algorithms does TraceX use?',
  'What is money laundering?',
];

function groupConversations(list: ConversationSummary[]) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;

  const today: ConversationSummary[] = [];
  const yesterday: ConversationSummary[] = [];
  const previous: ConversationSummary[] = [];

  for (const c of list) {
    const ts = new Date(c.updated_at).getTime();
    if (ts >= startOfToday) today.push(c);
    else if (ts >= startOfYesterday) yesterday.push(c);
    else previous.push(c);
  }
  return [
    { label: 'Today', items: today },
    { label: 'Yesterday', items: yesterday },
    { label: 'Previous', items: previous },
  ].filter((g) => g.items.length > 0);
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-surface border border-border font-mono text-[11px] text-olive"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-ink-primary">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function MarkdownContent({ content }: { content: string }) {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trimEnd().trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
      blocks.push(
        <h4
          key={i}
          className="text-[13px] font-semibold text-ink-primary pt-2 pb-1 border-b border-border-subtle"
        >
          {trimmed.replace(/^#{2,3}\s+/, '')}
        </h4>
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim());
        i += 1;
      }
      const rows = tableLines
        .filter((r) => !r.includes('---'))
        .map((r) =>
          r
            .split('|')
            .slice(1, -1)
            .map((cell) => cell.trim())
        );
      if (rows.length > 0) {
        const [header, ...body] = rows;
        blocks.push(
          <div key={`tbl-${i}`} className="overflow-x-auto my-2 rounded-lg border border-border">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-surface text-ink-muted border-b border-border">
                <tr>
                  {header.map((h, hIdx) => (
                    <th key={hIdx} className="px-2.5 py-1.5 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {body.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-2.5 py-1.5 text-ink-secondary">
                        {renderInlineMarkdown(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      continue;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const items: string[] = [];
      while (i < lines.length && (lines[i].trim().startsWith('- ') || lines[i].trim().startsWith('* '))) {
        items.push(lines[i].trim().slice(2));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc list-inside space-y-1 text-[12px] text-ink-secondary">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    if (trimmed.startsWith('> ')) {
      blocks.push(
        <blockquote
          key={i}
          className="border-l-2 border-olive/50 pl-3 py-0.5 text-[11px] text-ink-muted italic"
        >
          {renderInlineMarkdown(trimmed.slice(2))}
        </blockquote>
      );
      i += 1;
      continue;
    }

    blocks.push(
      <p key={i} className="text-[12.5px] text-ink-secondary leading-relaxed">
        {renderInlineMarkdown(trimmed)}
      </p>
    );
    i += 1;
  }

  return <div className="space-y-2">{blocks}</div>;
}

function EmbeddedVisualization({ meta }: { meta: CopilotResponse }) {
  const viz = meta.visualization_data;
  if (!viz) return null;

  if (viz.graph_elements && viz.graph_elements.nodes?.length > 0) {
    return (
      <div className="mt-3 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-ink-muted">
          <span>
            Interactive Network ({viz.node_count} nodes · {viz.edge_count} edges)
          </span>
          <Link
            to={viz.center_account ? `/network?account=${viz.center_account}` : '/network'}
            className="text-olive hover:underline inline-flex items-center gap-1"
          >
            <Network className="w-3 h-3" /> Open in Graph Explorer
          </Link>
        </div>
        <TransactionGraph elements={viz.graph_elements} heightClass="h-[320px]" />
      </div>
    );
  }

  if (viz.chart_type === 'bar' && viz.chart_data?.length) {
    return (
      <div className="mt-3 card-surface p-3">
        <p className="text-[11px] font-medium text-ink-muted mb-2">{viz.chart_title}</p>
        <EChartBox
          height={210}
          option={{
            backgroundColor: 'transparent',
            tooltip: { ...TRACEX_TOOLTIP_STYLE, trigger: 'axis' },
            grid: { left: 110, right: 20, top: 10, bottom: 22 },
            xAxis: { type: 'value', max: 100, axisLabel: TRACEX_AXIS_LABEL, splitLine: TRACEX_SPLIT_LINE },
            yAxis: {
              type: 'category',
              data: viz.chart_data.map((d) => d.account_number),
              axisLabel: { ...TRACEX_AXIS_LABEL, fontFamily: 'JetBrains Mono' },
            },
            series: [
              {
                type: 'bar',
                barWidth: 14,
                data: viz.chart_data.map((d) => ({
                  value: d.risk_score,
                  itemStyle: {
                    color: d.risk_score >= 85 ? '#EF7777' : d.risk_score >= 65 ? '#E59A72' : '#A6B497',
                    borderRadius: [0, 4, 4, 0],
                  },
                })),
              },
            ],
          }}
        />
      </div>
    );
  }

  if (viz.chart_type === 'area' && viz.chart_data?.length) {
    return (
      <div className="mt-3 card-surface p-3">
        <p className="text-[11px] font-medium text-ink-muted mb-2">{viz.chart_title}</p>
        <EChartBox
          height={200}
          option={{
            backgroundColor: 'transparent',
            tooltip: { ...TRACEX_TOOLTIP_STYLE, trigger: 'axis' },
            grid: { left: 52, right: 16, top: 10, bottom: 24 },
            xAxis: { type: 'category', data: viz.chart_data.map((d) => d.date), axisLabel: TRACEX_AXIS_LABEL },
            yAxis: { type: 'value', axisLabel: TRACEX_AXIS_LABEL, splitLine: TRACEX_SPLIT_LINE },
            series: [
              {
                type: 'line',
                smooth: true,
                showSymbol: false,
                data: viz.chart_data.map((d) => d.volume),
                lineStyle: { color: '#A6B497', width: 2 },
                areaStyle: { color: 'rgba(166, 180, 151, 0.2)' },
              },
            ],
          }}
        />
      </div>
    );
  }

  if (viz.table_rows?.length) {
    return (
      <div className="mt-3 overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-left text-[11px]">
          <thead className="bg-surface text-ink-muted border-b border-border">
            <tr>
              <th className="px-2.5 py-1.5">Tx ID</th>
              <th className="px-2.5 py-1.5">From</th>
              <th className="px-2.5 py-1.5">To</th>
              <th className="px-2.5 py-1.5 text-right">Amount</th>
              <th className="px-2.5 py-1.5">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {viz.table_rows.slice(0, 10).map((r) => (
              <tr key={r.transaction_id}>
                <td className="px-2.5 py-1.5 font-mono text-olive">{r.transaction_id}</td>
                <td className="px-2.5 py-1.5 font-mono text-ink-primary">{r.from_account}</td>
                <td className="px-2.5 py-1.5 font-mono text-ink-primary">{r.to_account}</td>
                <td className="px-2.5 py-1.5 text-right">
                  <FormattedAmount amount={r.amount} currency={r.currency} />
                </td>
                <td className="px-2.5 py-1.5 text-ink-muted tabular-nums">
                  {new Date(r.timestamp).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (viz.timeline_items?.length) {
    return (
      <div className="mt-3 space-y-1.5 text-[11px]">
        {viz.timeline_items.slice(0, 8).map((t) => (
          <div
            key={t.transaction_id}
            className="card-surface px-3 py-1.5 flex items-center justify-between gap-2"
          >
            <div className="font-mono truncate">
              <span className="text-olive mr-2">{t.transaction_id}</span>
              <span className="text-ink-secondary">
                {t.from_account} → {t.to_account}
              </span>
            </div>
            <FormattedAmount amount={t.amount} currency={t.currency} />
          </div>
        ))}
      </div>
    );
  }

  return null;
}

export function CopilotPage() {
  const {
    conversations,
    activeConversationId,
    activeTurns,
    isPending,
    draft,
    scope,
    error,
    lastQuestion,
    scrollPos,
    setDraft,
    setScope,
    setScrollPos,
    selectConversation,
    startNewChat,
    renameConversation,
    deleteConversation,
    sendQuestion,
    stopGeneration,
  } = useCopilot();

  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [cases, setCases] = useState<Investigation[]>([]);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [historyCollapsed, setHistoryCollapsed] = useState(false);
  const [convSearch, setConvSearch] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    Promise.all([
      accountsApi.list({ page_size: 50 }),
      detectionApi.listAlerts({ page_size: 30 }),
      investigationsApi.list({ page_size: 30 }),
    ])
      .then(([accRes, alertRes, caseRes]) => {
        setAccounts(accRes.items);
        setAlerts(alertRes.items);
        setCases(caseRes.items);
      })
      .catch(() => {});
  }, []);

  // Restore saved scroll position when returning to Copilot
  useEffect(() => {
    const el = scrollRef.current;
    if (el && scrollPos > 0) {
      el.scrollTop = scrollPos;
    }
  }, [activeConversationId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (dist < 180) {
      el.scrollTop = el.scrollHeight;
    }
  }, [activeTurns.length, isPending]);

  const filteredConversations = useMemo(() => {
    const q = convSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, convSearch]);

  const groupedConversations = useMemo(
    () => groupConversations(filteredConversations),
    [filteredConversations]
  );

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1800);
    } catch {}
  };

  const handleRenameSubmit = async (id: string) => {
    const trimmed = renameText.trim();
    setRenamingId(null);
    if (!trimmed) return;
    await renameConversation(id, trimmed);
  };

  const latestAssistant = [...activeTurns].reverse().find((t) => t.role === 'assistant' && t.meta);
  const latestProvider = latestAssistant?.meta?.provider_status;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="AI Investigation Copilot"
        subtitle="Persistent conversational AML assistant backed by Neon PostgreSQL and Google Gemini."
        action={
          <div className="flex items-center gap-2">
            {latestProvider && (
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium border ${
                  latestProvider === 'gemini'
                    ? 'bg-risk-success/10 text-risk-success border-risk-success/30'
                    : 'bg-risk-medium/10 text-risk-medium border-risk-medium/30'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    latestProvider === 'gemini' ? 'bg-risk-success' : 'bg-risk-medium'
                  }`}
                />
                {latestProvider === 'gemini'
                  ? 'Gemini AI'
                  : latestProvider === 'insufficient'
                  ? 'Clarification'
                  : 'Evidence-Based Fallback'}
              </span>
            )}
            <button
              onClick={() => setHistoryCollapsed((c) => !c)}
              className="btn-ghost text-xs"
              title={historyCollapsed ? 'Show history' : 'Hide history'}
            >
              {historyCollapsed ? (
                <PanelLeftOpen className="w-3.5 h-3.5" />
              ) : (
                <PanelLeftClose className="w-3.5 h-3.5" />
              )}
              History
            </button>
            <button onClick={startNewChat} className="btn-olive text-xs">
              <MessageSquarePlus className="w-3.5 h-3.5" />
              New Chat
            </button>
          </div>
        }
      />

      <div className="card-inset px-4 py-2.5 flex items-center gap-2.5 text-[12px] text-ink-secondary">
        <Info className="w-4 h-4 text-risk-info shrink-0" />
        <span>
          Conversations are saved to PostgreSQL per user and persist across navigation and sessions.
          Findings require human investigator review.
        </span>
      </div>

      {error && (
        <ErrorState
          message={error}
          onRetry={lastQuestion ? () => sendQuestion(lastQuestion) : undefined}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT PANEL: History + Scope + Suggestions */}
        {!historyCollapsed && (
          <div className="lg:col-span-4 space-y-4">
            {/* Conversation History */}
            <div className="card-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[14px] font-semibold text-ink-primary">
                  <History className="w-4 h-4 text-olive" />
                  <span>Conversations</span>
                </div>
                <button onClick={startNewChat} className="text-[11px] text-olive hover:underline">
                  + New Chat
                </button>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-2.5" />
                <input
                  value={convSearch}
                  onChange={(e) => setConvSearch(e.target.value)}
                  placeholder="Search conversations..."
                  className="input-fintech w-full pl-8 py-1.5 text-[12px]"
                />
              </div>

              <div className="max-h-56 overflow-y-auto space-y-3 pr-1">
                {groupedConversations.length === 0 ? (
                  <p className="text-[11px] text-ink-muted py-3 text-center">
                    No saved conversations yet.
                  </p>
                ) : (
                  groupedConversations.map((group) => (
                    <div key={group.label} className="space-y-1">
                      <p className="text-[10px] uppercase tracking-wider text-ink-muted px-1">
                        {group.label}
                      </p>
                      {group.items.map((c) => {
                        const isActive = c.id === activeConversationId;
                        return (
                          <div
                            key={c.id}
                            className={`group flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border text-[12px] transition ${
                              isActive
                                ? 'bg-olive-deep border-olive/40 text-ink-primary'
                                : 'bg-surface-inset border-border-subtle text-ink-secondary hover:text-ink-primary hover:border-border'
                            }`}
                          >
                            {renamingId === c.id ? (
                              <input
                                autoFocus
                                value={renameText}
                                onChange={(e) => setRenameText(e.target.value)}
                                onBlur={() => handleRenameSubmit(c.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleRenameSubmit(c.id);
                                  if (e.key === 'Escape') setRenamingId(null);
                                }}
                                className="input-fintech py-0.5 px-1.5 text-[11px] flex-1"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => selectConversation(c.id)}
                                className="flex-1 text-left truncate"
                                title={c.title}
                              >
                                {c.title}
                              </button>
                            )}
                            <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100">
                              <button
                                type="button"
                                aria-label={`Rename ${c.title}`}
                                onClick={() => {
                                  setRenamingId(c.id);
                                  setRenameText(c.title);
                                }}
                                className="p-1 text-ink-muted hover:text-ink-primary"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${c.title}`}
                                onClick={() => setDeleteConfirmId(c.id)}
                                className="p-1 text-ink-muted hover:text-risk-critical"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Optional Scope */}
            <div className="card-surface p-4 space-y-3 text-[12px]">
              <h2 className="text-[14px] font-semibold text-ink-primary">Optional Scope</h2>
              <div>
                <label className="text-ink-muted block mb-1">Account Scope</label>
                <select
                  value={scope.accountId}
                  onChange={(e) => setScope({ accountId: e.target.value })}
                  className="input-fintech w-full"
                >
                  <option value="">Auto-detect from conversation</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.account_number} ({a.risk_level})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-ink-muted block mb-1">Alert Scope</label>
                <select
                  value={scope.alertId}
                  onChange={(e) => setScope({ alertId: e.target.value })}
                  className="input-fintech w-full"
                >
                  <option value="">None</option>
                  {alerts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.pattern_type} ({a.severity})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-ink-muted block mb-1">Investigation Case</label>
                <select
                  value={scope.caseId}
                  onChange={(e) => setScope({ caseId: e.target.value })}
                  className="input-fintech w-full"
                >
                  <option value="">None</option>
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.case_number} — {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Try Asking */}
            <div className="card-surface p-4 space-y-2.5">
              <h2 className="text-[14px] font-semibold text-ink-primary">Try Asking</h2>
              <div className="space-y-1.5">
                {SUGGESTED_PROMPTS.map((p) => (
                  <button
                    key={p}
                    onClick={() => sendQuestion(p)}
                    disabled={isPending}
                    className="w-full text-left px-3 py-2 rounded-lg bg-surface-inset hover:bg-surface-hover border border-border-subtle text-[12px] text-ink-secondary hover:text-ink-primary transition duration-150"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* MAIN CHAT PANEL */}
        <div
          className={`${
            historyCollapsed ? 'lg:col-span-12' : 'lg:col-span-8'
          } card-surface p-4 h-[680px] flex flex-col`}
        >
          <div
            ref={scrollRef}
            onScroll={(e) => setScrollPos(e.currentTarget.scrollTop)}
            className="flex-1 overflow-y-auto space-y-3 pr-1"
          >
            {activeTurns.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6">
                <div className="w-10 h-10 rounded-xl bg-olive-deep border border-olive/30 flex items-center justify-center mb-3">
                  <Bot className="w-5 h-5 text-olive" />
                </div>
                <p className="text-[14px] font-medium text-ink-primary">
                  TraceX Conversational AML Copilot
                </p>
                <p className="text-[12px] text-ink-muted mt-1 max-w-md">
                  Ask anything—from &ldquo;How many transactions are there?&rdquo; to &ldquo;Tell me
                  about SYN-ACC-0001&rdquo;, &ldquo;Show its graph&rdquo;, or &ldquo;Explain in
                  simple Tamil&rdquo;.
                </p>
              </div>
            ) : (
              activeTurns.map((t, idx) => (
                <div
                  key={t.id}
                  className={`p-4 rounded-xl ${
                    t.role === 'user'
                      ? 'bg-olive-deep/70 border border-olive/30 ml-10 text-[13px] text-ink-primary whitespace-pre-wrap'
                      : 'bg-surface-inset border border-border-subtle mr-2'
                  }`}
                >
                  {t.role === 'user' ? (
                    <p className="leading-relaxed">{t.content}</p>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 pb-2 border-b border-border-subtle">
                        <div className="flex items-center gap-2 text-[11px]">
                          <span
                            className={`font-medium ${
                              t.meta?.provider_status === 'gemini'
                                ? 'text-risk-success'
                                : 'text-risk-medium'
                            }`}
                          >
                            {t.meta?.provider_status === 'gemini'
                              ? `Gemini AI (${t.meta.model_used})`
                              : t.meta?.provider_status === 'insufficient'
                              ? 'Clarification'
                              : 'Evidence-Based Fallback'}
                          </span>
                          {t.meta?.detected_intent && (
                            <span className="px-1.5 py-0.5 rounded bg-surface border border-border font-mono text-[10px] text-ink-muted">
                              {t.meta.detected_intent}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopy(t.content, idx)}
                            className="btn-ghost py-1 px-2 text-[11px]"
                          >
                            {copiedIdx === idx ? (
                              <>
                                <Check className="w-3 h-3 text-risk-success" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Copy
                              </>
                            )}
                          </button>
                          {t.questionAsked && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => sendQuestion(t.questionAsked!)}
                              className="btn-ghost py-1 px-2 text-[11px]"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Retry
                            </button>
                          )}
                        </div>
                      </div>

                      <MarkdownContent content={t.content} />
                      {t.meta && <EmbeddedVisualization meta={t.meta} />}

                      {t.meta?.suggested_follow_up_questions &&
                        t.meta.suggested_follow_up_questions.length > 0 && (
                          <div className="mt-3 pt-2.5 border-t border-border-subtle flex flex-wrap gap-1.5">
                            {t.meta.suggested_follow_up_questions.map((fq) => (
                              <button
                                key={fq}
                                type="button"
                                disabled={isPending}
                                onClick={() => sendQuestion(fq)}
                                className="px-2.5 py-1 rounded-full bg-surface border border-border hover:border-olive/50 text-[11px] text-ink-secondary hover:text-ink-primary transition"
                              >
                                {fq}
                              </button>
                            ))}
                          </div>
                        )}
                    </>
                  )}
                </div>
              ))
            )}
            {isPending && (
              <div className="p-3 rounded-xl bg-surface-inset border border-border-subtle mr-4 text-[12px] text-ink-muted flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-olive" />
                  <span>Thinking &amp; persisting response...</span>
                </div>
                <button
                  type="button"
                  onClick={stopGeneration}
                  className="btn-ghost py-1 px-2 text-[11px] text-risk-critical"
                >
                  <Square className="w-3 h-3" />
                  Stop
                </button>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(draft);
            }}
            className="mt-3 pt-3 border-t border-border-subtle flex gap-2"
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask anything (e.g. Hi, How many transactions?, Tell me about SYN-ACC-0081, Show its graph)..."
              className="input-fintech flex-1"
            />
            <button type="submit" disabled={isPending || !draft.trim()} className="btn-olive">
              <Send className="w-3.5 h-3.5" />
              Ask
            </button>
          </form>
        </div>
      </div>

      <ConfirmationDialog
        open={!!deleteConfirmId}
        title="Delete conversation?"
        description="This will permanently remove this chat thread and its messages. Financial transactions and investigation evidence will not be affected."
        confirmLabel="Delete Conversation"
        onCancel={() => setDeleteConfirmId(null)}
        onConfirm={async () => {
          if (deleteConfirmId) {
            await deleteConversation(deleteConfirmId);
            setDeleteConfirmId(null);
          }
        }}
      />
    </div>
  );
}
