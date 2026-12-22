import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Swords,
  Clock,
  Check,
  X,
  Plus,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Share2,
  RotateCcw,
  StopCircle,
  Sparkles,
  Link2,
  Trophy,
  Zap,
  Wand2,
  Timer,
  Coins,
  Radio,
  Eye,
  MessageSquare,
  Search,
  Globe2,
  Grid2X2,
  Crown
} from 'lucide-react';
import { toast } from 'sonner';
import { Avatar } from './Avatar';
import { CountryDuelView } from './CountryDuelView';
import { CheckersDuelView } from './CheckersDuelView';
import { ConfirmModal } from './ConfirmModal';
import { apiPost, formatTimer, normalizeWord } from '../lib/api';
import { SFX } from '../lib/sound';
import { fireVictoryConfetti } from '../lib/confetti';
import type { DuelSummary, RoomState, SessionData } from '../types';

interface PlayViewProps {
  state: RoomState;
  session: SessionData;
  reviewDuelId: string | null;
  onClearReview: () => void;
  onStateChange: (next: RoomState) => void;
  onShareLink: () => void;
  onStopTriggered: (duelId: string, answers: Record<string, string>, force: boolean) => Promise<void>;
  liveAnswersRef: React.MutableRefObject<Record<string, string>>;
}

const TIMER_OPTS = [
  { v: 0, label: 'Libre' },
  { v: 60, label: '1 min' },
  { v: 90, label: '1m30' },
  { v: 120, label: '2 min' },
  { v: 180, label: '3 min' }
];

