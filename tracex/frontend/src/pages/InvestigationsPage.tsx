import { useEffect, useState } from 'react';
import { Download, MessageSquarePlus, Plus } from 'lucide-react';
import { investigationsApi } from '@/services/api';
import type { Investigation, InvestigationStatus, PriorityLevel } from '@/types';
import {
  DataCard,
  EmptyState,
  ErrorState,
  EvidenceCard,
  FilterBar,
  LoadingSkeleton,
  RiskBadge,
  SectionHeader,
  StatusBadge,
} from '@/components/common/UI';

export function InvestigationsPage() {
  const [cases, setCases] = useState<Investigation[]>([]);
  const [selected, setSelected] = useState<Investigation | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [noteText, setNoteText] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPriority, setNewPriority] = useState<PriorityLevel>('HIGH');

  const loadCases = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await investigationsApi.list({
        status: statusFilter || undefined,
        page_size: 50,
      });
      setCases(res.items);
      if (selected) {
        const updated = res.items.find((c) => c.id === selected.id);
        setSelected(updated || res.items[0] || null);
      } else if (res.items.length > 0) {
        setSelected(res.items[0]);
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load investigations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCases();
  }, [statusFilter]);

  const handleCreate = async () => {
    if (!newTitle.trim()) return;
    try {
      const created = await investigationsApi.create({
        title: newTitle.trim(),
        description: newDesc.trim(),
        priority: newPriority,
        alert_ids: [],
      });
      setShowCreate(false);
      setNewTitle('');
      setNewDesc('');
      setSelected(created);
      await loadCases();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to create case.');
    }
  };

  const handleStatusUpdate = async (status: InvestigationStatus) => {
    if (!selected) return;
    try {
      await investigationsApi.update(selected.id, { status });
      await loadCases();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Status update failed.');
    }
  };

  const handleAddNote = async () => {
    if (!selected || !noteText.trim()) return;
    try {
      await investigationsApi.addNote(selected.id, noteText.trim());
      setNoteText('');
      await loadCases();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to add note.');
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Investigations"
        subtitle="Manage AML cases, review linked transaction evidence, record investigator notes, and export PDF dossiers."
        action={
          <button onClick={() => setShowCreate(true)} className="btn-olive">
            <Plus className="w-3.5 h-3.5" />
            New Case
          </button>
        }
      />

      {error && <ErrorState message={error} onRetry={loadCases} />}

      <FilterBar>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by case status"
          className="input-fintech"
        >
          <option value="">All Statuses</option>
          <option value="OPEN">OPEN</option>
          <option value="UNDER_REVIEW">UNDER REVIEW</option>
          <option value="ESCALATED">ESCALATED</option>
          <option value="CLOSED">CLOSED</option>
        </select>
      </FilterBar>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : cases.length === 0 ? (
        <EmptyState
          title="No investigation cases"
          description="Create a new investigation case here or open one directly from a suspicious alert."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 card-surface p-2.5 space-y-1.5 max-h-[650px] overflow-y-auto">
            {cases.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelected(c)}
                className={`w-full text-left p-3 rounded-lg border transition duration-150 ${
                  selected?.id === c.id
                    ? 'bg-olive-deep border-olive/40'
                    : 'bg-surface-inset border-border-subtle hover:border-border'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-risk-info">{c.case_number}</span>
                  <RiskBadge level={c.priority} />
                </div>
                <p className="text-[13px] font-medium text-ink-primary mt-1 truncate">{c.title}</p>
                <div className="mt-2 flex items-center justify-between">
                  <StatusBadge status={c.status} />
                  <span className="text-[11px] text-ink-muted">
                    {c.evidence_items.length} evidence · {c.notes.length} notes
                  </span>
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 space-y-4">
            {selected && (
              <>
                <div className="card-surface p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="font-mono text-[12px] text-risk-info">
                        {selected.case_number}
                      </span>
                      <h2 className="text-[18px] font-semibold text-ink-primary mt-0.5">
                        {selected.title}
                      </h2>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={selected.status}
                        onChange={(e) => handleStatusUpdate(e.target.value as InvestigationStatus)}
                        aria-label="Update case status"
                        className="input-fintech text-xs py-1.5"
                      >
                        <option value="OPEN">OPEN</option>
                        <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                        <option value="ESCALATED">ESCALATED</option>
                        <option value="CLOSED">CLOSED</option>
                      </select>
                      <button
                        onClick={() => investigationsApi.downloadPdf(selected.id, selected.case_number)}
                        className="btn-ghost text-xs py-1.5"
                      >
                        <Download className="w-3.5 h-3.5 text-olive" />
                        Export PDF
                      </button>
                    </div>
                  </div>
                  <p className="text-[13px] text-ink-secondary">
                    {selected.description || 'No description provided.'}
                  </p>
                </div>

                <DataCard title={`Linked Evidence (${selected.evidence_items.length})`}>
                  {selected.evidence_items.length ? (
                    <div className="space-y-2.5">
                      {selected.evidence_items.map((ev) => (
                        <EvidenceCard
                          key={ev.id}
                          pattern={String(ev.evidence_details?.pattern || 'EVIDENCE')}
                          accounts={ev.account_ids}
                          transactionIds={ev.transaction_ids}
                          reason={String(ev.evidence_details?.explanation || '')}
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="text-[12px] text-ink-muted">No alert evidence linked yet.</p>
                  )}
                </DataCard>

                <DataCard title="Investigator Notes">
                  <div className="flex gap-2 mb-3">
                    <input
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddNote()}
                      placeholder="Record verified observation or next step..."
                      className="input-fintech flex-1"
                    />
                    <button onClick={handleAddNote} className="btn-olive text-xs">
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      Add Note
                    </button>
                  </div>
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {selected.notes.map((n) => (
                      <div key={n.id} className="card-inset p-3 text-[12px]">
                        <div className="flex justify-between text-ink-muted mb-1">
                          <span className="font-medium text-ink-primary">{n.author_name}</span>
                          <span className="tabular-nums">
                            {new Date(n.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-ink-secondary">{n.note}</p>
                      </div>
                    ))}
                  </div>
                </DataCard>
              </>
            )}
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" className="card-elevated p-6 w-full max-w-md space-y-4">
            <h3 className="text-[16px] font-semibold text-ink-primary">New Investigation Case</h3>
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Case title"
              className="input-fintech w-full"
            />
            <textarea
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              rows={3}
              placeholder="Description"
              className="input-fintech w-full"
            />
            <select
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as PriorityLevel)}
              className="input-fintech w-full"
            >
              <option value="LOW">LOW</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HIGH">HIGH</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="btn-ghost">
                Cancel
              </button>
              <button onClick={handleCreate} className="btn-olive">
                Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
