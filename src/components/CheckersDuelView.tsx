import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Clock, Crown, Grid2X2, RotateCcw, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { Avatar } from './Avatar';
import { ConfirmModal } from './ConfirmModal';
import { apiPost } from '../lib/api';
import { SFX } from '../lib/sound';
import { fireVictoryConfetti } from '../lib/confetti';
import type { DuelSummary, RoomState, SessionData } from '../types';

interface Props {
  duel: DuelSummary;
  state: RoomState;
  session: SessionData;
  onStateChange: (next: RoomState) => void;
  onClearReview: () => void;
}

export const CheckersDuelView: React.FC<Props> = ({
  duel,
  state,
  session,
  onStateChange,
  onClearReview
}) => {
  const me = state.me!;
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmAbandonOpen, setConfirmAbandonOpen] = useState(false);
  const [turnSecLeft, setTurnSecLeft] = useState<number | null>(null);
  const confettiRef = useRef<string | null>(null);

  const info = duel.checkersDuel;

  useEffect(() => {
    if (duel.status === 'review' && duel.winner?.id === me.id && confettiRef.current !== duel.id) {
      confettiRef.current = duel.id;
      fireVictoryConfetti();
    }
  }, [duel.status, duel.id, duel.winner?.id, me.id]);

  // Auto-select forced piece during multi-jump chain
  useEffect(() => {
    if (info?.isMyTurn && info.forcedFrom) {
      setSelected(info.forcedFrom);
    } else if (!info?.isMyTurn) {
      setSelected(null);
    }
  }, [info?.isMyTurn, info?.forcedFrom?.[0], info?.forcedFrom?.[1]]);

  const turnEndsAt = info?.turnEndsAt || null;
  const turnDurationSec = info?.turnDurationSec || 25;
  useEffect(() => {
    if (duel.status !== 'playing' || !turnEndsAt) {
      setTurnSecLeft(null);
      return;
    }
    const tick = () => setTurnSecLeft(Math.max(0, (turnEndsAt - Date.now()) / 1000));
    tick();
    const iv = window.setInterval(tick, 200);
    return () => window.clearInterval(iv);
  }, [duel.status, turnEndsAt]);

  const legalFromSet = useMemo(() => {
    const s = new Set<string>();
    for (const m of info?.legalMoves || []) s.add(`${m.from[0]},${m.from[1]}`);
    return s;
  }, [info?.legalMoves]);

  const selectedTargets = useMemo(() => {
    if (!selected || !info) return new Map<string, boolean>();
    const map = new Map<string, boolean>();
    for (const m of info.legalMoves) {
      if (m.from[0] === selected[0] && m.from[1] === selected[1]) {
        map.set(`${m.to[0]},${m.to[1]}`, Boolean(m.captured));
      }
    }
    return map;
  }, [selected, info]);

  const hasMandatoryCapture = useMemo(
    () => Boolean(info?.isMyTurn && info.legalMoves.some((m) => m.captured)),
    [info?.isMyTurn, info?.legalMoves]
  );

  // --- PLAYING BOARD ---
  if (duel.status === 'playing' && info) {
    const flip = info.mySide === 2;
    const rows = flip ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const cols = flip ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const turnPct =
      turnSecLeft !== null ? Math.min(100, Math.max(0, (turnSecLeft / Math.max(1, turnDurationSec)) * 100)) : 100;
    const isUrgent = turnSecLeft !== null && turnSecLeft <= 5;

    const handleCellClick = async (r: number, c: number) => {
      if (!info.isMyTurn || busy) return;
      const key = `${r},${c}`;

      // Execute move if clicking a valid destination
      if (selected && selectedTargets.has(key)) {
        setBusy(true);
        try {
          const data = await apiPost<{ captured?: boolean; chain?: boolean; state: RoomState }>(
            '/api/duel/checkers/move',
            session,
            { duelId: duel.id, from: selected, to: [r, c] }
          );
          if (data.captured) SFX.land();
          else SFX.tick();
          if (data.chain) {
            toast('Prise multiple ! Continue avec le même pion');
          } else {
            setSelected(null);
          }
          onStateChange(data.state);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'Coup invalide');
        } finally {
          setBusy(false);
        }
        return;
      }

      // Select a movable piece
      if (legalFromSet.has(key)) {
        SFX.tick();
        setSelected([r, c]);
      } else if (info.board[r][c]?.p === info.mySide) {
        if (hasMandatoryCapture) {
          toast('Prise obligatoire ! Sélectionne un pion entouré en or');
        }
      } else {
        setSelected(null);
      }
    };

    return (
      <div className="space-y-3.5">
        {/* Match Header + Turn Timer */}
        <div className="rounded-2xl border border-zinc-800 bg-surface-900 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Grid2X2 className="h-4 w-4 text-amber-400" />
              <span className="text-sm font-bold text-white">Dames #{duel.number}</span>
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
                {info.isMyTurn ? (info.forcedFrom ? 'Prise en chaîne !' : "C'est ton tour") : `Tour de ${info.opponentName}`}
              </span>
            </div>
          </div>

          {turnSecLeft !== null && (
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  isUrgent ? 'bg-rose-500' : info.isMyTurn ? 'bg-indigo-500' : 'bg-zinc-500'
                }`}
                style={{ width: `${turnPct}%` }}
              />
            </div>
          )}

          {/* Live Piece Counts */}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="flex items-center justify-between rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-gradient-to-br from-indigo-400 to-cyan-400 ring-2 ring-indigo-300/40" />
                <span className="truncate text-xs font-semibold text-white">{me.name}</span>
              </div>
              <span className="font-mono text-sm font-black text-indigo-300">{info.myPieces}</span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-gradient-to-br from-amber-400 to-rose-500 ring-2 ring-amber-300/40" />
                <span className="truncate text-xs font-semibold text-zinc-200">{info.opponentName}</span>
              </div>
              <span className="font-mono text-sm font-black text-amber-300">{info.oppPieces}</span>
            </div>
          </div>
        </div>

        {/* 8x8 High-Contrast Arena Checkers Board */}
        <div className="rounded-2xl border-2 border-slate-700/90 bg-slate-950 p-2 shadow-2xl">
          <div className="grid aspect-square w-full grid-cols-8 overflow-hidden rounded-xl border-2 border-slate-600/80">
            {rows.map((r) =>
              cols.map((c) => {
                const isDark = (r + c) % 2 === 1;
                const piece = info.board[r][c];
                const key = `${r},${c}`;
                const isSelected = selected && selected[0] === r && selected[1] === c;
                const isDest = selectedTargets.has(key);
                const isCaptureDest = selectedTargets.get(key) === true;
                const isMovable = info.isMyTurn && legalFromSet.has(key);
                const isLastFrom = info.lastMove?.from[0] === r && info.lastMove?.from[1] === c;
                const isLastTo = info.lastMove?.to[0] === r && info.lastMove?.to[1] === c;
                const isMine = piece?.p === info.mySide;

                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!isDark || busy}
                    onClick={() => handleCellClick(r, c)}
                    className={`relative flex aspect-square items-center justify-center border-[0.5px] border-slate-900/25 transition-colors ${
                      isDark ? 'bg-slate-800' : 'bg-slate-200'
                    } ${isDark && (isLastFrom || isLastTo) ? '!bg-indigo-900/90' : ''} ${
                      isSelected ? 'ring-2 ring-inset ring-cyan-400 !bg-indigo-800' : ''
                    } ${isDest ? 'cursor-pointer hover:!bg-emerald-800/80' : ''}`}
                  >
                    {/* Valid destination indicator */}
                    {isDest && (
                      <motion.span
                        initial={{ scale: 0.4, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className={`h-3.5 w-3.5 rounded-full ${
                          isCaptureDest
                            ? 'bg-rose-400 ring-4 ring-rose-500/35'
                            : 'bg-emerald-400 ring-4 ring-emerald-500/30'
                        }`}
                      />
                    )}

                    {/* 3D Glossy Checker Piece */}
                    {piece && (
                      <motion.div
                        layout
                        initial={{ scale: 0.75 }}
                        animate={{ scale: isSelected ? 1.1 : 1 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                        className={`flex h-[78%] w-[78%] items-center justify-center rounded-full shadow-lg ${
                          isMine
                            ? 'bg-gradient-to-br from-cyan-400 via-indigo-500 to-indigo-700 ring-2 ring-indigo-300/60 shadow-indigo-500/30'
                            : 'bg-gradient-to-br from-amber-300 via-orange-500 to-rose-600 ring-2 ring-amber-200/50 shadow-rose-500/25'
                        } ${
                          isMovable && hasMandatoryCapture
                            ? 'ring-2 ring-amber-300 animate-pulse'
                            : isMovable
                              ? 'ring-2 ring-white/75'
                              : ''
                        }`}
                      >
                        <div className="flex h-[74%] w-[74%] items-center justify-center rounded-full border border-white/25 bg-white/10">
                          {piece.k && <Crown className="h-3.5 w-3.5 text-white drop-shadow" />}
                        </div>
                      </motion.div>
                    )}
                  </button>
                );
              })
            )}
          </div>
          {hasMandatoryCapture && (
            <p className="mt-2 text-center text-[11px] font-semibold text-amber-300">
              Prise obligatoire disponible — touche un pion clignotant !
            </p>
          )}
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirmAbandonOpen(true)}
          className="w-full py-2 text-center text-xs font-medium text-zinc-500 hover:text-rose-400"
        >
          Abandonner la partie
        </button>

        <ConfirmModal
          open={confirmAbandonOpen}
          title="Abandonner ce Duel Dames ?"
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
      </div>
    );
  }

  // --- REVIEW / VICTORY SCREEN ---
  const winner = duel.winner;
  const handleRematch = async () => {
    const oppIds = duel.participantIds.filter((id) => id !== me.id);
    if (!oppIds.length) { onClearReview(); return; }
    try {
      const data = await apiPost('/api/duel/challenge', session, { mode: 'checkers', targetIds: oppIds });
      onStateChange(data.state);
      onClearReview();
      toast.success('Revanche Dames envoyée');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur');
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      <div className="rounded-2xl border border-zinc-800 bg-gradient-to-b from-amber-500/15 to-surface-900 p-5 text-center">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
          <Trophy className="h-3.5 w-3.5" />
          Duel Dames #{duel.number}
        </div>
        {winner && (
          <div className="mt-4 flex flex-col items-center">
            <div className="rounded-full p-1 ring-2 ring-amber-400/60 shadow-lg shadow-amber-500/20">
              <Avatar name={winner.name} size="lg" />
            </div>
            <h2 className="mt-3 text-xl font-bold text-white">{winner.name} remporte la partie !</h2>
            <p className="mt-1 text-xs text-zinc-400">
              {duel.checkersEndReason === 'forfeit'
                ? 'Victoire par abandon'
                : duel.checkersEndReason === 'no_moves'
                  ? 'Adversaire bloqué sans coup légal'
                  : 'Tous les pions adverses capturés'}{' '}
              · <strong className="font-mono text-amber-300">+{winner.score} pts</strong>
            </p>
          </div>
        )}
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleRematch}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400"
          >
            <RotateCcw className="h-4 w-4" />
            Revanche
          </button>
          <button
            type="button"
            onClick={onClearReview}
            className="inline-flex items-center justify-center rounded-xl border border-zinc-700 bg-surface-950 px-4 py-2.5 text-sm font-semibold text-zinc-100 hover:bg-zinc-800"
          >
            Accueil
          </button>
        </div>
      </div>
    </motion.div>
  );
};
