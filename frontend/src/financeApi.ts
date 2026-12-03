import { financeOfflineApi } from './financeOfflineEngine';
import { authFetch } from './auth';
import { FinBalance, FinBill, FinCategoryMeta, FinForecast, FinStats, FinTransaction, FinTxType } from './financeTypes';

let modeResolved = false;
let serverAvailable = false;

async function checkMode(): Promise<boolean> {
  if (modeResolved) return serverAvailable;
  try {
    if (
      typeof window !== 'undefined' &&
      (window.location.protocol === 'file:' ||
        window.location.protocol === 'content:' ||
        window.location.origin === 'null' ||
        (window as any).__CHITALKA_STANDALONE__ === true)
    ) {
      modeResolved = true;
      serverAvailable = false;
      return false;
    }
    const ctrl = new AbortController();
    const t = window.setTimeout(() => ctrl.abort(), 1200);
    try {
      const response = await fetch('/api/auth/status', { signal: ctrl.signal });
      // Keep 4xx (for example an auth challenge) as a reachable server;
      // a 5xx response should leave the feature in offline mode.
      serverAvailable = response.status < 500;
    } finally {
      window.clearTimeout(t);
    }
  } catch {
    serverAvailable = false;
  }
  modeResolved = true;
  return serverAvailable;
}

async function jsonReq<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await authFetch(url, init);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json();
}

function qs(params: Record<string, any>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    u.set(k, String(v));
  }
  const s = u.toString();
  return s ? `?${s}` : '';
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

export const financeApi = {
  isServerMode: () => serverAvailable,

  getMeta: async (): Promise<{ default_categories: FinCategoryMeta[] }> => {
    if (await checkMode()) return jsonReq('/api/finance/meta');
    return financeOfflineApi.meta();
  },

  // ---------- Платежи ----------
  listBills: async (params: { active_only?: boolean } = {}): Promise<{ bills: FinBill[] }> => {
    if (await checkMode()) return jsonReq(`/api/finance/bills${qs(params)}`);
    return financeOfflineApi.listBills(params);
  },
  createBill: async (payload: Partial<FinBill>): Promise<FinBill> => {
    if (await checkMode()) return jsonReq('/api/finance/bills', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return financeOfflineApi.createBill(payload);
  },
  updateBill: async (id: string, patch: Partial<FinBill>): Promise<FinBill> => {
    if (await checkMode()) return jsonReq(`/api/finance/bills/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return financeOfflineApi.updateBill(id, patch);
  },
  deleteBill: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/finance/bills/${id}`, { method: 'DELETE' });
    return financeOfflineApi.deleteBill(id);
  },
  payBill: async (id: string): Promise<FinBill> => {
    if (await checkMode()) return jsonReq(`/api/finance/bills/${id}/pay`, { method: 'POST' });
    return financeOfflineApi.payBill(id);
  },

  // ---------- Журнал операций ----------
  listTransactions: async (
    params: { type?: FinTxType; category?: string; date_from?: string; date_to?: string; limit?: number } = {}
  ): Promise<{ transactions: FinTransaction[] }> => {
    if (await checkMode()) return jsonReq(`/api/finance/transactions${qs(params)}`);
    return financeOfflineApi.listTransactions(params);
  },
  createTransaction: async (payload: Partial<FinTransaction>): Promise<FinTransaction> => {
    if (await checkMode()) return jsonReq('/api/finance/transactions', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return financeOfflineApi.createTransaction(payload);
  },
  updateTransaction: async (id: string, patch: Partial<FinTransaction>): Promise<FinTransaction> => {
    if (await checkMode()) return jsonReq(`/api/finance/transactions/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return financeOfflineApi.updateTransaction(id, patch);
  },
  deleteTransaction: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/finance/transactions/${id}`, { method: 'DELETE' });
    return financeOfflineApi.deleteTransaction(id);
  },

  // ---------- Баланс ----------
  getBalance: async (): Promise<FinBalance> => {
    if (await checkMode()) return jsonReq('/api/finance/balance');
    return financeOfflineApi.getBalance();
  },
  setBalance: async (openingBalance: number): Promise<FinBalance> => {
    if (await checkMode()) return jsonReq('/api/finance/balance', { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ opening_balance: openingBalance }) });
    return financeOfflineApi.setBalance(openingBalance);
  },

  // ---------- Прогноз ----------
  forecast: async (targetDate: string, startDate?: string): Promise<FinForecast> => {
    if (await checkMode()) return jsonReq(`/api/finance/forecast${qs({ target_date: targetDate, start_date: startDate })}`);
    return financeOfflineApi.forecast(targetDate, startDate);
  },

  // ---------- Статистика ----------
  getStats: async (): Promise<FinStats> => {
    if (await checkMode()) return jsonReq('/api/finance/stats');
    return financeOfflineApi.stats();
  },
};
