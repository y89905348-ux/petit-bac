import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Globe,
  Search,
  Shuffle,
  Check,
  Wand2,
  Trophy,
  RotateCcw,
  ShieldAlert,
  Clock,
  Target,
  Send
} from 'lucide-react';
import { toast } from 'sonner';
import { Avatar } from './Avatar';
import { ConfirmModal } from './ConfirmModal';
import { apiPost } from '../lib/api';
import { SFX } from '../lib/sound';
import { fireVictoryConfetti } from '../lib/confetti';
import type { DuelSummary, RoomState, SessionData } from '../types';

const AZERTY = [
  ['A', 'Z', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['Q', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'M'],
  ['W', 'X', 'C', 'V', 'B', 'N']
];

interface CountryDuelViewProps {
  duel: DuelSummary;
  state: RoomState;
  session: SessionData;
  onStateChange: (next: RoomState) => void;
  onClearReview: () => void;
}

export const CountryDuelView: React.FC<CountryDuelViewProps> = ({
  duel,
  state,
  session,
  onStateChange,
  onClearReview
}) => {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [confirmAbandonOpen, setConfirmAbandonOpen] = useState(false);
  const [guessOpen, setGuessOpen] = useState(false);
  const [countryAttempt, setCountryAttempt] = useState('');
  const [turnSecLeft, setTurnSecLeft] = useState<number | null>(null);
  const confettiRef = useRef<string | null>(null);
  const me = state.me!;
  const countries = state.countries || [];

  useEffect(() => {
    if (duel.status === 'review' && duel.winner?.id === me.id && confettiRef.current !== duel.id) {
      confettiRef.current = duel.id;
      fireVictoryConfetti();
    }
  }, [duel.status, duel.id, duel.winner?.id, me.id]);

  // Live 20s turn countdown
  const turnEndsAt = duel.countryDuel?.turnEndsAt || null;
  const turnDurationSec = duel.countryDuel?.turnDurationSec || 20;
  useEffect(() => {
    if (duel.status !== 'playing' || !turnEndsAt) {
      setTurnSecLeft(null);
      return;
    }
    const tick = () => {
      setTurnSecLeft(Math.max(0, (turnEndsAt - Date.now()) / 1000));
    };
    tick();
    const iv = window.setInterval(tick, 200);
    return () => window.clearInterval(iv);
  }, [duel.status, turnEndsAt]);

  // Close guess input if turn switches away
  useEffect(() => {
    if (!duel.countryDuel?.isMyTurn) setGuessOpen(false);
  }, [duel.countryDuel?.isMyTurn]);

  const filteredCountries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter((c) => c.toLowerCase().includes(q));
  }, [countries, query]);

  // --- PHASE 1: PICK SECRET COUNTRY ---
  if (duel.status === 'picking') {
    const info = duel.countryDuel!;

    const pickCountry = async (country: string) => {
      setBusy(true);
      try {
        const data = await apiPost('/api/duel/country/pick', session, { duelId: duel.id, country });
        SFX.land();
        onStateChange(data.state);
        toast.success(`Pays secret verrouillé : ${country}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Erreur');
      } finally {
        setBusy(false);
      }
    };

    const pickRandom = () => {
      if (!countries.length) return;
      pickCountry(countries[Math.floor(Math.random() * countries.length)]);
    };

    return (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
        <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-b from-indigo-500/15 to-surface-900 p-5 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300">
            <Globe className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-lg font-bold text-white">Duel Pays #{duel.number}</h2>
          <p className="mt-1 text-xs text-zinc-400">
            Choisis secrètement un pays que <strong className="text-zinc-200">{info.opponentName}</strong> devra reconstruire en 7 erreurs max.
          </p>
        </div>

        {info.myCountry ? (
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300">
              <Check className="h-3.5 w-3.5" /> Ton pays secret : {info.myCountry}
            </div>
            <p className="mt-3 text-xs text-zinc-400">
              En attente que <strong className="text-zinc-200">{info.opponentName}</strong> choisisse son pays...
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                try {
                  const data = await apiPost('/api/duel/cancel', session, { duelId: duel.id });
                  onStateChange(data.state);
                  toast('Duel annulé');
                } catch (err) { toast.error(err instanceof Error ? err.message : 'Erreur'); }
              }}
              className="mt-4 rounded-xl border border-zinc-700 bg-surface-950 px-4 py-2 text-xs font-semibold text-rose-300 hover:border-rose-500/50 hover:bg-rose-500/10"
            >
              Annuler le duel
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-zinc-800 bg-surface-900 p-4">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Rechercher un pays (ex: Portugal, Sénégal...)"
                  className="w-full rounded-xl border border-zinc-800 bg-surface-950 py-2.5 pl-9 pr-3 text-sm text-white placeholder-zinc-600 outline-none focus:border-indigo-500"
                />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={pickRandom}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-surface-950 px-3 text-xs font-semibold text-zinc-200 hover:border-indigo-500"
                title="Pays aléatoire"
              >
                <Shuffle className="h-4 w-4 text-indigo-400" />
              </button>
            </div>

            <div className="mt-3 grid max-h-72 grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3">
              {filteredCountries.map((country) => (
                <button
                  key={country}
                  type="button"
                  disabled={busy}
                  onClick={() => pickCountry(country)}
                  className="rounded-xl border border-zinc-800/80 bg-surface-950 px-3 py-2 text-left text-xs font-medium text-zinc-200 transition hover:border-indigo-500 hover:bg-indigo-500/10 hover:text-white"
                >
                  {country}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                try {
                  const data = await apiPost('/api/duel/cancel', session, { duelId: duel.id });
                  onStateChange(data.state);
                  toast('Duel annulé');
                } catch (err) { toast.error(err instanceof Error ? err.message : 'Erreur'); }
              }}
              className="mt-3 w-full rounded-xl border border-zinc-800 py-2 text-xs font-medium text-zinc-400 hover:border-rose-500/40 hover:text-rose-300"
            >
              Annuler et revenir à l'accueil
            </button>
          </div>
        )}
      </motion.div>
    );
  }

  // --- PHASE 2: TURN-BY-TURN LETTER GUESSING (7 ERRORS MAX) ---
  if (duel.status === 'playing' && duel.countryDuel) {
    const info = duel.countryDuel;
    const maxErr = info.maxErrors || 7;
    const inv = me.inventory || { autofill: 0, double: 0, extra_time: 0 };

    const guessLetter = async (letter: string) => {
      if (!info.isMyTurn || busy || info.myGuessed.includes(letter)) return;
      setBusy(true);
      try {
        const data = await apiPost<{ hit: boolean; state: RoomState }>(
          '/api/duel/country/guess',
          session,
          { duelId: duel.id, letter }
        );
        if (data.hit) {
          SFX.land();
          toast.success(`Lettre ${letter} présente !`);
        } else {
          SFX.stop();
          setShakeKey((k) => k + 1);
          toast.error(`Pas de ${letter}`);
        }
        onStateChange(data.state);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Erreur');
      } finally {
        setBusy(false);
      }
    };

    const useHint = async () => {
      setBusy(true);
      try {
        const data = await apiPost<{ word?: string; state: RoomState }>(
          '/api/duel/powerup',
          session,
          { duelId: duel.id, type: 'autofill' }
        );
        SFX.land();
        if (data.word) toast.success(`Indice : lettre ${data.word} révélée !`);
        onStateChange(data.state);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Erreur');
      } finally {
        setBusy(false);
      }
    };

    const submitFullCountry = async (e: React.FormEvent) => {
      e.preventDefault();
      const attempt = countryAttempt.trim();
      if (!attempt || !info.isMyTurn || busy) return;
      setBusy(true);
      try {
        const data = await apiPost<{ hit: boolean; bonusPts?: number; bonusCredits?: number; state: RoomState }>(
          '/api/duel/country/guess-country',
          session,
          { duelId: duel.id, country: attempt }
        );
        setCountryAttempt('');
        setGuessOpen(false);
        if (data.hit) {
          SFX.win();
          toast.success(`Coup de Maître ! +${data.bonusPts || 40} pts & +${data.bonusCredits || 30} crédits !`);
        } else {
          SFX.stop();
          setShakeKey((k) => k + 1);
          toast.error(`Raté ! "${attempt}" n'est pas le bon pays (+3 erreurs)`);
        }
        onStateChange(data.state);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Erreur');
      } finally {
        setBusy(false);
      }
    };

    const turnPct =
      turnSecLeft !== null ? Math.min(100, Math.max(0, (turnSecLeft / Math.max(1, turnDurationSec)) * 100)) : 100;
    const isUrgent = turnSecLeft !== null && turnSecLeft <= 5;

    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
        {/* Turn & Match Header with error-shake */}
        <motion.div
          key={shakeKey}
          animate={shakeKey > 0 ? { x: [0, -8, 8, -5, 5, 0] } : undefined}
          transition={{ duration: 0.35 }}
          className="rounded-2xl border border-zinc-800 bg-surface-900 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-indigo-400" />
              <span className="text-sm font-semibold text-white">Duel Pays #{duel.number}</span>
            </div>
            <div className="flex items-center gap-2">
              {turnSecLeft !== null && (
                <motion.span
                  animate={isUrgent ? { scale: [1, 1.12, 1] } : { scale: 1 }}
                  transition={isUrgent ? { repeat: Infinity, duration: 0.65 } : undefined}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${
                    isUrgent
                      ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/50'
                      : 'bg-zinc-800 text-zinc-200'
                  }`}
                >
                  <Clock className="h-3 w-3" />
                  {Math.ceil(turnSecLeft)}s
                </motion.span>
              )}
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  info.isMyTurn
                    ? 'bg-indigo-500 text-white shadow-md shadow-indigo-500/30'
                    : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                {info.isMyTurn ? "C'est ton tour" : `Tour de ${info.opponentName}`}
              </span>
            </div>
          </div>

          {/* 20s Turn Progress Bar */}
          {turnSecLeft !== null && (
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  isUrgent ? 'bg-rose-500' : info.isMyTurn ? 'bg-indigo-500' : 'bg-zinc-500'
                }`}
                style={{ width: `${turnPct}%` }}
              />
            </div>
          )}

          {/* 7-Error Gauge */}
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1 font-medium text-zinc-400">
                <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                Tes erreurs
              </span>
              <span className="font-bold tabular-nums text-zinc-200">
                {info.myErrors} / {maxErr}
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: maxErr }, (_, i) => (
                <div
                  key={i}
                  className={`h-2 rounded-full transition-colors ${
                    i < info.myErrors ? 'bg-rose-500' : 'bg-zinc-800'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Masked Opponent Country Tiles with 3D Flip on Reveal */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5 py-2">
            {info.maskedOpponentCountry.map((ch, idx) => (
              <motion.div
                key={`${idx}-${ch ? 'open' : 'closed'}`}
                initial={ch ? { rotateX: -90, scale: 0.8, opacity: 0 } : false}
                animate={{ rotateX: 0, scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                className={`flex h-11 w-9 items-center justify-center rounded-xl border text-lg font-black uppercase ${
                  ch
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200 shadow-sm shadow-emerald-500/20'
                    : 'border-zinc-800 bg-surface-950 text-zinc-700'
                }`}
              >
                {ch || ''}
              </motion.div>
            ))}
          </div>
          <p className="text-center text-[11px] text-zinc-500">
            Pays secret de <strong className="text-zinc-300">{info.opponentName}</strong> ({info.maskedOpponentCountry.length} lettres)
          </p>
        </motion.div>

        {/* Opponent Live Status + Indice Power-up */}
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-zinc-800/80 bg-surface-900 px-3.5 py-2.5 text-xs">
          <div className="text-zinc-400">
            Ton pays (<strong className="text-zinc-200">{info.myCountry}</strong>) · Adversaire :{' '}
            <strong className="text-zinc-200">
              {info.oppProgress.found}/{info.oppProgress.total}
            </strong>{' '}
            ({info.oppErrors}/{maxErr} err.)
          </div>
          <button
            type="button"
            disabled={inv.autofill <= 0 || busy}
            onClick={useHint}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-300 transition hover:bg-indigo-500/25 disabled:opacity-35"
          >
            <Wand2 className="h-3.5 w-3.5" />
            Indice ({inv.autofill})
          </button>
        </div>

        {/* Free-Text Full Country Guess (Risk-Reward: +40 pts / +30 cr or +3 errors) */}
        <div className="rounded-2xl border border-zinc-800/90 bg-surface-900 p-3">
          {!guessOpen ? (
            <button
              type="button"
              disabled={!info.isMyTurn || busy}
              onClick={() => setGuessOpen(true)}
              className="flex w-full items-center justify-between rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-left transition hover:bg-amber-500/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <div className="flex items-center gap-2.5">
                <Target className="h-4 w-4 text-amber-400" />
                <div>
                  <div className="text-xs font-bold text-amber-200">Tenter le pays entier</div>
                  <div className="text-[10px] text-amber-300/75">
                    +40 pts & +30 crédits si juste · +3 erreurs si raté
                  </div>
                </div>
              </div>
              <span className="rounded-lg bg-amber-500/20 px-2 py-1 text-[11px] font-bold text-amber-300">
                Tenter
              </span>
            </button>
          ) : (
            <form onSubmit={submitFullCountry} className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-amber-300">
                  Écris le pays de tête (zéro suggestion)
                </span>
                <button
                  type="button"
                  onClick={() => { setGuessOpen(false); setCountryAttempt(''); }}
                  className="text-zinc-400 hover:text-white"
                >
                  Annuler
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  autoFocus
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={40}
                  value={countryAttempt}
                  onChange={(e) => setCountryAttempt(e.target.value)}
                  placeholder="Nom exact du pays..."
                  className="flex-1 rounded-xl border border-amber-500/40 bg-surface-950 px-3 py-2.5 text-sm text-white placeholder-zinc-600 outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  disabled={!countryAttempt.trim() || busy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                  Valider
                </button>
              </div>
              <p className="text-[10px] text-zinc-500">
                Attention : une mauvaise réponse coûte immédiatement <strong className="text-rose-400">+3 erreurs</strong> sur tes 7.
              </p>
            </form>
          )}
        </div>

        {/* AZERTY Keyboard */}
        <div className="rounded-2xl border border-zinc-800/90 bg-surface-900 p-3">
          <div className="space-y-1.5">
            {AZERTY.map((row, rIdx) => (
              <div key={rIdx} className="flex justify-center gap-1">
                {row.map((letter) => {
                  const isHit = info.myHits.includes(letter);
                  const isMiss = info.myMisses.includes(letter);
                  const used = isHit || isMiss;
                  return (
                    <button
                      key={letter}
                      type="button"
                      disabled={!info.isMyTurn || used || busy}
                      onClick={() => guessLetter(letter)}
                      className={`flex h-11 flex-1 max-w-[36px] items-center justify-center rounded-lg text-sm font-bold transition active:scale-95 ${
                        isHit
                          ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-500/50'
                          : isMiss
                            ? 'bg-rose-500/15 text-rose-400/60 line-through'
                            : info.isMyTurn
                              ? 'bg-surface-950 text-zinc-100 ring-1 ring-zinc-800 hover:bg-indigo-500 hover:text-white'
                              : 'bg-surface-950/60 text-zinc-600'
                      }`}
                    >
                      {letter}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirmAbandonOpen(true)}
          className="w-full py-2 text-center text-xs font-medium text-zinc-500 hover:text-rose-400"
        >
          Abandonner le duel
        </button>

        <ConfirmModal
          open={confirmAbandonOpen}
          title="Abandonner ce Duel Pays ?"
          description="Attention : tu perdras 30 points (-30 pts) et la victoire sera attribuée à ton adversaire."
          confirmLabel="Abandonner (-30 pts)"
          onCancel={() => setConfirmAbandonOpen(false)}
          onConfirm={async () => {
            setConfirmAbandonOpen(false);
            try {
              const data = await apiPost('/api/duel/forfeit', session, { duelId: duel.id });
              onStateChange(data.state);
            } catch (err) {
              toast.error(err instanceof Error ? err.message : 'Erreur');
            }
          }}
        />
      </motion.div>
    );
  }

  // --- PHASE 3: REVIEW / RESULT ---
  const winner = duel.winner;
  const handleRematch = async () => {
    const oppIds = duel.participantIds.filter((id) => id !== me.id);
    if (!oppIds.length) { onClearReview(); return; }
    try {
      const data = await apiPost('/api/duel/challenge', session, { mode: 'country', targetIds: oppIds });
      onStateChange(data.state);
      onClearReview();
      toast.success('Revanche Duel Pays envoyée');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur');
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      <div className="rounded-2xl border border-zinc-800 bg-gradient-to-b from-indigo-500/15 to-surface-900 p-5 text-center">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
          <Trophy className="h-3.5 w-3.5" />
          Duel Pays #{duel.number}
        </div>
        {winner && (
          <div className="mt-4 flex flex-col items-center">
            <Avatar name={winner.name} size="lg" />
            <h2 className="mt-3 text-xl font-bold text-white">{winner.name} remporte le duel</h2>
            <p className="mt-1 text-xs text-zinc-400">
              {duel.countryEndReason === 'direct_guess'
                ? 'Coup de Maître ! Pays deviné directement (+40 pts · +30 crédits)'
                : duel.countryEndReason === 'max_errors'
                  ? 'Adversaire éliminé (7 erreurs atteintes)'
                  : duel.countryEndReason === 'forfeit'
                    ? 'Victoire par abandon'
                    : 'Pays adverse reconstruit en premier'}
            </p>
          </div>
        )}
        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={handleRematch}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400"
          >
            <RotateCcw className="h-4 w-4" />
            Revanche
          </button>
          <button
            type="button"
            onClick={onClearReview}
            className="inline-flex items-center justify-center rounded-xl border border-zinc-800 bg-surface-950 px-4 py-2.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800"
          >
            Salon
          </button>
        </div>
      </div>

      {/* Revealed Countries */}
      <div className="rounded-2xl border border-zinc-800/80 bg-surface-900 p-4">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Pays secrets révélés
        </h3>
        <div className="space-y-2">
          {duel.ranking.map((p, idx) => (
            <div
              key={p.id}
              className="flex items-center justify-between rounded-xl border border-zinc-800/70 bg-surface-950 px-3 py-2.5"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-5 text-xs font-bold text-zinc-500">#{idx + 1}</span>
                <Avatar name={p.name} size="sm" />
                <div>
                  <div className="text-sm font-semibold text-zinc-100">{p.name}</div>
                  <div className="text-xs text-indigo-300">
                    Pays : <strong>{duel.revealedCountries?.[p.id] || '—'}</strong>
                  </div>
                </div>
              </div>
              <span className="text-sm font-bold tabular-nums text-emerald-400">+{p.score} pts</span>
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
};
