import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { copilotApi } from '@/services/api';
import type { ConversationMessageItem, ConversationSummary, CopilotResponse } from '@/types';

export const NEW_CHAT_KEY = '__new__';

export interface CopilotTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  questionAsked?: string;
  createdAt?: string;
  meta?: CopilotResponse;
}

export interface CopilotScope {
  accountId: string;
  alertId: string;
  caseId: string;
}

const DEFAULT_SCOPE: CopilotScope = { accountId: '', alertId: '', caseId: '' };

function mapServerMessageToTurn(m: ConversationMessageItem, prevUserText?: string): CopilotTurn {
  return {
    id: m.id,
    role: m.role,
    content: m.content,
    questionAsked: m.role === 'assistant' ? prevUserText : undefined,
    createdAt: m.created_at,
    meta:
      m.role === 'assistant'
        ? {
            conversation_id: m.conversation_id,
            message_id: m.id,
            answer: m.content,
            response_type: m.response_type,
            detected_intent: m.detected_intent,
            resolved_entities: m.resolved_entities,
            evidence_references: m.evidence_references,
            visualization_data: m.visualization_data,
            suggested_follow_up_questions: m.suggested_questions,
            referenced_transaction_ids: m.referenced_transaction_ids,
            referenced_account_ids: m.referenced_account_ids,
            referenced_alert_ids: m.referenced_alert_ids,
            evidence_sufficient: m.provider !== 'insufficient',
            model_used: m.model_used,
            provider_status: (m.provider as CopilotResponse['provider_status']) || 'fallback',
            fallback_reason: m.fallback_reason,
            context_summary: {
              accounts: m.referenced_account_ids.length,
              transactions: m.referenced_transaction_ids.length,
              alerts: m.referenced_alert_ids.length,
            },
          }
        : undefined,
  };
}

interface CopilotContextValue {
  conversations: ConversationSummary[];
  loadingList: boolean;
  activeConversationId: string | null;
  activeTurns: CopilotTurn[];
  isPending: boolean;
  draft: string;
  scope: CopilotScope;
  error: string;
  lastQuestion: string;
  scrollPos: number;
  setDraft: (val: string) => void;
  setScope: (next: Partial<CopilotScope>) => void;
  setScrollPos: (pos: number) => void;
  refreshConversations: (search?: string) => Promise<void>;
  selectConversation: (conversationId: string) => Promise<void>;
  startNewChat: () => void;
  renameConversation: (conversationId: string, title: string) => Promise<void>;
  deleteConversation: (conversationId: string) => Promise<void>;
  sendQuestion: (question: string) => Promise<void>;
  stopGeneration: () => void;
}

const CopilotContext = createContext<CopilotContextValue | undefined>(undefined);

