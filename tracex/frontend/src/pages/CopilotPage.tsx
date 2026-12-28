import { useEffect, useState } from 'react';
import { Bot, Info, RefreshCw, Send } from 'lucide-react';
import { accountsApi, copilotApi, detectionApi, investigationsApi } from '@/services/api';
import type { AccountSummary, AlertItem, CopilotResponse, Investigation } from '@/types';
import { ErrorState, SectionHeader } from '@/components/common/UI';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  meta?: CopilotResponse;
}

const SUGGESTED_PROMPTS = [
  'Why was this account flagged?',
  'Summarize the investigation evidence.',
  'Explain the suspicious network relationships.',
  'What information is missing from this investigation?',
  'Which transactions contributed to the risk score?',
];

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
      setTurns([...nextTurns, { role: 'assistant', content: res.answer, meta: res }]);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Copilot request failed. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="AI Investigation Copilot"
        subtitle="Gemini-powered evidence interpreter grounded strictly in verified database records."
      />

      <div className="card-inset px-4 py-2.5 flex items-center gap-2.5 text-[12px] text-ink-secondary">
        <Info className="w-4 h-4 text-risk-info shrink-0" />
        <span>
          AI-generated explanations summarize verified evidence and highlight missing context. All
          findings require human investigator review.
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
                <option value="">All / Top Flagged</option>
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
        <div className="lg:col-span-8 card-surface p-4 h-[560px] flex flex-col">
          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {turns.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6">
                <div className="w-10 h-10 rounded-xl bg-olive-deep border border-olive/30 flex items-center justify-center mb-3">
                  <Bot className="w-5 h-5 text-olive" />
                </div>
                <p className="text-[14px] font-medium text-ink-primary">
                  Select a scope or ask a question
                </p>
                <p className="text-[12px] text-ink-muted mt-1 max-w-md">
                  TraceX Copilot inspects persisted alerts, transaction IDs, and case notes to
                  explain flagged patterns without fabricating financial records.
                </p>
              </div>
            ) : (
              turns.map((t, idx) => (
                <div
                  key={idx}
                  className={`p-4 rounded-xl text-[13px] whitespace-pre-wrap ${
                    t.role === 'user'
                      ? 'bg-olive-deep/70 border border-olive/30 ml-10 text-ink-primary'
                      : 'bg-surface-inset border border-border-subtle mr-6 text-ink-secondary'
                  }`}
                >
                  <p className="leading-relaxed">{t.content}</p>
                  {t.meta && (
                    <div className="mt-3 pt-2.5 border-t border-border-subtle space-y-1.5 text-[11px]">
                      <div className="flex flex-wrap items-center gap-3 text-ink-muted">
                        <span>Engine: {t.meta.model_used}</span>
                        <span>
                          Evidence Sufficient:{' '}
                          <strong
                            className={
                              t.meta.evidence_sufficient ? 'text-risk-success' : 'text-risk-medium'
                            }
                          >
                            {t.meta.evidence_sufficient ? 'Verified' : 'Insufficient'}
                          </strong>
                        </span>
                      </div>
                      {t.meta.referenced_transaction_ids.length > 0 && (
                        <div className="flex flex-wrap gap-1">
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
                </div>
              ))
            )}
            {loading && (
              <div className="p-3 rounded-xl bg-surface-inset border border-border-subtle mr-6 text-[12px] text-ink-muted flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-olive" />
                <span>Analyzing verified evidence...</span>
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
              placeholder="Ask about flagged accounts, transaction paths, or missing evidence..."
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
