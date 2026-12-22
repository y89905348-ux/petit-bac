import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  Bot,
  Check,
  ChevronLeft,
  Globe2,
  MessageSquare,
  ShoppingBag,
  Sparkles,
  Swords,
  Trophy,
  Users,
  X
} from 'lucide-react';

interface Props {
  open: boolean;
  roomCode: string;
  onClose: () => void;
  onStartBotDemo?: () => void;
}

const BAC_DEMO_ROWS = [
  { cat: 'Prénom', word: 'Martin', pts: '+20', tone: 'text-emerald-400' },
  { cat: 'Pays / Ville', word: 'Madrid', pts: '+10', tone: 'text-amber-400' },
  { cat: 'Animal', word: 'Marmotte', pts: '+20', tone: 'text-emerald-400' }
];

const COUNTRY_SLOTS = ['F', 'R', 'A', 'N', 'C', 'E'];

export const OnboardingModal: React.FC<Props> = ({ open, roomCode, onClose, onStartBotDemo }) => {
  const [step, setStep] = useState(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    const id = setInterval(() => setTick((t) => (t + 1) % 6), 1100);
    return () => clearInterval(id);
  }, [open]);

  if (!open) return null;

  const totalSteps = 4;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-md rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Top bar: progress & skip */}
        <div className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-zinc-900">
          <div className="flex items-center gap-1.5 flex-1 mr-4">
            {Array.from({ length: totalSteps }).map((_, i) => (
              <div
                key={i}
                className={`h-1.5 rounded-full flex-1 transition-all duration-300 ${
                  i <= step ? 'bg-indigo-500' : 'bg-zinc-800'
                }`}
              />
            ))}
          </div>
          <button
            onClick={onClose}
            className="text-xs font-medium text-zinc-400 hover:text-white flex items-center gap-1 transition"
          >
            Passer
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Step Content */}
        <div className="p-5 min-h-[340px] flex flex-col justify-between">
          <AnimatePresence mode="wait">
            {step === 0 && (
              <motion.div
                key="s0"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                className="space-y-4"
              >
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-indigo-300 text-xs font-medium">
                  <Sparkles className="w-3.5 h-3.5" />
                  Guide rapide · 1/4
                </div>
                <div>
                  <h2 className="text-xl font-bold text-white tracking-tight">Bienvenue dans l'Arène</h2>
                  <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed">
                    Affronte tes amis en direct sur ton téléphone — ou entraîne-toi 24h/24 contre les joueurs IA du salon.
                  </p>
                </div>

                {/* Mini visual */}
                <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-indigo-400" />
                      Ton salon privé
                    </span>
                    <span className="font-mono font-semibold text-white bg-zinc-800 px-2 py-0.5 rounded">
                      {roomCode}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {[
                      { name: 'Léo', lvl: 'Facile', tone: 'text-emerald-400' },
                      { name: 'Maya', lvl: 'Normal', tone: 'text-amber-400' },
                      { name: 'Kael', lvl: 'Expert', tone: 'text-rose-400' }
                    ].map((b) => (
                      <div key={b.name} className="rounded-lg bg-zinc-950 border border-zinc-800 p-2.5 text-center">
                        <div className="w-7 h-7 mx-auto rounded-full bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center mb-1">
                          <Bot className="w-3.5 h-3.5 text-indigo-400" />
                        </div>
                        <div className="text-xs font-semibold text-white">{b.name}</div>
                        <div className={`text-[10px] font-medium ${b.tone}`}>IA · {b.lvl}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {step === 1 && (
              <motion.div
                key="s1"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                className="space-y-4"
              >
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-indigo-300 text-xs font-medium">
                  <Swords className="w-3.5 h-3.5" />
                  Petit Bac · 2/4
                </div>
                <div>
                  <h2 className="text-xl font-bold text-white tracking-tight">Trouve un mot par catégorie</h2>
                  <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed">
                    Une lettre est tirée au sort. Le premier qui termine appuie sur <strong className="text-white">STOP</strong> et toutes les copies sont corrigées automatiquement.
                  </p>
                </div>

                {/* Animated Petit Bac mini-demo */}
                <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-zinc-400">Lettre du duel</span>
                    <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white font-bold text-sm flex items-center justify-center">
                      M
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {BAC_DEMO_ROWS.map((row, i) => {
                      const revealed = tick >= i + 1;
                      return (
                        <div
                          key={row.cat}
                          className="flex items-center justify-between px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800/80 text-xs"
                        >
                          <span className="text-zinc-400">{row.cat}</span>
                          <span className="font-semibold text-white">
                            {revealed ? row.word : <span className="text-zinc-600">...</span>}
                          </span>
                          <span className={`font-mono font-semibold ${revealed ? row.tone : 'text-zinc-700'}`}>
                            {revealed ? row.pts : '--'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1">
                    <span><strong className="text-emerald-400">20 pts</strong> mot unique</span>
                    <span><strong className="text-amber-400">10 pts</strong> mot commun</span>
                    <span><strong className="text-rose-400">0 pt</strong> doublon</span>
                  </div>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="s2"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                className="space-y-4"
              >
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs font-medium">
                  <Globe2 className="w-3.5 h-3.5" />
                  Duel Pays · 3/4
                </div>
                <div>
                  <h2 className="text-xl font-bold text-white tracking-tight">Devine le pays secret (7 erreurs)</h2>
                  <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed">
                    Chacun choisit un pays en secret. À tour de rôle, proposez une lettre : le premier qui reconstruit le pays adverse gagne. À 7 erreurs, c'est perdu !
                  </p>
                </div>

                {/* Animated Country Duel mini-demo */}
                <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">Pays adverse</span>
                    <span className="text-rose-400 font-medium">Erreurs : {Math.min(2, Math.floor(tick / 2))} / 7</span>
                  </div>
                  <div className="flex items-center justify-center gap-1.5 py-1">
                    {COUNTRY_SLOTS.map((ch, idx) => {
                      const shown = idx === 0 || idx === 2 || (tick >= 2 && idx === 1) || (tick >= 4 && idx === 5);
                      return (
                        <div
                          key={idx}
                          className={`w-9 h-10 rounded-lg border flex items-center justify-center font-bold text-sm transition-colors ${
                            shown
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-600'
                          }`}
                        >
                          {shown ? ch : '_'}
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-center gap-1.5">
                    {[
                      { l: 'A', ok: true },
                      { l: 'R', ok: true },
                      { l: 'O', ok: false },
                      { l: 'E', ok: true },
                      { l: 'T', ok: false }
                    ].map((k) => (
                      <span
                        key={k.l}
                        className={`px-2.5 py-1 rounded-md text-xs font-bold border ${
                          k.ok
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                            : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                        }`}
                      >
                        {k.l}
                      </span>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="s3"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                className="space-y-4"
              >
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-indigo-300 text-xs font-medium">
                  <Trophy className="w-3.5 h-3.5" />
                  Progression · 4/4
                </div>
                <div>
                  <h2 className="text-xl font-bold text-white tracking-tight">Bonus, Trophées & Chat</h2>
                  <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed">
                    Chaque duel te fait gagner des crédits et débloque des trophées pour dominer le classement.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-start gap-3 p-3 rounded-xl bg-zinc-900/90 border border-zinc-800">
                    <ShoppingBag className="w-4 h-4 text-indigo-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-white">Boutique de Bonus</div>
                      <div className="text-[11px] text-zinc-400">Auto-Remplir, Double ×2 et +20 secondes activables en plein duel.</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 p-3 rounded-xl bg-zinc-900/90 border border-zinc-800">
                    <Trophy className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-white">16 Trophées & Classement</div>
                      <div className="text-[11px] text-zinc-400">Suis ta progression du rang Commun jusqu'à Légendaire.</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 p-3 rounded-xl bg-zinc-900/90 border border-zinc-800">
                    <MessageSquare className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-white">Chat du salon en direct</div>
                      <div className="text-[11px] text-zinc-400">Discute avec tes amis à tout moment depuis l'icône Chat en haut.</div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Footer Buttons */}
          <div className="pt-5 flex items-center justify-between gap-2">
            {step > 0 ? (
              <button
                onClick={() => setStep((s) => s - 1)}
                className="px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-300 hover:text-white flex items-center gap-1 transition"
              >
                <ChevronLeft className="w-4 h-4" />
                Retour
              </button>
            ) : (
              <div />
            )}

            {step < totalSteps - 1 ? (
              <button
                onClick={() => setStep((s) => s + 1)}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 transition"
              >
                Suivant
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <div className="flex items-center gap-2">
                {onStartBotDemo && (
                  <button
                    onClick={() => {
                      onClose();
                      onStartBotDemo();
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-indigo-500/40 text-indigo-300 hover:bg-indigo-500/10 text-xs font-semibold flex items-center gap-1.5 transition"
                  >
                    <Bot className="w-3.5 h-3.5" />
                    Duel vs Bot
                  </button>
                )}
                <button
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <Check className="w-4 h-4" />
                  C'est parti
                </button>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
};
