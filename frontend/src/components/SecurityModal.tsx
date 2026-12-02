import React, { useEffect, useState } from 'react';
import { Lock, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { authApi } from '../auth';

export function SecurityModal({ onClose }: { onClose: () => void }) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [mode, setMode] = useState<'setup' | 'manage'>('setup');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [sessions, setSessions] = useState<{ created_at: string; expires_at: string; label: string }[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const st = await authApi.status();
      setConfigured(st.configured);
      setMode(st.configured ? 'manage' : 'setup');
      if (st.configured) {
        authApi.sessions().then((r) => setSessions(r.sessions)).catch(() => {});
      }
    } catch {
      setConfigured(null);
    }
  };
  useEffect(() => {
    load();
  }, []);

  const doSetup = async () => {
    setErr('');
    if (password.length < 4) return setErr('Пароль слишком короткий (минимум 4 символа).');
    if (password !== password2) return setErr('Пароли не совпадают.');
    setBusy(true);
    try {
      await authApi.setup(password);
      setMsg('Пароль установлен. Теперь он нужен на каждом устройстве, с которого заходишь.');
      setPassword('');
      setPassword2('');
      load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const doChange = async () => {
    setErr('');
    if (newPassword.length < 4) return setErr('Новый пароль слишком короткий.');
    setBusy(true);
    try {
      await authApi.changePassword(currentPassword, newPassword);
      setMsg('Пароль изменён. Все остальные устройства вышли из системы — зайдите на них заново новым паролем.');
      setCurrentPassword('');
      setNewPassword('');
      load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const doDisable = async () => {
    setErr('');
    if (!confirm('Отключить защиту паролем? Любой, кто знает адрес сервера, сможет открыть приложение.')) return;
    setBusy(true);
    try {
      await authApi.disable(currentPassword);
      setMsg('Защита отключена.');
      setCurrentPassword('');
      load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onMouseDown={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-[#161a22] border border-white/10 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#9ad1c9]" /> Защита доступа
          </h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-white/10 text-[#9aa3b2]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">
          {configured === null && <div className="text-sm text-[#6b7383]">Сервер недоступен — доступно только в режиме ПК.</div>}

          {configured === false && (
            <>
              <p className="text-xs text-[#9aa3b2] mb-4">
                Пока пароль не задан — сервер полностью открыт для всех, кто знает адрес (например в локальной сети).
                Задай пароль, если собираешься открывать доступ с телефона через интернет (VPN/Tailscale) — тогда без
                пароля никто чужой не попадёт, а на своих устройствах достаточно ввести его один раз.
              </p>
              <input
                type="password"
                placeholder="Новый пароль"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full mb-2 px-3 py-2 rounded-lg bg-[#0e1116] border border-white/10 text-sm text-[#e6e9ef] placeholder-[#5a6273] focus:outline-none focus:border-[#6fae8f]/60"
              />
              <input
                type="password"
                placeholder="Повтори пароль"
                value={password2}
                onChange={(e) => setPassword2(e.target.value)}
                className="w-full mb-3 px-3 py-2 rounded-lg bg-[#0e1116] border border-white/10 text-sm text-[#e6e9ef] placeholder-[#5a6273] focus:outline-none focus:border-[#6fae8f]/60"
              />
              <button onClick={doSetup} disabled={busy} className="w-full py-2 rounded-lg text-sm font-semibold bg-[#6fae8f] text-[#06110c] hover:brightness-110 disabled:opacity-50">
                Включить защиту паролем
              </button>
            </>
          )}

          {configured === true && (
            <>
              <div className="flex items-center gap-2 text-xs text-[#9ad1c9] mb-4">
                <ShieldCheck className="w-4 h-4" /> Защита включена
              </div>
              {sessions.length > 0 && (
                <div className="mb-4">
                  <div className="text-[11px] uppercase tracking-wide text-[#767f91] mb-1.5">Впущенные устройства ({sessions.length})</div>
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {sessions.map((s, i) => (
                      <div key={i} className="text-xs text-[#c3cad8] px-2.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/10 truncate">
                        {s.label || 'устройство'} · до {new Date(s.expires_at).toLocaleDateString('ru-RU')}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <input
                type="password"
                placeholder="Текущий пароль"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full mb-2 px-3 py-2 rounded-lg bg-[#0e1116] border border-white/10 text-sm text-[#e6e9ef] placeholder-[#5a6273] focus:outline-none focus:border-[#6fae8f]/60"
              />
              <input
                type="password"
                placeholder="Новый пароль (для смены)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full mb-3 px-3 py-2 rounded-lg bg-[#0e1116] border border-white/10 text-sm text-[#e6e9ef] placeholder-[#5a6273] focus:outline-none focus:border-[#6fae8f]/60"
              />
              <div className="flex gap-2">
                <button onClick={doChange} disabled={busy || !currentPassword || !newPassword} className="flex-1 py-2 rounded-lg text-sm font-semibold bg-[#6fae8f] text-[#06110c] hover:brightness-110 disabled:opacity-50">
                  Сменить пароль
                </button>
                <button onClick={doDisable} disabled={busy || !currentPassword} className="flex-1 py-2 rounded-lg text-sm font-semibold bg-white/10 text-white hover:bg-white/15 border border-white/10 disabled:opacity-50 flex items-center justify-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" /> Отключить
                </button>
              </div>
              <p className="text-[11px] text-[#5f6779] mt-3">Смена пароля разлогинивает все устройства — на них нужно будет войти заново новым паролем.</p>
            </>
          )}

          {msg && <div className="mt-3 text-xs text-[#9ad1c9]">{msg}</div>}
          {err && <div className="mt-3 text-xs text-red-400">{err}</div>}
        </div>
      </div>
    </div>
  );
}
