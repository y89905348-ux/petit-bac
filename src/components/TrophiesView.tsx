import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Award,
  Activity,
  Trophy,
  Flame,
  Swords,
  Zap,
  BookOpen,
  Crown,
  Globe,
  Lock,
  Sparkles
} from 'lucide-react';
import { Avatar } from './Avatar';
import type { BadgeDetail, RoomState } from '../types';

function TrophyIcon({ id, className }: { id: string; className?: string }) {
  if (id.includes('duel') || id === 'regular' || id === 'veteran') return <Swords className={className} />;
  if (id.includes('win') || id === 'champion' || id === 'dominator') return <Trophy className={className} />;
  if (id.includes('streak')) return <Flame className={className} />;
  if (id === 'flash' || id === 'supersonic') return <Zap className={className} />;
  if (id === 'plume' || id === 'lexicon') return <BookOpen className={className} />;
  if (id === 'globetrotter' || id === 'worldmaster') return <Globe className={className} />;
  return <Crown className={className} />;
}

const TIER_STYLES: Record<string, { label: string; badge: string; ring: string }> = {
  commun: { label: 'Commun', badge: 'bg-zinc-800 text-zinc-300', ring: 'border-zinc-700/80' },
  rare: { label: 'Rare', badge: 'bg-sky-500/15 text-sky-300', ring: 'border-sky-500/40' },
  epique: { label: 'Épique', badge: 'bg-violet-500/15 text-violet-300', ring: 'border-violet-500/40' },
  legendaire: { label: 'Légendaire', badge: 'bg-amber-500/15 text-amber-300', ring: 'border-amber-500/50' }
};

export const TrophiesView: React.FC<{ state: RoomState }> = ({ state }) => {
  const [filter, setFilter] = useState<'all' | 'unlocked' | 'locked'>('all');
  const me = state.me!;
  const badges: BadgeDetail[] = me.badgeDetails || [];
  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const xpPct = Math.min(100, Math.round((me.xp / Math.max(1, me.nextLevelXp)) * 100));

  const visibleBadges = badges.filter((b) => {
    if (filter === 'unlocked') return b.unlocked;
    if (filter === 'locked') return !b.unlocked;
    return true;
  });

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      {/* Animated Progression Card */}
      <div className="relative overflow-hidden rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/70 via-surface-900 to-surface-950 p-4 shadow-xl">
        <motion.span
          animate={{ y: [0, -7, 0], rotate: [-5, 5, -5] }}
          transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -right-2 -top-3 select-none text-7xl font-black text-indigo-500/10"
        >
          B
        </motion.span>

        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Avatar name={me.name} size="lg" online />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white">{me.name}</h2>
                <span className="rounded-md bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                  Niv. {me.level}
                </span>
              </div>
              <p className="text-xs font-medium text-zinc-400">{me.rankTitle}</p>
            </div>
          </div>
          <div className="text-right">
            <div className="text-lg font-black tabular-nums text-white">
              {unlockedCount}/{badges.length}
            </div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Trophées</div>
          </div>
        </div>

        <div className="relative z-10 mt-3.5">
          <div className="mb-1 flex justify-between text-[11px] font-medium text-zinc-400">
            <span>Niveau {me.level + 1}</span>
            <span className="tabular-nums text-indigo-300">
              {me.xp} / {me.nextLevelXp} XP
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-950/90">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${xpPct}%` }}
              transition={{ duration: 0.6 }}
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-400"
            />
          </div>
        </div>
      </div>

      {/* 16 Trophies Section */}
      <div className="rounded-2xl border border-zinc-800/90 bg-surface-900 p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-white">Trophées ({unlockedCount}/{badges.length})</h3>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
            <Sparkles className="h-3 w-3" /> +50 crédits / trophée
          </span>
        </div>

        <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-surface-950 p-1">
          {[
            { id: 'all', lbl: `Tous (${badges.length})` },
            { id: 'unlocked', lbl: `Débloqués (${unlockedCount})` },
            { id: 'locked', lbl: `À faire (${badges.length - unlockedCount})` }
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id as 'all' | 'unlocked' | 'locked')}
              className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                filter === f.id ? 'bg-surface-800 text-white' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {f.lbl}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {visibleBadges.map((b) => {
            const tier = TIER_STYLES[b.tier || 'commun'] || TIER_STYLES.commun;
            const pct = Math.round((b.progress / Math.max(1, b.target)) * 100);
            return (
              <div
                key={b.id}
                className={`rounded-xl border p-3 transition ${
                  b.unlocked
                    ? `${tier.ring} bg-surface-950`
                    : 'border-zinc-800/60 bg-surface-950/60 opacity-70'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                      b.unlocked ? 'bg-indigo-500 text-white' : 'bg-zinc-800 text-zinc-500'
                    }`}
                  >
                    {b.unlocked ? <TrophyIcon id={b.id} className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                  </span>
                  <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${tier.badge}`}>
                    {tier.label}
                  </span>
                </div>
                <div className="mt-2 text-xs font-semibold text-zinc-100">{b.name}</div>
                <div className="mt-0.5 text-[10px] text-zinc-500">{b.desc}</div>
                <div className="mt-2 flex items-center gap-1.5">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className={`h-full rounded-full ${b.unlocked ? 'bg-emerald-400' : 'bg-indigo-500/60'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-semibold tabular-nums text-zinc-400">
                    {b.progress}/{b.target}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Salon Activity Feed */}
      <div className="rounded-2xl border border-zinc-800/90 bg-surface-900 p-4">
        <div className="mb-3 flex items-center gap-2">
          <Activity className="h-4 w-4 text-indigo-400" />
          <h3 className="text-sm font-semibold text-white">Activité du salon</h3>
        </div>
        {(state.activity || []).length === 0 ? (
          <p className="text-xs text-zinc-500">Aucune activité récente dans le salon.</p>
        ) : (
          <div className="divide-y divide-zinc-800/70">
            {state.activity!.map((ev) => (
              <div key={ev.id} className="py-2 text-xs text-zinc-300 first:pt-0 last:pb-0">
                {ev.text}
              </div>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
};
