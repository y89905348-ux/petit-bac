import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronRight, Globe, Swords, Trophy, X } from 'lucide-react';
import { Avatar } from './Avatar';
import type { DuelSummary, RoomState } from '../types';

export const DuelsView: React.FC<{ state: RoomState }> = ({ state }) => {
  const [selected, setSelected] = useState<DuelSummary | null>(null);
  const duels = state.duelsHistory;

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      <div className="rounded-2xl border border-zinc-800/90 bg-surface-900 p-4">
        <h2 className="text-base font-bold text-white">Historique des duels ({duels.length})</h2>
        <p className="mt-1 text-xs text-zinc-400">
          Consulte les résultats et les mots validés de chaque duel joué dans le salon.
        </p>
      </div>

      {duels.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-surface-900/50 px-4 py-10 text-center">
          <Swords className="mx-auto h-7 w-7 text-zinc-600" />
          <p className="mt-2 text-sm font-medium text-zinc-400">Aucun duel terminé pour le moment</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {duels.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setSelected(d)}
              className="flex w-full items-center gap-3.5 rounded-2xl border border-zinc-800/90 bg-surface-900 p-3.5 text-left transition hover:border-zinc-700 active:scale-[0.99]"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-lg font-black text-indigo-300">
                {d.mode === 'country' ? <Globe className="h-5 w-5" /> : d.letter}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-white">
                  {d.participants.map((p) => p.name).join(' vs ')}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-400">
                  <Trophy className="h-3 w-3 text-amber-400" />
                  <span>
                    {d.winner ? `${d.winner.name} (${d.winner.score} pts)` : '—'}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-zinc-500">
                  {d.mode === 'country'
                    ? `Duel Pays #${d.number} · ${d.countryEndReason === 'max_errors' ? '7 erreurs' : 'Reconstruit'}`
                    : `Duel #${d.number} · ${d.stoppedReason === 'timeout' ? 'Fin au chrono' : `STOP par ${d.stoppedByName}`}`}
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-zinc-600" />
            </button>
          ))}
        </div>
      )}

      {/* Duel Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
          <div
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setSelected(null)}
          />
          <div className="relative z-10 max-h-[82dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-zinc-800 bg-surface-900 p-5 sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {selected.mode === 'country'
                  ? `Duel Pays #${selected.number}`
                  : `Duel #${selected.number} · Lettre ${selected.letter}`}
              </h3>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2">
              {selected.ranking.map((p, i) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-surface-950 px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-5 text-xs font-bold text-zinc-500">#{i + 1}</span>
                    <Avatar name={p.name} size="sm" />
                    <span className="text-sm font-medium text-zinc-100">{p.name}</span>
                  </div>
                  <span className="text-sm font-bold tabular-nums text-indigo-300">{p.score} pts</span>
                </div>
              ))}
            </div>

            {selected.mode === 'country' && selected.revealedCountries ? (
              <div className="mt-5">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Pays secrets
                </h4>
                <div className="divide-y divide-zinc-800/70 rounded-xl border border-zinc-800 bg-surface-950">
                  {selected.participants.map((p) => (
                    <div key={p.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <span className="text-zinc-400">{p.name}</span>
                      <span className="font-semibold text-indigo-300">
                        {selected.revealedCountries?.[p.id] || '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              selected.winner && (
                <div className="mt-5">
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Mots de {selected.winner.name}
                  </h4>
                  <div className="divide-y divide-zinc-800/70 rounded-xl border border-zinc-800 bg-surface-950">
                    {selected.categories.map((cat) => {
                      const det = selected.evaluation?.[selected.winner!.id]?.details?.[cat.id];
                      return (
                        <div key={cat.id} className="flex items-center justify-between px-3 py-2 text-xs">
                          <span className="text-zinc-400">{cat.label}</span>
                          <span className="font-semibold text-zinc-100">{det?.raw || '—'}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </motion.div>
  );
};
