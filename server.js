const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
let webpush = null;
const { AVATARS, LETTERS, CATEGORIES, BOT_WORDS, COUNTRIES } = require('./data/content');

const POWERUP_CATALOG = {
  autofill: { id: 'autofill', name: 'Auto-Remplir', desc: 'Remplit 1 catégorie vide avec un mot valide', cost: 40 },
  double: { id: 'double', name: 'Double ×2', desc: 'Double tes 2 meilleures réponses du duel', cost: 60 },
  extra_time: { id: 'extra_time', name: '+20 Secondes', desc: 'Ajoute 20s au chronomètre du duel', cost: 50 }
};

const PORT = Number(process.env.PORT) || 3000;
const COUNTRY_TURN_MS = Number(process.env.COUNTRY_TURN_MS) || 20000;
const CHECKERS_TURN_MS = Number(process.env.CHECKERS_TURN_MS) || 25000;
const PUBLIC_DIR = fs.existsSync(path.join(__dirname, 'dist'))
  ? path.join(__dirname, 'dist')
  : path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || (fs.existsSync('/data') ? '/data' : path.join(__dirname, 'data'));
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

// --- Store Persistence ---

function loadStore() {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
      if (parsed && parsed.version === 5 && parsed.rooms) {
        if (!parsed.accounts) parsed.accounts = {};
        if (!parsed.sessions) parsed.sessions = {};
        if (!parsed.pushSubscriptions) parsed.pushSubscriptions = {};
        return parsed;
      }
    }
  } catch (err) {
    console.error('Erreur chargement store.json:', err.message);
  }
  return { version: 5, accounts: {}, sessions: {}, pushSubscriptions: {}, rooms: {} };
}

let store = loadStore();

// --- Web Push (VAPID) Setup ---
let vapidPublicKey = process.env.VAPID_PUBLIC_KEY || '';
let vapidPrivateKey = process.env.VAPID_PRIVATE_KEY || '';

async function initWebPush() {
  try {
    const mod = await import('web-push');
    webpush = mod.default || mod;
  } catch (err) {
    console.warn('web-push indisponible:', err.message);
    return;
  }

  if (!vapidPublicKey || !vapidPrivateKey) {
    if (store.vapid?.publicKey && store.vapid?.privateKey) {
      vapidPublicKey = store.vapid.publicKey;
      vapidPrivateKey = store.vapid.privateKey;
    } else {
      const keys = webpush.generateVAPIDKeys();
      vapidPublicKey = keys.publicKey;
      vapidPrivateKey = keys.privateKey;
      store.vapid = { publicKey: vapidPublicKey, privateKey: vapidPrivateKey };
      saveStore();
    }
  }
  try {
    webpush.setVapidDetails('mailto:petitbac@railway.app', vapidPublicKey, vapidPrivateKey);
    console.log('🔔 Web Push VAPID prêt');
  } catch (err) {
    console.warn('VAPID init warning:', err.message);
  }
}

initWebPush();

async function sendPushToPlayers(playerIds, payload) {
  if (!webpush || !vapidPublicKey) return;
  const body = JSON.stringify(payload);
  let changed = false;

  for (const pid of playerIds) {
    const subs = store.pushSubscriptions?.[pid];
    if (!Array.isArray(subs) || subs.length === 0) continue;
    const validSubs = [];
    for (const sub of subs) {
      try {
        await webpush.sendNotification(sub, body);
        validSubs.push(sub);
      } catch (err) {
        if (err && (err.statusCode === 404 || err.statusCode === 410)) {
          changed = true;
        } else {
          validSubs.push(sub);
        }
      }
    }
    store.pushSubscriptions[pid] = validSubs;
  }
  if (changed) saveStore();
}

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString('hex');
}

function verifyPassword(password, salt, storedHash) {
  const hashBuf = Buffer.from(hashPassword(password, salt), 'hex');
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (hashBuf.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(hashBuf, storedBuf);
}

function createSessionToken(accountId) {
  const token = crypto.randomBytes(24).toString('hex');
  store.sessions[token] = { accountId, createdAt: Date.now() };
  return token;
}

function getAccountFromToken(token) {
  if (!token) return null;
  const sess = store.sessions?.[token];
  if (!sess) return null;
  return store.accounts?.[sess.accountId] || null;
}

function extractToken(req, urlObj, body) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  if (body && body.token) return String(body.token);
  if (urlObj && urlObj.searchParams.get('token')) return urlObj.searchParams.get('token');
  return null;
}

function saveStore() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = STORE_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  } catch (err) {
    console.error('Erreur sauvegarde store.json:', err.message);
  }
}

// --- Real-Time SSE & Online Presence ---
const sseClients = new Map(); // roomCode -> Set<{ res, playerId }>
const duelTimers = new Map(); // duelId -> Timeout

function getOnlinePlayerIds(roomCode) {
  const set = sseClients.get(roomCode);
  const online = new Set();
  if (!set) return online;
  for (const client of set) {
    if (client.playerId) online.add(client.playerId);
  }
  return online;
}

function broadcast(roomCode, eventObj) {
  const set = sseClients.get(roomCode);
  if (!set || set.size === 0) return;
  const payload = `data: ${JSON.stringify(eventObj)}\n\n`;
  for (const client of set) {
    try { client.res.write(payload); } catch { set.delete(client); }
  }
}

const BOT_PROFILES = [
  { id: 'bot_leo', name: 'Léo', avatar: 'L', isBot: true, botDifficulty: 'facile' },
  { id: 'bot_maya', name: 'Maya', avatar: 'M', isBot: true, botDifficulty: 'normal' },
  { id: 'bot_kael', name: 'Kael', avatar: 'K', isBot: true, botDifficulty: 'expert' }
];

const botTimers = new Map(); // duelId -> Set<Timeout>

function trackBotTimer(duelId, fn, ms) {
  const set = botTimers.get(duelId) || new Set();
  botTimers.set(duelId, set);
  const tid = setTimeout(() => {
    set.delete(tid);
    fn();
  }, ms);
  set.add(tid);
  return tid;
}

function clearBotTimers(duelId) {
  const set = botTimers.get(duelId);
  if (!set) return;
  for (const tid of set) clearTimeout(tid);
  botTimers.delete(duelId);
}

function clearDuelTimer(duelId) {
  const t = duelTimers.get(duelId);
  if (t) { clearTimeout(t); duelTimers.delete(duelId); }
  clearBotTimers(duelId);
}

// --- Helpers ---

function normalizeRoomCode(code) {
  const clean = String(code || 'BAC2026').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16);
  return clean || 'BAC2026';
}

function normalizeWord(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 -]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPlausibleWord(norm) {
  const lettersOnly = norm.replace(/[^A-Z]/g, '');
  if (lettersOnly.length < 2) return false;
  if (/([A-Z])\1{2,}/.test(lettersOnly)) return false;
  if (lettersOnly.length >= 5 && !/[AEIOUY]/.test(lettersOnly)) return false;
  return true;
}

function getCountdownInfo() {
  const target = Date.UTC(2027, 0, 1, 0, 0, 0);
  return { daysLeft: Math.max(0, Math.ceil((target - Date.now()) / 86400000)) };
}

function getRoomCategories(room) {
  return [...CATEGORIES, ...(room.customCategories || [])];
}

function ensureRoomBots(room) {
  let changed = false;
  for (const bp of BOT_PROFILES) {
    if (!room.players[bp.id]) {
      room.players[bp.id] = {
        id: bp.id,
        name: bp.name,
        avatar: bp.avatar,
        isBot: true,
        botDifficulty: bp.botDifficulty,
        joinedAt: Date.now()
      };
      changed = true;
    } else if (!room.players[bp.id].isBot) {
      room.players[bp.id].isBot = true;
      room.players[bp.id].botDifficulty = bp.botDifficulty;
      changed = true;
    }
  }
  return changed;
}

function getOrCreateRoom(rawCode) {
  const code = normalizeRoomCode(rawCode);
  if (!store.rooms[code]) {
    store.rooms[code] = {
      code,
      createdAt: new Date().toISOString(),
      players: {},
      customCategories: [],
      selectedCategories: CATEGORIES.map((c) => c.id),
      roundDurationSec: 120,
      usedLetters: [],
      duels: [],
      activity: [],
      chat: []
    };
    ensureRoomBots(store.rooms[code]);
    saveStore();
  }
  if (!Array.isArray(store.rooms[code].customCategories)) store.rooms[code].customCategories = [];
  if (!Array.isArray(store.rooms[code].activity)) store.rooms[code].activity = [];
  if (!Array.isArray(store.rooms[code].chat)) store.rooms[code].chat = [];
  if (ensureRoomBots(store.rooms[code])) saveStore();
  return store.rooms[code];
}

function addActivity(room, kind, text) {
  if (!Array.isArray(room.activity)) room.activity = [];
  room.activity.unshift({
    id: crypto.randomBytes(4).toString('hex'),
    kind, // 'challenge' | 'start' | 'win' | 'stop'
    text,
    at: Date.now()
  });
  if (room.activity.length > 20) room.activity = room.activity.slice(0, 20);
}

// --- Optional AI Word Verification (Gemini) ---

