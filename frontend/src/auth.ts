// Защита доступа паролем (опционально) — общая для Читалки и Интересов.
// Пока пароль не задан на сервере, всё работает как раньше, без логина.

const TOKEN_KEY = 'chitalka_auth_token';
const AUTH_REQUIRED_EVENT = 'chitalka-auth-required';

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {}
}

export function clearToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

export function authHeaders(): Record<string, string> {
  const t = getToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

function notifyAuthRequired(): void {
  clearToken();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_REQUIRED_EVENT));
  }
}

export function onAuthRequired(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(AUTH_REQUIRED_EVENT, cb);
  return () => window.removeEventListener(AUTH_REQUIRED_EVENT, cb);
}

/** fetch wrapper that attaches the bearer token and reacts to 401s by
 * clearing the stale token and asking the UI to show the login screen again. */
export async function authFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = { ...(init.headers || {}), ...authHeaders() };
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401 && url.startsWith('/api/') && !url.startsWith('/api/auth/')) {
    notifyAuthRequired();
  }
  return res;
}

export const authApi = {
  status: async (): Promise<{ configured: boolean }> => {
    const res = await fetch('/api/auth/status');
    if (!res.ok) throw new Error('Сервер недоступен');
    return res.json();
  },
  setup: async (password: string): Promise<{ token: string }> => {
    const res = await fetch('/api/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.detail || 'Не удалось задать пароль');
    const data = await res.json();
    setToken(data.token);
    return data;
  },
  login: async (password: string, deviceLabel = ''): Promise<{ token: string }> => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, device_label: deviceLabel }),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.detail || 'Неверный пароль');
    const data = await res.json();
    setToken(data.token);
    return data;
  },
  changePassword: async (currentPassword: string, newPassword: string): Promise<void> => {
    const res = await authFetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.detail || 'Не удалось сменить пароль');
    const data = await res.json();
    setToken(data.token);
  },
  disable: async (currentPassword: string): Promise<void> => {
    const res = await authFetch('/api/auth/disable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password: currentPassword }),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.detail || 'Не удалось отключить защиту');
    clearToken();
  },
  logout: async (): Promise<void> => {
    await authFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    clearToken();
  },
  sessions: async (): Promise<{ sessions: { created_at: string; expires_at: string; label: string }[] }> => {
    const res = await authFetch('/api/auth/sessions');
    if (!res.ok) throw new Error('Не удалось получить список устройств');
    return res.json();
  },
  checkTokenValid: async (): Promise<boolean> => {
    const token = getToken();
    if (!token) return false;
    try {
      const res = await fetch('/api/auth/sessions', { headers: authHeaders() });
      return res.ok;
    } catch {
      return false;
    }
  },
};
