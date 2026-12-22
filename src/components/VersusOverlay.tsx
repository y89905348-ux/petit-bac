import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Swords, Globe2, Grid2X2 } from 'lucide-react';
import { Avatar } from './Avatar';

export interface VersusData {
  mode: 'bac' | 'country' | 'checkers';
  number: number;
  leftName: string;
  rightName: string;
}

interface Props {
  data: VersusData | null;
}

export const VersusOverlay: React.FC<Props> = ({ data }) => {
  return (
    <AnimatePresence>
      {data && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-zinc-950/95 px-6 backdrop-blur-lg"
        >
          {/* Dynamic diagonal speed glow */}
          <motion.div
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: [0, 0.7, 0.35], scale: [0.5, 1.4, 1.1] }}
            transition={{ duration: 0.7 }}
            className="pointer-events-none absolute h-80 w-80 rounded-full bg-indigo-500/25 blur-3xl"
          />

          {/* Mode pill */}
          <motion.div
            initial={{ opacity: 0, y: -24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            className="mb-8 inline-flex items-center gap-2 rounded-full border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-1 text-xs font-bold uppercase tracking-widest text-indigo-300"
          >
            {data.mode === 'checkers' ? (
              <>
                <Grid2X2 className="h-3.5 w-3.5" /> Duel Dames #{data.number}
              </>
            ) : data.mode === 'country' ? (
              <>
                <Globe2 className="h-3.5 w-3.5" /> Duel Pays #{data.number}
              </>
            ) : (
              <>
                <Swords className="h-3.5 w-3.5" /> Petit Bac #{data.number}
              </>
            )}
          </motion.div>

          {/* Clash Arena with slight impact shake */}
          <motion.div
            animate={{ x: [0, -6, 6, -3, 3, 0] }}
            transition={{ delay: 0.26, duration: 0.32 }}
            className="relative flex w-full max-w-sm items-center justify-between gap-2"
          >
            {/* Left Fighter */}
            <motion.div
              initial={{ x: -160, opacity: 0, scale: 0.8 }}
              animate={{ x: 0, opacity: 1, scale: 1 }}
              transition={{ type: 'spring', stiffness: 360, damping: 20 }}
              className="flex flex-1 flex-col items-center text-center"
            >
              <div className="rounded-full p-1 ring-2 ring-indigo-500/60 shadow-lg shadow-indigo-500/30">
                <Avatar name={data.leftName} size="lg" />
              </div>
              <span className="mt-2.5 max-w-[110px] truncate text-sm font-bold text-white">
                {data.leftName}
              </span>
            </motion.div>

            {/* VS Slam Badge */}
            <motion.div
              initial={{ scale: 3, rotate: -25, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ delay: 0.18, type: 'spring', stiffness: 480, damping: 16 }}
              className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-xl font-black italic tracking-tighter text-white shadow-xl shadow-indigo-500/40 ring-2 ring-white/20"
            >
              VS
            </motion.div>

            {/* Right Fighter */}
            <motion.div
              initial={{ x: 160, opacity: 0, scale: 0.8 }}
              animate={{ x: 0, opacity: 1, scale: 1 }}
              transition={{ type: 'spring', stiffness: 360, damping: 20 }}
              className="flex flex-1 flex-col items-center text-center"
            >
              <div className="rounded-full p-1 ring-2 ring-rose-500/60 shadow-lg shadow-rose-500/30">
                <Avatar name={data.rightName} size="lg" />
              </div>
              <span className="mt-2.5 max-w-[110px] truncate text-sm font-bold text-white">
                {data.rightName}
              </span>
            </motion.div>
          </motion.div>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.45 }}
            className="mt-8 text-xs font-semibold uppercase tracking-widest text-zinc-400"
          >
            Prépare-toi...
          </motion.p>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
