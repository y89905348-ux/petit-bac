import React from 'react';
import { motion } from 'framer-motion';
import { Coins, Wand2, Zap, Timer, ShoppingBag, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { apiPost } from '../lib/api';
import { SFX } from '../lib/sound';
import type { RoomState, SessionData } from '../types';

interface ShopViewProps {
  state: RoomState;
  session: SessionData;
  onStateChange: (next: RoomState) => void;
}

function PowerupIcon({ id, className }: { id: string; className?: string }) {
  if (id === 'autofill') return <Wand2 className={className} />;
  if (id === 'double') return <Zap className={className} />;
  return <Timer className={className} />;
}

export const ShopView: React.FC<ShopViewProps> = ({ state, session, onStateChange }) => {
  const me = state.me!;
  const catalog = state.powerupCatalog || [];
  const inv = me.inventory || { autofill: 0, double: 0, extra_time: 0 };

  const buyPowerup = async (type: 'autofill' | 'double' | 'extra_time', name: string) => {
    try {
      const data = await apiPost('/api/powerup/buy', session, { type });
      SFX.land();
      onStateChange(data.state);
      toast.success(`${name} ajouté à ton inventaire`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Crédits insuffisants');
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      {/* Credits Balance Hero */}
      <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/50 via-surface-900 to-surface-950 p-5">
        <div className="flex items-center justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-400">
              <ShoppingBag className="h-3.5 w-3.5" /> Boutique & Inventaire
            </span>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-black tabular-nums text-white">{me.credits}</span>
              <span className="text-sm font-semibold text-emerald-400">crédits</span>
            </div>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
            <Coins className="h-6 w-6" />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-medium text-zinc-400">
          <span className="rounded-lg border border-zinc-800 bg-surface-950 px-2.5 py-1">+30 / duel</span>
          <span className="rounded-lg border border-zinc-800 bg-surface-950 px-2.5 py-1">+50 / victoire</span>
          <span className="rounded-lg border border-zinc-800 bg-surface-950 px-2.5 py-1">+50 / trophée</span>
        </div>
      </div>

      {/* Power-Ups Catalog */}
      <div className="space-y-3">
        {catalog.map((item) => {
          const count = inv[item.id] || 0;
          const canAfford = me.credits >= item.cost;
          return (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3.5 rounded-2xl border border-zinc-800/90 bg-surface-900 p-4"
            >
              <div className="flex min-w-0 items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/25">
                  <PowerupIcon id={item.id} className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-white">{item.name}</h3>
                    <span className="rounded-md bg-zinc-800 px-1.5 py-0.5 text-[11px] font-semibold text-zinc-200">
                      En stock : {count}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">{item.desc}</p>
                </div>
              </div>

              <button
                type="button"
                disabled={!canAfford}
                onClick={() => buyPowerup(item.id, item.name)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-400 active:scale-95 disabled:bg-zinc-800 disabled:text-zinc-500"
              >
                <Coins className="h-3.5 w-3.5" />
                {item.cost}
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2.5 rounded-2xl border border-zinc-800/70 bg-surface-900/60 p-3.5 text-xs text-zinc-400">
        <Sparkles className="h-4 w-4 shrink-0 text-indigo-400" />
        <span>Tes bonus s'activent directement dans la barre en haut de l'écran pendant un duel.</span>
      </div>
    </motion.div>
  );
};
