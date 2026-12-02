import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { authApi, onAuthRequired } from '../auth';

type GateState = 'loading' | 'open' | 'locked' | 'unlocked';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<GateState>('loading');
  const [reason, setReason] = useState<string>('');

  const check = async () => {
    try {
      const status = await authApi.status();
      if (!status.configured) {
        setState('open');
        return;
      }
      const valid = await authApi.checkTokenValid();
      setState(valid ? 'unlocked' : 'locked');
    } catch {
      // Server unreachable (standalone/offline mode, or no network) — the
      // app's own offline engines handle this gracefully, nothing to guard.
      setState('open');
    }
  };

  useEffect(() => {
    check();
    const off = onAuthRequired(() => {
      setReason('Сессия истекла или была сброшена — войдите снова.');
      setState('locked');
    });
    return off;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === 'loading') {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#0b0d12] text-[#6b7383] text-sm">
        Загрузка…
      </div>
    );
  }

  if (state === 'locked') {
    return <LoginScreen reason={reason} onSuccess={() => setState('unlocked')} />;
  }

  return <>{children}</>;
}

function LoginScreen({ reason, onSuccess }: { reason?: string; onSuccess: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setBusy(true);
    setError('');
    try {
      const label = typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 40) : '';
      await authApi.login(password, label);
      onSuccess();
    } catch (e: any) {
      setError(e.message || 'Не удалось войти');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-screen w-screen flex items-center justify-center bg-[#0b0d12] text-[#e6e9ef] px-4">
      <form onSubmit={submit} className="w-full max-w-sm p-7 rounded-3xl border border-white/10 bg-[#13161d] shadow-2xl">
        <div className="w-11 h-11 rounded-2xl bg-[#6fae8f]/15 border border-[#6fae8f]/30 flex items-center justify-center mb-4">
          <Lock className="w-5 h-5 text-[#6fae8f]" />
        </div>
        <h1 className="text-lg font-bold text-white mb-1">Это твоя личная система</h1>
        <p className="text-sm text-[#9aa3b2] mb-5">Введи пароль, чтобы попасть в Уклад — книги и базу знаний по интересам.</p>
        {reason && <div className="mb-3 text-xs text-[#e0c067]">{reason}</div>}
        <input
          type="password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Пароль"
          className="w-full px-3 py-2.5 rounded-xl bg-[#0e1116] border border-white/10 text-sm text-[#e6e9ef] placeholder-[#5a6273] focus:outline-none focus:border-[#6fae8f]/60 mb-3"
        />
        {error && <div className="text-xs text-red-400 mb-3">{error}</div>}
        <button
          type="submit"
          disabled={busy || !password}
          className="w-full py-2.5 rounded-xl text-sm font-semibold bg-[#6fae8f] text-[#06110c] hover:brightness-110 disabled:opacity-50"
        >
          {busy ? 'Входим…' : 'Войти'}
        </button>
        <div className="flex items-center gap-1.5 mt-4 text-[11px] text-[#5f6779]">
          <ShieldCheck className="w-3.5 h-3.5" /> Пароль задан тобой в настройках доступа на этом сервере.
        </div>
      </form>
    </div>
  );
}
