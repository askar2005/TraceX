import axios from 'axios';
import type {
  AccountDetail,
  AccountSummary,
  AlertItem,
  AlertStatus,
  AuditLogItem,
  ConversationDetail,
  ConversationSummary,
  CopilotResponse,
  DashboardSummary,
  ImportBatchResult,
  Investigation,
  InvestigationStatus,
  PaginatedResponse,
  PriorityLevel,
  RiskDistribution,
  Transaction,
  User,
} from '@/types';

function resolveApiBaseUrl(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return '/api';
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    return raw.endsWith('/api') ? raw : `${raw}/api`;
  }
  return raw;
}

const API_BASE_URL = resolveApiBaseUrl();

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('tracex_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !window.location.pathname.includes('/login')) {
      localStorage.removeItem('tracex_token');
      localStorage.removeItem('tracex_user');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

export const authApi = {
  login: async (email: string, password: string) => {
    const { data } = await apiClient.post<{ access_token: string; user: User }>('/auth/login', {
      email,
      password,
    });
    return data;
  },
  me: async () => {
    const { data } = await apiClient.get<User>('/auth/me');
    return data;
  },
  logout: async () => {
    await apiClient.post('/auth/logout');
  },
  listUsers: async () => {
    const { data } = await apiClient.get<User[]>('/auth/users');
    return data;
  },
  createUser: async (payload: {
    full_name: string;
    email: string;
    password: string;
    role: 'ADMIN' | 'INVESTIGATOR';
  }) => {
    const { data } = await apiClient.post<User>('/auth/users', payload);
    return data;
  },
  updateUser: async (userId: string, payload: { is_active?: boolean; role?: 'ADMIN' | 'INVESTIGATOR' }) => {
    const { data } = await apiClient.patch<User>(`/auth/users/${userId}`, payload);
    return data;
  },
};

export const healthApi = {
  check: async () => {
    const { data } = await apiClient.get<{ status: string; database: string; environment: string }>(
      '/health',
      { timeout: 4000 }
    );
    return data;
  },
};

export const dashboardApi = {
  summary: async () => {
    const { data } = await apiClient.get<DashboardSummary>('/dashboard/summary');
    return data;
  },
  riskDistribution: async () => {
    const { data } = await apiClient.get<RiskDistribution>('/dashboard/risk-distribution');
    return data;
  },
};

export const transactionsApi = {
  list: async (params: Record<string, string | number | undefined>) => {
    const { data } = await apiClient.get<PaginatedResponse<Transaction>>('/transactions', {
      params,
    });
    return data;
  },
  getById: async (id: string) => {
    const { data } = await apiClient.get<Transaction>(`/transactions/${id}`);
    return data;
  },
  importCsv: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    const { data } = await apiClient.post<ImportBatchResult>('/transactions/import', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },
  generateSynthetic: async (numAccounts = 30, numNormal = 130) => {
    const { data } = await apiClient.post<{
      message: string;
      accounts_created: number;
      transactions_created: number;
      analysis_status: string;
      ml_warning?: string | null;
      graph_nodes: number;
      graph_edges: number;
      detected_patterns: Record<string, number>;
      alerts_created: number;
    }>('/transactions/generate-synthetic', {
      num_accounts: numAccounts,
      num_normal_transactions: numNormal,
      include_aml_scenarios: true,
      seed: 42,
    });
    return data;
  },
  downloadDemoCsv: async () => {
    const response = await apiClient.get('/transactions/demo-csv', {
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([response.data], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'tracex_demo_dataset.csv');
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
  delete: async (transactionId: string) => {
    const { data } = await apiClient.delete<{
      message: string;
      transaction_id: string;
      id: string;
      deleted_at: string;
      analytics_recalculated: boolean;
    }>(`/v1/transactions/${encodeURIComponent(transactionId)}`, {
      timeout: 15000,
    });
    return data;
  },
  bulkDelete: async (payload: {
    mode: 'selected_ids' | 'all_matching' | 'all_active';
    transaction_ids?: string[];
    excluded_ids?: string[];
    filters?: {
      search?: string;
      account_number?: string;
      transaction_type?: string;
      min_amount?: string | number;
      max_amount?: string | number;
      start_date?: string;
      end_date?: string;
    };
  }) => {
    const { data } = await apiClient.post<{
      message: string;
      requested_count: number;
      deleted_count: number;
      skipped_count: number;
      failed_count: number;
      remaining_active_count: number;
      skipped_protected: string[];
      deleted_at: string;
    }>('/v1/transactions/bulk-delete', payload, { timeout: 30000 });
    return data;
  },
};

export const accountsApi = {
  list: async (params: Record<string, string | number | undefined>) => {
    const { data } = await apiClient.get<PaginatedResponse<AccountSummary>>('/accounts', {
      params,
    });
    return data;
  },
  getDetail: async (accountId: string) => {
    const { data } = await apiClient.get<AccountDetail>(`/accounts/${accountId}`);
    return data;
  },
  getNetwork: async (accountId: string, depth = 2) => {
    const { data } = await apiClient.get(`/accounts/${accountId}/network`, {
      params: { depth },
    });
    return data;
  },
  getFullNetwork: async (params?: { start_time?: string; end_time?: string; min_amount?: number }) => {
    const { data } = await apiClient.get('/graph/network', { params });
    return data;
  },
  shortestPath: async (source: string, target: string) => {
    const { data } = await apiClient.get('/graph/shortest-path', {
      params: { source, target },
    });
    return data;
  },
};

export const detectionApi = {
  run: async (payload: Record<string, unknown> = {}) => {
    const { data } = await apiClient.post('/detection/run', payload);
    return data;
  },
  whatIf: async (excludedTransactionIds: string[], accountId?: string) => {
    const { data } = await apiClient.post('/detection/what-if', {
      excluded_transaction_ids: excludedTransactionIds,
      account_id: accountId || null,
    });
    return data;
  },
  listAlerts: async (params: Record<string, string | number | undefined>) => {
    const { data } = await apiClient.get<PaginatedResponse<AlertItem>>('/alerts', { params });
    return data;
  },
  updateAlertStatus: async (alertId: string, status: AlertStatus) => {
    const { data } = await apiClient.patch<AlertItem>(`/alerts/${alertId}`, { status });
    return data;
  },
};

export const investigationsApi = {
  list: async (params: Record<string, string | number | undefined> = {}) => {
    const { data } = await apiClient.get<PaginatedResponse<Investigation>>('/investigations', {
      params,
    });
    return data;
  },
  create: async (payload: {
    title: string;
    description: string;
    priority: PriorityLevel;
    alert_ids: string[];
  }) => {
    const { data } = await apiClient.post<Investigation>('/investigations', payload);
    return data;
  },
  update: async (
    caseId: string,
    payload: {
      status?: InvestigationStatus;
      priority?: PriorityLevel;
      assigned_to?: string;
      link_alert_ids?: string[];
    }
  ) => {
    const { data } = await apiClient.patch<Investigation>(`/investigations/${caseId}`, payload);
    return data;
  },
  addNote: async (caseId: string, note: string) => {
    const { data } = await apiClient.post(`/investigations/${caseId}/notes`, { note });
    return data;
  },
  downloadPdf: async (caseId: string, caseNumber: string) => {
    const response = await apiClient.get(`/reports/investigations/${caseId}/pdf`, {
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${caseNumber}-report.pdf`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
};

export const copilotApi = {
  chat: async (
    payload: {
      question: string;
      conversation_id?: string;
      client_request_id?: string;
      account_id?: string;
      alert_id?: string;
      investigation_id?: string;
      history?: { role: 'user' | 'assistant'; content: string }[];
    },
    signal?: AbortSignal
  ) => {
    const { data } = await apiClient.post<CopilotResponse>('/copilot/chat', payload, { signal });
    return data;
  },
  listConversations: async (search?: string) => {
    const { data } = await apiClient.get<ConversationSummary[]>('/copilot/conversations', {
      params: search ? { search } : undefined,
    });
    return data;
  },
  createConversation: async (title = 'New Investigation', context: Record<string, unknown> = {}) => {
    const { data } = await apiClient.post<ConversationSummary>('/copilot/conversations', {
      title,
      context,
    });
    return data;
  },
  getConversation: async (conversationId: string) => {
    const { data } = await apiClient.get<ConversationDetail>(
      `/copilot/conversations/${conversationId}`
    );
    return data;
  },
  renameConversation: async (conversationId: string, title: string) => {
    const { data } = await apiClient.patch<ConversationSummary>(
      `/copilot/conversations/${conversationId}`,
      { title }
    );
    return data;
  },
  deleteConversation: async (conversationId: string) => {
    const { data } = await apiClient.delete(`/copilot/conversations/${conversationId}`);
    return data;
  },
};

export const auditApi = {
  list: async (params: Record<string, string | number | undefined> = {}) => {
    const { data } = await apiClient.get<PaginatedResponse<AuditLogItem>>('/audit-logs', {
      params,
    });
    return data;
  },
};

export interface DemoStatusResponse {
  demo_mode: boolean;
  dataset_id: string;
  synthetic_transactions: number;
  synthetic_accounts: number;
  synthetic_alerts: number;
  investigations: number;
  real_transactions: number;
}

export interface ResetDemoResponse {
  status: string;
  message: string;
  dataset_id: string;
  deleted_transactions: number;
  archived_transactions: number;
  deleted_accounts: number;
  deleted_alerts: number;
  deleted_investigations: number;
  archived_investigations: number;
  deleted_evidence: number;
  cleared_risk_scores: number;
  preserved_records: number;
  preserved_real_transactions: number;
  preserved_real_evidence: number;
  remaining_transactions: number;
  remaining_active_transactions: number;
}

export const datasetsApi = {
  demoStatus: async () => {
    const { data } = await apiClient.get<DemoStatusResponse>('/v1/datasets/demo-status');
    return data;
  },
  resetDemo: async (confirmation: string) => {
    const { data } = await apiClient.post<ResetDemoResponse>('/v1/datasets/reset-demo', {
      dataset_id: 'synthetic_demo',
      confirmation,
    });
    return data;
  },
};
