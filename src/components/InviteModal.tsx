import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Copy, QrCode, Share2, X } from 'lucide-react';
import { toast } from 'sonner';

interface InviteModalProps {
  open: boolean;
  roomCode: string;
  onClose: () => void;
  onShareLink: () => void;
}

export const InviteModal: React.FC<InviteModalProps> = ({ open, roomCode, onClose, onShareLink }) => {
  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?room=${encodeURIComponent(roomCode)}`
      : '';
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=10&data=${encodeURIComponent(inviteUrl)}`;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      toast.success(`Code salon ${roomCode} copié`);
    } catch {}
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 40, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 40, opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 400, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-t-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-indigo-400" />
                <h3 className="text-base font-bold text-white">Inviter dans le salon</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs text-zinc-400">
              Fais scanner ce QR Code à un ami pour qu'il rejoigne directement ton salon.
            </p>

            <div className="mt-4 flex flex-col items-center rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
              <div className="rounded-xl bg-white p-2.5 shadow-lg">
                <img
                  src={qrSrc}
                  alt={`QR Code salon ${roomCode}`}
                  width={184}
                  height={184}
                  className="h-44 w-44 rounded-md"
                />
              </div>
              <button
                type="button"
                onClick={copyCode}
                className="mt-3 inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-mono text-sm font-bold tracking-widest text-white hover:border-indigo-500"
              >
                {roomCode}
                <Copy className="h-3.5 w-3.5 text-indigo-400" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onShareLink();
                onClose();
              }}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 py-3 text-xs font-semibold text-white transition hover:bg-indigo-400"
            >
              <Share2 className="h-4 w-4" />
              Partager le lien d'invitation
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