export function CopilotProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messagesByConv, setMessagesByConv] = useState<Record<string, CopilotTurn[]>>({});
  const [pendingByConv, setPendingByConv] = useState<Record<string, boolean>>({});
  const [draftByConv, setDraftByConv] = useState<Record<string, string>>({});
  const [scopeByConv, setScopeByConv] = useState<Record<string, CopilotScope>>({});
  const [errorByConv, setErrorByConv] = useState<Record<string, string>>({});
  const [lastQuestionByConv, setLastQuestionByConv] = useState<Record<string, string>>({});
  const [scrollPosByConv, setScrollPosByConv] = useState<Record<string, number>>({});

  const abortByConvRef = useRef<Record<string, AbortController>>({});
  const activeKeyRef = useRef<string>(NEW_CHAT_KEY);

  const activeKey = activeConversationId || NEW_CHAT_KEY;
  activeKeyRef.current = activeKey;

  const storageKey = user ? `tracex_active_conv_${user.id}` : null;

  const refreshConversations = useCallback(async (search?: string) => {
    if (!user) return;
    setLoadingList(true);
    try {
      const list = await copilotApi.listConversations(search);
      setConversations(list);
    } catch {
      // Non-fatal
    } finally {
      setLoadingList(false);
    }
  }, [user]);

  const selectConversation = useCallback(
    async (conversationId: string) => {
      setActiveConversationId(conversationId);
      if (storageKey) {
        sessionStorage.setItem(storageKey, conversationId);
      }
      setErrorByConv((prev) => ({ ...prev, [conversationId]: '' }));

      try {
        const detail = await copilotApi.getConversation(conversationId);
        const turns: CopilotTurn[] = [];
        let lastUser = '';
        for (const m of detail.messages) {
          if (m.role === 'user') lastUser = m.content;
          turns.push(mapServerMessageToTurn(m, lastUser));
        }
        setMessagesByConv((prev) => ({ ...prev, [conversationId]: turns }));
        const ctx = detail.context || {};
        setScopeByConv((prev) => ({
          ...prev,
          [conversationId]: prev[conversationId] || {
            accountId: String(ctx.account_id || ''),
            alertId: String(ctx.alert_id || ''),
            caseId: String(ctx.investigation_id || ''),
          },
        }));
      } catch (err: any) {
        setErrorByConv((prev) => ({
          ...prev,
          [conversationId]: err?.response?.data?.detail || 'Failed to load conversation.',
        }));
      }
    },
    [storageKey]
  );

  // Clear state on logout or user change; restore persisted conversations on login
  useEffect(() => {
    Object.values(abortByConvRef.current).forEach((c) => c.abort());
    abortByConvRef.current = {};
    setConversations([]);
    setActiveConversationId(null);
    setMessagesByConv({});
    setPendingByConv({});
    setDraftByConv({});
    setScopeByConv({});
    setErrorByConv({});
    setLastQuestionByConv({});
    setScrollPosByConv({});

    if (!user) {
      return;
    }

    let cancelled = false;
    (async () => {
      setLoadingList(true);
      try {
        const list = await copilotApi.listConversations();
        if (cancelled) return;
        setConversations(list);

        const savedId = sessionStorage.getItem(`tracex_active_conv_${user.id}`);
        const target =
          savedId && list.some((c) => c.id === savedId)
            ? savedId
            : list.length > 0
            ? list[0].id
            : null;
        if (target) {
          await selectConversation(target);
        }
      } catch {
        // Non-fatal
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const startNewChat = useCallback(() => {
    setActiveConversationId(null);
    if (storageKey) {
      sessionStorage.removeItem(storageKey);
    }
    setErrorByConv((prev) => ({ ...prev, [NEW_CHAT_KEY]: '' }));
  }, [storageKey]);

  const setDraft = useCallback(
    (val: string) => {
      const k = activeKeyRef.current;
      setDraftByConv((prev) => ({ ...prev, [k]: val }));
    },
    []
  );

  const setScope = useCallback((next: Partial<CopilotScope>) => {
    const k = activeKeyRef.current;
    setScopeByConv((prev) => ({
      ...prev,
      [k]: { ...(prev[k] || DEFAULT_SCOPE), ...next },
    }));
  }, []);

  const setScrollPos = useCallback((pos: number) => {
    const k = activeKeyRef.current;
    setScrollPosByConv((prev) => ({ ...prev, [k]: pos }));
  }, []);

  const renameConversation = useCallback(async (conversationId: string, title: string) => {
    const updated = await copilotApi.renameConversation(conversationId, title);
    setConversations((prev) => prev.map((c) => (c.id === conversationId ? updated : c)));
  }, []);

  const deleteConversation = useCallback(
    async (conversationId: string) => {
      await copilotApi.deleteConversation(conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      setMessagesByConv((prev) => {
        const copy = { ...prev };
        delete copy[conversationId];
        return copy;
      });
      if (activeConversationId === conversationId) {
        setActiveConversationId(null);
        if (storageKey) sessionStorage.removeItem(storageKey);
      }
    },
    [activeConversationId, storageKey]
  );

  const sendQuestion = useCallback(
    async (q: string) => {
      const trimmed = q.trim();
      const targetConvId = activeConversationId;
      const targetKey = targetConvId || NEW_CHAT_KEY;
      if (!trimmed || pendingByConv[targetKey]) return;

      const requestId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

      const currentScope = scopeByConv[targetKey] || DEFAULT_SCOPE;
      const existingTurns = messagesByConv[targetKey] || [];
      const userTurn: CopilotTurn = {
        id: `u-${requestId}`,
        role: 'user',
        content: trimmed,
        createdAt: new Date().toISOString(),
      };

      const optimisticTurns = [...existingTurns, userTurn];
      setMessagesByConv((prev) => ({ ...prev, [targetKey]: optimisticTurns }));
      setDraftByConv((prev) => ({ ...prev, [targetKey]: '' }));
      setErrorByConv((prev) => ({ ...prev, [targetKey]: '' }));
      setLastQuestionByConv((prev) => ({ ...prev, [targetKey]: trimmed }));
      setPendingByConv((prev) => ({ ...prev, [targetKey]: true }));

      const controller = new AbortController();
      abortByConvRef.current[targetKey] = controller;

      try {
        const res = await copilotApi.chat(
          {
            question: trimmed,
            conversation_id: targetConvId || undefined,
            client_request_id: requestId,
            account_id: currentScope.accountId || undefined,
            alert_id: currentScope.alertId || undefined,
            investigation_id: currentScope.caseId || undefined,
            history: optimisticTurns.slice(-8).map((t) => ({ role: t.role, content: t.content })),
          },
          controller.signal
        );

        const resolvedConvId = res.conversation_id || targetKey;
        const assistantTurn: CopilotTurn = {
          id: res.message_id || `a-${requestId}`,
          role: 'assistant',
          content: res.answer,
          questionAsked: trimmed,
          createdAt: new Date().toISOString(),
          meta: res,
        };

        setMessagesByConv((prev) => {
          const base = prev[resolvedConvId] || prev[targetKey] || optimisticTurns;
          const next = { ...prev, [resolvedConvId]: [...base, assistantTurn] };
          if (!targetConvId && resolvedConvId !== NEW_CHAT_KEY) {
            delete next[NEW_CHAT_KEY];
          }
          return next;
        });

        // If the user is still viewing the same (new) conversation, promote activeConversationId
        if (!targetConvId && res.conversation_id && activeKeyRef.current === NEW_CHAT_KEY) {
          setActiveConversationId(res.conversation_id);
          if (storageKey) {
            sessionStorage.setItem(storageKey, res.conversation_id);
          }
          setScopeByConv((prev) => ({
            ...prev,
            [res.conversation_id!]: prev[NEW_CHAT_KEY] || DEFAULT_SCOPE,
          }));
        }

        await refreshConversations();
      } catch (err: any) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          setMessagesByConv((prev) => ({
            ...prev,
            [targetKey]: [
              ...(prev[targetKey] || optimisticTurns),
              {
                id: `cancel-${requestId}`,
                role: 'assistant',
                content: '*Generation stopped by user.*',
                questionAsked: trimmed,
              },
            ],
          }));
        } else {
          setErrorByConv((prev) => ({
            ...prev,
            [targetKey]: err?.response?.data?.detail || 'Copilot request failed. Please retry.',
          }));
        }
      } finally {
        delete abortByConvRef.current[targetKey];
        setPendingByConv((prev) => ({ ...prev, [targetKey]: false }));
      }
    },
    [activeConversationId, messagesByConv, pendingByConv, refreshConversations, scopeByConv, storageKey]
  );

  const stopGeneration = useCallback(() => {
    const k = activeKeyRef.current;
    abortByConvRef.current[k]?.abort();
  }, []);

  return (
    <CopilotContext.Provider
      value={{
        conversations,
        loadingList,
        activeConversationId,
        activeTurns: messagesByConv[activeKey] || [],
        isPending: !!pendingByConv[activeKey],
        draft: draftByConv[activeKey] || '',
        scope: scopeByConv[activeKey] || DEFAULT_SCOPE,
        error: errorByConv[activeKey] || '',
        lastQuestion: lastQuestionByConv[activeKey] || '',
        scrollPos: scrollPosByConv[activeKey] || 0,
        setDraft,
        setScope,
        setScrollPos,
        refreshConversations,
        selectConversation,
        startNewChat,
        renameConversation,
        deleteConversation,
        sendQuestion,
        stopGeneration,
      }}
    >
      {children}
    </CopilotContext.Provider>
  );
}

export function useCopilot() {
  const ctx = useContext(CopilotContext);
  if (!ctx) {
    throw new Error('useCopilot must be used within CopilotProvider');
  }
  return ctx;
}
