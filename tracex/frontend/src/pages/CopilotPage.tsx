import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  Check,
  Copy,
  Info,
  MessageSquarePlus,
  Network,
  RefreshCw,
  RotateCcw,
  Send,
  Square,
} from 'lucide-react';
import { accountsApi, copilotApi, detectionApi, investigationsApi } from '@/services/api';
import type { AccountSummary, AlertItem, CopilotResponse, Investigation } from '@/types';
import { ErrorState, FormattedAmount, SectionHeader } from '@/components/common/UI';
import { TransactionGraph } from '@/components/graph/TransactionGraph';
import { EChartBox } from '@/components/charts/EChartBox';
import {
  TRACEX_AXIS_LABEL,
  TRACEX_SPLIT_LINE,
  TRACEX_TOOLTIP_STYLE,
} from '@/components/charts/echartsTheme';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  questionAsked?: string;
  meta?: CopilotResponse;
}

const SUGGESTED_PROMPTS = [
  'Hi',
  'How many transactions are there?',
  'Compare the top 5 risky accounts.',
  'Show me the transaction graph.',
  'What algorithms does TraceX use?',
  'What is money laundering?',
];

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
            xAxis: {
              type: 'category',
              data: viz.chart_data.map((d) => d.date),
              axisLabel: TRACEX_AXIS_LABEL,
            },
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
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [cases, setCases] = useState<Investigation[]>([]);
  const [accountId, setAccountId] = useState('');
  const [alertId, setAlertId] = useState('');
  const [caseId, setCaseId] = useState('');
  const [question, setQuestion] = useState('');
  const [lastQuestion, setLastQuestion] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const abortRef = useRef<AbortController | null>(null);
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

  const scrollToBottomIfNear = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 180) {
      el.scrollTop = el.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottomIfNear();
  }, [turns, loading]);

  const sendQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    setError('');
    setQuestion('');
    setLastQuestion(trimmed);
    const nextTurns: ChatTurn[] = [...turns, { role: 'user', content: trimmed }];
    setTurns(nextTurns);
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await copilotApi.chat(
        {
          question: trimmed,
          account_id: accountId || undefined,
          alert_id: alertId || undefined,
          investigation_id: caseId || undefined,
          history: nextTurns.slice(-8).map((t) => ({ role: t.role, content: t.content })),
        },
        controller.signal
      );
      setTurns([
        ...nextTurns,
        { role: 'assistant', content: res.answer, questionAsked: trimmed, meta: res },
      ]);
    } catch (err: any) {
      if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
        setTurns([
          ...nextTurns,
          { role: 'assistant', content: '*Generation stopped by user.*', questionAsked: trimmed },
        ]);
      } else {
        setError(err?.response?.data?.detail || 'Copilot request failed. Please retry.');
      }
    } finally {
      abortRef.current = null;
      setLoading(false);
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setTurns([]);
    setError('');
    setLastQuestion('');
    setQuestion('');
  };

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1800);
    } catch {}
  };

  const latestAssistant = [...turns].reverse().find((t) => t.role === 'assistant' && t.meta);
  const latestProvider = latestAssistant?.meta?.provider_status;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="AI Investigation Copilot"
        subtitle="Conversational AML assistant with intent routing, read-only database tools, and interactive graphs."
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
            <button onClick={handleNewChat} className="btn-ghost text-xs">
              <MessageSquarePlus className="w-3.5 h-3.5 text-olive" />
              New Chat
            </button>
          </div>
        }
      />

      <div className="card-inset px-4 py-2.5 flex items-center gap-2.5 text-[12px] text-ink-secondary">
        <Info className="w-4 h-4 text-risk-info shrink-0" />
        <span>
          Supports English, Tamil, and Tanglish. Responses adapt to your question and require human
          investigator review.
        </span>
      </div>

      {error && (
        <ErrorState
          message={error}
          onRetry={lastQuestion ? () => sendQuestion(lastQuestion) : undefined}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 space-y-4">
          <div className="card-surface p-4 space-y-3 text-[12px]">
            <h2 className="text-[14px] font-semibold text-ink-primary">Optional Scope</h2>
            <div>
              <label className="text-ink-muted block mb-1">Account Scope</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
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
                value={alertId}
                onChange={(e) => setAlertId(e.target.value)}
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
                value={caseId}
                onChange={(e) => setCaseId(e.target.value)}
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

          <div className="card-surface p-4 space-y-2.5">
            <h2 className="text-[14px] font-semibold text-ink-primary">Try Asking</h2>
            <div className="space-y-1.5">
              {SUGGESTED_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => sendQuestion(p)}
                  disabled={loading}
                  className="w-full text-left px-3 py-2 rounded-lg bg-surface-inset hover:bg-surface-hover border border-border-subtle text-[12px] text-ink-secondary hover:text-ink-primary transition duration-150"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 card-surface p-4 h-[620px] flex flex-col">
          <div ref={scrollRef} className="flex-1 overflow-y-auto space-y-3 pr-1">
            {turns.length === 0 ? (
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
              turns.map((t, idx) => (
                <div
                  key={idx}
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
                              disabled={loading}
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
                                disabled={loading}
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
            {loading && (
              <div className="p-3 rounded-xl bg-surface-inset border border-border-subtle mr-4 text-[12px] text-ink-muted flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-olive" />
                  <span>Thinking &amp; querying verified evidence...</span>
                </div>
                <button
                  type="button"
                  onClick={handleStop}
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
              sendQuestion(question);
            }}
            className="mt-3 pt-3 border-t border-border-subtle flex gap-2"
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask anything (e.g. Hi, How many transactions?, Tell me about SYN-ACC-0081, Show its graph)..."
              className="input-fintech flex-1"
            />
            <button type="submit" disabled={loading || !question.trim()} className="btn-olive">
              <Send className="w-3.5 h-3.5" />
              Ask
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
