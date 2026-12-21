import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, Eye, EyeOff, Lock, User, Hash, X, Sparkles } from 'lucide-react';
import { CinematicBackdrop } from './CinematicBackdrop';
import { apiPost } from '../lib/api';
import { SFX } from '../lib/sound';
import type { RoomState, SessionData } from '../types';

interface AuthScreenProps {
  session: SessionData;
  onAuthenticated: (nextSession: SessionData, state: RoomState) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ session, onAuthenticated }) => {
  const [step, setStep] = useState<'splash' | 'auth'>('splash');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState(session.name || '');
  const [password, setPassword] = useState('');
  const [room, setRoom] = useState(session.room || 'BAC2026');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const openAuth = (targetMode: 'login' | 'register') => {
    SFX.tick();
    setMode(targetMode);
    setError('');
    setStep('auth');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const cleanRoom = (room.trim() || 'BAC2026').toUpperCase();
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const data = await apiPost<{ token: string; playerId: string; state: RoomState }>(
        endpoint,
        { ...session, room: cleanRoom },
        { name: name.trim(), password, room: cleanRoom }
      );
      onAuthenticated(
        { room: cleanRoom, token: data.token, playerId: data.playerId, name: name.trim() },
        data.state
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de connexion');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh w-full items-center justify-center overflow-hidden px-4 py-8">
      <CinematicBackdrop />

      <AnimatePresence mode="wait">
        {step === 'splash' ? (
          <motion.div
            key="splash"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.28 }}
            className="relative z-10 flex min-h-[78dvh] w-full max-w-md flex-col items-center justify-between text-center"
          >
            <div className="mt-8 flex flex-col items-center">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-surface-900/80 px-3.5 py-1 text-xs font-medium text-indigo-300 backdrop-blur-md">
                <Sparkles className="h-3.5 w-3.5" />
                Duels temps réel
              </div>
              <h1 className="mt-5 text-5xl font-black tracking-tight text-white sm:text-6xl">
                PETIT BAC
              </h1>
              <p className="mt-3 max-w-xs text-sm leading-relaxed text-zinc-400">
                Une lettre, une liste, un bouton STOP. Défie tes amis en ligne avec correction automatique.
              </p>
            </div>

            <div className="flex w-full max-w-xs flex-col gap-3">
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 active:scale-[0.98]"
              >
                Jouer maintenant
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => openAuth('register')}
                className="inline-flex w-full items-center justify-center rounded-xl border border-zinc-800 bg-surface-900/80 px-5 py-3 text-sm font-medium text-zinc-200 backdrop-blur-md transition hover:border-zinc-700 hover:bg-surface-800 active:scale-[0.98]"
              >
                Créer un compte
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="auth"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.22 }}
            className="relative z-10 w-full max-w-sm rounded-2xl border border-zinc-800/90 bg-surface-900/90 p-6 shadow-2xl backdrop-blur-xl"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                Petit Bac
              </span>
              <button
                type="button"
                onClick={() => setStep('splash')}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
                aria-label="Retour"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <h2 className="mt-2 text-2xl font-bold tracking-tight text-white">
              {mode === 'login' ? 'Connexion' : 'Créer un compte'}
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              {mode === 'login'
                ? 'Retrouve ton classement et tes duels en ligne.'
                : 'Protège ton pseudo et rejoins le salon de tes amis.'}
            </p>

            {/* Segmented Mode Switch */}
            <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-surface-950 p-1">
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'login'
                    ? 'bg-surface-800 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Connexion
              </button>
              <button
                type="button"
                onClick={() => { setMode('register'); setError(''); }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'register'
                    ? 'bg-surface-800 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Inscription
              </button>
            </div>

            {error && (
              <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-300">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-400" htmlFor="auth-name">
                  Pseudo
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={24}
                    autoComplete="username"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Landry, Sarah..."
                    className="w-full rounded-xl border border-zinc-800 bg-surface-950 py-2.5 pl-9 pr-3 text-sm text-white placeholder-zinc-600 outline-none transition focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-400" htmlFor="auth-pass">
                  Mot de passe
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="auth-pass"
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={4}
                    maxLength={64}
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 4 caractères"
                    className="w-full rounded-xl border border-zinc-800 bg-surface-950 py-2.5 pl-9 pr-10 text-sm text-white placeholder-zinc-600 outline-none transition focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-300"
                    aria-label="Afficher le mot de passe"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-400" htmlFor="auth-room">
                  Code du salon
                </label>
                <div className="relative">
                  <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="auth-room"
                    type="text"
                    maxLength={16}
                    value={room}
                    onChange={(e) => setRoom(e.target.value.toUpperCase())}
                    placeholder="BAC2026"
                    className="w-full rounded-xl border border-zinc-800 bg-surface-950 py-2.5 pl-9 pr-3 text-sm font-medium uppercase tracking-wider text-white placeholder-zinc-600 outline-none transition focus:border-indigo-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-2 inline-flex w-full items-center justify-center rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:bg-indigo-400 active:scale-[0.98] disabled:opacity-50"
              >
                {loading
                  ? 'Chargement...'
                  : mode === 'login'
                    ? 'Se connecter'
                    : 'Créer mon compte'}
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