async function runAiVerification(room, duel) {
  if (!GEMINI_API_KEY) return;
  const allCats = getRoomCategories(room);
  const items = [];

  for (const cid of duel.categories) {
    const catObj = allCats.find((c) => c.id === cid);
    if (!catObj) continue;
    for (const pid of duel.participantIds) {
      const raw = String(duel.answers[pid]?.[cid] || '').trim();
      const norm = normalizeWord(raw);
      if (norm && norm.startsWith(duel.letter) && isPlausibleWord(norm)) {
        items.push({ key: `${pid}:${cid}`, category: catObj.label, word: raw });
      }
    }
  }

  if (items.length === 0) return;

  const prompt = `Tu es l'arbitre du jeu français "Le Petit Bac" (lettre "${duel.letter}").
Vérifie pour chaque entrée si le mot correspond réellement à la catégorie demandée (sois juste et tolérant sur les fautes d'orthographe mineures, refuse les hors-sujets évidents comme un fruit dans Animal).
Réponds UNIQUEMENT en JSON valide de la forme :
{"<key>":{"ok":true,"reason":""},"<key2>":{"ok":false,"reason":"Courte raison en français (max 6 mots)"}}

Entrées :
${JSON.stringify(items)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 }
        })
      }
    );
    if (!res.ok) return;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return;
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object') {
      duel.aiVerdicts = parsed;
      duel.aiChecked = true;
    }
  } catch (err) {
    console.warn('Correction IA ignorée (fallback auto):', err.message);
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeCountry(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
}

// --- Automatic System Correction Engine ---

function evaluateDuel(room, duel) {
  if (duel.mode === 'checkers') {
    const perPlayer = {};
    for (const pid of duel.participantIds) {
      const isWinner = duel.checkersWinnerId === pid;
      const isForfeiter = duel.checkersEndReason === 'forfeit' && duel.forfeitedById === pid;
      const pts = isWinner ? 120 : isForfeiter ? -30 : 25;
      perPlayer[pid] = { total: pts, bonusPoints: 0, uniqueCount: 0, details: {} };
    }
    return perPlayer;
  }
  if (duel.mode === 'country') {
    const perPlayer = {};
    for (const pid of duel.participantIds) {
      const isWinner = duel.countryWinnerId === pid;
      const isForfeiter = duel.countryEndReason === 'forfeit' && duel.forfeitedById === pid;
      const isDirectBonus = isWinner && duel.countryEndReason === 'direct_guess';
      const bonusPoints = isDirectBonus ? (duel.countryBonusPts || 40) : 0;
      const basePts = isWinner
        ? 100
        : isForfeiter
          ? -30
          : duel.countryEndReason === 'solved' || duel.countryEndReason === 'direct_guess'
            ? 25
            : 15;
      perPlayer[pid] = { total: basePts + bonusPoints, bonusPoints, uniqueCount: 0, details: {} };
    }
    return perPlayer;
  }
  if (duel.stoppedReason === 'forfeit') {
    const perPlayer = {};
    for (const pid of duel.participantIds) {
      const isForfeiter = duel.forfeitedById === pid;
      perPlayer[pid] = { total: isForfeiter ? -30 : 60, bonusPoints: 0, uniqueCount: 0, details: {} };
    }
    return perPlayer;
  }
  const catIds = duel.categories;
  const pIds = duel.participantIds;
  const overrides = duel.overrides || {};
  const aiVerdicts = duel.aiVerdicts || {};

  const wordCounts = {};
  const autoFlags = {};

  for (const cid of catIds) {
    wordCounts[cid] = {};
  }

  // Track self-duplicates per player across categories in the same duel (anti-cheat)
  const seenByPlayer = {};
  for (const pid of pIds) seenByPlayer[pid] = new Set();

  for (const cid of catIds) {
    for (const pid of pIds) {
      const raw = String(duel.answers[pid]?.[cid] || '').trim();
      const norm = normalizeWord(raw);
      const key = `${pid}:${cid}`;
      const ov = overrides[key];
      const ai = aiVerdicts[key];

      let valid = false;
      let autoReason = null;
      let aiNote = '';

      if (!norm) {
        autoReason = 'empty';
      } else if (!norm.startsWith(duel.letter)) {
        autoReason = 'wrong_letter';
      } else if (ov === 'invalid') {
        autoReason = 'invalid';
      } else if (ov === 'valid') {
        valid = true;
      } else if (!isPlausibleWord(norm)) {
        autoReason = 'auto_rejected';
      } else if (seenByPlayer[pid].has(norm)) {
        autoReason = 'self_duplicate';
      } else if (ai && ai.ok === false) {
        autoReason = 'ai_rejected';
        aiNote = String(ai.reason || 'Hors catégorie').slice(0, 60);
      } else {
        valid = true;
      }

      if (valid) {
        seenByPlayer[pid].add(norm);
        wordCounts[cid][norm] = (wordCounts[cid][norm] || 0) + 1;
      }
      autoFlags[key] = { raw, norm, valid, autoReason, aiNote };
    }
  }

  const perPlayer = {};
  for (const pid of pIds) {
    let total = 0;
    let uniqueCount = 0;
    const details = {};
    const validScores = [];
    for (const cid of catIds) {
      const key = `${pid}:${cid}`;
      const f = autoFlags[key];
      let status = f.autoReason || 'empty';
      let points = 0;

      if (f.valid) {
        if (wordCounts[cid][f.norm] > 1) {
          status = 'duplicate';
          points = 10;
        } else {
          status = 'unique';
          points = 20;
          uniqueCount += 1;
        }
        validScores.push(points);
      }

      total += points;
      details[cid] = { raw: f.raw, status, points, valid: f.valid, aiNote: f.aiNote };
    }

    // Power-up Double x2: doubles the top 2 valid answers
    let bonusPoints = 0;
    if (duel.powerups?.[pid]?.double && validScores.length > 0) {
      validScores.sort((a, b) => b - a);
      bonusPoints = (validScores[0] || 0) + (validScores[1] || 0);
      total += bonusPoints;
    }

    perPlayer[pid] = { total, bonusPoints, uniqueCount, details };
  }

  return perPlayer;
}

function buildDuelSummary(room, duel) {
  const allCats = getRoomCategories(room);
  const cats = duel.categories.map((cid) => allCats.find((c) => c.id === cid)).filter(Boolean);
  const participants = duel.participantIds.map((pid) => ({
    id: pid,
    name: room.players[pid]?.name || 'Joueur',
    avatar: room.players[pid]?.avatar || '🎓'
  }));

  const evaluation = duel.status === 'review' ? evaluateDuel(room, duel) : null;
  let ranking = [];
  let winner = null;
  if (evaluation) {
    ranking = participants
      .map((p) => ({ ...p, score: evaluation[p.id]?.total || 0 }))
      .sort((a, b) => b.score - a.score);
    winner = ranking[0] || null;
  }

  return {
    id: duel.id,
    number: duel.number,
    mode: duel.mode || 'bac',
    status: duel.status,
    letter: duel.letter,
    aiChecked: Boolean(duel.aiChecked),
    challengerId: duel.challengerId,
    challengerName: room.players[duel.challengerId]?.name || 'Joueur',
    participantIds: duel.participantIds,
    acceptedIds: duel.acceptedIds,
    participants,
    categories: cats,
    startedAt: duel.startedAt,
    endsAt: duel.endsAt || null,
    stoppedById: duel.stoppedById,
    stoppedByName: duel.stoppedReason === 'timeout' ? '⏱️ Temps écoulé' : duel.stoppedById ? room.players[duel.stoppedById]?.name : null,
    stoppedReason: duel.stoppedReason || null,
    countryEndReason: duel.countryEndReason || null,
    checkersEndReason: duel.checkersEndReason || null,
    revealedCountries:
      duel.mode === 'country' && duel.status === 'review'
        ? Object.fromEntries(duel.participantIds.map((pid) => [pid, duel.countrySecrets?.[pid]?.display || '']))
        : null,
    ranking,
    winner,
    evaluation
  };
}

function ensureAccountGameData(acc) {
  if (!acc) return;
  if (typeof acc.creditsSpent !== 'number') acc.creditsSpent = 0;
  if (!acc.inventory) acc.inventory = { autofill: 1, double: 1, extra_time: 0 };
}

function buildPlayerBadges(s) {
  return [
    { id: 'first_duel', name: 'Premier Sang', desc: 'Jouer ton 1er duel', tier: 'commun', unlocked: s.duelsPlayed >= 1, progress: Math.min(1, s.duelsPlayed), target: 1 },
    { id: 'regular', name: 'Habitué', desc: 'Jouer 5 duels', tier: 'commun', unlocked: s.duelsPlayed >= 5, progress: Math.min(5, s.duelsPlayed), target: 5 },
    { id: 'veteran', name: 'Vétéran', desc: 'Jouer 15 duels', tier: 'rare', unlocked: s.duelsPlayed >= 15, progress: Math.min(15, s.duelsPlayed), target: 15 },
    { id: 'winner', name: 'Première Victoire', desc: 'Remporter 1 duel', tier: 'commun', unlocked: s.wins >= 1, progress: Math.min(1, s.wins), target: 1 },
    { id: 'champion', name: 'Champion', desc: 'Remporter 5 duels', tier: 'rare', unlocked: s.wins >= 5, progress: Math.min(5, s.wins), target: 5 },
    { id: 'dominator', name: 'Dominateur', desc: 'Remporter 15 duels', tier: 'epique', unlocked: s.wins >= 15, progress: Math.min(15, s.wins), target: 15 },
    { id: 'streak2', name: 'Série Chaude', desc: '2 victoires d’affilée', tier: 'commun', unlocked: s.maxStreak >= 2, progress: Math.min(2, s.maxStreak), target: 2 },
    { id: 'streak3', name: 'Inarrêtable', desc: '3 victoires d’affilée', tier: 'rare', unlocked: s.maxStreak >= 3, progress: Math.min(3, s.maxStreak), target: 3 },
    { id: 'streak5', name: 'Invincible', desc: '5 victoires d’affilée', tier: 'legendaire', unlocked: s.maxStreak >= 5, progress: Math.min(5, s.maxStreak), target: 5 },
    { id: 'flash', name: 'Éclair', desc: 'Déclencher STOP 2 fois', tier: 'commun', unlocked: s.stops >= 2, progress: Math.min(2, s.stops), target: 2 },
    { id: 'supersonic', name: 'Supersonique', desc: 'Déclencher STOP 6 fois', tier: 'epique', unlocked: s.stops >= 6, progress: Math.min(6, s.stops), target: 6 },
    { id: 'plume', name: 'Plume Originale', desc: '10 mots uniques (+20)', tier: 'commun', unlocked: s.uniques >= 10, progress: Math.min(10, s.uniques), target: 10 },
    { id: 'lexicon', name: 'Lexique d’Or', desc: '30 mots uniques (+20)', tier: 'rare', unlocked: s.uniques >= 30, progress: Math.min(30, s.uniques), target: 30 },
    { id: 'globetrotter', name: 'Globe-Trotteur', desc: 'Gagner 1 Duel Pays', tier: 'commun', unlocked: s.countryWins >= 1, progress: Math.min(1, s.countryWins), target: 1 },
    { id: 'worldmaster', name: 'Maître du Monde', desc: 'Gagner 5 Duels Pays', tier: 'epique', unlocked: s.countryWins >= 5, progress: Math.min(5, s.countryWins), target: 5 },
    { id: 'legend', name: 'Légende Vivante', desc: 'Atteindre 1 000 points', tier: 'legendaire', unlocked: s.totalScore >= 1000, progress: Math.min(1000, s.totalScore), target: 1000 }
  ];
}

function getLevelInfo(totalScore) {
  const level = Math.floor(totalScore / 150) + 1;
  const xpInLevel = totalScore % 150;
  const ranks = ['Recrue', 'Challenger', 'Stratège', 'Maître des Mots', 'Grand Maître', 'Légende'];
  const rankTitle = ranks[Math.min(ranks.length - 1, level - 1)];
  return { level, xp: xpInLevel, nextLevelXp: 150, rankTitle };
}

function computeLeaderboard(room) {
  const onlineSet = getOnlinePlayerIds(room.code);
  const stats = {};
  for (const pid of Object.keys(room.players)) {
    stats[pid] = { totalScore: 0, wins: 0, countryWins: 0, duelsPlayed: 0, stops: 0, uniques: 0, streak: 0, maxStreak: 0 };
  }

  for (const duel of room.duels) {
    if (duel.status !== 'review') continue;
    const evalRes = evaluateDuel(room, duel);
    if (duel.stoppedById && stats[duel.stoppedById]) stats[duel.stoppedById].stops += 1;

    let best = -1;
    let bestPid = null;
    for (const pid of duel.participantIds) {
      if (!stats[pid]) continue;
      const pts = evalRes[pid]?.total || 0;
      stats[pid].totalScore = Math.max(0, stats[pid].totalScore + pts);
      stats[pid].duelsPlayed += 1;
      stats[pid].uniques += evalRes[pid]?.uniqueCount || 0;
      if (pts > best) { best = pts; bestPid = pid; }
    }
    for (const pid of duel.participantIds) {
      if (!stats[pid]) continue;
      if (pid === bestPid && best > 0) {
        stats[pid].wins += 1;
        if (duel.mode === 'country') {
          stats[pid].countryWins += 1;
          if (duel.countryEndReason === 'direct_guess') {
            stats[pid].directGuessWins = (stats[pid].directGuessWins || 0) + 1;
          }
        }
        stats[pid].streak += 1;
        if (stats[pid].streak > stats[pid].maxStreak) stats[pid].maxStreak = stats[pid].streak;
      } else {
        stats[pid].streak = 0;
      }
    }
  }

  let topStopPid = null, maxStops = 0;
  let topUniquePid = null, maxUniques = 2;
  for (const [pid, s] of Object.entries(stats)) {
    if (s.stops > maxStops) { maxStops = s.stops; topStopPid = pid; }
    if (s.uniques > maxUniques) { maxUniques = s.uniques; topUniquePid = pid; }
  }

  const inDuelSet = new Set();
  for (const duel of room.duels) {
    if (['picking', 'playing', 'stopping'].includes(duel.status)) {
      for (const pid of duel.participantIds) inDuelSet.add(pid);
    }
  }

  const list = Object.values(room.players)
    .map((p) => {
      const s = stats[p.id];
      const acc = store.accounts?.[p.id];
      if (acc) ensureAccountGameData(acc);
      const badgeDetails = buildPlayerBadges(s);
      const unlockedCount = badgeDetails.filter((b) => b.unlocked).length;
      const earnedCredits = 100 + s.duelsPlayed * 30 + s.wins * 50 + unlockedCount * 50 + (s.directGuessWins || 0) * 30;
      const credits = Math.max(0, earnedCredits - (acc?.creditsSpent || 0));
      const lvl = getLevelInfo(s.totalScore);

      const badges = [];
      if (p.id === topStopPid) badges.push('Éclair');
      if (p.id === topUniquePid) badges.push('Dictionnaire');
      if (s.streak >= 2) badges.push(`Série x${s.streak}`);

      return {
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        isBot: Boolean(p.isBot),
        botDifficulty: p.botDifficulty || null,
        online: Boolean(p.isBot) || onlineSet.has(p.id),
        inDuel: inDuelSet.has(p.id),
        totalScore: s.totalScore,
        wins: s.wins,
        duelsPlayed: s.duelsPlayed,
        streak: s.streak,
        level: lvl.level,
        xp: lvl.xp,
        nextLevelXp: lvl.nextLevelXp,
        rankTitle: lvl.rankTitle,
        credits,
        inventory: acc?.inventory || { autofill: 1, double: 1, extra_time: 0 },
        badgeDetails,
        badges
      };
    })
    .sort((a, b) => b.totalScore - a.totalScore || b.wins - a.wins || a.name.localeCompare(b.name));

  if (list[0] && list[0].totalScore > 0) list[0].badges.unshift('Leader');
  return list;
}

// --- 8x8 Checkers (Dames) Engine ---

function createInitialCheckersBoard() {
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) board[r][c] = { p: 2, k: false };
    }
  }
  for (let r = 5; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) board[r][c] = { p: 1, k: false };
    }
  }
  return board;
}

function getCheckersPieceCaptures(board, r, c) {
  const cell = board[r]?.[c];
  if (!cell) return [];
  const dirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const caps = [];
  for (const [dr, dc] of dirs) {
    const mr = r + dr, mc = c + dc;
    const nr = r + dr * 2, nc = c + dc * 2;
    if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
    const mid = board[mr][mc];
    if (mid && mid.p !== cell.p && !board[nr][nc]) {
      caps.push({ from: [r, c], to: [nr, nc], captured: [mr, mc] });
    }
  }
  return caps;
}

function getCheckersLegalMoves(board, side, forcedFrom = null) {
  if (forcedFrom) {
    return getCheckersPieceCaptures(board, forcedFrom[0], forcedFrom[1]);
  }
  const captures = [];
  const normals = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell || cell.p !== side) continue;
      const caps = getCheckersPieceCaptures(board, r, c);
      if (caps.length > 0) {
        captures.push(...caps);
      } else if (captures.length === 0) {
        const dirs = cell.k
          ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
          : side === 1
            ? [[-1, -1], [-1, 1]]
            : [[1, -1], [1, 1]];
        for (const [dr, dc] of dirs) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7 && !board[nr][nc]) {
            normals.push({ from: [r, c], to: [nr, nc], captured: null });
          }
        }
      }
    }
  }
  return captures.length > 0 ? captures : normals;
}

function countCheckersPieces(board) {
  let p1 = 0, p2 = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c]?.p === 1) p1++;
      else if (board[r][c]?.p === 2) p2++;
    }
  }
  return { p1, p2 };
}

function startCheckersTurnTimer(room, duel) {
  const prevTimer = duelTimers.get(duel.id);
  if (prevTimer) clearTimeout(prevTimer);
  if (duel.mode !== 'checkers' || duel.status !== 'playing') return;

  duel.turnEndsAt = Date.now() + CHECKERS_TURN_MS;
  const tid = setTimeout(() => {
    duelTimers.delete(duel.id);
    if (duel.status !== 'playing' || !duel.checkers) return;
    const curId = duel.turnPlayerId;
    const side = duel.checkers.p1Id === curId ? 1 : 2;
    const moves = getCheckersLegalMoves(duel.checkers.board, side, duel.checkers.forcedFrom);
    if (moves.length === 0) {
      const oppId = duel.participantIds.find((id) => id !== curId);
      duel.status = 'review';
      duel.checkersWinnerId = oppId || null;
      duel.checkersEndReason = 'no_moves';
      clearDuelTimer(duel.id);
      saveStore();
      broadcast(room.code, { type: 'DUEL_REVIEW', duelId: duel.id, participantIds: duel.participantIds });
      return;
    }
    const autoMove = moves[Math.floor(Math.random() * moves.length)];
    applyCheckersMove(room, duel, curId, autoMove.from, autoMove.to, true);
  }, CHECKERS_TURN_MS);
  duelTimers.set(duel.id, tid);
}

function applyCheckersMove(room, duel, playerId, from, to, isAuto = false) {
  const ck = duel.checkers;
  if (!ck || duel.status !== 'playing' || duel.turnPlayerId !== playerId) {
    return { error: 'Ce n’est pas ton tour !' };
  }
  const side = ck.p1Id === playerId ? 1 : 2;
  const oppId = side === 1 ? ck.p2Id : ck.p1Id;
  const oppSide = side === 1 ? 2 : 1;

  const legal = getCheckersLegalMoves(ck.board, side, ck.forcedFrom);
  const chosen = legal.find(
    (m) => m.from[0] === from[0] && m.from[1] === from[1] && m.to[0] === to[0] && m.to[1] === to[1]
  );
  if (!chosen) return { error: 'Coup invalide (prise obligatoire ?).' };

  const piece = ck.board[from[0]][from[1]];
  ck.board[from[0]][from[1]] = null;
  let promoted = false;
  if (!piece.k && ((side === 1 && to[0] === 0) || (side === 2 && to[0] === 7))) {
    piece.k = true;
    promoted = true;
  }
  ck.board[to[0]][to[1]] = piece;
  if (chosen.captured) {
    ck.board[chosen.captured[0]][chosen.captured[1]] = null;
  }
  ck.lastMove = { from, to, captured: chosen.captured, promoted, byId: playerId, isAuto };

  // Check multi-jump chain (only if captured and not just promoted)
  const chainCaps = chosen.captured && !promoted ? getCheckersPieceCaptures(ck.board, to[0], to[1]) : [];
  if (chainCaps.length > 0) {
    ck.forcedFrom = [to[0], to[1]];
    startCheckersTurnTimer(room, duel);
    saveStore();
    broadcast(room.code, {
      type: 'CHECKERS_MOVE',
      duelId: duel.id,
      nextPlayerId: playerId,
      fromName: room.players[playerId]?.name || 'Joueur',
      captured: true,
      chain: true,
      isAuto
    });
    if (room.players[playerId]?.isBot) {
      scheduleBotCheckersMove(room, duel, playerId);
    }
    return { ok: true, captured: true, chain: true };
  }

  ck.forcedFrom = null;
  const counts = countCheckersPieces(ck.board);
  const oppCount = oppSide === 1 ? counts.p1 : counts.p2;
  const oppMoves = oppCount > 0 ? getCheckersLegalMoves(ck.board, oppSide, null) : [];

  if (oppCount === 0 || oppMoves.length === 0) {
    clearDuelTimer(duel.id);
    duel.status = 'review';
    duel.checkersWinnerId = playerId;
    duel.checkersEndReason = oppCount === 0 ? 'captured_all' : 'no_moves';
    addActivity(room, 'win', `${room.players[playerId]?.name || 'Joueur'} remporte le Duel Dames #${duel.number}`);
    saveStore();
    broadcast(room.code, { type: 'DUEL_REVIEW', duelId: duel.id, participantIds: duel.participantIds });
    return { ok: true, finished: true };
  }

  duel.turnPlayerId = oppId;
  startCheckersTurnTimer(room, duel);
  saveStore();
  broadcast(room.code, {
    type: 'CHECKERS_MOVE',
    duelId: duel.id,
    nextPlayerId: oppId,
    fromName: room.players[playerId]?.name || 'Joueur',
    captured: Boolean(chosen.captured),
    chain: false,
    isAuto
  });
  if (room.players[oppId]?.isBot) {
    scheduleBotCheckersMove(room, duel, oppId);
  }
  return { ok: true, captured: Boolean(chosen.captured), chain: false };
}

