import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Crown, Zap, BookOpen, Flame, Users } from 'lucide-react';
import { Avatar } from './Avatar';
import { DuelsView } from './DuelsView';
import type { RoomState } from '../types';

function renderBadgeIcon(badge: string) {
  if (badge.includes('Leader')) return <Crown className="h-3 w-3 text-amber-400" />;
  if (badge.includes('Éclair')) return <Zap className="h-3 w-3 text-sky-400" />;
  if (badge.includes('Dictionnaire')) return <BookOpen className="h-3 w-3 text-emerald-400" />;
  return <Flame className="h-3 w-3 text-rose-400" />;
}

function cleanBadgeText(badge: string) {
  return badge.replace(/^[^\p{L}\p{N}]+/u, '').trim();
}

export const RankingView: React.FC<{ state: RoomState }> = ({ state }) => {
  const [subTab, setSubTab] = useState<'podium' | 'duels'>('podium');
  const top3 = state.players.slice(0, 3);
  const onlineCount = state.players.filter((p) => p.online).length;

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-800/80 bg-surface-900 p-1">
        <button
          type="button"
          onClick={() => setSubTab('podium')}
          className={`rounded-lg py-2 text-xs font-semibold transition ${
            subTab === 'podium' ? 'bg-indigo-500 text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Podium & Membres
        </button>
        <button
          type="button"
          onClick={() => setSubTab('duels')}
          className={`rounded-lg py-2 text-xs font-semibold transition ${
            subTab === 'duels' ? 'bg-indigo-500 text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Historique Duels ({state.duelsHistory.length})
        </button>
      </div>

      {subTab === 'duels' ? (
        <DuelsView state={state} />
      ) : (
        <>
      {/* Podium */}
      <div className="rounded-2xl border border-zinc-800/90 bg-gradient-to-b from-indigo-500/10 to-surface-900 p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white">Classement général</h2>
          <span className="rounded-full border border-zinc-800 bg-surface-950 px-2.5 py-0.5 text-[11px] font-medium text-zinc-400">
            Salon {state.roomCode}
          </span>
        </div>

        {top3.length >= 2 ? (
          <div className="mt-5 grid grid-cols-3 items-end gap-2.5">
            {/* 2nd */}
            <div className="flex flex-col items-center rounded-xl border border-zinc-800 bg-surface-950/80 px-2 py-3 text-center">
              <span className="mb-2 text-xs font-bold text-zinc-400">#2</span>
              <Avatar name={top3[1].name} size="md" online={top3[1].online} />
              <div className="mt-2 w-full truncate text-xs font-semibold text-zinc-200">{top3[1].name}</div>
              <div className="mt-0.5 text-xs font-bold tabular-nums text-indigo-300">{top3[1].totalScore} pts</div>
            </div>

            {/* 1st */}
            <div className="flex flex-col items-center rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-2 py-4 text-center shadow-lg shadow-indigo-500/10">
              <Crown className="mb-1.5 h-4 w-4 text-amber-400" />
              <Avatar name={top3[0].name} size="lg" online={top3[0].online} />
              <div className="mt-2 w-full truncate text-sm font-bold text-white">{top3[0].name}</div>
              <div className="mt-0.5 text-xs font-bold tabular-nums text-indigo-300">{top3[0].totalScore} pts</div>
            </div>

            {/* 3rd */}
            <div className="flex flex-col items-center rounded-xl border border-zinc-800 bg-surface-950/80 px-2 py-3 text-center">
              {top3[2] ? (
                <>
                  <span className="mb-2 text-xs font-bold text-zinc-500">#3</span>
                  <Avatar name={top3[2].name} size="md" online={top3[2].online} />
                  <div className="mt-2 w-full truncate text-xs font-semibold text-zinc-200">{top3[2].name}</div>
                  <div className="mt-0.5 text-xs font-bold tabular-nums text-indigo-300">{top3[2].totalScore} pts</div>
                </>
              ) : (
                <div className="py-6 text-[11px] text-zinc-600">3e place libre</div>
              )}
            </div>
          </div>
        ) : (
          <p className="mt-3 text-xs text-zinc-400">
            Lance un premier duel entre joueurs pour établir le podium.
          </p>
        )}
      </div>

      {/* Members List */}
      <div className="rounded-2xl border border-zinc-800/90 bg-surface-900 p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            <Users className="h-3.5 w-3.5" /> Membres ({state.players.length})
          </span>
          <span className="text-xs font-medium text-emerald-400">{onlineCount} en ligne</span>
        </div>

        <div className="space-y-2">
          {state.players.map((p, idx) => (
            <div
              key={p.id}
              className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                p.id === state.me?.id
                  ? 'border-indigo-500/40 bg-indigo-500/10'
                  : 'border-zinc-800/70 bg-surface-950'
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="w-5 text-xs font-bold text-zinc-500">#{idx + 1}</span>
                <Avatar name={p.name} size="sm" online={p.online} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate text-sm font-semibold text-zinc-100">
                    <span className="truncate">{p.name}</span>
                    {p.isBot && (
                      <span className="shrink-0 rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-300">
                        IA
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {p.wins} victoire{p.wins > 1 ? 's' : ''} · {p.duelsPlayed} duel{p.duelsPlayed > 1 ? 's' : ''}
                  </div>
                  {p.badges.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {p.badges.map((b) => (
                        <span
                          key={b}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-surface-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300"
                        >
                          {renderBadgeIcon(b)}
                          {cleanBadgeText(b)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <span className="shrink-0 text-sm font-bold tabular-nums text-indigo-300">
                {p.totalScore} pts
              </span>
            </div>
          ))}
        </div>
      </div>
        </>
      )}
    </motion.div>
  );
};
