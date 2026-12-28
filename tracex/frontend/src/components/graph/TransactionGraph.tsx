import { useEffect, useRef } from 'react';
import cytoscape, { Core, ElementDefinition } from 'cytoscape';

export interface GraphNodeSelection {
  id: string;
  account_id?: string;
  holder_name?: string;
  bank_name?: string;
  country?: string;
  risk_level?: string;
  risk_score?: number;
}

export interface GraphEdgeSelection {
  transaction_id: string;
  source: string;
  target: string;
  amount: number;
  currency: string;
  transaction_time: string;
  transaction_type: string;
  channel: string;
  is_suspicious?: boolean;
}

export function TransactionGraph({
  elements,
  activeTxIds,
  patternTxIds,
  patternAccountIds,
  highlightedAccount,
  onSelectNode,
  onSelectEdge,
  cyRefOut,
  heightClass = 'h-[560px]',
}: {
  elements: { nodes: ElementDefinition[]; edges: ElementDefinition[] };
  activeTxIds?: Set<string>;
  patternTxIds?: Set<string>;
  patternAccountIds?: Set<string>;
  highlightedAccount?: string | null;
  onSelectNode?: (node: GraphNodeSelection) => void;
  onSelectEdge?: (edge: GraphEdgeSelection) => void;
  cyRefOut?: (cy: Core | null) => void;
  heightClass?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const layoutConfig =
      elements.nodes.length <= 12
        ? {
            name: 'breadthfirst',
            directed: true,
            padding: 40,
            spacingFactor: 1.35,
            animate: false,
          }
        : {
            name: 'cose',
            animate: false,
            nodeDimensionsIncludeLabels: true,
            idealEdgeLength: 120,
            nodeRepulsion: () => 8000,
            padding: 40,
          };

    const cy = cytoscape({
      container: containerRef.current,
      elements: [...elements.nodes, ...elements.edges],
      minZoom: 0.2,
      maxZoom: 3.0,
      style: [
        {
          selector: 'node',
          style: {
            'background-color': '#242A20',
            'border-color': '#77816B',
            'border-width': 2,
            label: 'data(label)',
            color: '#E2E6DF',
            'font-size': 10,
            'font-family': 'JetBrains Mono, monospace',
            'text-valign': 'bottom',
            'text-margin-y': 6,
            width: 28,
            height: 28,
          },
        },
        {
          selector: 'node[risk_level = "MEDIUM"]',
          style: {
            'background-color': '#2A2518',
            'border-color': '#D8B66A',
            'border-width': 2.5,
            width: 32,
            height: 32,
          },
        },
        {
          selector: 'node[risk_level = "HIGH"]',
          style: {
            'background-color': '#2E2018',
            'border-color': '#E59A72',
            'border-width': 3,
            color: '#F1F3EE',
            width: 34,
            height: 34,
          },
        },
        {
          selector: 'node[risk_level = "CRITICAL"]',
          style: {
            'background-color': '#351818',
            'border-color': '#EF7777',
            'border-width': 3.5,
            color: '#F1F3EE',
            width: 38,
            height: 38,
          },
        },
        {
          selector: 'node.highlighted',
          style: {
            'border-color': '#A6B497',
            'border-width': 4,
            'background-color': '#2E3629',
            color: '#F1F3EE',
          },
        },
        {
          selector: 'node.pattern-active',
          style: {
            'border-color': '#EF7777',
            'border-width': 3.5,
            opacity: 1,
          },
        },
        {
          selector: 'node.pattern-dim',
          style: {
            opacity: 0.2,
          },
        },
        {
          selector: 'edge',
          style: {
            width: 1.6,
            'line-color': '#434B43',
            'target-arrow-color': '#61738B',
            'target-arrow-shape': 'triangle',
            'arrow-scale': 0.9,
            'curve-style': 'bezier',
            label: 'data(amount_str)',
            'font-size': 8,
            'font-family': 'JetBrains Mono, monospace',
            color: '#9CA3AA',
            'text-rotation': 'autorotate',
          },
        },
        {
          selector: 'edge[?is_suspicious]',
          style: {
            width: 2.5,
            'line-color': '#EF7777',
            'target-arrow-color': '#EF7777',
            color: '#E59A72',
          },
        },
        {
          selector: 'edge.replay-active, edge.pattern-active',
          style: {
            width: 3.4,
            'line-color': '#EF7777',
            'target-arrow-color': '#EF7777',
            color: '#F1F3EE',
            opacity: 1,
          },
        },
        {
          selector: 'edge.replay-dim, edge.pattern-dim',
          style: {
            opacity: 0.14,
          },
        },
      ],
      layout: layoutConfig as cytoscape.LayoutOptions,
    });

    cy.ready(() => {
      cy.resize();
      if (cy.nodes().length > 0) {
        cy.fit(undefined, 42);
      }
    });

    cy.on('tap', 'node', (evt) => {
      onSelectNode?.(evt.target.data() as GraphNodeSelection);
    });

    cy.on('tap', 'edge', (evt) => {
      onSelectEdge?.(evt.target.data() as GraphEdgeSelection);
    });

    cyRef.current = cy;
    cyRefOut?.(cy);

    return () => {
      cy.destroy();
      cyRef.current = null;
      cyRefOut?.(null);
    };
  }, [elements]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().removeClass('highlighted');
    if (highlightedAccount) {
      cy.getElementById(highlightedAccount).addClass('highlighted');
    }
  }, [highlightedAccount]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().removeClass('pattern-active pattern-dim');
    cy.edges().removeClass('pattern-active pattern-dim');

    if (patternTxIds && patternTxIds.size > 0) {
      cy.edges().forEach((edge) => {
        if (patternTxIds.has(edge.data('transaction_id'))) {
          edge.addClass('pattern-active');
        } else {
          edge.addClass('pattern-dim');
        }
      });
      cy.nodes().forEach((node) => {
        if (patternAccountIds?.has(node.id())) {
          node.addClass('pattern-active');
        } else {
          node.addClass('pattern-dim');
        }
      });
    }
  }, [patternTxIds, patternAccountIds]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.edges().removeClass('replay-active replay-dim');
    if (activeTxIds && activeTxIds.size > 0) {
      cy.edges().forEach((edge) => {
        const txId = edge.data('transaction_id');
        if (activeTxIds.has(txId)) {
          edge.addClass('replay-active');
        } else {
          edge.addClass('replay-dim');
        }
      });
    }
  }, [activeTxIds]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-card bg-canvas border border-border`}
    />
  );
}