function scheduleBotCheckersMove(room, duel, botId) {
  const bot = room.players[botId];
  if (!bot || !bot.isBot) return;
  const delay = bot.botDifficulty === 'expert' ? 900 : bot.botDifficulty === 'normal' ? 1300 : 1700;
  trackBotTimer(duel.id, () => {
    if (duel.status !== 'playing' || duel.turnPlayerId !== botId || !duel.checkers) return;
    const ck = duel.checkers;
    const side = ck.p1Id === botId ? 1 : 2;
    const oppSide = side === 1 ? 2 : 1;
    const moves = getCheckersLegalMoves(ck.board, side, ck.forcedFrom);
    if (moves.length === 0) return;

    let chosen = moves[Math.floor(Math.random() * moves.length)];
    if (bot.botDifficulty !== 'facile') {
      // Score each legal move tactically
      let bestScore = -999;
      for (const m of moves) {
        let score = Math.random() * 2;
        if (m.captured) score += 25;
        // Promotion bonus
        if ((side === 1 && m.to[0] === 0) || (side === 2 && m.to[0] === 7)) score += 20;
        // Advance toward king row
        score += side === 1 ? (7 - m.to[0]) * 0.8 : m.to[0] * 0.8;
        // Avoid leaving piece exposed to immediate capture (expert)
        if (bot.botDifficulty === 'expert') {
          const clone = ck.board.map((row) => row.map((c) => (c ? { ...c } : null)));
          clone[m.to[0]][m.to[1]] = clone[m.from[0]][m.from[1]];
          clone[m.from[0]][m.from[1]] = null;
          if (m.captured) clone[m.captured[0]][m.captured[1]] = null;
          const oppCaps = getCheckersLegalMoves(clone, oppSide, null).filter((om) => om.captured);
          if (oppCaps.length > 0) score -= 18;
          // Edge safety bonus
          if (m.to[1] === 0 || m.to[1] === 7) score += 3;
        }
        if (score > bestScore) {
          bestScore = score;
          chosen = m;
        }
      }
    }
    applyCheckersMove(room, duel, botId, chosen.from, chosen.to, false);
  }, delay);
}

// --- Country Duel Turn Timer (20s per turn) ---

function startCountryTurnTimer(room, duel) {
  const prevTimer = duelTimers.get(duel.id);
  if (prevTimer) clearTimeout(prevTimer);
  if (duel.mode !== 'country' || duel.status !== 'playing') return;

  duel.turnEndsAt = Date.now() + COUNTRY_TURN_MS;
  const tid = setTimeout(() => {
    duelTimers.delete(duel.id);
    if (duel.status !== 'playing') return;
    const prevId = duel.turnPlayerId;
    const nextId = duel.participantIds.find((id) => id !== prevId) || prevId;
    duel.turnPlayerId = nextId;
    startCountryTurnTimer(room, duel);
    saveStore();
    broadcast(room.code, {
      type: 'COUNTRY_TIMEOUT',
      duelId: duel.id,
      timedOutId: prevId,
      timedOutName: room.players[prevId]?.name || 'Joueur',
      nextPlayerId: nextId,
      participantIds: duel.participantIds
    });
    if (room.players[nextId]?.isBot) {
      scheduleBotCountryGuess(room, duel, nextId);
    }
  }, COUNTRY_TURN_MS);
  duelTimers.set(duel.id, tid);
}

// --- AI Bot Gameplay Engine ---

const FR_LETTER_ORDER = 'EAINRSOTLUCMDPBGHVKFZYJQXW'.split('');

