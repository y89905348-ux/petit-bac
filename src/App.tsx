import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Swords,
  Trophy,
  ShoppingBag,
  Award,
  Bell,
  Volume2,
  VolumeX,
  Link2,
  Settings,
  Download,
  LogOut,
  X,
  StopCircle,
  MessageSquare,
  HelpCircle,
  QrCode,
  WifiOff
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { PlayView } from './components/PlayView';
import { ShopView } from './components/ShopView';
import { TrophiesView } from './components/TrophiesView';
import { RankingView } from './components/RankingView';
import { ChatDrawer } from './components/ChatDrawer';
import { OnboardingModal } from './components/OnboardingModal';
import { InviteModal } from './components/InviteModal';
import { VersusOverlay, type VersusData } from './components/VersusOverlay';
import { ArenaAmbient } from './components/ArenaAmbient';
import { Avatar } from './components/Avatar';
import { apiGetState, apiPost, loadSession, saveSession } from './lib/api';
import { isSoundEnabled, SFX, toggleSound, vibrate } from './lib/sound';
import type { RoomState, SessionData } from './types';

interface InAppNotif {
  id: string;
  title: string;
  body: string;
  time: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const App: React.FC = () => {
  const [session, setSession] = useState<SessionData>(() => loadSession());
  const [state, setState] = useState<RoomState | null>(null);
  const [tab, setTab] = useState<'play' | 'shop' | 'trophies' | 'ranking'>('play');
  const [reviewDuelId, setReviewDuelId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [roomDraft, setRoomDraft] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<InAppNotif[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);
  const [demoOpen, setDemoOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const chatOpenRef = useRef(false);
  chatOpenRef.current = chatOpen;

  const pushInAppNotif = useCallback((title: string, body: string) => {
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setNotifications((prev) => [{ id: String(Date.now() + Math.random()), title, body, time }, ...prev].slice(0, 25));
    setUnreadCount((c) => c + 1);
  }, []);

  // Overlays (VS / Roulette / STOP / Flying Reactions)
  const [versus, setVersus] = useState<VersusData | null>(null);
  const [roulette, setRoulette] = useState<{ letter: string; number: number; landed: boolean } | null>(null);
  const [stopOverlay, setStopOverlay] = useState<string | null>(null);
  const [flyingReactions, setFlyingReactions] = useState<Array<{ id: string; text: string; offsetX: number }>>([]);

  const liveAnswersRef = useRef<Record<string, string>>({});
  const autoSubmittedRef = useRef<string | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const refreshState = useCallback(async () => {
    try {
      const s = sessionRef.current;
      const fresh = await apiGetState(s);
      if (!fresh.me && s.token) {
        const cleared = { ...s, token: null, playerId: null };
        saveSession(cleared);
        setSession(cleared);
      }
      setState(fresh);
      return fresh;
    } catch {
      return null;
    }
  }, []);

  // PWA Service Worker & Install Prompt
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      toast.success("Application installée sur l'écran d'accueil");
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Initial load
  useEffect(() => {
    refreshState();
  }, [refreshState]);

  // First-connection interactive demo trigger
  useEffect(() => {
    const pid = state?.me?.id;
    if (!pid) return;
    try {
      const key = `petitbac_demo_seen_${pid}`;
      if (!localStorage.getItem(key)) {
        setDemoOpen(true);
      }
    } catch {}
  }, [state?.me?.id]);

  const handleCloseDemo = () => {
    setDemoOpen(false);
    const pid = state?.me?.id;
    if (pid) {
      try { localStorage.setItem(`petitbac_demo_seen_${pid}`, '1'); } catch {}
    }
  };

  const runRoulette = useCallback((finalLetter: string, number: number) => {
    const pool = 'ABCDEFGHIJLMNOPRSTUV';
    let ticks = 0;
    setRoulette({ letter: pool[0], number, landed: false });
    const iv = window.setInterval(() => {
      ticks++;
      if (ticks < 13) {
        SFX.tick();
        setRoulette({ letter: pool[Math.floor(Math.random() * pool.length)], number, landed: false });
      } else {
        window.clearInterval(iv);
        SFX.land();
        setRoulette({ letter: finalLetter, number, landed: true });
        window.setTimeout(() => setRoulette(null), 900);
      }
    }, 68);
  }, []);

  const triggerAutoSubmit = useCallback(async (duelId: string) => {
    if (autoSubmittedRef.current === duelId) return;
    autoSubmittedRef.current = duelId;
    try {
      const data = await apiPost('/api/duel/autosubmit', sessionRef.current, {
        duelId,
        answers: liveAnswersRef.current
      });
      setState(data.state);
    } catch {}
  }, []);

  // Mobile Back Button / Gesture Handler (navigates in-app instead of exiting PWA)
  const navStateRef = useRef({
    chatOpen: false,
    notifOpen: false,
    settingsOpen: false,
    inviteOpen: false,
    demoOpen: false,
    reviewDuelId: null as string | null,
    tab: 'play' as 'play' | 'shop' | 'trophies' | 'ranking',
    inActiveDuel: false
  });
  navStateRef.current = {
    chatOpen,
    notifOpen,
    settingsOpen,
    inviteOpen,
    demoOpen,
    reviewDuelId,
    tab,
    inActiveDuel: Boolean(
      state?.activeDuel && (state.activeDuel.status === 'playing' || state.activeDuel.status === 'picking')
    )
  };
  const lastBackPressRef = useRef(0);

  useEffect(() => {
    if (!session.token) return;
    // Push one history guard state so hardware/gesture Back fires popstate inside the app
    if (!window.history.state?.appGuard) {
      window.history.pushState({ appGuard: true }, '', window.location.href);
    }

    const onPopState = () => {
      const nav = navStateRef.current;

      // 1. Close any open modal/drawer first
      if (nav.chatOpen) {
        setChatOpen(false);
        window.history.pushState({ appGuard: true }, '', window.location.href);
        return;
      }
      if (nav.notifOpen) {
        setNotifOpen(false);
        window.history.pushState({ appGuard: true }, '', window.location.href);
        return;
      }
      if (nav.settingsOpen) {
        setSettingsOpen(false);
        window.history.pushState({ appGuard: true }, '', window.location.href);
        return;
      }
      if (nav.inviteOpen) {
        setInviteOpen(false);
        window.history.pushState({ appGuard: true }, '', window.location.href);
        return;
      }
      if (nav.demoOpen) {
        handleCloseDemo();
        window.history.pushState({ appGuard: true }, '', window.location.href);
        return;
      }

      // 2. Exit finished duel review back to home
      if (nav.reviewDuelId) {
        setReviewDuelId(null);
        window.history.pushState({ appGuard: true }, '', window.location.href);
        return;
      }

      // 3. Return from secondary tab to Play tab
      if (nav.tab !== 'play') {
        setTab('play');
        window.history.pushState({ appGuard: true }, '', window.location.href);
        return;
      }

      // 4. Protect active duel from accidental exit
      if (nav.inActiveDuel) {
        toast('Utilise « Abandonner » si tu veux quitter le duel');
        window.history.pushState({ appGuard: true }, '', window.location.href);
        return;
      }

      // 5. On home screen: require double-back within 2s to exit app
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        return; // Allow browser/PWA to go back/exit on second press
      }
      lastBackPressRef.current = now;
      toast('Appuie encore une fois sur Retour pour quitter');
      window.history.pushState({ appGuard: true }, '', window.location.href);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [session.token]);

  // Real-Time SSE Connection + Visibility/Online Auto-Resync
  useEffect(() => {
    if (!session.token || !session.room) return;
    const url = `/api/events?room=${encodeURIComponent(session.room)}&token=${encodeURIComponent(session.token)}`;
    const es = new EventSource(url);

    es.onopen = () => {
      setReconnecting(false);
    };

    es.onerror = () => {
      setReconnecting(true);
    };

    const onVisibleOrOnline = () => {
      if (document.visibilityState === 'visible') {
        refreshState();
      }
    };
    document.addEventListener('visibilitychange', onVisibleOrOnline);
    window.addEventListener('online', onVisibleOrOnline);

    es.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        const myId = sessionRef.current.playerId;

        if (msg.type === 'CHALLENGE' && msg.targetIds?.includes(myId)) {
          SFX.challenge();
          vibrate([120, 60, 120]);
          const modeLbl = msg.mode === 'country' ? 'Duel Pays' : msg.mode === 'checkers' ? 'Dames' : 'Petit Bac';
          toast(`${msg.challengerName} te défie en ${modeLbl}`, {
            action: { label: 'Voir', onClick: () => setTab('play') }
          });
          pushInAppNotif(`Défi ${modeLbl}`, `${msg.challengerName} t'invite à un duel`);
          await refreshState();
        } else if (msg.type === 'DUEL_START' && msg.participantIds?.includes(myId)) {
          autoSubmittedRef.current = null;
          setReviewDuelId(null);
          setTab('play');
          SFX.challenge();
          vibrate([80, 40, 120]);
          const fresh = await refreshState();
          const active = fresh?.activeDuel;
          const opp = active?.participants.find((p) => p.id !== myId);
          setVersus({
            mode: msg.mode === 'country' ? 'country' : msg.mode === 'checkers' ? 'checkers' : 'bac',
            number: msg.number,
            leftName: sessionRef.current.name || 'Toi',
            rightName: opp?.name || 'Adversaire'
          });
          window.setTimeout(() => {
            setVersus(null);
            if (msg.mode !== 'country' && msg.mode !== 'checkers' && msg.letter) {
              runRoulette(msg.letter, msg.number);
            }
          }, 1450);
          pushInAppNotif(
            `Duel #${msg.number} lancé`,
            msg.mode === 'country'
              ? 'Choisis ton pays secret'
              : msg.mode === 'checkers'
                ? 'Plateau 8×8 prêt — à vous de jouer'
                : `Lettre tirée : ${msg.letter}`
          );
        } else if (msg.type === 'CHECKERS_MOVE') {
          if (msg.nextPlayerId === myId) {
            SFX.tick();
            vibrate(50);
          }
          await refreshState();
        } else if (msg.type === 'COUNTRY_TURN') {
          if (msg.nextPlayerId === myId) {
            SFX.tick();
            vibrate(80);
            toast(`À ton tour ! ${msg.fromName} a joué "${msg.letter}" (${msg.hit ? 'trouvée' : 'ratée'})`);
            pushInAppNotif('À ton tour (Duel Pays)', `${msg.fromName} a proposé "${msg.letter}"`);
          }
          await refreshState();
        } else if (msg.type === 'COUNTRY_TIMEOUT') {
          if (msg.participantIds?.includes(myId)) {
            SFX.tick();
            toast(
              msg.nextPlayerId === myId
                ? `Temps écoulé pour ${msg.timedOutName} — à ton tour !`
                : 'Temps écoulé — ton tour est passé !'
            );
          }
          await refreshState();
        } else if (msg.type === 'DUEL_STOP' && msg.participantIds?.includes(myId)) {
          SFX.stop();
          vibrate([200, 80, 200]);
          setTab('play');
          setStopOverlay(msg.stoppedByName || 'Un joueur');
          pushInAppNotif('STOP déclenché', `${msg.stoppedByName || 'Un joueur'} a terminé la manche`);
          if (msg.stoppedById !== myId) {
            await triggerAutoSubmit(msg.duelId);
          }
          window.setTimeout(async () => {
            const fresh = await refreshState();
            if (!fresh?.activeDuel || fresh.activeDuel.status !== 'stopping') {
              setStopOverlay(null);
            }
          }, 2000);
        } else if (msg.type === 'DUEL_REVIEW') {
          if (msg.participantIds?.includes(myId)) {
            setStopOverlay(null);
            setReviewDuelId(msg.duelId);
            setTab('play');
            SFX.win();
            pushInAppNotif('Duel terminé', 'Les résultats et points sont disponibles');
          }
          await refreshState();
        } else if (msg.type === 'DUEL_CANCELLED' && msg.participantIds?.includes(myId)) {
          setStopOverlay(null);
          setRoulette(null);
          if (msg.byId !== myId) {
            toast(`${msg.byName} a annulé le duel`);
            pushInAppNotif('Duel annulé', `${msg.byName} a annulé ou quitté le duel`);
          }
          await refreshState();
        } else if (msg.type === 'REACTION') {
          if (msg.fromId !== myId) SFX.tick();
          const rid = String(Date.now() + Math.random());
          const offsetX = Math.floor(Math.random() * 140) - 70;
          setFlyingReactions((prev) => [...prev, { id: rid, text: `${msg.fromName} · ${msg.label}`, offsetX }]);
          window.setTimeout(() => {
            setFlyingReactions((prev) => prev.filter((r) => r.id !== rid));
          }, 2200);
          pushInAppNotif('Réaction', `${msg.fromName} : ${msg.label}`);
        } else if (msg.type === 'CHAT_MESSAGE') {
          if (msg.message?.playerId !== myId && !chatOpenRef.current) {
            SFX.tick();
            setChatUnread((c) => c + 1);
            toast(`${msg.message.playerName} : ${msg.message.text}`, {
              action: { label: 'Chat', onClick: () => { setChatOpen(true); setChatUnread(0); } }
            });
          }
          await refreshState();
        } else if (msg.type === 'PROGRESS' || msg.type === 'STATE' || msg.type === 'PRESENCE') {
          await refreshState();
        }
      } catch {}
    };

    return () => {
      es.close();
      document.removeEventListener('visibilitychange', onVisibleOrOnline);
      window.removeEventListener('online', onVisibleOrOnline);
    };
  }, [session.token, session.room, refreshState, runRoulette, triggerAutoSubmit, pushInAppNotif]);

  const handleAuthenticated = (nextSession: SessionData, nextState: RoomState) => {
    saveSession(nextSession);
    setSession(nextSession);
    setState(nextState);
    window.history.replaceState({}, '', `/?room=${encodeURIComponent(nextState.roomCode)}`);
    toast.success(`Bienvenue ${nextSession.name}`);
  };

  const handleLogout = async () => {
    setSettingsOpen(false);
    try { await apiPost('/api/auth/logout', session); } catch {}
    const cleared = { ...session, token: null, playerId: null };
    saveSession(cleared);
    setSession(cleared);
    setState(null);
    setReviewDuelId(null);
    toast('Déconnecté');
  };

  const handleShareLink = async () => {
    const code = state?.roomCode || session.room;
    const url = `${window.location.origin}/?room=${encodeURIComponent(code)}`;
    if (navigator.share) {
      try { await navigator.share({ title: 'Petit Bac', text: `Rejoins mon salon ${code}`, url }); return; } catch {}
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      toast.success("Lien d'invitation copié");
    }
  };

  const handleStopTriggered = async (duelId: string, answers: Record<string, string>, force: boolean) => {
    try {
      const data = await apiPost('/api/duel/stop', session, { duelId, answers, force });
      setState(data.state);
      if (data.state.activeDuel?.status === 'stopping') {
        setStopOverlay(session.name);
      } else {
        setStopOverlay(null);
        setReviewDuelId(duelId);
        SFX.win();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur');
    }
  };

  const handleSwitchRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextRoom = roomDraft.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16);
    if (!nextRoom || nextRoom === session.room) { setSettingsOpen(false); return; }
    const nextSess = { ...session, room: nextRoom };
    saveSession(nextSess);
    setSession(nextSess);
    sessionRef.current = nextSess;
    setReviewDuelId(null);
    setSettingsOpen(false);
    window.history.replaceState({}, '', `/?room=${encodeURIComponent(nextRoom)}`);
    await refreshState();
    toast.success(`Salon changé : ${nextRoom}`);
  };

  const handleOpenNotifs = () => {
    setNotifOpen(true);
    setUnreadCount(0);
  };

  const handleOpenChat = () => {
    setChatOpen(true);
    setChatUnread(0);
  };

  const handleSendChat = async (text: string) => {
    try {
      const data = await apiPost<{ state: RoomState }>('/api/chat/send', session, { text });
      setState(data.state);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Impossible d’envoyer le message');
    }
  };

  const handleStartBotDemo = async () => {
    try {
      const bot = state?.players.find((p) => p.isBot && !p.inDuel);
      if (!bot) return;
      setTab('play');
      const data = await apiPost<{ state: RoomState }>('/api/duel/challenge', session, {
        mode: 'bac',
        targetIds: [bot.id]
      });
      setState(data.state);
      toast.success(`Défi lancé contre ${bot.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Impossible de lancer le duel test');
    }
  };

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === 'accepted') setInstallPrompt(null);
  };

  // --- Unauthenticated: 3D Splash + Login/Register ---
  if (!state?.me || !session.token) {
    return (
      <>
        <Toaster theme="dark" position="top-center" richColors />
        <AuthScreen session={session} onAuthenticated={handleAuthenticated} />
      </>
    );
  }

  const isPlaying = tab === 'play' && (state.activeDuel?.status === 'playing' || state.activeDuel?.status === 'picking');
  const incomingChallenge = !isPlaying
    ? state.pendingChallenges.find((ch) => !ch.acceptedIds.includes(state.me!.id)) || null
    : null;

  const handleRespondIncoming = async (duelId: string, accept: boolean) => {
    try {
      const data = await apiPost<{ state: RoomState }>('/api/duel/respond', session, { duelId, accept });
      setState(data.state);
      if (accept) setTab('play');
      else toast('Défi refusé');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur');
    }
  };

  return (
    <div className="relative mx-auto min-h-dvh max-w-lg bg-surface-950 pb-24 text-zinc-100">
      <ArenaAmbient />
      <Toaster theme="dark" position="top-center" richColors />

      {/* Top Header — Clean 3-Action Mobile Layout */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-zinc-800/80 bg-surface-950/90 px-4 backdrop-blur-xl">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500 text-xs font-black text-white">
            B
          </div>
          <span className="hidden text-sm font-bold tracking-tight text-white sm:inline">Petit Bac</span>
          <button
            type="button"
            onClick={handleShareLink}
            title="Copier le lien du salon"
            className="truncate rounded-md border border-zinc-800 bg-surface-900 px-2.5 py-1 text-[11px] font-semibold tracking-wider text-zinc-200 transition hover:border-indigo-500/50 hover:text-white active:scale-95"
          >
            {state.roomCode}
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleOpenChat}
            className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-surface-900/70 text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
            title="Chat du salon"
          >
            <MessageSquare className="h-4 w-4" />
            {chatUnread > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-indigo-500 px-1 text-[10px] font-bold text-white">
                {chatUnread > 9 ? '9+' : chatUnread}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={handleOpenNotifs}
            className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-surface-900/70 text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
            title="Notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="relative flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-surface-900/70 pl-1 pr-2 text-zinc-300 transition hover:border-indigo-500/50 hover:text-white"
            title="Profil et Paramètres"
          >
            <Avatar name={state.me.name} size="sm" />
            <Settings className="h-3.5 w-3.5 text-zinc-400" />
          </button>
        </div>
      </header>

      {/* Reconnecting Banner */}
      <AnimatePresence>
        {reconnecting && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="relative z-20 flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-500/15 px-4 py-1.5 text-xs font-medium text-amber-200"
          >
            <WifiOff className="h-3.5 w-3.5 animate-pulse" />
            Reconnexion au salon en cours...
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content with Smooth Opacity Transitions (no transform so fixed children stay viewport-anchored) */}
      <main className="relative z-10 px-4 py-4">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
          >
            {tab === 'play' && (
              <PlayView
                state={state}
                session={session}
                reviewDuelId={reviewDuelId}
                onClearReview={() => setReviewDuelId(null)}
                onStateChange={setState}
                onShareLink={handleShareLink}
                onStopTriggered={handleStopTriggered}
                liveAnswersRef={liveAnswersRef}
              />
            )}
            {tab === 'shop' && <ShopView state={state} session={session} onStateChange={setState} />}
            {tab === 'trophies' && <TrophiesView state={state} />}
            {tab === 'ranking' && <RankingView state={state} />}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Clean 4-Tab Bottom Navigation */}
      {!isPlaying && (
        <nav className="fixed inset-x-0 bottom-0 z-30 mx-auto grid w-full max-w-lg grid-cols-4 border-t border-zinc-800/80 bg-surface-950/95 px-2 py-2 backdrop-blur-xl">
          {[
            { id: 'play', label: 'Jouer', Icon: Swords },
            { id: 'shop', label: 'Boutique', Icon: ShoppingBag },
            { id: 'trophies', label: 'Trophées', Icon: Award },
            { id: 'ranking', label: 'Classement', Icon: Trophy }
          ].map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (id === 'play') setReviewDuelId(null);
                  setTab(id as 'play' | 'shop' | 'trophies' | 'ranking');
                }}
                className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                  active ? 'text-indigo-400' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* In-App Notifications Drawer */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setNotifOpen(false)} />
          <div className="relative z-10 max-h-[75dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-zinc-800 bg-surface-900 p-5 sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Notifications</h3>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {notifications.length === 0 ? (
              <p className="mt-4 text-center text-xs text-zinc-500">
                Aucune notification pour le moment. Les défis, tours de jeu et réactions apparaissent ici en direct.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-zinc-800/70">
                {notifications.map((n) => (
                  <div key={n.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div>
                      <div className="text-xs font-semibold text-white">{n.title}</div>
                      <div className="text-xs text-zinc-400">{n.body}</div>
                    </div>
                    <span className="shrink-0 text-[10px] text-zinc-500">{n.time}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Cinematic VS Intro Overlay */}
      <VersusOverlay data={versus} />

      {/* Flying Live Reactions */}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center">
        <AnimatePresence>
          {flyingReactions.map((r) => (
            <motion.div
              key={r.id}
              initial={{ opacity: 0, y: 20, x: r.offsetX, scale: 0.7 }}
              animate={{ opacity: [0, 1, 1, 0], y: -180, x: r.offsetX, scale: [0.7, 1.05, 1, 0.9] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 2.1, ease: 'easeOut' }}
              className="absolute rounded-full border border-indigo-500/40 bg-zinc-900/95 px-3.5 py-1.5 text-xs font-bold text-white shadow-xl shadow-indigo-500/20"
            >
              {r.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Letter Roulette Overlay */}
      <AnimatePresence>
        {roulette && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-surface-950/90 backdrop-blur-md"
          >
            <motion.div
              animate={roulette.landed ? { scale: [0.85, 1.12, 1] } : { scale: 1 }}
              className="flex h-32 w-32 items-center justify-center rounded-3xl bg-indigo-500 text-7xl font-black text-white shadow-2xl shadow-indigo-500/40"
            >
              {roulette.letter}
            </motion.div>
            <p className="mt-5 text-lg font-bold text-white">Duel #{roulette.number}</p>
            <p className="mt-1 text-xs text-zinc-400">
              {roulette.landed ? `Lettre tirée : ${roulette.letter}` : 'Tirage de la lettre...'}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* STOP Overlay */}
      <AnimatePresence>
        {stopOverlay && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-surface-950/90 px-6 text-center backdrop-blur-md"
          >
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/40">
              <StopCircle className="h-10 w-10" />
            </div>
            <h2 className="mt-4 text-2xl font-black tracking-tight text-white">
              STOP — {stopOverlay}
            </h2>
            <p className="mt-1.5 text-sm text-zinc-400">
              Remise automatique et correction des copies...
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Settings Sheet / Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setSettingsOpen(false)} />
          <div className="relative z-10 w-full max-w-md rounded-t-2xl border border-zinc-800 bg-surface-900 p-5 sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Paramètres</h3>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex items-center gap-3 rounded-xl border border-zinc-800 bg-surface-950 p-3">
              <Avatar name={state.me.name} size="md" online />
              <div>
                <div className="text-sm font-semibold text-white">{state.me.name}</div>
                <div className="text-xs text-zinc-400">
                  Salon {state.roomCode} · {state.me.totalScore} pts
                </div>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSoundOn(toggleSound())}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-surface-950 py-2.5 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
              >
                {soundOn ? (
                  <>
                    <Volume2 className="h-4 w-4 text-emerald-400" />
                    Son activé
                  </>
                ) : (
                  <>
                    <VolumeX className="h-4 w-4 text-zinc-500" />
                    Son coupé
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  setInviteOpen(true);
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-surface-950 py-2.5 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
              >
                <QrCode className="h-4 w-4 text-indigo-400" />
                Inviter · QR
              </button>
            </div>

            <form onSubmit={handleSwitchRoom} className="mt-3 flex gap-2">
              <input
                type="text"
                maxLength={16}
                value={roomDraft}
                onChange={(e) => setRoomDraft(e.target.value.toUpperCase())}
                placeholder={`Changer de salon (actuel: ${state.roomCode})`}
                className="flex-1 rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-xs font-medium uppercase tracking-wider text-white placeholder-zinc-600 outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                className="rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-400"
              >
                Rejoindre
              </button>
            </form>

            {installPrompt && (
              <button
                type="button"
                onClick={handleInstall}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400"
              >
                <Download className="h-4 w-4" />
                Installer l'application
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setDemoOpen(true);
              }}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-surface-950 py-2.5 text-sm font-semibold text-zinc-200 transition hover:bg-zinc-800"
            >
              <HelpCircle className="h-4 w-4 text-indigo-400" />
              Revoir la démo du jeu
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-surface-950 py-2.5 text-sm font-semibold text-rose-400 transition hover:bg-rose-500/10"
            >
              <LogOut className="h-4 w-4" />
              Se déconnecter
            </button>
          </div>
        </div>
      )}

      {/* Room Chat Drawer */}
      <ChatDrawer
        open={chatOpen}
        roomCode={state.roomCode}
        myId={state.me.id}
        messages={state.chat || []}
        onClose={() => setChatOpen(false)}
        onSend={handleSendChat}
      />

      {/* First-Connection Interactive Demo */}
      <OnboardingModal
        open={demoOpen}
        roomCode={state.roomCode}
        onClose={handleCloseDemo}
        onStartBotDemo={handleStartBotDemo}
      />

      {/* Invite QR Code Modal */}
      <InviteModal
        open={inviteOpen}
        roomCode={state.roomCode}
        onClose={() => setInviteOpen(false)}
        onShareLink={handleShareLink}
      />

      {/* Centered Incoming Challenge Modal (always clean & visible on mobile) */}
      <AnimatePresence>
        {incomingChallenge && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 16 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 16 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              className="w-full max-w-sm rounded-2xl border border-indigo-500/40 bg-zinc-950 p-5 text-center shadow-2xl shadow-indigo-950/60"
            >
              <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                <Swords className="h-3.5 w-3.5" />
                {incomingChallenge.mode === 'country'
                  ? 'Défi Duel Pays · 7 err.'
                  : incomingChallenge.mode === 'checkers'
                    ? 'Défi Dames · 8×8'
                    : 'Défi Petit Bac'}
              </div>

              <div className="mt-4 flex flex-col items-center">
                <div className="rounded-full p-1 ring-2 ring-indigo-500/50">
                  <Avatar name={incomingChallenge.challengerName} size="lg" />
                </div>
                <h3 className="mt-3 text-lg font-bold text-white">
                  {incomingChallenge.challengerName} te défie
                </h3>
                <p className="mt-1 text-xs text-zinc-400">
                  {incomingChallenge.participants.map((p) => p.name).join(' vs ')}
                </p>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleRespondIncoming(incomingChallenge.id, false)}
                  className="rounded-xl border border-zinc-800 bg-zinc-900 py-3 text-xs font-semibold text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                >
                  Refuser
                </button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => handleRespondIncoming(incomingChallenge.id, true)}
                  className="btn-shine rounded-xl bg-indigo-500 py-3 text-xs font-bold text-white shadow-lg shadow-indigo-500/30 transition hover:bg-indigo-400"
                >
                  Accepter
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
