import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Core } from 'cytoscape';
import {
  AlertTriangle,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Route,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { accountsApi, detectionApi } from '@/services/api';
import {
  GraphEdgeSelection,
  GraphNodeSelection,
  TransactionGraph,
} from '@/components/graph/TransactionGraph';
import {
  EmptyState,
  ErrorState,
  FormattedAmount,
  LoadingSkeleton,
  RiskBadge,
  SectionHeader,
  SuccessNotice,
} from '@/components/common/UI';
import type { AccountDetail, RiskLevel } from '@/types';

const PATTERN_LABELS: { value: string; label: string }[] = [
  { value: '', label: 'All transactions' },
  { value: 'CIRCULAR', label: 'Circular transactions' },
  { value: 'LAYERING', label: 'Multi-hop relationships' },
  { value: 'FAN_IN', label: 'Fan-in' },
  { value: 'FAN_OUT', label: 'Fan-out' },
  { value: 'RAPID_MOVEMENT', label: 'Rapid fund movement' },
  { value: 'ANOMALY', label: 'ML anomalies' },
];

export function NetworkPage() {
  const [searchParams] = useSearchParams();
  const [elements, setElements] = useState<{ nodes: any[]; edges: any[] }>({ nodes: [], edges: [] });
  const [patterns, setPatterns] = useState<Record<string, any>>({});
  const [selectedPattern, setSelectedPattern] = useState('');
  const [loading, setLoading] = useState(true);
  const [runningAnalysis, setRunningAnalysis] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Left Panel Filters
  const [accountFocus, setAccountFocus] = useState(() => searchParams.get('account') || '');
  const [depth, setDepth] = useState(2);
  const [minAmount, setMinAmount] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');

  // Shortest Path
  const [sourceAcc, setSourceAcc] = useState('');
  const [targetAcc, setTargetAcc] = useState('');
  const [pathResult, setPathResult] = useState<any>(null);

  // Selection & Fullscreen
  const [selectedNode, setSelectedNode] = useState<GraphNodeSelection | null>(null);
  const [selectedAccountDetail, setSelectedAccountDetail] = useState<AccountDetail | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<GraphEdgeSelection | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  // Replay
  const [replayIndex, setReplayIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const cyRef = useRef<Core | null>(null);

  const filteredElements = useMemo(() => {
    if (!riskFilter) return elements;
    const allowedNodes = new Set(
      elements.nodes.filter((n) => n.data.risk_level === riskFilter).map((n) => n.data.id)
    );
    const edges = elements.edges.filter(
      (e) => allowedNodes.has(e.data.source) || allowedNodes.has(e.data.target)
    );
    const connectedIds = new Set(allowedNodes);
    edges.forEach((e) => {
      connectedIds.add(e.data.source);
      connectedIds.add(e.data.target);
    });
    return {
      nodes: elements.nodes.filter((n) => connectedIds.has(n.data.id)),
      edges,
    };
  }, [elements, riskFilter]);

  const activePatternData = selectedPattern ? patterns[selectedPattern] : null;
  const patternTxIds = useMemo(() => {
    if (!activePatternData?.transaction_ids?.length) return undefined;
    return new Set<string>(activePatternData.transaction_ids);
  }, [activePatternData]);

  const patternAccountIds = useMemo(() => {
    if (!activePatternData?.accounts?.length) return undefined;
    return new Set<string>(activePatternData.accounts);
  }, [activePatternData]);

  const sortedEdges = useMemo(() => {
    return [...filteredElements.edges].sort((a, b) =>
      String(a.data.transaction_time).localeCompare(String(b.data.transaction_time))
    );
  }, [filteredElements.edges]);

  const activeTxIds = useMemo(() => {
    if (!isPlaying && replayIndex === 0) return undefined;
    return new Set<string>(sortedEdges.slice(0, replayIndex).map((e) => e.data.transaction_id));
  }, [isPlaying, replayIndex, sortedEdges]);

  const loadGraph = async (overrideAccount?: string) => {
    setLoading(true);
    setError('');
    try {
      const targetAcc = overrideAccount !== undefined ? overrideAccount : accountFocus;
      if (targetAcc.trim()) {
        const res = await accountsApi.getNetwork(targetAcc.trim(), depth);
        setElements(res.elements);
      } else {
        const res = await accountsApi.getFullNetwork({
          min_amount: minAmount ? Number(minAmount) : undefined,
          start_time: startTime ? new Date(startTime).toISOString() : undefined,
          end_time: endTime ? new Date(endTime).toISOString() : undefined,
        });
        setElements(res.elements);
        setPatterns(res.patterns || {});
      }
      setReplayIndex(0);
      setIsPlaying(false);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load transaction network.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const acc = searchParams.get('account') || '';
    setAccountFocus(acc);
    loadGraph(acc);
  }, [searchParams]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      setReplayIndex((prev) => {
        if (prev >= sortedEdges.length) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 320);
    return () => clearInterval(timer);
  }, [isPlaying, sortedEdges.length]);

  const handleRunAnalysis = async () => {
    if (runningAnalysis) return;
    setRunningAnalysis(true);
    setError('');
    setNotice('');
    try {
      const res = await detectionApi.run({ clear_existing_open_alerts: true });
      const mlNote = res.ml_warning ? ` (${res.ml_warning})` : '';
      setNotice(
        `Analysis complete: ${res.alerts_created} alerts across ${res.graph_nodes} nodes and ${res.graph_edges} edges.${mlNote}`
      );
      await loadGraph();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Analysis run failed.');
    } finally {
      setRunningAnalysis(false);
    }
  };

  const handleSelectNode = async (node: GraphNodeSelection) => {
    setSelectedNode(node);
    setSelectedEdge(null);
    setSelectedAccountDetail(null);
    try {
      const detail = await accountsApi.getDetail(node.account_id || node.id);
      setSelectedAccountDetail(detail);
    } catch {
      // Keep basic node info if detail lookup fails
    }
  };

  const handleShortestPath = async () => {
    if (!sourceAcc.trim() || !targetAcc.trim()) return;
    try {
      const res = await accountsApi.shortestPath(sourceAcc.trim(), targetAcc.trim());
      setPathResult(res);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Shortest path lookup failed.');
    }
  };

  const resetLayout = () => {
    const cy = cyRef.current;
    if (!cy) return;
    const layout = cy.layout({
      name: filteredElements.nodes.length <= 12 ? 'breadthfirst' : 'cose',
      animate: false,
      nodeDimensionsIncludeLabels: true,
      idealEdgeLength: 120,
      padding: 40,
    } as any);
    layout.run();
    cy.fit(undefined, 42);
  };

  return (
    <div className={`space-y-4 ${fullscreen ? 'fixed inset-0 z-50 bg-canvas p-5 overflow-y-auto' : ''}`}>
      <SectionHeader
        title="Graph Explorer"
        subtitle={`Interactive NetworkX & Cytoscape.js fund-flow network (${filteredElements.nodes.length} nodes · ${filteredElements.edges.length} edges).`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleRunAnalysis}
              disabled={runningAnalysis}
              className="btn-olive text-xs"
            >
              <Play className="w-3.5 h-3.5" />
              {runningAnalysis ? 'Running Analysis...' : 'Run Analysis'}
            </button>
            <button
              onClick={() => cyRef.current?.zoom((cyRef.current?.zoom() || 1) * 1.2)}
              aria-label="Zoom in"
              className="btn-ghost px-2.5"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={() => cyRef.current?.zoom((cyRef.current?.zoom() || 1) * 0.8)}
              aria-label="Zoom out"
              className="btn-ghost px-2.5"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button onClick={() => cyRef.current?.fit(undefined, 42)} className="btn-ghost text-xs">
              <RotateCcw className="w-3.5 h-3.5" />
              Fit
            </button>
            <button onClick={resetLayout} className="btn-ghost text-xs">
              <RefreshCw className="w-3.5 h-3.5" />
              Reset Layout
            </button>
            <button
              onClick={() => setFullscreen((f) => !f)}
              aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="btn-ghost px-2.5"
            >
              {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        }
      />

      {error && <ErrorState message={error} onRetry={() => loadGraph()} />}
      {notice && <SuccessNotice message={notice} onDismiss={() => setNotice('')} />}

      {/* Three-Region Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* LEFT PANEL: Filters & Pattern Selection */}
        <div className="xl:col-span-3 space-y-4">
          <div className="card-surface p-4 space-y-3">
            <h2 className="text-[14px] font-semibold text-ink-primary">Suspicious Pattern</h2>
            <select
              value={selectedPattern}
              onChange={(e) => setSelectedPattern(e.target.value)}
              aria-label="Select suspicious pattern"
              className="input-fintech w-full"
            >
              {PATTERN_LABELS.map((opt) => {
                const count = opt.value ? patterns[opt.value]?.count || 0 : filteredElements.edges.length;
                return (
                  <option key={opt.value || 'ALL'} value={opt.value}>
                    {opt.label} ({count})
                  </option>
                );
              })}
            </select>
            {selectedPattern && !activePatternData && (
              <p className="text-[11px] text-ink-muted">
                No alerts detected for this pattern in the active dataset.
              </p>
            )}
            {activePatternData && (
              <div className="card-inset p-3 space-y-2 text-[11px]">
                <div className="flex items-center gap-1.5 text-risk-high font-medium">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {activePatternData.count} indicator{activePatternData.count === 1 ? '' : 's'} highlighted
                  </span>
                </div>
                {activePatternData.alerts?.[0]?.description && (
                  <p className="text-ink-secondary leading-relaxed">
                    {activePatternData.alerts[0].description}
                  </p>
                )}
                <p className="font-mono text-olive">
                  Tx refs: {activePatternData.transaction_ids.slice(0, 5).join(', ')}
                </p>
              </div>
            )}
          </div>

          <div className="card-surface p-4 space-y-3">
            <h2 className="text-[14px] font-semibold text-ink-primary">Graph Filters</h2>
            <div>
              <label className="text-[11px] text-ink-muted block mb-1">Focus Account (Subgraph)</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-2.5" />
                <input
                  value={accountFocus}
                  onChange={(e) => setAccountFocus(e.target.value)}
                  placeholder="e.g. SYN-ACC-0001"
                  className="input-fintech w-full pl-8"
                />
              </div>
            </div>

            {accountFocus.trim() && (
              <div>
                <label className="text-[11px] text-ink-muted block mb-1">
                  Subgraph Depth: {depth} hops
                </label>
                <input
                  type="range"
                  min={1}
                  max={4}
                  value={depth}
                  onChange={(e) => setDepth(Number(e.target.value))}
                  className="w-full accent-olive"
                />
              </div>
            )}

            <div>
              <label className="text-[11px] text-ink-muted block mb-1">Risk Level Filter</label>
              <select
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value)}
                className="input-fintech w-full"
              >
                <option value="">All Risk Levels</option>
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] text-ink-muted block mb-1">Minimum Amount</label>
              <input
                type="number"
                value={minAmount}
                onChange={(e) => setMinAmount(e.target.value)}
                placeholder="e.g. 50000"
                className="input-fintech w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-ink-muted block mb-1">From</label>
                <input
                  type="date"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="input-fintech w-full text-[11px]"
                />
              </div>
              <div>
                <label className="text-[11px] text-ink-muted block mb-1">To</label>
                <input
                  type="date"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="input-fintech w-full text-[11px]"
                />
              </div>
            </div>

            <button onClick={() => loadGraph()} className="btn-olive w-full">
              Apply Graph Filters
            </button>
          </div>

          <div className="card-surface p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <Route className="w-4 h-4 text-olive" />
              <h2 className="text-[14px] font-semibold text-ink-primary">Shortest Path</h2>
            </div>
            <input
              value={sourceAcc}
              onChange={(e) => setSourceAcc(e.target.value)}
              placeholder="Source account"
              className="input-fintech w-full text-[12px]"
            />
            <input
              value={targetAcc}
              onChange={(e) => setTargetAcc(e.target.value)}
              placeholder="Target account"
              className="input-fintech w-full text-[12px]"
            />
            <button onClick={handleShortestPath} className="btn-ghost w-full text-[12px]">
              Trace Directed Path
            </button>
            {pathResult && (
              <div className="card-inset p-2.5 text-[11px] text-ink-secondary">
                {pathResult.found ? (
                  <span className="font-mono text-olive">{pathResult.path.join(' → ')}</span>
                ) : (
                  <span>No directed path found.</span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* CENTER PANEL: Cytoscape Canvas & Replay */}
        <div className="xl:col-span-6 space-y-3">
          {loading ? (
            <LoadingSkeleton rows={6} />
          ) : filteredElements.nodes.length === 0 ? (
            <EmptyState
              title="No active graph nodes"
              description="Import a CSV file or generate synthetic demo data to construct the transaction network."
              action={
                <Link to="/import" className="btn-olive">
                  Go to Data Import
                </Link>
              }
            />
          ) : (
            <TransactionGraph
              elements={filteredElements}
              activeTxIds={activeTxIds}
              patternTxIds={patternTxIds}
              patternAccountIds={patternAccountIds}
              highlightedAccount={selectedNode?.id}
              onSelectNode={handleSelectNode}
              onSelectEdge={(e) => {
                setSelectedEdge(e);
                setSelectedNode(null);
                setSelectedAccountDetail(null);
              }}
              cyRefOut={(cy) => {
                cyRef.current = cy;
              }}
              heightClass={fullscreen ? 'h-[72vh]' : 'h-[560px]'}
            />
          )}

          {/* Legend & Replay Bar */}
          <div className="card-surface p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-olive-muted" /> Normal
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-risk-medium" /> Medium
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-risk-high" /> High
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-risk-critical" /> Critical / Evidence
              </span>
            </div>

            <div className="flex items-center gap-2.5 flex-1 min-w-[220px] max-w-sm">
              <button
                onClick={() => {
                  if (replayIndex >= sortedEdges.length) setReplayIndex(1);
                  setIsPlaying((p) => !p);
                }}
                className="btn-ghost py-1 px-2.5 text-[11px]"
              >
                {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {isPlaying ? 'Pause' : 'Replay'}
              </button>
              <input
                type="range"
                min={0}
                max={sortedEdges.length}
                value={replayIndex}
                onChange={(e) => {
                  setIsPlaying(false);
                  setReplayIndex(Number(e.target.value));
                }}
                aria-label="Money flow timeline"
                className="flex-1 accent-olive"
              />
              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                {replayIndex}/{sortedEdges.length}
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT PANEL: Account / Edge Inspector */}
        <div className="xl:col-span-3">
          <div className="card-surface p-4 space-y-4">
            <h2 className="text-[14px] font-semibold text-ink-primary border-b border-border-subtle pb-2.5">
              Node & Edge Inspector
            </h2>

            {selectedNode ? (
              <div className="space-y-3 text-[12px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-olive">{selectedNode.id}</span>
                  {selectedNode.risk_level && (
                    <RiskBadge level={selectedNode.risk_level as RiskLevel} />
                  )}
                </div>
                <div className="card-inset p-3 space-y-1.5">
                  <p className="text-ink-primary font-medium">{selectedNode.holder_name}</p>
                  <p className="text-ink-muted">
                    {selectedNode.bank_name} · {selectedNode.country}
                  </p>
                  <p className="font-mono text-ink-secondary pt-1">
                    Priority Score: {(selectedNode.risk_score ?? 0).toFixed(1)} / 100
                  </p>
                </div>

                {selectedAccountDetail && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="card-inset p-2.5">
                        <span className="text-[10px] text-ink-muted block">
                          Incoming ({selectedAccountDetail.incoming_count})
                        </span>
                        <FormattedAmount amount={selectedAccountDetail.total_incoming_amount} />
                      </div>
                      <div className="card-inset p-2.5">
                        <span className="text-[10px] text-ink-muted block">
                          Outgoing ({selectedAccountDetail.outgoing_count})
                        </span>
                        <FormattedAmount amount={selectedAccountDetail.total_outgoing_amount} />
                      </div>
                    </div>

                    <div className="card-inset p-2.5 text-[11px] text-ink-secondary">
                      Connected Accounts:{' '}
                      <strong className="font-mono text-ink-primary">
                        {selectedAccountDetail.connected_accounts_count}
                      </strong>
                    </div>

                    {selectedAccountDetail.alerts.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[11px] text-ink-muted block">
                          Detected Suspicious Patterns ({selectedAccountDetail.alerts.length})
                        </span>
                        {selectedAccountDetail.alerts.slice(0, 3).map((a) => (
                          <div key={a.id} className="card-inset p-2.5 space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-[11px] text-olive">
                                {a.pattern_type}
                              </span>
                              <RiskBadge level={a.severity} />
                            </div>
                            <p className="text-[11px] text-ink-secondary">{a.description}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                <div className="flex flex-col gap-2 pt-1">
                  <button
                    onClick={() => {
                      setAccountFocus(selectedNode.id);
                      loadGraph(selectedNode.id);
                    }}
                    className="btn-ghost text-xs w-full"
                  >
                    Isolate {selectedNode.id} Subgraph
                  </button>
                  {selectedNode.account_id && (
                    <Link
                      to={`/accounts?selected=${selectedNode.account_id}`}
                      className="btn-olive text-xs w-full"
                    >
                      Open Account Intelligence
                    </Link>
                  )}
                </div>
              </div>
            ) : selectedEdge ? (
              <div className="space-y-3 text-[12px]">
                <span className="font-mono font-semibold text-risk-info block">
                  {selectedEdge.transaction_id}
                </span>
                <div className="card-inset p-3 space-y-1.5">
                  <p className="font-mono text-ink-primary">
                    {selectedEdge.source} → {selectedEdge.target}
                  </p>
                  <p className="text-base">
                    <FormattedAmount amount={selectedEdge.amount} currency={selectedEdge.currency} />
                  </p>
                  <p className="text-ink-secondary">
                    {selectedEdge.transaction_type} · {selectedEdge.channel}
                  </p>
                  <p className="text-ink-muted tabular-nums">
                    {new Date(selectedEdge.transaction_time).toLocaleString()}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-[12px] text-ink-muted leading-relaxed">
                Select any account node or directed transaction edge on the canvas to inspect its
                risk score, incoming/outgoing flows, and supporting evidence.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