function pickBotCountryLetter(botDifficulty, oppSecret, myCState) {
  const guessedSet = new Set(myCState.guessed || []);
  const unguessed = FR_LETTER_ORDER.filter((l) => !guessedSet.has(l));
  if (unguessed.length === 0) return null;

  const smartChance = botDifficulty === 'expert' ? 0.85 : botDifficulty === 'normal' ? 0.55 : 0.25;
  if (Math.random() < smartChance) {
    // Filter candidate countries matching revealed pattern & no missed letters
    const misses = new Set((myCState.guessed || []).filter((l) => !oppSecret.norm.includes(l)));
    const targetLen = oppSecret.norm.length;
    const candidates = COUNTRIES.map((c) => normalizeCountry(c)).filter((norm) => {
      if (norm.length !== targetLen) return false;
      for (let i = 0; i < targetLen; i++) {
        const ch = oppSecret.norm[i];
        if (guessedSet.has(ch) && norm[i] !== ch) return false;
        if (!guessedSet.has(ch) && guessedSet.has(norm[i])) return false;
      }
      for (const m of misses) if (norm.includes(m)) return false;
      return true;
    });
    if (candidates.length > 0) {
      const freq = {};
      for (const cand of candidates) {
        for (const ch of new Set(cand.split(''))) {
          if (!guessedSet.has(ch)) freq[ch] = (freq[ch] || 0) + 1;
        }
      }
      const best = Object.entries(freq).sort((a, b) => b[1] - a[1])[0];
      if (best) return best[0];
    }
  }
  if (botDifficulty === 'facile') {
    return unguessed[Math.floor(Math.random() * unguessed.length)];
  }
  // Normal/Expert fallback: French frequency order with slight randomness
  const topPool = unguessed.slice(0, Math.min(5, unguessed.length));
  return topPool[Math.floor(Math.random() * topPool.length)];
}

function scheduleBotCountryGuess(room, duel, botId) {
  const bot = room.players[botId];
  if (!bot || !bot.isBot) return;
  const delay = bot.botDifficulty === 'expert' ? 1100 : bot.botDifficulty === 'normal' ? 1500 : 1900;
  trackBotTimer(duel.id, () => {
    if (duel.status !== 'playing' || duel.turnPlayerId !== botId) return;
    const oppId = duel.participantIds.find((id) => id !== botId);
    const oppSecret = oppId ? duel.countrySecrets?.[oppId] : null;
    const myCState = duel.countryState?.[botId];
    if (!oppSecret || !myCState) return;

    const letter = pickBotCountryLetter(bot.botDifficulty, oppSecret, myCState);
    if (!letter) return;

    myCState.guessed.push(letter);
    const hit = oppSecret.norm.includes(letter);
    if (!hit) myCState.errors += 1;

    const allFound = oppSecret.norm.split('').every((ch) => myCState.guessed.includes(ch));
    if (allFound) {
      duel.status = 'review';
      duel.countryWinnerId = botId;
      duel.countryEndReason = 'solved';
      clearDuelTimer(duel.id);
      addActivity(room, 'win', `${bot.name} remporte le Duel Pays #${duel.number} (${oppSecret.display})`);
      saveStore();
      broadcast(room.code, { type: 'DUEL_REVIEW', duelId: duel.id, participantIds: duel.participantIds });
    } else if (myCState.errors >= (duel.maxErrors || 7)) {
      duel.status = 'review';
      duel.countryWinnerId = oppId;
      duel.countryEndReason = 'max_errors';
      clearDuelTimer(duel.id);
      addActivity(room, 'win', `${room.players[oppId]?.name || 'Joueur'} remporte le Duel Pays #${duel.number} (7 erreurs)`);
      saveStore();
      broadcast(room.code, { type: 'DUEL_REVIEW', duelId: duel.id, participantIds: duel.participantIds });
    } else {
      duel.turnPlayerId = oppId;
      startCountryTurnTimer(room, duel);
      saveStore();
      broadcast(room.code, {
        type: 'COUNTRY_TURN',
        duelId: duel.id,
        nextPlayerId: oppId,
        fromName: bot.name,
        letter,
        hit
      });
      if (room.players[oppId]?.isBot) {
        scheduleBotCountryGuess(room, duel, oppId);
      }
    }
  }, delay);
}

function scheduleBotCountryPick(room, duel, botId) {
  const bot = room.players[botId];
  if (!bot || !bot.isBot) return;
  trackBotTimer(duel.id, () => {
    if (duel.status !== 'picking') return;
    if (!duel.countrySecrets) duel.countrySecrets = {};
    if (duel.countrySecrets[botId]) return;
    const chosen = COUNTRIES[Math.floor(Math.random() * COUNTRIES.length)];
    duel.countrySecrets[botId] = { display: chosen, norm: normalizeCountry(chosen) };

    const bothPicked = duel.participantIds.every((pid) => Boolean(duel.countrySecrets[pid]));
    if (bothPicked) {
      duel.status = 'playing';
      duel.turnPlayerId = duel.challengerId;
      duel.countryState = {};
      for (const pid of duel.participantIds) duel.countryState[pid] = { guessed: [], errors: 0 };
      startCountryTurnTimer(room, duel);
      saveStore();
      broadcast(room.code, { type: 'STATE' });
      if (room.players[duel.turnPlayerId]?.isBot) {
        scheduleBotCountryGuess(room, duel, duel.turnPlayerId);
      }
    } else {
      saveStore();
      broadcast(room.code, { type: 'STATE' });
    }
  }, 1100);
}

function scheduleBotBacPlay(room, duel, botId) {
  const bot = room.players[botId];
  if (!bot || !bot.isBot) return;
  const diff = bot.botDifficulty || 'normal';
  const dict = BOT_WORDS[duel.letter] || {};
  const availableCats = duel.categories.filter((cid) => Boolean(dict[cid]));

  const fillRatio = diff === 'expert' ? 0.96 : diff === 'normal' ? 0.8 : 0.62;
  const minMs = diff === 'expert' ? 1800 : diff === 'normal' ? 3000 : 4800;
  const maxMs = diff === 'expert' ? 3100 : diff === 'normal' ? 5000 : 7500;
  const targetCount = Math.max(1, Math.min(availableCats.length, Math.round(availableCats.length * fillRatio)));

  // Shuffle categories to fill progressively
  const shuffled = [...availableCats].sort(() => Math.random() - 0.5).slice(0, targetCount);
  if (!duel.answers[botId]) duel.answers[botId] = {};

  let elapsed = 0;
  shuffled.forEach((cid, idx) => {
    elapsed += minMs + Math.floor(Math.random() * (maxMs - minMs));
    trackBotTimer(duel.id, () => {
      if (duel.status !== 'playing') return;
      if (!duel.answers[botId]) duel.answers[botId] = {};
      duel.answers[botId][cid] = dict[cid];
      broadcast(room.code, { type: 'PROGRESS', duelId: duel.id });

      // If bot filled ALL categories in the duel (normal/expert), trigger STOP after a short pause
      if (idx === shuffled.length - 1 && shuffled.length === duel.categories.length && diff !== 'facile') {
        const stopDelay = diff === 'expert' ? 2200 : 4500;
        trackBotTimer(duel.id, () => {
          if (duel.status !== 'playing') return;
          clearDuelTimer(duel.id);
          duel.submitted[botId] = true;
          for (const pid of duel.participantIds) {
            if (room.players[pid]?.isBot) duel.submitted[pid] = true;
          }
          duel.status = 'stopping';
          duel.stoppedById = botId;
          duel.stoppedReason = 'player';
          saveStore();
          broadcast(room.code, {
            type: 'DUEL_STOP',
            duelId: duel.id,
            stoppedById: botId,
            stoppedByName: bot.name,
            participantIds: duel.participantIds
          });
          setTimeout(() => {
            if (duel.status === 'stopping') finalizeDuelToReview(room, duel);
          }, 1500);
        }, stopDelay);
      }
    }, elapsed);
  });
}

// --- Duel State Transitions ---

function startDuelNow(room, duel) {
  if (duel.mode === 'checkers') {
    duel.status = 'playing';
    duel.startedAt = Date.now();
    const p1Id = duel.challengerId;
    const p2Id = duel.participantIds.find((id) => id !== p1Id) || duel.participantIds[1];
    duel.turnPlayerId = p1Id;
    duel.checkersWinnerId = null;
    duel.checkersEndReason = null;
    duel.checkers = {
      p1Id,
      p2Id,
      board: createInitialCheckersBoard(),
      forcedFrom: null,
      lastMove: null
    };
    startCheckersTurnTimer(room, duel);
    saveStore();
    broadcast(room.code, {
      type: 'DUEL_START',
      mode: 'checkers',
      duelId: duel.id,
      letter: null,
      number: duel.number,
      participantIds: duel.participantIds
    });
    if (room.players[duel.turnPlayerId]?.isBot) {
      scheduleBotCheckersMove(room, duel, duel.turnPlayerId);
    }
    return;
  }

  if (duel.mode === 'country') {
    duel.status = 'picking';
    duel.startedAt = Date.now();
    duel.maxErrors = 7;
    duel.countrySecrets = {};
    duel.countryState = {};
    duel.turnPlayerId = duel.challengerId;
    duel.countryWinnerId = null;
    duel.countryEndReason = null;
    saveStore();
    broadcast(room.code, {
      type: 'DUEL_START',
      mode: 'country',
      duelId: duel.id,
      letter: null,
      number: duel.number,
      participantIds: duel.participantIds
    });
    sendPushToPlayers(duel.participantIds.filter((pid) => !room.players[pid]?.isBot), {
      title: `Duel Pays #${duel.number}`,
      body: 'Choisis ton pays secret pour commencer la partie !',
      url: `/?room=${encodeURIComponent(room.code)}`
    });
    for (const pid of duel.participantIds) {
      if (room.players[pid]?.isBot) scheduleBotCountryPick(room, duel, pid);
    }
    return;
  }

  let pool = LETTERS.filter((l) => !room.usedLetters.includes(l));
  if (pool.length === 0) { room.usedLetters = []; pool = [...LETTERS]; }
  const letter = pool[Math.floor(Math.random() * pool.length)];
  room.usedLetters.push(letter);

  const now = Date.now();
  duel.letter = letter;
  duel.status = 'playing';
  duel.startedAt = now;
  duel.endsAt = duel.durationSec > 0 ? now + duel.durationSec * 1000 : null;
  duel.answers = {};
  duel.submitted = {};
  duel.overrides = {};
  duel.aiVerdicts = {};
  duel.aiChecked = false;

  if (duel.endsAt) {
    const timer = setTimeout(() => triggerDuelTimeout(room, duel.id), duel.durationSec * 1000);
    duelTimers.set(duel.id, timer);
  }

  saveStore();
  broadcast(room.code, {
    type: 'DUEL_START',
    duelId: duel.id,
    letter: duel.letter,
    number: duel.number,
    participantIds: duel.participantIds
  });
  sendPushToPlayers(duel.participantIds.filter((pid) => !room.players[pid]?.isBot), {
    title: `Duel #${duel.number} — Lettre ${duel.letter}`,
    body: `C'est parti ! Remplis ta liste avec la lettre ${duel.letter}.`,
    url: `/?room=${encodeURIComponent(room.code)}`
  });
  for (const pid of duel.participantIds) {
    if (room.players[pid]?.isBot) scheduleBotBacPlay(room, duel, pid);
  }
}

