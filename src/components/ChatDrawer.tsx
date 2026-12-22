import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageSquare, Send, X } from 'lucide-react';
import { ChatMessage } from '../types';
import { Avatar } from './Avatar';

interface Props {
  open: boolean;
  roomCode: string;
  myId: string;
  messages: ChatMessage[];
  onClose: () => void;
  onSend: (text: string) => Promise<void> | void;
}

const QUICK_MESSAGES = ['Qui est dispo ?', 'On lance un duel ?', 'Revanche !', 'Bien joué !'];

function formatClock(ts: number) {
  try {
    return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export const ChatDrawer: React.FC<Props> = ({ open, roomCode, myId, messages, onClose, onSend }) => {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  }, [open, messages.length]);

  const submit = async (val: string) => {
    const clean = val.trim();
    if (!clean || sending) return;
    setSending(true);
    setText('');
    try {
      await onSend(clean);
    } finally {
      setSending(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end"
          onClick={onClose}
        >
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-full bg-zinc-950 border-l border-zinc-800 flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-zinc-800 bg-zinc-950/95">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
                  <MessageSquare className="w-4 h-4 text-indigo-400" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">Chat du salon</h2>
                  <p className="text-[11px] text-zinc-400 font-mono">Salon {roomCode} · Temps réel</p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition"
                aria-label="Fermer le chat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-6">
                  <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-3">
                    <MessageSquare className="w-5 h-5 text-zinc-500" />
                  </div>
                  <p className="text-sm font-medium text-zinc-300">Aucun message pour l'instant</p>
                  <p className="text-xs text-zinc-500 mt-1">
                    Lance la discussion ou invite tes amis du salon à faire un duel.
                  </p>
                </div>
              ) : (
                messages.map((m) => {
                  const isMe = m.playerId === myId;
                  return (
                    <div key={m.id} className={`flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}>
                      {!isMe && <Avatar name={m.playerName} size="sm" />}
                      <div className={`max-w-[78%] flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                        <div className="flex items-center gap-1.5 mb-0.5 px-1">
                          {!isMe && <span className="text-[11px] font-medium text-zinc-400">{m.playerName}</span>}
                          <span className="text-[10px] text-zinc-600">{formatClock(m.at)}</span>
                        </div>
                        <div
                          className={`px-3 py-2 rounded-2xl text-sm leading-relaxed break-words ${
                            isMe
                              ? 'bg-indigo-600 text-white rounded-br-sm'
                              : 'bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-bl-sm'
                          }`}
                        >
                          {m.text}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {/* Quick messages */}
            <div className="px-3 pt-2 pb-1.5 border-t border-zinc-900 flex gap-1.5 overflow-x-auto no-scrollbar">
              {QUICK_MESSAGES.map((qm) => (
                <button
                  key={qm}
                  type="button"
                  onClick={() => submit(qm)}
                  className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium bg-zinc-900 border border-zinc-800 text-zinc-300 hover:border-indigo-500/50 hover:text-white transition"
                >
                  {qm}
                </button>
              ))}
            </div>

            {/* Input bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit(text);
              }}
              className="p-3 border-t border-zinc-800 bg-zinc-950 flex items-center gap-2"
            >
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={280}
                placeholder="Écrire un message..."
                className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={!text.trim() || sending}
                className="w-10 h-10 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white flex items-center justify-center transition shrink-0"
                aria-label="Envoyer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
