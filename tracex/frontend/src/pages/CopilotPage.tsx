import React, { useEffect, useState } from 'react';
import { Bot, Check, Copy, Info, RefreshCw, RotateCcw, Send } from 'lucide-react';
import { accountsApi, copilotApi, detectionApi, investigationsApi } from '@/services/api';
import type { AccountSummary, AlertItem, CopilotResponse, Investigation } from '@/types';
import { ErrorState, SectionHeader } from '@/components/common/UI';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  questionAsked?: string;
  meta?: CopilotResponse;
}

const SUGGESTED_PROMPTS = [
  'Why was this account flagged?',
  'Explain the risk score and detected patterns.',
  'Show suspicious transaction relationships.',
  'Which transactions contributed to the alert?',
  'What evidence is missing?',
  'What are the possible legitimate explanations?',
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
    const line = lines[i].trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
      const heading = trimmed.replace(/^#{2,3}\s+/, '');
      blocks.push(
        <h4
          key={i}
          className="text-[13px] font-semibold text-ink-primary pt-2 pb-1 border-b border-border-subtle"
        >
          {heading}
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
        .filter((r) => !/^\|[\s:-]+\|$/.test(r.replace(/\|/g, '|').replace(/[^|:\-\s]/g, 'x')) && !r.includes('---'))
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
      .catch(() => {
        // Non-fatal if user has no data yet
      });
  }, []);

  const sendQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    setError('');
    setQuestion('');
    setLastQuestion(trimmed);
    const nextTurns: ChatTurn[] = [...turns, { role: 'user', content: trimmed }];
    setTurns(nextTurns);
    setLoading(true);
    try {
      const res = await copilotApi.chat({
        question: trimmed,
        account_id: accountId || undefined,
        alert_id: alertId || undefined,
        investigation_id: caseId || undefined,
        history: nextTurns.slice(-6).map((t) => ({ role: t.role, content: t.content })),
      });
      setTurns([
        ...nextTurns,
        { role: 'assistant', content: res.answer, questionAsked: trimmed, meta: res },
      ]);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Copilot request failed. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const latestAssistant = [...turns].reverse().find((t) => t.role === 'assistant');
  const latestProvider = latestAssistant?.meta?.provider_status;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="AI Investigation Copilot"
        subtitle="Evidence-grounded AML assistant backed by Google Gemini and Neon PostgreSQL."
        action={
          latestProvider ? (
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
                ? 'Insufficient Evidence'
                : 'Evidence-Based Fallback'}
            </span>
          ) : null
        }
      />

      <div className="card-inset px-4 py-2.5 flex items-center gap-2.5 text-[12px] text-ink-secondary">
        <Info className="w-4 h-4 text-risk-info shrink-0" />
        <span>
          AI-generated explanations summarize verified database records and highlight missing context.
          All findings require human investigator review.
        </span>
      </div>

      {error && (
        <ErrorState
          message={error}
          onRetry={lastQuestion ? () => sendQuestion(lastQuestion) : undefined}
        />
      )}

      {/* Two-Panel Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT PANEL: Context & Suggested Prompts */}
        <div className="lg:col-span-4 space-y-4">
          <div className="card-surface p-4 space-y-3 text-[12px]">
            <h2 className="text-[14px] font-semibold text-ink-primary">Investigation Context</h2>
            <div>
              <label className="text-ink-muted block mb-1">Account Scope</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="input-fintech w-full"
              >
                <option value="">Auto-detect from question / Top Flagged</option>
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
            <h2 className="text-[14px] font-semibold text-ink-primary">Suggested Questions</h2>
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

        {/* MAIN PANEL: Structured Conversation */}
        <div className="lg:col-span-8 card-surface p-4 h-[590px] flex flex-col">
          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {turns.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6">
                <div className="w-10 h-10 rounded-xl bg-olive-deep border border-olive/30 flex items-center justify-center mb-3">
                  <Bot className="w-5 h-5 text-olive" />
                </div>
                <p className="text-[14px] font-medium text-ink-primary">
                  Ask about any account, alert, or investigation case
                </p>
                <p className="text-[12px] text-ink-muted mt-1 max-w-md">
                  Try asking &ldquo;Tell me about SYN-ACC-0001&rdquo; or select an account/case from
                  the left panel to analyze verified transaction evidence.
                </p>
              </div>
            ) : (
              turns.map((t, idx) => (
                <div
                  key={idx}
                  className={`p-4 rounded-xl ${
                    t.role === 'user'
                      ? 'bg-olive-deep/70 border border-olive/30 ml-10 text-[13px] text-ink-primary whitespace-pre-wrap'
                      : 'bg-surface-inset border border-border-subtle mr-4'
                  }`}
                >
                  {t.role === 'user' ? (
                    <p className="leading-relaxed">{t.content}</p>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-border-subtle">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                            t.meta?.provider_status === 'gemini'
                              ? 'text-risk-success'
                              : 'text-risk-medium'
                          }`}
                        >
                          {t.meta?.provider_status === 'gemini'
                            ? `Gemini AI (${t.meta.model_used})`
                            : t.meta?.provider_status === 'insufficient'
                            ? 'Insufficient Evidence'
                            : 'Evidence-Based Fallback'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopy(t.content, idx)}
                            className="btn-ghost py-1 px-2 text-[11px]"
                            title="Copy response"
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
                              title="Retry question"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Retry
                            </button>
                          )}
                        </div>
                      </div>

                      <MarkdownContent content={t.content} />

                      {t.meta && (
                        <div className="mt-3 pt-2.5 border-t border-border-subtle space-y-1.5 text-[11px]">
                          {t.meta.fallback_reason && (
                            <p className="text-risk-medium">Notice: {t.meta.fallback_reason}</p>
                          )}
                          {(t.meta.referenced_account_ids.length > 0 ||
                            t.meta.referenced_transaction_ids.length > 0) && (
                            <div className="flex flex-wrap gap-1">
                              {t.meta.referenced_account_ids.slice(0, 6).map((acc) => (
                                <span
                                  key={acc}
                                  className="px-1.5 py-0.5 rounded bg-surface border border-border font-mono text-[10px] text-risk-info"
                                >
                                  {acc}
                                </span>
                              ))}
                              {t.meta.referenced_transaction_ids.slice(0, 8).map((tx) => (
                                <span
                                  key={tx}
                                  className="px-1.5 py-0.5 rounded bg-surface border border-border font-mono text-[10px] text-olive"
                                >
                                  {tx}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              ))
            )}
            {loading && (
              <div className="p-3 rounded-xl bg-surface-inset border border-border-subtle mr-4 text-[12px] text-ink-muted flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-olive" />
                <span>Analyzing verified evidence with Gemini...</span>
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
              placeholder="Ask about an account (e.g. SYN-ACC-0001), alert, or money-flow path..."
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