async function finalizeDuelToReview(room, duel) {
  clearDuelTimer(duel.id);
  if (duel.status === 'review' || duel._finalizing) return;
  duel._finalizing = true;
  try {
    await runAiVerification(room, duel);
    duel.status = 'review';
    delete duel._finalizing;
    const sum = buildDuelSummary(room, duel);
    if (sum.winner) {
      addActivity(room, 'win', `${sum.winner.name} remporte le Duel #${duel.number} (${sum.winner.score} pts)`);
    }
    saveStore();
    broadcast(room.code, {
      type: 'DUEL_REVIEW',
      duelId: duel.id,
      participantIds: duel.participantIds
    });
  } catch {
    duel.status = 'review';
    delete duel._finalizing;
    const sum = buildDuelSummary(room, duel);
    if (sum.winner) {
      addActivity(room, 'win', `${sum.winner.name} remporte le Duel #${duel.number} (${sum.winner.score} pts)`);
    }
    saveStore();
    broadcast(room.code, { type: 'DUEL_REVIEW', duelId: duel.id, participantIds: duel.participantIds });
  }
}

function triggerDuelTimeout(room, duelId) {
  const duel = room.duels.find((d) => d.id === duelId);
  if (!duel || duel.status !== 'playing') return;

  duel.status = 'stopping';
  duel.stoppedById = null;
  duel.stoppedReason = 'timeout';
  saveStore();

  broadcast(room.code, {
    type: 'DUEL_STOP',
    duelId: duel.id,
    stoppedById: null,
    stoppedByName: '⏱️ TEMPS ÉCOULÉ',
    participantIds: duel.participantIds
  });

  setTimeout(() => {
    if (duel.status === 'stopping') finalizeDuelToReview(room, duel);
  }, 1500);
}

function isPlayerBusy(room, pid) {
  return room.duels.some((d) => ['picking', 'playing', 'stopping'].includes(d.status) && d.participantIds.includes(pid));
}

function cleanupExpiredChallenges(room) {
  const now = Date.now();
  const EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
  let changed = false;
  for (const d of room.duels) {
    if (d.status === 'pending' && d.createdAt && now - d.createdAt > EXPIRY_MS) {
      d.status = 'declined';
      changed = true;
    }
  }
  if (changed) saveStore();
}

// --- Build Client State ---

function buildRoomState(room, playerId) {
  cleanupExpiredChallenges(room);
  for (const d of room.duels) {
    if (d.status === 'playing' && d.endsAt && Date.now() >= d.endsAt) {
      triggerDuelTimeout(room, d.id);
    }
  }

  const players = computeLeaderboard(room);
  const me = playerId ? players.find((p) => p.id === playerId) || null : null;

  const myActiveDuelRaw = playerId
    ? room.duels.find((d) => ['picking', 'playing', 'stopping'].includes(d.status) && d.participantIds.includes(playerId))
    : null;

  let activeDuel = null;
  if (myActiveDuelRaw) {
    const sum = buildDuelSummary(room, myActiveDuelRaw);
    if (myActiveDuelRaw.mode === 'checkers' && myActiveDuelRaw.checkers) {
      const ck = myActiveDuelRaw.checkers;
      const mySide = ck.p1Id === playerId ? 1 : 2;
      const oppId = mySide === 1 ? ck.p2Id : ck.p1Id;
      const isMyTurn = myActiveDuelRaw.status === 'playing' && myActiveDuelRaw.turnPlayerId === playerId;
      const legalMoves = isMyTurn ? getCheckersLegalMoves(ck.board, mySide, ck.forcedFrom) : [];
      const counts = countCheckersPieces(ck.board);
      activeDuel = {
        ...sum,
        checkersDuel: {
          board: ck.board,
          mySide,
          p1Id: ck.p1Id,
          p2Id: ck.p2Id,
          opponentId: oppId,
          opponentName: room.players[oppId]?.name || 'Adversaire',
          turnPlayerId: myActiveDuelRaw.turnPlayerId,
          turnEndsAt: myActiveDuelRaw.turnEndsAt || null,
          turnDurationSec: Math.round(CHECKERS_TURN_MS / 1000),
          isMyTurn,
          forcedFrom: ck.forcedFrom || null,
          legalMoves,
          lastMove: ck.lastMove || null,
          myPieces: mySide === 1 ? counts.p1 : counts.p2,
          oppPieces: mySide === 1 ? counts.p2 : counts.p1
        }
      };
    } else if (myActiveDuelRaw.mode === 'country') {
      const oppId = myActiveDuelRaw.participantIds.find((id) => id !== playerId);
      const mySecret = myActiveDuelRaw.countrySecrets?.[playerId] || null;
      const oppSecret = oppId ? myActiveDuelRaw.countrySecrets?.[oppId] : null;
      const myCState = myActiveDuelRaw.countryState?.[playerId] || { guessed: [], errors: 0 };
      const oppCState = oppId ? myActiveDuelRaw.countryState?.[oppId] || { guessed: [], errors: 0 } : { guessed: [], errors: 0 };

      const maskedOpp = oppSecret
        ? oppSecret.norm.split('').map((ch) => (myCState.guessed.includes(ch) ? ch : null))
        : [];
      const oppFoundCount = mySecret
        ? mySecret.norm.split('').filter((ch) => oppCState.guessed.includes(ch)).length
        : 0;

      activeDuel = {
        ...sum,
        countryDuel: {
          maxErrors: myActiveDuelRaw.maxErrors || 7,
          myCountry: mySecret ? mySecret.display : null,
          opponentPicked: Boolean(oppSecret),
          opponentId: oppId || null,
          opponentName: oppId ? room.players[oppId]?.name || 'Adversaire' : 'Adversaire',
          turnPlayerId: myActiveDuelRaw.turnPlayerId,
          turnEndsAt: myActiveDuelRaw.turnEndsAt || null,
          turnDurationSec: Math.round(COUNTRY_TURN_MS / 1000),
          isMyTurn: myActiveDuelRaw.status === 'playing' && myActiveDuelRaw.turnPlayerId === playerId,
          maskedOpponentCountry: maskedOpp,
          myGuessed: myCState.guessed,
          myHits: oppSecret ? myCState.guessed.filter((l) => oppSecret.norm.includes(l)) : [],
          myMisses: oppSecret ? myCState.guessed.filter((l) => !oppSecret.norm.includes(l)) : [],
          myErrors: myCState.errors,
          oppErrors: oppCState.errors,
          oppProgress: mySecret ? { found: oppFoundCount, total: mySecret.norm.length } : { found: 0, total: 0 }
        }
      };
    } else {
      const progress = myActiveDuelRaw.participantIds.map((pid) => {
        const ans = myActiveDuelRaw.answers[pid] || {};
        const filled = myActiveDuelRaw.categories.filter((cid) => normalizeWord(ans[cid]).startsWith(myActiveDuelRaw.letter)).length;
        return {
          id: pid,
          name: room.players[pid]?.name || 'Joueur',
          avatar: room.players[pid]?.avatar || '🎓',
          filled,
          total: myActiveDuelRaw.categories.length
        };
      });
      activeDuel = {
        ...sum,
        myAnswers: myActiveDuelRaw.answers[playerId] || {},
        myActivePowerups: myActiveDuelRaw.powerups?.[playerId] || {},
        progress
      };
    }
  }

  const pendingChallenges = playerId
    ? room.duels.filter((d) => d.status === 'pending' && d.participantIds.includes(playerId)).map((d) => buildDuelSummary(room, d))
    : [];

  const completedDuels = room.duels
    .filter((d) => d.status === 'review')
    .slice()
    .reverse()
    .map((d) => buildDuelSummary(room, d));

  // All live duels in the room (so everyone can see who is fighting & spectate!)
  const liveDuels = room.duels
    .filter((d) => ['picking', 'playing', 'stopping'].includes(d.status))
    .map((d) => {
      const base = buildDuelSummary(room, d);
      if (d.mode === 'checkers' && d.checkers) {
        const counts = countCheckersPieces(d.checkers.board);
        return {
          ...base,
          turnPlayerId: d.turnPlayerId || null,
          spectatorCheckers: {
            board: d.checkers.board,
            p1Name: room.players[d.checkers.p1Id]?.name || 'Joueur 1',
            p2Name: room.players[d.checkers.p2Id]?.name || 'Joueur 2',
            p1Pieces: counts.p1,
            p2Pieces: counts.p2,
            lastMove: d.checkers.lastMove || null
          }
        };
      }
      if (d.mode === 'country') {
        const sides = d.participantIds.map((pid) => {
          const oppId = d.participantIds.find((id) => id !== pid);
          const oppSecret = oppId ? d.countrySecrets?.[oppId] : null;
          const st = d.countryState?.[pid] || { guessed: [], errors: 0 };
          return {
            id: pid,
            name: room.players[pid]?.name || 'Joueur',
            errors: st.errors,
            maxErrors: d.maxErrors || 7,
            maskedTarget: oppSecret ? oppSecret.norm.split('').map((ch) => (st.guessed.includes(ch) ? ch : null)) : []
          };
        });
        return { ...base, turnPlayerId: d.turnPlayerId || null, spectatorSides: sides };
      }
      const progress = d.participantIds.map((pid) => {
        const ans = d.answers[pid] || {};
        const filled = d.categories.filter((cid) => normalizeWord(ans[cid]).startsWith(d.letter)).length;
        return { id: pid, name: room.players[pid]?.name || 'Joueur', avatar: room.players[pid]?.avatar || '🎓', filled, total: d.categories.length };
      });
      return { ...base, progress };
    });

  return {
    roomCode: room.code,
    aiEnabled: Boolean(GEMINI_API_KEY),
    powerupCatalog: Object.values(POWERUP_CATALOG),
    countries: COUNTRIES,
    countdown: getCountdownInfo(),
    avatars: AVATARS,
    allCategories: getRoomCategories(room),
    customCategoryIds: (room.customCategories || []).map((c) => c.id),
    selectedCategories: room.selectedCategories,
    roundDurationSec: room.roundDurationSec,
    me,
    players,
    activeDuel,
    liveDuels,
    activity: (room.activity || []).slice(0, 12),
    chat: (room.chat || []).slice(-100),
    pendingChallenges,
    duelsHistory: completedDuels
  };
}

// --- HTTP Helpers ---

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 100000) { reject(new Error('Payload trop grand')); req.destroy(); }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('JSON invalide')); }
    });
    req.on('error', reject);
  });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};

function serveStatic(req, res, pathname) {
  const filePath = pathname === '/' ? '/index.html' : pathname;
  const safePath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, safePath);

  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return fs.createReadStream(path.join(PUBLIC_DIR, 'index.html')).pipe(res);
  }
  const ext = path.extname(fullPath);
  const headers = {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.png' ? 'public, max-age=86400' : 'no-store'
  };
  if (pathname === '/sw.js') headers['Service-Worker-Allowed'] = '/';
  res.writeHead(200, headers);
  fs.createReadStream(fullPath).pipe(res);
}

// --- API Router ---

