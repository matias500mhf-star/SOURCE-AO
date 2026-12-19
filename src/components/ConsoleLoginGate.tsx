/**
 * Internal Console Login Gate for Source AO by HMATIAS
 * Protects internal administration while keeping the client-facing Portal Preview open.
 */

import React, { useState } from 'react';
import { Lock, ArrowRight, Globe, AlertCircle, ShieldCheck } from 'lucide-react';

export interface ConsoleUser {
  id: string;
  username: string;
  email: string;
  role: string;
  displayName: string;
}

interface ConsoleLoginGateProps {
  onAuthenticated: (token: string, user: ConsoleUser) => void;
  onOpenPortal: () => void;
}

export default function ConsoleLoginGate({ onAuthenticated, onOpenPortal }: ConsoleLoginGateProps) {
  const [identifier, setIdentifier] = useState('matias_admin');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Introduza o utilizador e a palavra-passe.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.token) {
        setError(data.error || 'Credenciais inválidas.');
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setError('Erro de rede ao validar a sessão.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto h-12 w-12 rounded-xl bg-gradient-to-tr from-cyan-500 via-indigo-500 to-amber-500 flex items-center justify-center font-black text-slate-950 text-xl tracking-tighter">
            AO
          </div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            Consola Interna · HMATIAS Source AO
          </h1>
          <p className="text-xs text-slate-400">
            Acesso reservado à equipa comercial e técnica para gestão de RFQs, POs, 3-Way Matching e parceiros.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4 shadow-xl"
        >
          {error && (
            <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-800 text-xs text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Utilizador ou E-mail
            </label>
            <input
              type="text"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="matias_admin"
              className="w-full bg-slate-950 border border-slate-700 px-3.5 py-2.5 rounded-lg text-sm text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Palavra-passe
            </label>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full bg-slate-950 border border-slate-700 px-3.5 py-2.5 rounded-lg text-sm text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition"
          >
            <Lock className="w-4 h-4" />
            <span>{loading ? 'A validar sessão...' : 'Entrar na Consola'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Demo Admin: <code className="text-slate-200 font-mono">matias_admin</code></span>
            </span>
            <button
              type="button"
              onClick={() => {
                setIdentifier('matias_admin');
                setPassword('admin123');
                setError(null);
              }}
              className="text-cyan-400 hover:text-cyan-300 font-semibold"
            >
              Preencher Demo
            </button>
          </div>
        </form>

        <div className="text-center">
          <button
            type="button"
            onClick={onOpenPortal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold transition"
          >
            <Globe className="w-4 h-4" />
            <span>Abrir Portal Público do Cliente (Sem Login)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