export const PlayView: React.FC<PlayViewProps> = ({
  state,
  session,
  reviewDuelId,
  onClearReview,
  onStateChange,
  onShareLink,
  onStopTriggered,
  liveAnswersRef
}) => {
  const [duelMode, setDuelMode] = useState<'bac' | 'country' | 'checkers'>('bac');
  const [selectedTargets, setSelectedTargets] = useState<string[]>([]);
  const [playerFilter, setPlayerFilter] = useState<'all' | 'online'>('all');
  const [playerSearch, setPlayerSearch] = useState('');
  const [spectatingId, setSpectatingId] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [customCat, setCustomCat] = useState('');
  const [confirmAbandonOpen, setConfirmAbandonOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [selectedReviewCat, setSelectedReviewCat] = useState<string | null>(null);
  const [localAnswers, setLocalAnswers] = useState<Record<string, string>>({});
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [animatedScore, setAnimatedScore] = useState(0);
  const draftTimerRef = useRef<number | null>(null);
  const confettiDuelRef = useRef<string | null>(null);

  const me = state.me!;
  const activeDuel = state.activeDuel;
  const reviewDuel: DuelSummary | null = useMemo(
    () => (reviewDuelId ? state.duelsHistory.find((d) => d.id === reviewDuelId) || null : null),
    [reviewDuelId, state.duelsHistory]
  );

  useEffect(() => {
    if (!reviewDuel || reviewDuel.mode === 'country') return;
    const targetScore = reviewDuel.winner?.score || 0;
    if (reviewDuel.winner?.id === me.id && confettiDuelRef.current !== reviewDuel.id) {
      confettiDuelRef.current = reviewDuel.id;
      fireVictoryConfetti();
    }
    if (targetScore <= 0) { setAnimatedScore(0); return; }
    let cur = 0;
    const step = Math.max(1, Math.ceil(targetScore / 22));
    const iv = window.setInterval(() => {
      cur = Math.min(targetScore, cur + step);
      setAnimatedScore(cur);
      if (cur >= targetScore) window.clearInterval(iv);
    }, 24);
    return () => window.clearInterval(iv);
  }, [reviewDuel?.id, me.id]);

  useEffect(() => {
    if (activeDuel?.id) {
      const initial = activeDuel.myAnswers || {};
      setLocalAnswers(initial);
      liveAnswersRef.current = initial;
    }
  }, [activeDuel?.id]);

  useEffect(() => {
    if (!activeDuel || activeDuel.status !== 'playing' || !activeDuel.endsAt) {
      setSecondsLeft(null);
      return;
    }
    const tick = () => {
      const left = Math.max(0, (activeDuel.endsAt! - Date.now()) / 1000);
      setSecondsLeft(left);
    };
    tick();
    const iv = window.setInterval(tick, 400);
    return () => window.clearInterval(iv);
  }, [activeDuel?.id, activeDuel?.status, activeDuel?.endsAt]);

  const sendReaction = async (label: string) => {
    try {
      await apiPost('/api/reaction', session, { label });
      SFX.tick();
    } catch {}
  };

  // --- ROUTE CHECKERS DUEL (PLAYING / REVIEW) ---
  if (activeDuel && activeDuel.mode === 'checkers') {
    return (
      <CheckersDuelView
        duel={activeDuel}
        state={state}
        session={session}
        onStateChange={onStateChange}
        onClearReview={onClearReview}
      />
    );
  }
  if (reviewDuel && reviewDuel.mode === 'checkers') {
    return (
      <CheckersDuelView
        duel={reviewDuel}
        state={state}
        session={session}
        onStateChange={onStateChange}
        onClearReview={onClearReview}
      />
    );
  }

  // --- ROUTE COUNTRY DUEL (PICKING / PLAYING / REVIEW) ---
  if (activeDuel && activeDuel.mode === 'country') {
    return (
      <CountryDuelView
        duel={activeDuel}
        state={state}
        session={session}
        onStateChange={onStateChange}
        onClearReview={onClearReview}
      />
    );
  }
  if (reviewDuel && reviewDuel.mode === 'country') {
    return (
      <CountryDuelView
        duel={reviewDuel}
        state={state}
        session={session}
        onStateChange={onStateChange}
        onClearReview={onClearReview}
      />
    );
  }

  // --- MODE 1: ACTIVE DUEL FORM + POWER-UP BAR ---
  if (activeDuel && activeDuel.status === 'playing') {
    const letter = activeDuel.letter || 'A';
    const validCount = activeDuel.categories.filter((c) =>
      normalizeWord(localAnswers[c.id] || '').startsWith(letter)
    ).length;
    const allDone = validCount === activeDuel.categories.length;
    const pct = Math.round((validCount / Math.max(1, activeDuel.categories.length)) * 100);
    const inv = me.inventory || { autofill: 0, double: 0, extra_time: 0 };
    const doubleActive = Boolean(activeDuel.myActivePowerups?.double);

    const handleInput = (catId: string, val: string) => {
      const next = { ...localAnswers, [catId]: val };
      setLocalAnswers(next);
      liveAnswersRef.current = next;
      if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = window.setTimeout(() => {
        apiPost('/api/duel/draft', session, { duelId: activeDuel.id, answers: next }).catch(() => {});
      }, 700);
    };

    const usePowerup = async (type: 'autofill' | 'double' | 'extra_time') => {
      try {
        // Sync latest typed words before autofill so we don't overwrite a filled field
        if (type === 'autofill') {
          await apiPost('/api/duel/draft', session, { duelId: activeDuel.id, answers: localAnswers });
        }
        const data = await apiPost<{ state: RoomState; categoryId?: string; word?: string }>(
          '/api/duel/powerup',
          session,
          { duelId: activeDuel.id, type }
        );
        SFX.land();
        if (type === 'autofill' && data.categoryId && data.word) {
          const next = { ...localAnswers, [data.categoryId]: data.word };
          setLocalAnswers(next);
          liveAnswersRef.current = next;
          toast.success(`Auto-Remplir : "${data.word}" ajouté`);
        } else if (type === 'double') {
          toast.success('Double ×2 activé sur tes 2 meilleures réponses');
        } else if (type === 'extra_time') {
          toast.success('+20 secondes ajoutées au chronomètre');
        }
        onStateChange(data.state);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Erreur bonus');
      }
    };

    return (
      <div className="pb-28">
        {/* Sticky Letter & Progress Header */}
        <div className="sticky top-14 z-20 mb-3 rounded-2xl border border-zinc-800 bg-surface-900/95 p-3.5 shadow-xl backdrop-blur-md">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-500 text-2xl font-black text-white shadow-md shadow-indigo-500/30">
              {letter}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white">
                  Duel #{activeDuel.number} · Lettre {letter}
                </span>
                {secondsLeft !== null && (
                  <motion.span
                    animate={secondsLeft <= 15 ? { scale: [1, 1.12, 1] } : { scale: 1 }}
                    transition={secondsLeft <= 15 ? { repeat: Infinity, duration: 0.7 } : undefined}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                      secondsLeft <= 15
                        ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/50'
                        : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    <Clock className="h-3 w-3" />
                    {formatTimer(secondsLeft)}
                  </motion.span>
                )}
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all duration-200"
                  style={{ width: `${pct}%` }}
                />
              </div>
              {activeDuel.progress && (
                <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto">
                  {activeDuel.progress.map((p) => (
                    <span
                      key={p.id}
                      className="shrink-0 rounded-md bg-surface-950 px-2 py-0.5 text-[11px] font-medium text-zinc-400"
                    >
                      {p.name} · <strong className="text-zinc-200">{p.filled}/{p.total}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* In-Duel Tactical Power-Up Bar */}
          <div className="mt-3 grid grid-cols-3 gap-1.5 border-t border-zinc-800/80 pt-2.5">
            <button
              type="button"
              disabled={inv.autofill <= 0}
              onClick={() => usePowerup('autofill')}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-surface-950 px-2 py-1.5 text-[11px] font-semibold text-zinc-200 transition hover:border-indigo-500/50 disabled:opacity-35"
            >
              <Wand2 className="h-3.5 w-3.5 text-indigo-400" />
              <span>Indice</span>
              <span className="rounded bg-zinc-800 px-1 text-[10px] text-zinc-400">{inv.autofill}</span>
            </button>
            <button
              type="button"
              disabled={inv.double <= 0 || doubleActive}
              onClick={() => usePowerup('double')}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition disabled:opacity-45 ${
                doubleActive
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                  : 'border-zinc-800 bg-surface-950 text-zinc-200 hover:border-amber-500/50'
              }`}
            >
              <Zap className="h-3.5 w-3.5 text-amber-400" />
              <span>{doubleActive ? '×2 Actif' : 'Double ×2'}</span>
              {!doubleActive && <span className="rounded bg-zinc-800 px-1 text-[10px] text-zinc-400">{inv.double}</span>}
            </button>
            <button
              type="button"
              disabled={inv.extra_time <= 0 || !activeDuel.endsAt}
              onClick={() => usePowerup('extra_time')}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-surface-950 px-2 py-1.5 text-[11px] font-semibold text-zinc-200 transition hover:border-emerald-500/50 disabled:opacity-35"
            >
              <Timer className="h-3.5 w-3.5 text-emerald-400" />
              <span>+20s</span>
              <span className="rounded bg-zinc-800 px-1 text-[10px] text-zinc-400">{inv.extra_time}</span>
            </button>
          </div>
        </div>

        {/* Category Inputs with Fast Enter-to-Next Mobile Navigation */}
        <div className="space-y-2.5 rounded-2xl border border-zinc-800/80 bg-surface-900 p-4">
          {activeDuel.categories.map((cat, idx) => {
            const val = localAnswers[cat.id] || '';
            const norm = normalizeWord(val);
            const isValid = Boolean(norm && norm.startsWith(letter));
            const isWrong = Boolean(norm && !norm.startsWith(letter));
            const isLast = idx === activeDuel.categories.length - 1;
            const focusNext = () => {
              const cats = activeDuel.categories;
              const nextEmpty = cats.slice(idx + 1).find((c) => !normalizeWord(localAnswers[c.id] || '').startsWith(letter));
              const nextCat = nextEmpty || cats[idx + 1];
              if (nextCat) {
                const el = document.getElementById(`cat-${nextCat.id}`);
                if (el) {
                  el.focus();
                  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
              } else {
                (document.activeElement as HTMLElement | null)?.blur();
              }
            };
            return (
              <div key={cat.id}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label htmlFor={`cat-${cat.id}`} className="font-medium text-zinc-300">
                    {cat.label}
                  </label>
                  {isValid && (
                    <motion.span
                      initial={{ scale: 0.6, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                      className="inline-flex items-center gap-0.5 font-medium text-emerald-400"
                    >
                      <Check className="h-3.5 w-3.5" /> Valide
                    </motion.span>
                  )}
                  {isWrong && (
                    <span className="font-medium text-rose-400">Doit commencer par {letter}</span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id={`cat-${cat.id}`}
                    type="text"
                    maxLength={60}
                    autoComplete="off"
                    enterKeyHint={isLast ? 'done' : 'next'}
                    value={val}
                    onChange={(e) => handleInput(cat.id, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        focusNext();
                      }
                    }}
                    placeholder={`${letter}...`}
                    className={`w-full rounded-xl border bg-surface-950 px-3.5 py-2.5 pr-9 text-sm text-white placeholder-zinc-600 outline-none transition ${
                      isValid
                        ? 'border-emerald-500/50 focus:border-emerald-400'
                        : isWrong
                          ? 'border-rose-500/60 focus:border-rose-400'
                          : 'border-zinc-800 focus:border-indigo-500'
                    }`}
                  />
                  {val && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => handleInput(cat.id, '')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-500 hover:text-zinc-200"
                      aria-label="Effacer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Floating STOP Dock */}
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-lg border-t border-zinc-800/90 bg-surface-950/95 px-4 py-3 backdrop-blur-xl">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => onStopTriggered(activeDuel.id, localAnswers, false)}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-bold text-white transition ${
              allDone
                ? 'btn-shine stop-ready-pulse bg-rose-500 shadow-lg shadow-rose-500/40 hover:bg-rose-400'
                : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
            }`}
          >
            <StopCircle className="h-4 w-4" />
            {allDone
              ? "STOP — J'ai terminé"
              : `STOP (${validCount}/${activeDuel.categories.length} valides)`}
          </motion.button>
          <div className="mt-1.5 flex items-center justify-between px-1">
            <button
              type="button"
              onClick={() => onStopTriggered(activeDuel.id, localAnswers, true)}
              className="text-xs text-zinc-500 underline-offset-2 hover:text-zinc-300 hover:underline"
            >
              Arrêter même si incomplet
            </button>
            <button
              type="button"
              onClick={() => setConfirmAbandonOpen(true)}
              className="text-xs font-medium text-rose-400/80 hover:text-rose-300"
            >
              Abandonner
            </button>
          </div>
        </div>

        <ConfirmModal
          open={confirmAbandonOpen}
          title="Abandonner ce duel ?"
          description="Attention : tu perdras 30 points (-30 pts) et ton adversaire remportera la partie par forfait."
          confirmLabel="Abandonner (-30 pts)"
          onCancel={() => setConfirmAbandonOpen(false)}
          onConfirm={async () => {
            setConfirmAbandonOpen(false);
            try {
              const data = await apiPost('/api/duel/forfeit', session, { duelId: activeDuel.id });
              onStateChange(data.state);
              toast('Duel abandonné (-30 pts)');
            } catch (err) {
              toast.error(err instanceof Error ? err.message : 'Erreur');
            }
          }}
        />
      </div>
    );
  }

  // --- MODE 2: DUEL REVIEW ---
  if (reviewDuel) {
    const winner = reviewDuel.winner;
    const activeCatId =
      selectedReviewCat && reviewDuel.categories.some((c) => c.id === selectedReviewCat)
        ? selectedReviewCat
        : reviewDuel.categories[0]?.id || null;
    const activeCat = reviewDuel.categories.find((c) => c.id === activeCatId);

    const handleRematch = async () => {
      const oppIds = reviewDuel.participantIds.filter((id) => id !== me.id);
      if (!oppIds.length) { onClearReview(); return; }
      try {
        const data = await apiPost('/api/duel/challenge', session, { targetIds: oppIds });
        onStateChange(data.state);
        onClearReview();
        toast.success('Revanche envoyée');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Erreur');
      }
    };

    const handleShareResult = () => {
      const lines = [
        `Petit Bac — Duel #${reviewDuel.number} (Lettre ${reviewDuel.letter})`,
        ...reviewDuel.ranking.map((p, i) => `#${i + 1} ${p.name} : ${p.score} pts`),
        '',
        `Rejoins le salon : ${window.location.origin}/?room=${encodeURIComponent(state.roomCode)}`
      ];
      const text = lines.join('\n');
      if (navigator.share) { navigator.share({ title: 'Petit Bac', text }).catch(() => {}); return; }
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    };

    return (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
        <div className="rounded-2xl border border-zinc-800 bg-gradient-to-b from-indigo-500/15 to-surface-900 p-5 text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
            <Trophy className="h-3.5 w-3.5" />
            Duel #{reviewDuel.number} · Lettre {reviewDuel.letter}
            {reviewDuel.aiChecked && ' · Vérifié IA'}
          </div>
          {winner && (
            <motion.div
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 360, damping: 18 }}
              className="mt-4 flex flex-col items-center"
            >
              <div className="rounded-full p-1 ring-2 ring-amber-400/60 shadow-lg shadow-amber-500/20">
                <Avatar name={winner.name} size="lg" />
              </div>
              <h2 className="mt-3 text-xl font-bold text-white">{winner.name} remporte le duel</h2>
              <p className="mt-1 text-xs text-zinc-400">
                {reviewDuel.stoppedReason === 'forfeit'
                  ? `Victoire par abandon (${reviewDuel.stoppedByName} : -30 pts)`
                  : reviewDuel.stoppedReason === 'timeout'
                    ? 'Fin au chronomètre'
                    : `STOP déclenché par ${reviewDuel.stoppedByName}`}{' '}
                · <strong className="font-mono text-indigo-300">{animatedScore} pts</strong>
              </p>
            </motion.div>
          )}
          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleRematch}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 active:scale-[0.98]"
            >
              <RotateCcw className="h-4 w-4" />
              Revanche
            </button>
            <button
              type="button"
              onClick={onClearReview}
              className="inline-flex items-center justify-center rounded-xl border border-zinc-700 bg-surface-950 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:bg-zinc-800 active:scale-[0.98]"
            >
              Accueil
            </button>
          </div>
          <button
            type="button"
            onClick={handleShareResult}
            className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-surface-950/70 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
          >
            <Share2 className="h-3.5 w-3.5" />
            Partager le podium
          </button>

          <div className="mt-3 flex flex-wrap justify-center gap-1.5 border-t border-zinc-800/80 pt-3">
            {['Bien joué !', 'Chaud !', 'Revanche !', 'Incroyable !'].map((lbl) => (
              <button
                key={lbl}
                type="button"
                onClick={() => sendReaction(lbl)}
                className="inline-flex items-center gap-1 rounded-full border border-zinc-800 bg-surface-950 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-indigo-500/50 hover:text-white"
              >
                <MessageSquare className="h-3 w-3 text-indigo-400" />
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800/80 bg-surface-900 p-4">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">Scores du duel</h3>
          <div className="space-y-2">
            {reviewDuel.ranking.map((p, i) => {
              const bonusPts = reviewDuel.evaluation?.[p.id]?.bonusPoints || 0;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2.5 ${
                    p.id === me.id
                      ? 'border-indigo-500/40 bg-indigo-500/10'
                      : 'border-zinc-800/70 bg-surface-950'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-5 text-xs font-bold text-zinc-500">#{i + 1}</span>
                    <Avatar name={p.name} size="sm" />
                    <div>
                      <span className="text-sm font-medium text-zinc-100">{p.name}</span>
                      {bonusPts > 0 && (
                        <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          ×2 (+{bonusPts})
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="text-sm font-bold tabular-nums text-indigo-300">{p.score} pts</span>
                </div>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setReviewOpen((v) => !v)}
          className="flex w-full items-center justify-between rounded-2xl border border-zinc-800 bg-surface-900 px-4 py-3.5 text-sm font-semibold text-zinc-200 transition hover:border-zinc-700"
        >
          <span>Détail de la correction</span>
          {reviewOpen ? <ChevronUp className="h-4 w-4 text-zinc-400" /> : <ChevronDown className="h-4 w-4 text-zinc-400" />}
        </button>

        {reviewOpen && activeCat && (
          <div className="rounded-2xl border border-zinc-800 bg-surface-900 p-4">
            <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto pb-1">
              {reviewDuel.categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedReviewCat(c.id)}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    c.id === activeCat.id
                      ? 'bg-indigo-500 text-white'
                      : 'border border-zinc-800 bg-surface-950 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="space-y-2">
              {reviewDuel.participants.map((p) => {
                const cell = reviewDuel.evaluation?.[p.id]?.details?.[activeCat.id];
                const badgeStyle =
                  cell?.points === 20
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : cell?.points === 10
                      ? 'bg-amber-500/15 text-amber-300'
                      : cell?.status === 'empty'
                        ? 'bg-zinc-800 text-zinc-500'
                        : 'bg-rose-500/15 text-rose-300';
                const badgeLbl =
                  cell?.status === 'unique'
                    ? 'Unique +20'
                    : cell?.status === 'duplicate'
                      ? 'Doublon +10'
                      : cell?.status === 'self_duplicate'
                        ? 'Déjà utilisé · 0'
                        : cell?.status === 'empty'
                          ? 'Vide · 0'
                          : cell?.status === 'ai_rejected'
                            ? 'Hors sujet · 0'
                            : 'Non valide · 0';
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/70 bg-surface-950 px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-medium text-zinc-500">{p.name}</div>
                      <div className={`truncate text-sm font-semibold ${!cell?.valid ? 'text-zinc-500 line-through' : 'text-zinc-100'}`}>
                        {cell?.raw || '—'}
                      </div>
                      {cell?.aiNote && <div className="mt-0.5 text-[11px] text-rose-400">{cell.aiNote}</div>}
                    </div>
                    <span className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold ${badgeStyle}`}>
                      {badgeLbl}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </motion.div>
    );
  }

  // --- MODE 3: STREAMLINED ACTION LOBBY ---
  const others = state.players.filter((p) => p.id !== me.id);
  const onlineCount = others.filter((p) => p.online).length;

  const filteredOthers = others.filter((p) => {
    if (playerFilter === 'online' && !p.online) return false;
    if (playerSearch.trim() && !p.name.toLowerCase().includes(playerSearch.trim().toLowerCase())) return false;
    return true;
  });

  const selectedNames = others
    .filter((p) => selectedTargets.includes(p.id))
    .map((p) => p.name);

  const toggleTarget = (id: string) => {
    if (duelMode === 'country' || duelMode === 'checkers') {
      setSelectedTargets((prev) => (prev.includes(id) ? [] : [id]));
    } else {
      setSelectedTargets((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    }
  };

  const launchDuel = async (overrideTargets?: string[]) => {
    const targets = overrideTargets || selectedTargets;
    if (targets.length === 0) return;
    try {
      const data = await apiPost('/api/duel/challenge', session, { mode: duelMode, targetIds: targets });
      setSelectedTargets([]);
      onStateChange(data.state);
      toast.success(
        duelMode === 'country'
          ? 'Défi Duel Pays envoyé'
          : duelMode === 'checkers'
            ? 'Défi Dames envoyé'
            : 'Défi Petit Bac envoyé'
      );
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Erreur'); }
  };

  const respondDuel = async (duelId: string, accept: boolean) => {
    try { onStateChange((await apiPost('/api/duel/respond', session, { duelId, accept })).state); }
    catch (err) { toast.error(err instanceof Error ? err.message : 'Erreur'); }
  };

  const startNowDuel = async (duelId: string) => {
    try { onStateChange((await apiPost('/api/duel/start-now', session, { duelId })).state); }
    catch (err) { toast.error(err instanceof Error ? err.message : 'Erreur'); }
  };

  const cancelDuel = async (duelId: string) => {
    try {
      const data = await apiPost('/api/duel/cancel', session, { duelId });
      onStateChange(data.state);
      toast('Défi annulé');
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Erreur'); }
  };

  const deleteCustomCategory = async (deleteId: string) => {
    try {
      const data = await apiPost('/api/categories/custom', session, { deleteId });
      onStateChange(data.state);
      toast('Catégorie supprimée');
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Erreur'); }
  };

  const updateSettings = async (payload: Record<string, unknown>) => {
    try { onStateChange((await apiPost('/api/settings', session, payload)).state); }
    catch (err) { toast.error(err instanceof Error ? err.message : 'Erreur'); }
  };

  const addCustomCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customCat.trim()) return;
    try {
      const data = await apiPost('/api/categories/custom', session, { label: customCat.trim() });
      setCustomCat('');
      onStateChange(data.state);
      toast.success('Catégorie ajoutée');
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Erreur'); }
  };

  const xpPct = Math.min(100, Math.round(((me.xp || 0) / Math.max(1, me.nextLevelXp || 100)) * 100));

  return (
    <div className="space-y-4">
      {/* Dynamic Animated Profile Hero Strip */}
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 360, damping: 24 }}
        className="relative overflow-hidden rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/75 via-surface-900 to-surface-900 px-4 py-3.5 shadow-lg shadow-indigo-950/30"
      >
        <motion.span
          animate={{ y: [0, -6, 0], rotate: [0, 3, 0] }}
          transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -right-1 -top-2 select-none text-6xl font-black text-indigo-500/10"
        >
          B
        </motion.span>
        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-full p-0.5 ring-2 ring-indigo-500/40">
              <Avatar name={me.name} size="md" online />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white">{me.name}</span>
                <span className="rounded bg-indigo-500/25 px-1.5 py-0.5 text-[10px] font-bold text-indigo-300 ring-1 ring-indigo-500/30">
                  Niv. {me.level}
                </span>
              </div>
              <div className="text-[11px] text-zinc-400">
                {me.rankTitle} · {me.totalScore} pts
              </div>
            </div>
          </div>
          <motion.span
            whileTap={{ scale: 0.92 }}
            className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-xs font-bold tabular-nums text-emerald-300 shadow-sm shadow-emerald-500/10"
          >
            <Coins className="h-3.5 w-3.5" /> {me.credits}
          </motion.span>
        </div>
        {/* Animated Shimmer XP Bar */}
        <div className="relative z-10 mt-3">
          <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-zinc-400">
            <span>Progression niveau {me.level + 1}</span>
            <span className="tabular-nums">{xpPct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800/90">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${Math.max(6, xpPct)}%` }}
              transition={{ type: 'spring', stiffness: 120, damping: 20 }}
              className="xp-bar-shimmer h-full rounded-full"
            />
          </div>
        </div>
      </motion.div>

      {/* VISUAL 3-CARD GAME HUB (front and center!) */}
      <div>
        <div className="mb-2 flex items-center justify-between px-0.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            Choisis ton jeu
          </span>
          {duelMode === 'bac' && (
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-300 hover:text-indigo-200"
            >
              <SlidersHorizontal className="h-3 w-3" />
              Catégories ({state.selectedCategories.length})
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[
            {
              id: 'bac' as const,
              title: 'Petit Bac',
              sub: 'Multi · Rapidité',
              Icon: Swords,
              activeRing: 'border-indigo-400 bg-gradient-to-br from-indigo-600/35 via-indigo-950/80 to-zinc-950 shadow-lg shadow-indigo-500/20',
              iconBg: 'bg-indigo-500/25 text-indigo-300',
              badge: 'bg-indigo-500/20 text-indigo-200'
            },
            {
              id: 'country' as const,
              title: 'Duel Pays',
              sub: '1v1 · 7 erreurs',
              Icon: Globe2,
              activeRing: 'border-emerald-400 bg-gradient-to-br from-emerald-600/30 via-emerald-950/75 to-zinc-950 shadow-lg shadow-emerald-500/20',
              iconBg: 'bg-emerald-500/25 text-emerald-300',
              badge: 'bg-emerald-500/20 text-emerald-200'
            },
            {
              id: 'checkers' as const,
              title: 'Dames',
              sub: '1v1 · Plateau 8×8',
              Icon: Grid2X2,
              activeRing: 'border-amber-400 bg-gradient-to-br from-amber-500/30 via-amber-950/75 to-zinc-950 shadow-lg shadow-amber-500/20',
              iconBg: 'bg-amber-500/25 text-amber-300',
              badge: 'bg-amber-500/20 text-amber-200'
            }
          ].map(({ id, title, sub, Icon, activeRing, iconBg, badge }) => {
            const active = duelMode === id;
            return (
              <motion.button
                key={id}
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => {
                  setDuelMode(id);
                  if (id !== 'bac') setSelectedTargets([]);
                }}
                className={`relative overflow-hidden rounded-2xl border p-3 text-left transition ${
                  active
                    ? activeRing
                    : 'border-zinc-800/90 bg-surface-900/90 hover:border-zinc-700'
                }`}
              >
                <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${iconBg}`}>
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <div className="mt-2.5 text-xs font-bold text-white">{title}</div>
                <div className="mt-0.5 text-[10px] font-medium text-zinc-400">{sub}</div>
                {active && (
                  <span className={`absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full ${badge}`}>
                    <Check className="h-2.5 w-2.5" />
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* LIVE MATCHES BANNER (SPECTATOR MODE) */}
      {(state.liveDuels || []).length > 0 && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-300">
              <Radio className="h-3.5 w-3.5 animate-pulse" /> Matchs en direct ({state.liveDuels!.length})
            </span>
          </div>
          <div className="space-y-2">
            {state.liveDuels!.map((ld) => (
              <button
                key={ld.id}
                type="button"
                onClick={() => setSpectatingId(ld.id)}
                className="flex w-full items-center justify-between rounded-xl border border-rose-500/20 bg-surface-950/80 px-3 py-2.5 text-left transition hover:border-rose-400/50"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-white">
                    {ld.participants.map((p) => p.name).join(' vs ')}
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {ld.mode === 'checkers'
                      ? `Duel Dames #${ld.number} · En cours`
                      : ld.mode === 'country'
                        ? `Duel Pays #${ld.number} · ${ld.status === 'picking' ? 'Choix des pays...' : 'En cours'}`
                        : `Petit Bac #${ld.number} · Lettre ${ld.letter}`}
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-200">
                  <Eye className="h-3.5 w-3.5" /> Voir
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Pending Challenges */}
      {state.pendingChallenges.map((ch) => {
        const iAccepted = ch.acceptedIds.includes(me.id);
        const isChallenger = ch.challengerId === me.id;
        return (
          <div key={ch.id} className="rounded-2xl border border-indigo-500/40 bg-indigo-500/10 p-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-300">
                <Swords className="h-3.5 w-3.5" />{' '}
                {ch.mode === 'country'
                  ? 'Défi Duel Pays (7 err.)'
                  : ch.mode === 'checkers'
                    ? 'Défi Dames (8×8)'
                    : 'Défi Petit Bac'}
              </span>
              <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[11px] font-semibold text-indigo-200">
                {ch.acceptedIds.length}/{ch.participants.length} prêts
              </span>
            </div>
            <p className="mt-2 text-sm font-semibold text-white">
              {ch.participants.map((p) => p.name).join(' vs ')}
            </p>
            {!iAccepted ? (
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => respondDuel(ch.id, true)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-500 py-2.5 text-xs font-semibold text-white hover:bg-indigo-400"
                >
                  <Check className="h-4 w-4" /> Accepter le duel
                </button>
                <button
                  type="button"
                  onClick={() => respondDuel(ch.id, false)}
                  className="inline-flex items-center justify-center rounded-xl border border-zinc-700 px-3.5 py-2.5 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : isChallenger && ch.acceptedIds.length >= 2 ? (
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => startNowDuel(ch.id)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-500 py-2.5 text-xs font-semibold text-white hover:bg-indigo-400"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Démarrer maintenant
                </button>
                <button
                  type="button"
                  onClick={() => cancelDuel(ch.id)}
                  className="rounded-xl border border-zinc-700 px-3 py-2.5 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
                >
                  Annuler
                </button>
              </div>
            ) : (
              <div className="mt-3 flex items-center justify-between gap-2">
                <p className="text-xs text-zinc-400">En attente de confirmation...</p>
                {isChallenger && (
                  <button
                    type="button"
                    onClick={() => cancelDuel(ch.id)}
                    className="rounded-lg border border-zinc-700 bg-surface-950 px-3 py-1.5 text-xs font-semibold text-rose-300 transition hover:border-rose-500/50 hover:bg-rose-500/10"
                  >
                    Annuler le défi
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Challenge Online Players */}
      <div className="rounded-2xl border border-zinc-800/90 bg-surface-900 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-white">Arène de Duel</h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {onlineCount} en ligne
            </span>
          </div>
          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-surface-950 px-2.5 py-1 text-[11px] font-semibold text-zinc-300 transition hover:border-indigo-500/50 hover:text-white"
          >
            <SlidersHorizontal className="h-3 w-3 text-indigo-400" />
            Règles ({state.selectedCategories.length})
          </button>
        </div>

        {/* 1-Click Quick Play Button */}
        {others.some((p) => !p.inDuel) && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => {
              const freeHuman = others.find((p) => !p.isBot && p.online && !p.inDuel);
              const freeBot = others.find((p) => p.isBot && !p.inDuel);
              const target = freeHuman || freeBot;
              if (target) launchDuel([target.id]);
            }}
            className="btn-shine mb-3 flex w-full items-center justify-between rounded-xl border border-indigo-500/40 bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2.5 text-left text-white shadow-md shadow-indigo-500/20"
          >
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                <Zap className="h-4 w-4 text-white" />
              </div>
              <div>
                <div className="text-xs font-bold">
                  Partie rapide ·{' '}
                  {duelMode === 'country' ? 'Duel Pays' : duelMode === 'checkers' ? 'Dames 8×8' : 'Petit Bac'}
                </div>
                <div className="text-[10px] text-indigo-100/80">
                  Lance immédiatement contre un joueur en ligne
                </div>
              </div>
            </div>
            <Swords className="h-4 w-4 shrink-0 text-white/90" />
          </motion.button>
        )}

        {others.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 bg-surface-950/60 px-4 py-6 text-center">
            <p className="text-sm font-medium text-zinc-300">Aucun autre joueur connecté</p>
            <p className="mt-1 text-xs text-zinc-500">
              Partage le lien du salon <strong className="text-zinc-300">{state.roomCode}</strong> pour lancer un duel.
            </p>
            <button
              type="button"
              onClick={onShareLink}
              className="mt-3.5 inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-400"
            >
              <Link2 className="h-3.5 w-3.5" />
              Inviter des amis
            </button>
          </div>
        ) : (
          <>
            {/* Quick Filters (Tous / En ligne) + Search if > 6 players */}
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg bg-surface-950 p-0.5 border border-zinc-800/80">
                {[
                  { id: 'all', label: `Tous (${others.length})` },
                  { id: 'online', label: `En ligne (${onlineCount})` }
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPlayerFilter(f.id as 'all' | 'online')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      playerFilter === f.id
                        ? 'bg-indigo-500/20 text-indigo-300'
                        : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {duelMode === 'bac' && (
                <span className="text-[11px] text-zinc-500">Sélectionne 1 ou + joueurs</span>
              )}
            </div>

            {others.length > 6 && (
              <div className="relative mb-2.5">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                  placeholder="Rechercher un joueur..."
                  className="w-full rounded-xl border border-zinc-800 bg-surface-950 py-2 pl-8 pr-3 text-xs text-white placeholder-zinc-600 outline-none focus:border-indigo-500"
                />
              </div>
            )}

            <div className="max-h-[340px] space-y-2 overflow-y-auto pr-0.5">
              {filteredOthers.length === 0 ? (
                <p className="py-5 text-center text-xs text-zinc-500">Aucun joueur dans ce filtre.</p>
              ) : (
                filteredOthers.map((p, idx) => {
                  const sel = selectedTargets.includes(p.id);
                  const busy = Boolean(p.inDuel);

                  if (duelMode === 'country' || duelMode === 'checkers') {
                    return (
                      <motion.div
                        key={p.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: Math.min(idx * 0.03, 0.2), type: 'spring', stiffness: 420, damping: 24 }}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-surface-950 px-3 py-2.5 ${
                          busy ? 'opacity-50' : ''
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar name={p.name} size="sm" online={p.online} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-sm font-semibold text-zinc-100">
                              <span className="truncate">{p.name}</span>
                              {p.inDuel && (
                                <span className="shrink-0 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                                  En duel
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              Niv. {p.level} · {p.online ? 'En ligne' : 'Hors ligne'}
                            </div>
                          </div>
                        </div>
                        <motion.button
                          type="button"
                          disabled={busy}
                          whileTap={busy ? undefined : { scale: 0.93 }}
                          onClick={() => launchDuel([p.id])}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Swords className="h-3.5 w-3.5" />
                          Défier
                        </motion.button>
                      </motion.div>
                    );
                  }

                  return (
                    <motion.button
                      key={p.id}
                      type="button"
                      disabled={busy}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: Math.min(idx * 0.03, 0.2), type: 'spring', stiffness: 420, damping: 24 }}
                      whileTap={busy ? undefined : { scale: 0.97 }}
                      onClick={() => toggleTarget(p.id)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        sel
                          ? 'border-indigo-500 bg-indigo-500/15 shadow-md shadow-indigo-500/10'
                          : 'border-zinc-800/80 bg-surface-950 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar name={p.name} size="sm" online={p.online} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-sm font-semibold text-zinc-100">
                            <span className="truncate">{p.name}</span>
                            {p.inDuel && (
                              <span className="shrink-0 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                                En duel
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            Niv. {p.level} · {p.online ? 'En ligne' : 'Hors ligne'} · {p.totalScore} pts
                          </div>
                        </div>
                      </div>
                      <motion.span
                        animate={sel ? { scale: [0.7, 1.15, 1] } : { scale: 1 }}
                        transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition ${
                          sel ? 'border-indigo-500 bg-indigo-500 text-white' : 'border-zinc-700 text-transparent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </motion.span>
                    </motion.button>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>

      {/* SPECTATOR MODAL (stays open on duel finish to reveal the winner!) */}
      {(() => {
        const liveSpec = spectatingId ? (state.liveDuels || []).find((d) => d.id === spectatingId) : null;
        const doneSpec = !liveSpec && spectatingId ? state.duelsHistory.find((d) => d.id === spectatingId) : null;
        const spec = liveSpec || doneSpec;
        if (!spec) return null;
        const isFinished = spec.status === 'review';
        return (
          <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
            <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setSpectatingId(null)} />
            <div className="relative z-10 w-full max-w-md rounded-t-2xl border border-zinc-800 bg-surface-900 p-5 sm:rounded-2xl">
              <div className="flex items-center justify-between">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${
                    isFinished ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {isFinished ? (
                    <Trophy className="h-3.5 w-3.5" />
                  ) : (
                    <Radio className="h-3.5 w-3.5 animate-pulse" />
                  )}
                  {isFinished ? 'Duel terminé' : 'Spectateur'} ·{' '}
                  {spec.mode === 'checkers'
                    ? `Dames #${spec.number}`
                    : spec.mode === 'country'
                      ? `Duel Pays #${spec.number}`
                      : `Petit Bac #${spec.number}`}
                </span>
                <button
                  type="button"
                  onClick={() => setSpectatingId(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {isFinished ? (
                <div className="mt-4 space-y-4">
                  <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-b from-indigo-500/15 to-surface-950 p-4 text-center">
                    {spec.winner ? (
                      <div className="flex flex-col items-center">
                        <div className="rounded-full p-1 ring-2 ring-amber-400/60">
                          <Avatar name={spec.winner.name} size="lg" />
                        </div>
                        <h3 className="mt-2.5 text-lg font-bold text-white">
                          {spec.winner.name} remporte le duel !
                        </h3>
                        <p className="mt-0.5 text-xs text-zinc-400">
                          {spec.mode === 'checkers'
                            ? spec.checkersEndReason === 'forfeit'
                              ? 'Victoire par abandon'
                              : spec.checkersEndReason === 'no_moves'
                                ? 'Adversaire bloqué'
                                : 'Tous les pions capturés'
                            : spec.mode === 'country'
                              ? spec.countryEndReason === 'direct_guess'
                                ? 'Coup de Maître (+40 pts)'
                                : spec.countryEndReason === 'forfeit'
                                  ? 'Victoire par abandon'
                                  : spec.countryEndReason === 'max_errors'
                                    ? 'Adversaire éliminé (7 erreurs)'
                                    : 'Pays adverse reconstruit'
                              : `Lettre ${spec.letter} · ${spec.winner.score} pts`}
                        </p>
                      </div>
                    ) : (
                      <h3 className="text-base font-bold text-white">Égalité parfaite !</h3>
                    )}
                  </div>

                  {spec.mode === 'country' && spec.revealedCountries ? (
                    <div className="space-y-1.5">
                      {spec.participants.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-xs"
                        >
                          <span className="font-semibold text-zinc-200">{p.name}</span>
                          <span className="font-mono font-bold text-indigo-300">
                            {spec.revealedCountries?.[p.id] || '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {spec.ranking.map((p, i) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-xs"
                        >
                          <span className="font-semibold text-zinc-200">
                            #{i + 1} {p.name}
                          </span>
                          <span className="font-mono font-bold text-indigo-300">{p.score} pts</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap justify-center gap-1.5">
                    {['Bien joué !', 'Chaud !', 'Incroyable !'].map((lbl) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => sendReaction(lbl)}
                        className="inline-flex items-center gap-1 rounded-full border border-zinc-800 bg-surface-950 px-3 py-1.5 text-[11px] font-medium text-zinc-300 hover:border-indigo-500/50 hover:text-white"
                      >
                        <MessageSquare className="h-3 w-3 text-indigo-400" />
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSpectatingId(null)}
                    className="w-full rounded-xl bg-indigo-500 py-2.5 text-xs font-bold text-white hover:bg-indigo-400"
                  >
                    Fermer
                  </button>
                </div>
              ) : (
                <>
                  <h3 className="mt-2 text-base font-bold text-white">
                    {spec.participants.map((p) => p.name).join(' vs ')}
                  </h3>

                  {spec.mode === 'checkers' && spec.spectatorCheckers ? (
                    <div className="mt-3 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-indigo-300">
                          {spec.spectatorCheckers.p1Name} ({spec.spectatorCheckers.p1Pieces})
                        </span>
                        <span className="font-semibold text-amber-300">
                          {spec.spectatorCheckers.p2Name} ({spec.spectatorCheckers.p2Pieces})
                        </span>
                      </div>
                      <div className="grid aspect-square w-full max-w-[260px] mx-auto grid-cols-8 overflow-hidden rounded-lg border-2 border-slate-600/80">
                        {spec.spectatorCheckers.board.map((row, r) =>
                          row.map((cell, c) => (
                            <div
                              key={`${r}-${c}`}
                              className={`flex aspect-square items-center justify-center ${
                                (r + c) % 2 === 1 ? 'bg-slate-800' : 'bg-slate-200'
                              }`}
                            >
                              {cell && (
                                <div
                                  className={`flex h-[75%] w-[75%] items-center justify-center rounded-full ${
                                    cell.p === 1 ? 'bg-indigo-500' : 'bg-amber-500'
                                  }`}
                                >
                                  {cell.k && <Crown className="h-2.5 w-2.5 text-white" />}
                                </div>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  ) : spec.mode === 'country' ? (
                    <div className="mt-4 space-y-3">
                      {spec.status === 'picking' ? (
                        <p className="text-xs text-zinc-400">Les joueurs choisissent leur pays secret...</p>
                      ) : (
                        (spec.spectatorSides || []).map((side) => (
                          <div key={side.id} className="rounded-xl border border-zinc-800 bg-surface-950 p-3">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-zinc-100">
                                {side.name} {spec.turnPlayerId === side.id ? '(à son tour)' : ''}
                              </span>
                              <span className="text-rose-400">{side.errors}/{side.maxErrors} err.</span>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1">
                              {side.maskedTarget.map((ch, i) => (
                                <span
                                  key={i}
                                  className={`flex h-7 w-6 items-center justify-center rounded border text-xs font-bold ${
                                    ch ? 'border-indigo-500/50 bg-indigo-500/20 text-white' : 'border-zinc-800 bg-surface-900 text-zinc-600'
                                  }`}
                                >
                                  {ch || ''}
                                </span>
                              ))}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  ) : (
                    <div className="mt-4 space-y-2.5">
                  <div className="text-xs text-zinc-400">
                    Lettre en cours : <strong className="text-indigo-300">{spec.letter}</strong>
                  </div>
                  {(spec.progress || []).map((p) => (
                    <div key={p.id} className="rounded-xl border border-zinc-800 bg-surface-950 p-3">
                      <div className="mb-1.5 flex justify-between text-xs">
                        <span className="font-semibold text-zinc-100">{p.name}</span>
                        <span className="tabular-nums text-indigo-300">{p.filled}/{p.total}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-indigo-500 transition-all"
                          style={{ width: `${Math.round((p.filled / Math.max(1, p.total)) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

                  <div className="mt-4 flex flex-wrap gap-1.5 border-t border-zinc-800 pt-3">
                    {['Bien joué !', 'Chaud !', 'Incroyable !'].map((lbl) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => sendReaction(lbl)}
                        className="flex-1 rounded-lg border border-zinc-800 bg-surface-950 py-2 text-xs font-semibold text-zinc-300 hover:border-indigo-500/50 hover:text-white"
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* Rules & Categories Modal Sheet (keeps lobby clean & focused) */}
      <AnimatePresence>
        {rulesOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
            onClick={() => setRulesOpen(false)}
          >
            <motion.div
              initial={{ y: 60, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 60, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[82dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-2xl border border-zinc-800 bg-zinc-950 p-5 sm:rounded-2xl"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-indigo-400" />
                  <h3 className="text-sm font-bold text-white">Catégories & Chronomètre</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRulesOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div>
                <div className="mb-2 text-xs font-semibold text-zinc-400">Chronomètre</div>
                <div className="grid grid-cols-5 gap-1.5">
                  {TIMER_OPTS.map((t) => (
                    <button
                      key={t.v}
                      type="button"
                      onClick={() => updateSettings({ roundDurationSec: t.v })}
                      className={`rounded-lg border py-2 text-xs font-semibold transition ${
                        state.roundDurationSec === t.v
                          ? 'border-indigo-500 bg-indigo-500/15 text-indigo-300'
                          : 'border-zinc-800 bg-surface-950 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 text-xs font-semibold text-zinc-400">
                  Catégories actives ({state.selectedCategories.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {state.allCategories.map((c) => {
                    const active = state.selectedCategories.includes(c.id);
                    const isCustom = (state.customCategoryIds || []).includes(c.id);
                    return (
                      <div key={c.id} className="inline-flex items-center">
                        <button
                          type="button"
                          onClick={() => {
                            const next = active
                              ? state.selectedCategories.filter((id) => id !== c.id)
                              : [...state.selectedCategories, c.id];
                            updateSettings({ categories: next });
                          }}
                          className={`border px-2.5 py-1.5 text-xs font-medium transition ${
                            isCustom ? 'rounded-l-lg border-r-0' : 'rounded-lg'
                          } ${
                            active
                              ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-200'
                              : 'border-zinc-800 bg-surface-950 text-zinc-500 hover:text-zinc-300'
                          }`}
                        >
                          {c.label}
                        </button>
                        {isCustom && (
                          <button
                            type="button"
                            onClick={() => deleteCustomCategory(c.id)}
                            className="rounded-r-lg border border-zinc-800 bg-surface-950 px-1.5 py-1.5 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-300"
                            title="Supprimer cette catégorie"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <form onSubmit={addCustomCategory} className="mt-3 flex gap-2">
                  <input
                    type="text"
                    maxLength={32}
                    value={customCat}
                    onChange={(e) => setCustomCat(e.target.value)}
                    placeholder="Nouvelle catégorie (ex: Série Netflix)"
                    className="flex-1 rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-xs text-white placeholder-zinc-600 outline-none focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-xl bg-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-700"
                  >
                    <Plus className="h-3.5 w-3.5" /> Ajouter
                  </button>
                </form>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Sticky Launch Bar (always centered & reachable without scrolling) */}
      <AnimatePresence>
        {duelMode === 'bac' && selectedTargets.length > 0 && (
          <motion.div
            initial={{ y: 90, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 90, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="fixed inset-x-0 bottom-[68px] z-30 mx-auto w-full max-w-lg px-4"
          >
            <div className="flex items-center gap-2 rounded-2xl border border-indigo-500/40 bg-zinc-950/95 p-2.5 shadow-2xl shadow-indigo-950/60 backdrop-blur-xl">
              <button
                type="button"
                onClick={() => setSelectedTargets([])}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
                title="Annuler la sélection"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold text-white">
                  {selectedNames.join(', ')}
                </div>
                <div className="text-[10px] text-indigo-300">
                  Petit Bac · {selectedTargets.length} adversaire{selectedTargets.length > 1 ? 's' : ''}
                </div>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => launchDuel()}
                className="btn-shine inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-500/30 hover:bg-indigo-400"
              >
                <Swords className="h-3.5 w-3.5" />
                Lancer ({selectedTargets.length})
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