async function handleApi(req, res, urlObj) {
  const { pathname, searchParams } = urlObj;

  if (req.method === 'GET' && pathname === '/api/events') {
    const code = normalizeRoomCode(searchParams.get('room'));
    const token = extractToken(req, urlObj, null);
    const acc = getAccountFromToken(token);
    const pid = acc ? acc.id : null;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive'
    });
    res.write(`data: ${JSON.stringify({ type: 'CONNECTED', room: code })}\n\n`);

    if (!sseClients.has(code)) sseClients.set(code, new Set());
    const clientObj = { res, playerId: pid };
    sseClients.get(code).add(clientObj);
    broadcast(code, { type: 'PRESENCE' });

    const ping = setInterval(() => {
      try { res.write(': ping\n\n'); } catch { clearInterval(ping); }
    }, 18000);

    req.on('close', () => {
      clearInterval(ping);
      sseClients.get(code)?.delete(clientObj);
      broadcast(code, { type: 'PRESENCE' });
    });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/push/vapid-public-key') {
    return sendJson(res, 200, { publicKey: vapidPublicKey || null });
  }

  if (req.method === 'GET' && pathname === '/api/state') {
    const room = getOrCreateRoom(searchParams.get('room'));
    const token = extractToken(req, urlObj, null);
    const acc = getAccountFromToken(token);
    if (acc && !room.players[acc.id]) {
      room.players[acc.id] = { id: acc.id, name: acc.name, avatar: acc.avatar, joinedAt: new Date().toISOString() };
      saveStore();
    }
    return sendJson(res, 200, buildRoomState(room, acc ? acc.id : null));
  }

  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Méthode non autorisée' });

  const body = await readJsonBody(req);
  const room = getOrCreateRoom(body.room);

  // Register new account
  if (pathname === '/api/auth/register') {
    const name = String(body.name || '').trim().slice(0, 24);
    const password = String(body.password || '');
    if (name.length < 2) return sendJson(res, 400, { error: 'Le pseudo doit faire au moins 2 caractères.' });
    if (password.length < 4) return sendJson(res, 400, { error: 'Le mot de passe doit faire au moins 4 caractères.' });

    const exists = Object.values(store.accounts).find((a) => a.name.toLowerCase() === name.toLowerCase());
    if (exists) return sendJson(res, 409, { error: 'Ce pseudo existe déjà ! Connecte-toi plutôt.' });

    const avatar = AVATARS.includes(body.avatar) ? body.avatar : AVATARS[0];
    const accountId = 'u_' + crypto.randomBytes(6).toString('hex');
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(password, salt);

    store.accounts[accountId] = {
      id: accountId,
      name,
      avatar,
      salt,
      passwordHash,
      createdAt: new Date().toISOString()
    };

    room.players[accountId] = { id: accountId, name, avatar, joinedAt: new Date().toISOString() };
    const token = createSessionToken(accountId);
    saveStore();
    broadcast(room.code, { type: 'STATE' });
    return sendJson(res, 200, { token, playerId: accountId, state: buildRoomState(room, accountId) });
  }

  // Login existing account
  if (pathname === '/api/auth/login') {
    const name = String(body.name || '').trim();
    const password = String(body.password || '');
    if (!name || !password) return sendJson(res, 400, { error: 'Entre ton pseudo et ton mot de passe.' });

    const acc = Object.values(store.accounts).find((a) => a.name.toLowerCase() === name.toLowerCase());
    if (!acc || !verifyPassword(password, acc.salt, acc.passwordHash)) {
      return sendJson(res, 401, { error: 'Pseudo ou mot de passe incorrect.' });
    }

    if (!room.players[acc.id]) {
      room.players[acc.id] = { id: acc.id, name: acc.name, avatar: acc.avatar, joinedAt: new Date().toISOString() };
    }
    const token = createSessionToken(acc.id);
    saveStore();
    broadcast(room.code, { type: 'STATE' });
    return sendJson(res, 200, { token, playerId: acc.id, state: buildRoomState(room, acc.id) });
  }

  // Logout
  if (pathname === '/api/auth/logout') {
    const token = extractToken(req, urlObj, body);
    if (token && store.sessions[token]) {
      delete store.sessions[token];
      saveStore();
    }
    return sendJson(res, 200, { ok: true });
  }

  // Authenticate all gameplay endpoints via session token
  const token = extractToken(req, urlObj, body);
  const acc = getAccountFromToken(token);
  if (!acc) return sendJson(res, 401, { error: 'Session expirée, reconnecte-toi.' });

  const playerId = acc.id;
  if (!room.players[playerId]) {
    room.players[playerId] = { id: acc.id, name: acc.name, avatar: acc.avatar, joinedAt: new Date().toISOString() };
  }
  const player = room.players[playerId];

  // Push subscription registration
  if (pathname === '/api/push/subscribe') {
    const sub = body.subscription;
    if (!sub || !sub.endpoint || !sub.keys) return sendJson(res, 400, { error: 'Abonnement push invalide.' });
    if (!store.pushSubscriptions) store.pushSubscriptions = {};
    const existing = store.pushSubscriptions[playerId] || [];
    const filtered = existing.filter((s) => s.endpoint !== sub.endpoint);
    filtered.push(sub);
    store.pushSubscriptions[playerId] = filtered.slice(-4);
    saveStore();
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/push/unsubscribe') {
    const endpoint = body.endpoint;
    if (endpoint && store.pushSubscriptions?.[playerId]) {
      store.pushSubscriptions[playerId] = store.pushSubscriptions[playerId].filter((s) => s.endpoint !== endpoint);
      saveStore();
    }
    return sendJson(res, 200, { ok: true });
  }

  // Quick Reaction broadcast (Bien joué, Chaud !, Revanche !, Incroyable)
  if (pathname === '/api/reaction') {
    const allowed = ['Bien joué !', 'Chaud !', 'Revanche !', 'Incroyable !'];
    const label = allowed.includes(body.label) ? body.label : 'Bien joué !';
    broadcast(room.code, {
      type: 'REACTION',
      fromId: playerId,
      fromName: player.name,
      label
    });
    return sendJson(res, 200, { ok: true });
  }

  // Room Chat: Send a message
  if (pathname === '/api/chat/send') {
    const text = String(body.text || '').trim().slice(0, 280);
    if (!text) return sendJson(res, 400, { error: 'Message vide.' });
    if (!Array.isArray(room.chat)) room.chat = [];
    const message = {
      id: 'msg_' + crypto.randomBytes(4).toString('hex'),
      playerId,
      playerName: player.name,
      avatar: player.avatar,
      text,
      at: Date.now()
    };
    room.chat.push(message);
    if (room.chat.length > 100) room.chat = room.chat.slice(-100);
    saveStore();
    broadcast(room.code, { type: 'CHAT_MESSAGE', message });
    return sendJson(res, 200, { message, state: buildRoomState(room, playerId) });
  }

  // Buy a power-up with earned credits
  if (pathname === '/api/powerup/buy') {
    const item = POWERUP_CATALOG[body.type];
    if (!item) return sendJson(res, 400, { error: 'Bonus inconnu.' });
    ensureAccountGameData(acc);
    const meStats = computeLeaderboard(room).find((p) => p.id === playerId);
    if (!meStats || meStats.credits < item.cost) {
      return sendJson(res, 400, { error: `Crédits insuffisants (${item.cost} requis).` });
    }
    acc.creditsSpent += item.cost;
    acc.inventory[item.id] = (acc.inventory[item.id] || 0) + 1;
    saveStore();
    return sendJson(res, 200, { state: buildRoomState(room, playerId) });
  }

  // Use a power-up DURING an active duel
  if (pathname === '/api/duel/powerup') {
    const duel = room.duels.find((d) => d.id === body.duelId);
    if (!duel || duel.status !== 'playing' || !duel.participantIds.includes(playerId)) {
      return sendJson(res, 400, { error: 'Aucun duel actif.' });
    }
    const type = body.type;
    ensureAccountGameData(acc);
    if (!acc.inventory[type] || acc.inventory[type] <= 0) {
      return sendJson(res, 400, { error: 'Tu n’as plus ce bonus en stock !' });
    }
    if (!duel.powerups) duel.powerups = {};
    if (!duel.powerups[playerId]) duel.powerups[playerId] = {};

    if (type === 'autofill') {
      if (duel.mode === 'country') {
        const oppId = duel.participantIds.find((id) => id !== playerId);
        const oppSecret = oppId ? duel.countrySecrets?.[oppId] : null;
        const myCState = duel.countryState?.[playerId];
        if (!oppSecret || !myCState) return sendJson(res, 400, { error: 'Duel pays non prêt.' });
        const remaining = [...new Set(oppSecret.norm.split(''))].filter((ch) => !myCState.guessed.includes(ch));
        if (remaining.length === 0) return sendJson(res, 400, { error: 'Toutes les lettres sont déjà trouvées.' });
        const revealLetter = remaining[Math.floor(Math.random() * remaining.length)];
        myCState.guessed.push(revealLetter);
        acc.inventory.autofill -= 1;

        const allFound = oppSecret.norm.split('').every((ch) => myCState.guessed.includes(ch));
        if (allFound) {
          clearDuelTimer(duel.id);
          duel.status = 'review';
          duel.countryWinnerId = playerId;
          duel.countryEndReason = 'solved';
          saveStore();
          broadcast(room.code, { type: 'DUEL_REVIEW', duelId: duel.id, participantIds: duel.participantIds });
        } else {
          saveStore();
          broadcast(room.code, { type: 'STATE' });
        }
        return sendJson(res, 200, { word: revealLetter, state: buildRoomState(room, playerId) });
      }

      const myAns = duel.answers[playerId] || {};
      const dict = BOT_WORDS[duel.letter] || {};
      const targetCat =
        (body.categoryId && duel.categories.includes(body.categoryId) && body.categoryId) ||
        duel.categories.find((cid) => !normalizeWord(myAns[cid] || '').startsWith(duel.letter) && dict[cid]);
      if (!targetCat || !dict[targetCat]) {
        return sendJson(res, 400, { error: 'Toutes les catégories disponibles sont déjà remplies !' });
      }
      if (!duel.answers[playerId]) duel.answers[playerId] = {};
      duel.answers[playerId][targetCat] = dict[targetCat];
      acc.inventory.autofill -= 1;
      saveStore();
      broadcast(room.code, { type: 'PROGRESS', duelId: duel.id });
      return sendJson(res, 200, { categoryId: targetCat, word: dict[targetCat], state: buildRoomState(room, playerId) });
    }

    if (type === 'double') {
      if (duel.powerups[playerId].double) return sendJson(res, 400, { error: 'Double ×2 déjà actif sur ce duel !' });
      duel.powerups[playerId].double = true;
      acc.inventory.double -= 1;
      saveStore();
      return sendJson(res, 200, { state: buildRoomState(room, playerId) });
    }

    if (type === 'extra_time') {
      if (!duel.endsAt) return sendJson(res, 400, { error: 'Ce duel n’a pas de chronomètre !' });
      duel.endsAt += 20000;
      clearDuelTimer(duel.id);
      const remaining = Math.max(1000, duel.endsAt - Date.now());
      duelTimers.set(duel.id, setTimeout(() => triggerDuelTimeout(room, duel.id), remaining));
      acc.inventory.extra_time -= 1;
      saveStore();
      broadcast(room.code, { type: 'STATE' });
      return sendJson(res, 200, { state: buildRoomState(room, playerId) });
    }

    return sendJson(res, 400, { error: 'Type de bonus invalide.' });
  }

  // Update categories & timer
  if (pathname === '/api/settings') {
    const allIds = getRoomCategories(room).map((c) => c.id);
    if (Array.isArray(body.categories)) {
      const validIds = body.categories.filter((id) => allIds.includes(id));
      if (validIds.length < 4) return sendJson(res, 400, { error: 'Choisis au moins 4 catégories !' });
      room.selectedCategories = validIds;
    }
    if (body.roundDurationSec !== undefined) {
      const dur = Number(body.roundDurationSec);
      if ([0, 60, 90, 120, 180].includes(dur)) room.roundDurationSec = dur;
    }
    saveStore();
    broadcast(room.code, { type: 'STATE' });
    return sendJson(res, 200, { state: buildRoomState(room, playerId) });
  }

  // Add or delete a custom category
  if (pathname === '/api/categories/custom') {
    if (body.deleteId) {
      room.customCategories = (room.customCategories || []).filter((c) => c.id !== body.deleteId);
      room.selectedCategories = room.selectedCategories.filter((id) => id !== body.deleteId);
      saveStore();
      broadcast(room.code, { type: 'STATE' });
      return sendJson(res, 200, { state: buildRoomState(room, playerId) });
    }

    const label = String(body.label || '').trim().slice(0, 32);
    if (label.length < 2) return sendJson(res, 400, { error: 'Nom de catégorie trop court !' });
    if ((room.customCategories || []).length >= 8) return sendJson(res, 400, { error: 'Maximum 8 catégories personnalisées.' });

    const newCat = {
      id: 'cust_' + crypto.randomBytes(3).toString('hex'),
      label,
      emoji: '✨',
      placeholder: `Ex : ${label}...`
    };
    room.customCategories.push(newCat);
    room.selectedCategories.push(newCat.id);
    saveStore();
    broadcast(room.code, { type: 'STATE' });
    return sendJson(res, 200, { state: buildRoomState(room, playerId) });
  }

  // Launch Duel Challenge (Petit Bac OR Duel Pays OR Dames)
  if (pathname === '/api/duel/challenge') {
    const mode = body.mode === 'country' ? 'country' : body.mode === 'checkers' ? 'checkers' : 'bac';
    const rawTargets = Array.isArray(body.targetIds) ? body.targetIds : [];
    const targets = [...new Set(rawTargets)].filter((id) => id !== playerId && room.players[id]);
    if (targets.length === 0) return sendJson(res, 400, { error: 'Sélectionne au moins 1 joueur à défier !' });
    if ((mode === 'country' || mode === 'checkers') && targets.length > 1) {
      return sendJson(res, 400, { error: `Le ${mode === 'checkers' ? 'Duel Dames' : 'Duel Pays'} se joue en 1 contre 1.` });
    }

    if (isPlayerBusy(room, playerId)) return sendJson(res, 400, { error: 'Tu as déjà un duel en cours !' });

    const busyTarget = targets.find((tid) => isPlayerBusy(room, tid));
    if (busyTarget) {
      return sendJson(res, 400, { error: `${room.players[busyTarget]?.name || 'Ce joueur'} est déjà en duel !` });
    }

    // Prevent duplicate pending challenge to same target(s)
    const dupPending = room.duels.find(
      (d) =>
        d.status === 'pending' &&
        d.challengerId === playerId &&
        targets.some((tid) => d.participantIds.includes(tid))
    );
    if (dupPending) {
      return sendJson(res, 400, { error: 'Tu as déjà un défi en attente contre ce joueur.' });
    }

    const duel = {
      id: 'duel_' + crypto.randomBytes(4).toString('hex'),
      number: room.duels.filter((d) => d.status !== 'declined').length + 1,
      mode,
      status: 'pending',
      createdAt: Date.now(),
      challengerId: playerId,
      participantIds: [playerId, ...targets],
      acceptedIds: [playerId],
      categories: [...room.selectedCategories],
      durationSec: room.roundDurationSec,
      letter: null,
      startedAt: null,
      endsAt: null,
      stoppedById: null,
      stoppedReason: null,
      answers: {},
      submitted: {},
      overrides: {},
      aiVerdicts: {},
      aiChecked: false
    };

    room.duels.push(duel);
    const targetNames = targets.map((id) => room.players[id]?.name).filter(Boolean).join(', ');
    const modeLabel = mode === 'country' ? 'Duel Pays' : mode === 'checkers' ? 'Dames' : 'Petit Bac';
    addActivity(room, 'challenge', `${player.name} défie ${targetNames} (${modeLabel})`);
    saveStore();
    broadcast(room.code, { type: 'CHALLENGE', mode, duelId: duel.id, challengerName: player.name, targetIds: targets });
    sendPushToPlayers(targets.filter((tid) => !room.players[tid]?.isBot), {
      title: `Nouveau défi ${modeLabel}`,
      body: `${player.name} te défie en ${modeLabel} dans le salon ${room.code} !`,
      url: `/?room=${encodeURIComponent(room.code)}`
    });

    // AI Bot targets auto-accept quickly like real players
    const botTargets = targets.filter((tid) => room.players[tid]?.isBot);
    if (botTargets.length > 0) {
      trackBotTimer(duel.id, () => {
        if (duel.status !== 'pending') return;
        for (const bid of botTargets) {
          if (!duel.acceptedIds.includes(bid)) duel.acceptedIds.push(bid);
        }
        if (duel.acceptedIds.length >= duel.participantIds.length) {
          const busyMember = duel.participantIds.find((pid) => isPlayerBusy(room, pid));
          if (!busyMember) startDuelNow(room, duel);
        } else {
          saveStore();
          broadcast(room.code, { type: 'STATE' });
        }
      }, 900);
    }

    return sendJson(res, 200, { duelId: duel.id, state: buildRoomState(room, playerId) });
  }

  // Country Duel: Pick secret country
  if (pathname === '/api/duel/country/pick') {
    const duel = room.duels.find((d) => d.id === body.duelId);
    if (!duel || duel.mode !== 'country' || duel.status !== 'picking' || !duel.participantIds.includes(playerId)) {
      return sendJson(res, 400, { error: 'Impossible de choisir un pays maintenant.' });
    }
    const raw = String(body.country || '').trim();
    const norm = normalizeCountry(raw);
    const matched = COUNTRIES.find((c) => normalizeCountry(c) === norm);
    if (!matched) return sendJson(res, 400, { error: 'Choisis un pays valide dans la liste !' });

    if (!duel.countrySecrets) duel.countrySecrets = {};
    duel.countrySecrets[playerId] = { display: matched, norm: normalizeCountry(matched) };

    const bothPicked = duel.participantIds.every((pid) => Boolean(duel.countrySecrets[pid]));
    if (bothPicked) {
      duel.status = 'playing';
      duel.turnPlayerId = duel.challengerId;
      duel.countryState = {};
      for (const pid of duel.participantIds) duel.countryState[pid] = { guessed: [], errors: 0 };
      startCountryTurnTimer(room, duel);
      saveStore();
      broadcast(room.code, { type: 'STATE' });
      sendPushToPlayers([duel.turnPlayerId].filter((pid) => !room.players[pid]?.isBot), {
        title: `Duel Pays #${duel.number} prêt !`,
        body: 'Les deux pays sont choisis — à toi de proposer la première lettre !',
        url: `/?room=${encodeURIComponent(room.code)}`
      });
      if (room.players[duel.turnPlayerId]?.isBot) {
        scheduleBotCountryGuess(room, duel, duel.turnPlayerId);
      }
    } else {
      saveStore();
      broadcast(room.code, { type: 'STATE' });
    }
    return sendJson(res, 200, { state: buildRoomState(room, playerId) });
  }

  // Country Duel: Propose a letter (turn-by-turn, 7 errors max)
  if (pathname === '/api/duel/country/guess') {
    const duel = room.duels.find((d) => d.id === body.duelId);
    if (!duel || duel.mode !== 'country' || duel.status !== 'playing' || !duel.participantIds.includes(playerId)) {
      return sendJson(res, 400, { error: 'Duel pays non actif.' });
    }
    if (duel.turnPlayerId !== playerId) {
      return sendJson(res, 400, { error: 'Attends ton tour !' });
    }
    const letter = normalizeCountry(body.letter).slice(0, 1);
    if (!/^[A-Z]$/.test(letter)) return sendJson(res, 400, { error: 'Propose une seule lettre A-Z.' });

    const oppId = duel.participantIds.find((id) => id !== playerId);
    const oppSecret = duel.countrySecrets[oppId];
    const myCState = duel.countryState[playerId];
    if (myCState.guessed.includes(letter)) {
      return sendJson(res, 400, { error: `Tu as déjà proposé la lettre ${letter}.` });
    }

    myCState.guessed.push(letter);
    const hit = oppSecret.norm.includes(letter);
    if (!hit) myCState.errors += 1;

    const allFound = oppSecret.norm.split('').every((ch) => myCState.guessed.includes(ch));
    if (allFound) {
      clearDuelTimer(duel.id);
      duel.status = 'review';
      duel.countryWinnerId = playerId;
      duel.countryEndReason = 'solved';
      addActivity(room, 'win', `${player.name} remporte le Duel Pays #${duel.number} (${oppSecret.display})`);
      saveStore();
      broadcast(room.code, { type: 'DUEL_REVIEW', duelId: duel.id, participantIds: duel.participantIds });
      sendPushToPlayers([oppId].filter((pid) => !room.players[pid]?.isBot), {
        title: `Duel Pays #${duel.number} terminé`,
        body: `${player.name} a reconstruit ton pays (${oppSecret.display}) !`,
        url: `/?room=${encodeURIComponent(room.code)}`
      });
    } else if (myCState.errors >= (duel.maxErrors || 7)) {
      clearDuelTimer(duel.id);
      duel.status = 'review';
      duel.countryWinnerId = oppId;
      duel.countryEndReason = 'max_errors';
      addActivity(room, 'win', `${room.players[oppId]?.name || 'Adversaire'} remporte le Duel Pays #${duel.number} (7 erreurs)`);
      saveStore();
      broadcast(room.code, { type: 'DUEL_REVIEW', duelId: duel.id, participantIds: duel.participantIds });
      sendPushToPlayers([oppId].filter((pid) => !room.players[pid]?.isBot), {
        title: `Victoire au Duel Pays #${duel.number} !`,
        body: `${player.name} a atteint 7 erreurs — tu remportes le duel !`,
        url: `/?room=${encodeURIComponent(room.code)}`
      });
    } else {
      duel.turnPlayerId = oppId;
      startCountryTurnTimer(room, duel);
      saveStore();
      broadcast(room.code, {
        type: 'COUNTRY_TURN',
        duelId: duel.id,
        nextPlayerId: oppId,
        fromName: player.name,
        letter,
        hit
      });
      if (room.players[oppId]?.isBot) {
        scheduleBotCountryGuess(room, duel, oppId);
      }
    }
    return sendJson(res, 200, { hit, state: buildRoomState(room, playerId) });
  }

  // Country Duel: Attempt to guess the full secret country directly (+40 pts / +30 credits if right, +3 errors if wrong)
  if (pathname === '/api/duel/country/guess-country') {
    const duel = room.duels.find((d) => d.id === body.duelId);
    if (!duel || duel.mode !== 'country' || duel.status !== 'playing' || !duel.participantIds.includes(playerId)) {
      return sendJson(res, 400, { error: 'Duel pays non actif.' });
    }
    if (duel.turnPlayerId !== playerId) {
      return sendJson(res, 400, { error: 'Attends ton tour !' });
    }
    const rawGuess = String(body.country || '').trim();
    const normGuess = normalizeCountry(rawGuess);
    if (normGuess.length < 2) {
      return sendJson(res, 400, { error: 'Écris un nom de pays complet.' });
    }

    const oppId = duel.participantIds.find((id) => id !== playerId);
    const oppSecret = duel.countrySecrets[oppId];
    const myCState = duel.countryState[playerId];
    const maxErr = duel.maxErrors || 7;

    if (normGuess === oppSecret.norm) {
      clearDuelTimer(duel.id);
      for (const ch of new Set(oppSecret.norm.split(''))) {
        if (!myCState.guessed.includes(ch)) myCState.guessed.push(ch);
      }
      duel.status = 'review';
      duel.countryWinnerId = playerId;
      duel.countryEndReason = 'direct_guess';
      duel.countryBonusPts = 40;
      duel.countryBonusCredits = 30;
      addActivity(room, 'win', `${player.name} réussit un Coup de Maître (${oppSecret.display}) +40 pts !`);
      saveStore();
      broadcast(room.code, { type: 'DUEL_REVIEW', duelId: duel.id, participantIds: duel.participantIds });
      return sendJson(res, 200, { hit: true, bonusPts: 40, bonusCredits: 30, state: buildRoomState(room, playerId) });
    }

    // Wrong full-country guess: +3 errors penalty
    myCState.errors = Math.min(maxErr, myCState.errors + 3);
    if (myCState.errors >= maxErr) {
      clearDuelTimer(duel.id);
      duel.status = 'review';
      duel.countryWinnerId = oppId;
      duel.countryEndReason = 'max_errors';
      addActivity(room, 'win', `${room.players[oppId]?.name || 'Adversaire'} gagne le Duel Pays #${duel.number} (tentative ratée)`);
      saveStore();
      broadcast(room.code, { type: 'DUEL_REVIEW', duelId: duel.id, participantIds: duel.participantIds });
      return sendJson(res, 200, { hit: false, penalty: 3, state: buildRoomState(room, playerId) });
    }

    duel.turnPlayerId = oppId;
    startCountryTurnTimer(room, duel);
    saveStore();
    broadcast(room.code, {
      type: 'COUNTRY_TURN',
      duelId: duel.id,
      nextPlayerId: oppId,
      fromName: player.name,
      letter: `tentative "${rawGuess}"`,
      hit: false
    });
    if (room.players[oppId]?.isBot) {
      scheduleBotCountryGuess(room, duel, oppId);
    }
    return sendJson(res, 200, { hit: false, penalty: 3, state: buildRoomState(room, playerId) });
  }

  // Checkers Duel: Make a move
  if (pathname === '/api/duel/checkers/move') {
    const duel = room.duels.find((d) => d.id === body.duelId);
    if (!duel || duel.mode !== 'checkers' || duel.status !== 'playing' || !duel.participantIds.includes(playerId)) {
      return sendJson(res, 400, { error: 'Duel Dames non actif.' });
    }
    const from = Array.isArray(body.from) ? body.from.map(Number) : null;
    const to = Array.isArray(body.to) ? body.to.map(Number) : null;
    if (!from || !to || from.length !== 2 || to.length !== 2) {
      return sendJson(res, 400, { error: 'Coordonnées invalides.' });
    }
    const resMove = applyCheckersMove(room, duel, playerId, from, to, false);
    if (resMove.error) return sendJson(res, 400, { error: resMove.error });
    return sendJson(res, 200, { ...resMove, state: buildRoomState(room, playerId) });
  }

  // Respond to Challenge
  if (pathname === '/api/duel/respond') {
    const duel = room.duels.find((d) => d.id === body.duelId);
    if (!duel || duel.status !== 'pending') return sendJson(res, 400, { error: 'Défi introuvable ou déjà démarré.' });
    if (!duel.participantIds.includes(playerId)) return sendJson(res, 403, { error: 'Tu n’es pas invité à ce duel.' });

    if (!body.accept) {
      duel.participantIds = duel.participantIds.filter((id) => id !== playerId);
      if (duel.participantIds.length < 2) duel.status = 'declined';
      saveStore();
      broadcast(room.code, { type: 'STATE' });
      return sendJson(res, 200, { state: buildRoomState(room, playerId) });
    }

    if (!duel.acceptedIds.includes(playerId)) duel.acceptedIds.push(playerId);
    if (duel.acceptedIds.length >= duel.participantIds.length) {
      const busyMember = duel.participantIds.find((pid) => isPlayerBusy(room, pid));
      if (busyMember) {
        return sendJson(res, 400, { error: `${room.players[busyMember]?.name || 'Un joueur'} est déjà dans un autre duel.` });
      }
      startDuelNow(room, duel);
    } else {
      saveStore();
      broadcast(room.code, { type: 'STATE' });
    }
    return sendJson(res, 200, { state: buildRoomState(room, playerId) });
  }

  // Cancel a pending challenge OR a Country Duel stuck in 'picking' phase
  if (pathname === '/api/duel/cancel') {
    const duel = room.duels.find((d) => d.id === body.duelId);
    if (!duel) return sendJson(res, 404, { error: 'Défi introuvable.' });
    if (!duel.participantIds.includes(playerId)) return sendJson(res, 403, { error: 'Non autorisé.' });

    if (duel.status === 'pending' && duel.challengerId !== playerId) {
      return sendJson(res, 403, { error: 'Seul le lanceur peut annuler ce défi.' });
    }
    if (duel.status !== 'pending' && duel.status !== 'picking') {
      return sendJson(res, 400, { error: 'Ce duel a déjà commencé (utilise Abandonner).' });
    }

    clearDuelTimer(duel.id);
    const affected = [...duel.participantIds];
    duel.status = 'declined';
    addActivity(room, 'stop', `${player.name} a annulé le défi #${duel.number}`);
    saveStore();
    broadcast(room.code, {
      type: 'DUEL_CANCELLED',
      duelId: duel.id,
      byId: playerId,
      byName: player.name,
      participantIds: affected
    });
    return sendJson(res, 200, { state: buildRoomState(room, playerId) });
  }

  // Forfeit / Abandon an active playing duel cleanly (frees both players!)
  if (pathname === '/api/duel/forfeit') {
    const duel = room.duels.find((d) => d.id === body.duelId);
    if (!duel || duel.status !== 'playing' || !duel.participantIds.includes(playerId)) {
      return sendJson(res, 400, { error: 'Aucun duel actif à abandonner.' });
    }
    clearDuelTimer(duel.id);
    duel.forfeitedById = playerId;

    if (duel.mode === 'checkers') {
      const oppId = duel.participantIds.find((id) => id !== playerId);
      duel.status = 'review';
      duel.checkersWinnerId = oppId || null;
      duel.checkersEndReason = 'forfeit';
      addActivity(room, 'win', `${room.players[oppId]?.name || 'Adversaire'} gagne le Duel Dames #${duel.number} (abandon de ${player.name}, -30 pts)`);
      saveStore();
      broadcast(room.code, { type: 'DUEL_REVIEW', duelId: duel.id, participantIds: duel.participantIds });
      return sendJson(res, 200, { state: buildRoomState(room, playerId) });
    }

    if (duel.mode === 'country') {
      const oppId = duel.participantIds.find((id) => id !== playerId);
      duel.status = 'review';
      duel.countryWinnerId = oppId || null;
      duel.countryEndReason = 'forfeit';
      addActivity(room, 'win', `${room.players[oppId]?.name || 'Adversaire'} gagne le Duel Pays #${duel.number} (abandon de ${player.name}, -30 pts)`);
      saveStore();
      broadcast(room.code, { type: 'DUEL_REVIEW', duelId: duel.id, participantIds: duel.participantIds });
      return sendJson(res, 200, { state: buildRoomState(room, playerId) });
    }

    // Petit Bac forfeit: opponent(s) win +60 pts, forfeiter loses -30 pts
    const oppId = duel.participantIds.find((id) => id !== playerId);
    duel.status = 'review';
    duel.stoppedById = playerId;
    duel.stoppedReason = 'forfeit';
    addActivity(room, 'win', `${room.players[oppId]?.name || 'Adversaire'} gagne le Petit Bac #${duel.number} (abandon de ${player.name}, -30 pts)`);
    saveStore();
    broadcast(room.code, { type: 'DUEL_REVIEW', duelId: duel.id, participantIds: duel.participantIds });
    return sendJson(res, 200, { state: buildRoomState(room, playerId) });
  }

  if (pathname === '/api/duel/start-now') {
    const duel = room.duels.find((d) => d.id === body.duelId);
    if (!duel || duel.status !== 'pending') return sendJson(res, 400, { error: 'Défi introuvable.' });
    if (duel.challengerId !== playerId) return sendJson(res, 403, { error: 'Seul le lanceur peut démarrer.' });
    if (duel.acceptedIds.length < 2) return sendJson(res, 400, { error: 'Attends qu’au moins 1 adversaire accepte !' });
    duel.participantIds = [...duel.acceptedIds];
    startDuelNow(room, duel);
    return sendJson(res, 200, { state: buildRoomState(room, playerId) });
  }

  if (pathname === '/api/duel/draft') {
    const duel = room.duels.find((d) => d.id === body.duelId);
    if (!duel || duel.status !== 'playing' || !duel.participantIds.includes(playerId)) return sendJson(res, 200, { ok: false });
    const clean = {};
    for (const cid of duel.categories) clean[cid] = String(body.answers?.[cid] || '').trim().slice(0, 60);
    duel.answers[playerId] = clean;
    broadcast(room.code, { type: 'PROGRESS', duelId: duel.id });
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/duel/stop') {
    const duel = room.duels.find((d) => d.id === body.duelId);
    if (!duel || duel.status !== 'playing' || !duel.participantIds.includes(playerId)) return sendJson(res, 200, { state: buildRoomState(room, playerId) });

    const clean = {};
    let validCount = 0;
    for (const cid of duel.categories) {
      const val = String(body.answers?.[cid] || '').trim().slice(0, 60);
      clean[cid] = val;
      if (normalizeWord(val).startsWith(duel.letter)) validCount++;
    }

    if (validCount < duel.categories.length && !body.force) {
      return sendJson(res, 400, { error: `Remplis toutes les cases avec la lettre ${duel.letter} avant STOP ! (${validCount}/${duel.categories.length})` });
    }

    clearDuelTimer(duel.id);
    duel.answers[playerId] = clean;
    duel.submitted[playerId] = true;
    for (const pid of duel.participantIds) {
      if (room.players[pid]?.isBot) duel.submitted[pid] = true;
    }
    duel.status = 'stopping';
    duel.stoppedById = playerId;
    duel.stoppedReason = 'player';

    const allDoneNow = duel.participantIds.every((pid) => duel.submitted[pid]);
    if (allDoneNow) {
      await finalizeDuelToReview(room, duel);
      return sendJson(res, 200, { state: buildRoomState(room, playerId) });
    }
    saveStore();

    broadcast(room.code, {
      type: 'DUEL_STOP',
      duelId: duel.id,
      stoppedById: playerId,
      stoppedByName: player.name,
      participantIds: duel.participantIds
    });
    sendPushToPlayers(
      duel.participantIds.filter((id) => id !== playerId),
      {
        title: `STOP ! ${player.name} a terminé`,
        body: `Les copies du Duel #${duel.number} ont été remises automatiquement.`,
        url: `/?room=${encodeURIComponent(room.code)}`
      }
    );

    setTimeout(() => {
      if (duel.status === 'stopping') finalizeDuelToReview(room, duel);
    }, 1500);

    return sendJson(res, 200, { state: buildRoomState(room, playerId) });
  }

  if (pathname === '/api/duel/autosubmit') {
    const duel = room.duels.find((d) => d.id === body.duelId);
    if (!duel || (duel.status !== 'stopping' && duel.status !== 'playing') || !duel.participantIds.includes(playerId)) {
      return sendJson(res, 200, { state: buildRoomState(room, playerId) });
    }
    const clean = {};
    for (const cid of duel.categories) clean[cid] = String(body.answers?.[cid] || '').trim().slice(0, 60);
    duel.answers[playerId] = clean;
    duel.submitted[playerId] = true;

    const allDone = duel.participantIds.every((pid) => duel.submitted[pid]);
    if (duel.status === 'stopping' && allDone) {
      await finalizeDuelToReview(room, duel);
    } else {
      saveStore();
    }
    return sendJson(res, 200, { state: buildRoomState(room, playerId) });
  }

  if (pathname === '/api/duel/override') {
    const duel = room.duels.find((d) => d.id === body.duelId);
    if (!duel || duel.status !== 'review') return sendJson(res, 400, { error: 'Duel introuvable.' });
    const key = `${body.targetPlayerId}:${body.categoryId}`;
    const evalBefore = evaluateDuel(room, duel)[body.targetPlayerId]?.details?.[body.categoryId];
    duel.overrides[key] = evalBefore?.valid ? 'invalid' : 'valid';
    saveStore();
    broadcast(room.code, { type: 'STATE' });
    return sendJson(res, 200, { state: buildRoomState(room, playerId) });
  }

  return sendJson(res, 404, { error: 'Route API introuvable' });
}

// --- Server ---

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (urlObj.pathname.startsWith('/api/')) await handleApi(req, res, urlObj);
    else serveStatic(req, res, urlObj.pathname);
  } catch (err) {
    console.error('Erreur serveur:', err);
    sendJson(res, 500, { error: err.message || 'Erreur interne du serveur' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🎓 LE PETIT BAC PWA lancé sur http://localhost:${PORT} (stockage: ${STORE_PATH}, IA: ${GEMINI_API_KEY ? 'ON' : 'OFF'})`);
});
