export type UserRole = 'ADMIN' | 'INVESTIGATOR';
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type AlertStatus = 'OPEN' | 'UNDER_REVIEW' | 'ESCALATED' | 'DISMISSED' | 'RESOLVED';
export type InvestigationStatus = 'OPEN' | 'UNDER_REVIEW' | 'ESCALATED' | 'CLOSED';
export type PriorityLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface User {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface DashboardSummary {
  total_accounts: number;
  total_transactions: number;
  total_volume: string;
  suspicious_alerts: number;
  open_investigations: number;
  high_risk_accounts: number;
  volume_series: { date: string; volume: number; count: number }[];
  recent_alerts: {
    id: string;
    pattern_type: string;
    severity: RiskLevel;
    risk_score: number;
    status: AlertStatus;
    description: string;
    created_at: string;
  }[];
  recent_investigations: {
    id: string;
    case_number: string;
    title: string;
    priority: PriorityLevel;
    status: InvestigationStatus;
    updated_at: string;
  }[];
}

export interface RiskDistribution {
  by_severity: Record<RiskLevel, number>;
  by_pattern: Record<string, number>;
  account_risk_tiers: Record<RiskLevel, number>;
}

export interface Transaction {
  id: string;
  external_tx_id: string;
  from_account_id: string;
  to_account_id: string;
  from_account_number?: string;
  to_account_number?: string;
  from_account_holder?: string;
  to_account_holder?: string;
  amount: string;
  currency: string;
  transaction_type: string;
  channel: string;
  transaction_time: string;
  status: string;
  is_synthetic: boolean;
  created_at: string;
}

export interface AccountSummary {
  id: string;
  account_number: string;
  account_holder_name: string;
  account_type: string;
  bank_name: string;
  country: string;
  risk_level: RiskLevel;
  risk_score: string;
  is_synthetic: boolean;
  created_at: string;
}

export interface AccountDetail extends AccountSummary {
  incoming_count: number;
  outgoing_count: number;
  total_incoming_amount: string;
  total_outgoing_amount: string;
  connected_accounts_count: number;
  alerts: {
    id: string;
    pattern_type: string;
    severity: RiskLevel;
    risk_score: number;
    description: string;
    status: AlertStatus;
    created_at: string;
  }[];
  recent_transactions: {
    id: string;
    transaction_id: string;
    direction: 'INCOMING' | 'OUTGOING';
    counterparty: string;
    amount: string;
    currency: string;
    channel: string;
    transaction_time: string;
  }[];
  timeline: {
    timestamp: string;
    event: string;
    direction: 'INCOMING' | 'OUTGOING';
  }[];
}

export interface AlertItem {
  id: string;
  pattern_type: string;
  severity: RiskLevel;
  risk_score: string;
  primary_account_id?: string;
  primary_account_number?: string;
  description: string;
  evidence: Record<string, unknown>;
  algorithm_version: string;
  status: AlertStatus;
  created_at: string;
}

export interface CaseNote {
  id: string;
  investigation_id: string;
  user_id?: string;
  author_name?: string;
  note: string;
  created_at: string;
}

export interface InvestigationEvidence {
  id: string;
  investigation_id: string;
  alert_id?: string;
  transaction_ids: string[];
  account_ids: string[];
  evidence_details: Record<string, unknown>;
  created_at: string;
}

export interface Investigation {
  id: string;
  case_number: string;
  title: string;
  description: string;
  priority: PriorityLevel;
  status: InvestigationStatus;
  assigned_to?: string;
  assignee_name?: string;
  created_by?: string;
  created_at: string;
  updated_at: string;
  evidence_items: InvestigationEvidence[];
  notes: CaseNote[];
}

export interface CopilotResponse {
  conversation_id?: string | null;
  conversation_title?: string | null;
  message_id?: string | null;
  answer: string;
  response_type?:
    | 'text'
    | 'statistics'
    | 'table'
    | 'graph'
    | 'comparison'
    | 'transaction_timeline'
    | 'investigation_report'
    | 'clarification'
    | 'error';
  detected_intent?: string;
  resolved_entities?: Record<string, unknown>;
  evidence_references?: Record<string, unknown>[];
  visualization_data?: {
    graph_elements?: { nodes: any[]; edges: any[] };
    center_account?: string | null;
    node_count?: number;
    edge_count?: number;
    chart_type?: 'area' | 'bar';
    chart_title?: string;
    chart_data?: any[];
    table_columns?: string[];
    table_rows?: any[];
    timeline_items?: any[];
  } | null;
  suggested_follow_up_questions?: string[];
  referenced_transaction_ids: string[];
  referenced_account_ids: string[];
  referenced_alert_ids: string[];
  evidence_sufficient: boolean;
  model_used: string;
  provider_status?: 'gemini' | 'fallback' | 'insufficient';
  fallback_reason?: string | null;
  context_summary: Record<string, number>;
}

export interface ConversationSummary {
  id: string;
  title: string;
  context: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface ConversationMessageItem {
  id: string;
  conversation_id: string;
  client_request_id?: string | null;
  role: 'user' | 'assistant';
  content: string;
  response_type: CopilotResponse['response_type'];
  detected_intent: string;
  visualization_data?: CopilotResponse['visualization_data'];
  evidence_references: Record<string, unknown>[];
  resolved_entities: Record<string, unknown>;
  suggested_questions: string[];
  referenced_transaction_ids: string[];
  referenced_account_ids: string[];
  referenced_alert_ids: string[];
  provider: string;
  model_used: string;
  status: string;
  fallback_reason?: string | null;
  created_at: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ConversationMessageItem[];
}

export interface AuditLogItem {
  id: string;
  user_id?: string;
  user_email?: string;
  action: string;
  entity_type: string;
  entity_id?: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface ImportBatchResult {
  id: string;
  filename: string;
  total_records: number;
  valid_records: number;
  invalid_records: number;
  duplicate_records: number;
  import_status: string;
  error_report?: { row: number; transaction_id: string; error: string }[];
  created_at: string;
  analysis_status?: string;
  ml_warning?: string | null;
  accounts_identified?: number;
  graph_nodes?: number;
  graph_edges?: number;
  detected_patterns?: Record<string, number>;
  alerts_created?: number;
}
