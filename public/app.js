(() => {
  const STORAGE_KEY = 'petit_bac_auth_v1';
  const SOUND_KEY = 'petit_bac_sound';
  let session = loadSession();
  let authMode = 'login'; // 'login' | 'register'
  let soundEnabled = localStorage.getItem(SOUND_KEY) !== 'off';
  let audioCtx = null;
  let state = null;
  let activeTab = 'play'; // 'play' | 'ranking' | 'duels'
  let selectedTargets = new Set();
  let rulesOpen = false;
  let showingReviewDuelId = null;
  let reviewAnswersOpen = false;
  let selectedReviewCat = null;
  let eventSource = null;
  let renderedViewKey = '';
  let draftTimer = null;
  let countdownInterval = null;
  let autoSubmittedDuelId = null;
  let toastTimer = null;

  // ====== SOUND ENGINE ======

  function getAudioCtx() {
    if (!soundEnabled) return null;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch { return null; }
  }

  function playTone(freq, duration, type = 'sine', gainVal = 0.08, delay = 0) {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
    gain.gain.setValueAtTime(gainVal, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration);
  }

  const SFX = {
    tick: () => playTone(620, 0.04, 'triangle', 0.06),
    land: () => { playTone(523, 0.12, 'triangle', 0.1, 0); playTone(784, 0.22, 'triangle', 0.12, 0.1); },
    stop: () => { playTone(220, 0.22, 'sawtooth', 0.12, 0); playTone(165, 0.32, 'sawtooth', 0.12, 0.18); },
    win: () => { playTone(523, 0.12, 'sine', 0.09, 0); playTone(659, 0.12, 'sine', 0.09, 0.1); playTone(784, 0.22, 'sine', 0.11, 0.2); },
    challenge: () => { playTone(440, 0.1, 'sine', 0.09, 0); playTone(660, 0.16, 'sine', 0.1, 0.1); }
  };

  function vibrate(pattern) {
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch {}
  }

  function sendLocalNotif(title, body) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      if (navigator.serviceWorker?.controller) {
        navigator.serviceWorker.ready.then((reg) => reg.showNotification(title, { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' })).catch(() => {});
      } else {
        new Notification(title, { body, icon: '/icons/icon-192.png' });
      }
    } catch {}
  }

  function updateNotifBtn() {
    const btn = document.getElementById('notifBtn');
    if (!btn) return;
    if (!('Notification' in window)) { btn.classList.add('hidden'); return; }
    btn.style.opacity = Notification.permission === 'granted' ? '1' : '0.55';
  }

  function updateSoundBtn() {
    const btn = document.getElementById('soundBtn');
    if (btn) btn.textContent = soundEnabled ? '🔊' : '🔇';
  }

  // ====== HELPERS ======

  function loadSession() {
    const urlRoom = new URLSearchParams(window.location.search).get('room');
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && saved.room) {
        if (urlRoom && urlRoom.toUpperCase() !== saved.room.toUpperCase()) {
          return { ...saved, room: urlRoom.toUpperCase() };
        }
        return saved;
      }
    } catch {}
    return { room: (urlRoom || 'BAC2026').toUpperCase(), token: null, playerId: null, name: '', avatar: '🎓' };
  }

  function saveSession() { localStorage.setItem(STORAGE_KEY, JSON.stringify(session)); }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeWord(str) {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 -]/g, '').trim();
  }

  function formatTimer(sec) {
    const s = Math.max(0, Math.ceil(sec));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  // ====== FX ======

  function spawnConfetti() {
    SFX.win();
    const layer = document.getElementById('confettiLayer');
    const colors = ['#fbbf24', '#f43f5e', '#10b981', '#3b82f6', '#a855f7', '#ffffff'];
    for (let i = 0; i < 38; i++) {
      const p = document.createElement('div');
      p.className = 'confetti-piece';
      p.style.left = Math.random() * 100 + 'vw';
      p.style.background = colors[i % colors.length];
      p.style.animationDuration = (1.5 + Math.random() * 1.5) + 's';
      p.style.animationDelay = (Math.random() * 0.3) + 's';
      layer.appendChild(p);
      setTimeout(() => p.remove(), 3300);
    }
  }

  function showLetterRoulette(finalLetter, duelNumber) {
    const overlay = document.getElementById('fxOverlay');
    const pool = 'ABCDEFGHIJLMNOPRSTUV';
    overlay.innerHTML = `
      <div id="rouletteBox" class="roulette-letter">?</div>
      <div class="fx-title">🎰 DUEL #${duelNumber}</div>
      <div class="fx-sub">Le système tire la lettre…</div>
    `;
    overlay.classList.remove('hidden');

    let ticks = 0;
    const box = document.getElementById('rouletteBox');
    const iv = setInterval(() => {
      ticks++;
      if (ticks < 14) {
        box.textContent = pool[Math.floor(Math.random() * pool.length)];
        SFX.tick();
      } else {
        clearInterval(iv);
        box.textContent = finalLetter;
        box.classList.add('landed');
        SFX.land();
        overlay.querySelector('.fx-sub').textContent = `C’EST PARTI AVEC LA LETTRE ${finalLetter} !`;
        setTimeout(() => overlay.classList.add('hidden'), 950);
      }
    }, 70);
  }

  function showStopOverlay(stoppedByName) {
    SFX.stop();
    const overlay = document.getElementById('fxOverlay');
    const shell = document.getElementById('appShell');
    shell.classList.remove('shake-screen');
    void shell.offsetWidth;
    shell.classList.add('shake-screen');

    overlay.innerHTML = `
      <div style="font-size:80px;">🛑</div>
      <div class="fx-title">STOP ! ${esc(stoppedByName)} !</div>
      <div class="fx-sub">Remise automatique & correction par le système…</div>
    `;
    overlay.classList.remove('hidden');

    setTimeout(() => {
      if (!overlay.classList.contains('hidden')) {
        refreshState(true).then(() => {
          if (!state?.activeDuel || state.activeDuel.status !== 'stopping') hideOverlay();
        }).catch(() => hideOverlay());
      }
    }, 2000);
  }

  function hideOverlay() { document.getElementById('fxOverlay').classList.add('hidden'); }

  // ====== API & SSE ======

  async function apiGet(path) {
    const headers = {};
    if (session.token) headers.Authorization = `Bearer ${session.token}`;
    const res = await fetch(path, { headers });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erreur réseau');
    return data;
  }

  async function apiPost(path, payload = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (session.token) headers.Authorization = `Bearer ${session.token}`;
    const res = await fetch(path, {
      method: 'POST',
      headers,
      body: JSON.stringify({ room: session.room, token: session.token, ...payload })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erreur serveur');
    return data;
  }

  function collectFormAnswers() {
    const answers = {};
    document.querySelectorAll('[data-cat-input]').forEach((inp) => { answers[inp.dataset.catInput] = inp.value.trim(); });
    return answers;
  }

  async function triggerAutoSubmit(duelId) {
    if (autoSubmittedDuelId === duelId) return;
    autoSubmittedDuelId = duelId;
    document.querySelectorAll('[data-cat-input]').forEach((inp) => { inp.disabled = true; });
    try {
      state = (await apiPost('/api/duel/autosubmit', { duelId, answers: collectFormAnswers() })).state;
      renderAll();
    } catch {}
  }

  function connectSSE() {
    if (eventSource) { eventSource.close(); eventSource = null; }
    if (!session.room || !session.token) return;
    const url = `/api/events?room=${encodeURIComponent(session.room)}&token=${encodeURIComponent(session.token)}`;
    eventSource = new EventSource(url);

    eventSource.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'CHALLENGE' && msg.targetIds?.includes(session.playerId)) {
          SFX.challenge();
          vibrate([120, 60, 120]);
          sendLocalNotif('⚔️ Nouveau Duel Petit Bac !', `${msg.challengerName} te défie en ligne !`);
          showToast(`⚔️ ${msg.challengerName} te défie en Duel !`);
          await refreshState(true);
        } else if (msg.type === 'DUEL_START' && msg.participantIds?.includes(session.playerId)) {
          autoSubmittedDuelId = null;
          showingReviewDuelId = null;
          activeTab = 'play';
          vibrate(100);
          showLetterRoulette(msg.letter, msg.number);
          await refreshState(true);
        } else if (msg.type === 'DUEL_STOP' && msg.participantIds?.includes(session.playerId)) {
          activeTab = 'play';
          vibrate([200, 80, 200]);
          sendLocalNotif('🛑 STOP !', `${msg.stoppedByName || 'Un joueur'} a terminé la manche !`);
          showStopOverlay(msg.stoppedByName || 'Un joueur');
          if (msg.stoppedById !== session.playerId) await triggerAutoSubmit(msg.duelId);
        } else if (msg.type === 'DUEL_REVIEW' && msg.participantIds?.includes(session.playerId)) {
          hideOverlay();
          showingReviewDuelId = msg.duelId;
          reviewAnswersOpen = false;
          activeTab = 'play';
          await refreshState(true);
          spawnConfetti();
        } else if (msg.type === 'PROGRESS' && state?.activeDuel?.id === msg.duelId) {
          await refreshProgressOnly();
        } else if (msg.type === 'STATE' || msg.type === 'PRESENCE') {
          await refreshState(false);
        }
      } catch {}
    };
  }

  async function refreshProgressOnly() {
    if (!state?.activeDuel || state.activeDuel.status !== 'playing') return;
    const q = new URLSearchParams({ room: session.room });
    state = await apiGet(`/api/state?${q.toString()}`);
    updateLiveProgressUI();
  }

  async function refreshState(forceRender = false) {
    const q = new URLSearchParams({ room: session.room });
    state = await apiGet(`/api/state?${q.toString()}`);

    if (!state.me && session.token) {
      session.token = null;
      session.playerId = null;
      saveSession();
    }

    if (state.activeDuel && state.activeDuel.status === 'stopping' && state.me && state.activeDuel.stoppedById !== state.me.id) {
      showStopOverlay(state.activeDuel.stoppedByName || 'Un joueur');
      await triggerAutoSubmit(state.activeDuel.id);
      return;
    }

    if (forceRender) renderedViewKey = '';
    renderAll();
  }

  // ====== SHELL ======

  function updateAuthModeUI() {
    const isReg = authMode === 'register';
    document.getElementById('tabLogin').classList.toggle('active', !isReg);
    document.getElementById('tabRegister').classList.toggle('active', isReg);
    document.getElementById('authHeading').textContent = isReg ? 'Créer un compte' : 'Connexion';
    document.getElementById('registerExtras').classList.toggle('hidden', !isReg);
    document.getElementById('authSubmitBtn').textContent = isReg ? '✨ Créer mon compte' : '🔐 Se connecter';
    document.getElementById('authPassword').autocomplete = isReg ? 'new-password' : 'current-password';
    document.getElementById('authError').classList.add('hidden');
  }

  function renderOnboarding() {
    const onb = document.getElementById('onboarding');
    const shell = document.getElementById('appShell');
    if (state && state.me) {
      onb.classList.add('hidden');
      shell.classList.remove('hidden');
      window.PetitBac3D?.stop();
      return;
    }
    onb.classList.remove('hidden');
    shell.classList.add('hidden');
    window.PetitBac3D?.start();

    const nameIn = document.getElementById('authName');
    const roomIn = document.getElementById('authRoom');
    if (!nameIn.value && session.name) nameIn.value = session.name;
    if (!roomIn.value) roomIn.value = session.room || 'BAC2026';

    const avatars = state?.avatars || ['🎓', '🦊', '🔥', '😎', '👑', '⚡', '🎅', '🦁', '🐼', '🚀', '🎯', '🥂'];
    const picker = document.getElementById('avatarPicker');
    picker.innerHTML = avatars
      .map((av) => `<button type="button" class="avatar-option ${av === session.avatar ? 'selected' : ''}" data-av="${av}">${av}</button>`)
      .join('');
    picker.querySelectorAll('.avatar-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        session.avatar = btn.dataset.av;
        picker.querySelectorAll('.avatar-option').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
      });
    });
    updateAuthModeUI();
  }

  function renderHeaderAndNav() {
    if (!state || !state.me) return;
    updateSoundBtn();
    document.getElementById('roomPill').textContent = state.roomCode;
    document.getElementById('modalRoomCode').textContent = state.roomCode;
    document.getElementById('modalPlayerInfo').textContent = `${state.me.avatar} ${state.me.name}`;
    document.getElementById('modalPlayerCount').textContent = state.players.length;

    const isActivelyPlaying = activeTab === 'play' && state.activeDuel && state.activeDuel.status === 'playing';
    document.getElementById('bottomNav').classList.toggle('hidden', Boolean(isActivelyPlaying));

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === activeTab);
    });
  }

  function clearCountdown() {
    if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }
  }

  // ====== TAB 1: JOUER (CHALLENGES / DUEL / REVIEW) ======

  function renderLobby() {
    hideOverlay();
    clearCountdown();
    const main = document.getElementById('mainContent');
    const others = state.players.filter((p) => p.id !== state.me.id);
    const onlineOthers = others.filter((p) => p.online);
    const timerOpts = [
      { v: 0, lbl: '∞ Libre' },
      { v: 60, lbl: '1 min' },
      { v: 90, lbl: '1m30' },
      { v: 120, lbl: '2 min' },
      { v: 180, lbl: '3 min' }
    ];

    const pendingHtml = (state.pendingChallenges || [])
      .map((ch) => {
        const iAccepted = ch.acceptedIds.includes(state.me.id);
        const isChallenger = ch.challengerId === state.me.id;
        const names = ch.participants.map((p) => `${p.avatar} ${p.name}`).join(' vs ');
        return `
          <div class="card anim-pop" style="border-color:var(--primary);background:linear-gradient(135deg, rgba(251,191,36,0.14), var(--surface));">
            <div class="card-title">
              <span>⚔️ Défi en attente</span>
              <span class="pill pill-gold">${ch.acceptedIds.length}/${ch.participants.length} prêts</span>
            </div>
            <div style="font-size:14px;font-weight:800;margin-bottom:10px;">${esc(names)}</div>
            ${
              !iAccepted
                ? `<div style="display:flex;gap:8px;">
                    <button class="btn btn-primary accept-duel" data-did="${ch.id}" style="flex:1;">✅ Accepter le Duel</button>
                    <button class="btn btn-secondary decline-duel" data-did="${ch.id}">❌</button>
                  </div>`
                : isChallenger && ch.acceptedIds.length >= 2
                  ? `<button class="btn btn-primary btn-full start-now-duel" data-did="${ch.id}">🎰 Démarrer maintenant !</button>`
                  : `<div class="hint-text">⏳ En attente que ton adversaire accepte le défi…</div>`
            }
          </div>
        `;
      })
      .join('');

    main.innerHTML = `
      <div class="anim-enter">
        ${pendingHtml}

        <div class="card">
          <div class="card-title">
            <span>⚔️ Lancer un Duel en ligne</span>
            <span class="pill pill-green">${onlineOthers.length} en ligne</span>
          </div>
          ${
            others.length === 0
              ? `<div style="text-align:center;padding:12px 4px;">
                  <div style="font-size:34px;margin-bottom:6px;">📲</div>
                  <p class="hint-text" style="margin-bottom:12px;">Aucun autre joueur dans le salon <strong>${esc(state.roomCode)}</strong> pour l’instant. Partage le lien à tes amis (ou ouvre un 2e onglet pour tester) !</p>
                  <button id="inviteInlineBtn" class="btn btn-primary btn-full">🔗 Copier le lien d’invitation</button>
                </div>`
              : `<p class="hint-text" style="margin-top:0;margin-bottom:10px;">Sélectionne 1 ou plusieurs amis connectés. Dès qu’ils acceptent, le système tire la lettre !</p>
                 <div style="margin-bottom:12px;">
                   ${others
                     .map((p) => {
                       const sel = selectedTargets.has(p.id);
                       return `
                         <button class="row-item opponent-row ${sel ? 'selected' : ''}" data-pick-opp="${p.id}">
                           <div style="display:flex;align-items:center;gap:10px;">
                             <span style="font-size:22px;">${p.avatar}</span>
                             <div>
                               <div style="font-weight:800;font-size:14px;">${esc(p.name)}</div>
                               <div style="font-size:11.5px;color:var(--muted);">
                                 <span class="${p.online ? 'dot-online' : 'dot-offline'}"></span>${p.online ? 'En ligne' : 'Hors ligne'} · ${p.totalScore} pts
                               </div>
                             </div>
                           </div>
                           <span class="pill ${sel ? 'pill-gold' : 'pill-blue'}">${sel ? 'Sélectionné ✅' : 'Défier'}</span>
                         </button>
                       `;
                     })
                     .join('')}
                 </div>
                 <button id="launchDuelBtn" class="btn btn-primary btn-full" ${selectedTargets.size === 0 ? 'disabled' : ''}>
                   ⚔️ Lancer le Duel (${selectedTargets.size} adversaire${selectedTargets.size > 1 ? 's' : ''})
                 </button>`
          }
        </div>

        <button id="toggleRulesBtn" class="drawer-toggle">
          <span>⚙️ Catégories (${state.selectedCategories.length}) & Chrono (${state.roundDurationSec === 0 ? 'Libre' : formatTimer(state.roundDurationSec)})</span>
          <span>${rulesOpen ? '▲' : '▼'}</span>
        </button>

        ${
          rulesOpen
            ? `<div class="card anim-pop">
                <div class="card-title">⏱️ Chrono par duel</div>
                <div class="timer-row" style="margin-bottom:14px;">
                  ${timerOpts.map((t) => `<button class="timer-chip ${state.roundDurationSec === t.v ? 'selected' : ''}" data-dur="${t.v}">${t.lbl}</button>`).join('')}
                </div>
                <div class="card-title">📋 Catégories du formulaire</div>
                <div class="cat-grid">
                  ${state.allCategories
                    .map((c) => {
                      const isCustom = (state.customCategoryIds || []).includes(c.id);
                      return `<button class="cat-chip ${state.selectedCategories.includes(c.id) ? 'selected' : ''}" data-cat-toggle="${c.id}">${c.emoji} ${esc(c.label)}${isCustom ? ' ✕' : ''}</button>`;
                    })
                    .join('')}
                </div>
                <form id="customCatForm" style="display:flex;gap:6px;margin-top:12px;">
                  <input id="customCatInput" type="text" maxlength="32" placeholder="Ajouter une catégorie perso (ex: Série Netflix)" required />
                  <button type="submit" class="btn btn-primary btn-sm">+ Ajouter</button>
                </form>
              </div>`
            : ''
        }
      </div>
    `;

    const inv = document.getElementById('inviteInlineBtn');
    if (inv) inv.addEventListener('click', () => document.getElementById('shareBtn').click());

    main.querySelectorAll('[data-pick-opp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.pickOpp;
        if (selectedTargets.has(id)) selectedTargets.delete(id);
        else selectedTargets.add(id);
        renderedViewKey = '';
        renderAll();
      });
    });

    const launchBtn = document.getElementById('launchDuelBtn');
    if (launchBtn) {
      launchBtn.addEventListener('click', async () => {
        try {
          state = (await apiPost('/api/duel/challenge', { targetIds: [...selectedTargets] })).state;
          selectedTargets.clear();
          showToast('⚔️ Défi envoyé ! En attente d’acceptation…');
          renderedViewKey = '';
          renderAll();
        } catch (err) { showToast(err.message); }
      });
    }

    main.querySelectorAll('.accept-duel').forEach((b) => b.addEventListener('click', async () => {
      try { state = (await apiPost('/api/duel/respond', { duelId: b.dataset.did, accept: true })).state; renderedViewKey = ''; renderAll(); } catch (err) { showToast(err.message); }
    }));

    main.querySelectorAll('.decline-duel').forEach((b) => b.addEventListener('click', async () => {
      try { state = (await apiPost('/api/duel/respond', { duelId: b.dataset.did, accept: false })).state; showToast('Défi refusé.'); renderedViewKey = ''; renderAll(); } catch (err) { showToast(err.message); }
    }));

    main.querySelectorAll('.start-now-duel').forEach((b) => b.addEventListener('click', async () => {
      try { state = (await apiPost('/api/duel/start-now', { duelId: b.dataset.did })).state; renderedViewKey = ''; renderAll(); } catch (err) { showToast(err.message); }
    }));

    document.getElementById('toggleRulesBtn').addEventListener('click', () => { rulesOpen = !rulesOpen; renderedViewKey = ''; renderAll(); });

    main.querySelectorAll('[data-dur]').forEach((btn) => btn.addEventListener('click', async () => {
      try { state = (await apiPost('/api/settings', { roundDurationSec: Number(btn.dataset.dur) })).state; renderedViewKey = ''; renderAll(); } catch (err) { showToast(err.message); }
    }));

    main.querySelectorAll('[data-cat-toggle]').forEach((btn) => btn.addEventListener('click', async () => {
      const cid = btn.dataset.catToggle;
      const next = state.selectedCategories.includes(cid) ? state.selectedCategories.filter((id) => id !== cid) : [...state.selectedCategories, cid];
      try { state = (await apiPost('/api/settings', { categories: next })).state; renderedViewKey = ''; renderAll(); } catch (err) { showToast(err.message); }
    }));

    const customForm = document.getElementById('customCatForm');
    if (customForm) {
      customForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const label = document.getElementById('customCatInput').value.trim();
        if (!label) return;
        try {
          state = (await apiPost('/api/categories/custom', { label })).state;
          showToast(`✨ Catégorie « ${label} » ajoutée !`);
          renderedViewKey = '';
          renderAll();
        } catch (err) { showToast(err.message); }
      });
    }
  }

  function updateLiveProgressUI() {
    const d = state?.activeDuel;
    if (!d) return;
    const chips = document.getElementById('liveProgressChips');
    if (chips) chips.innerHTML = d.progress.map((p) => `<span class="p-chip">${p.avatar} ${esc(p.name)} ${p.filled}/${p.total}</span>`).join('');
  }

  function updateLocalFormValidation() {
    const d = state?.activeDuel;
    if (!d) return;
    let validCount = 0;
    document.querySelectorAll('[data-cat-input]').forEach((inp) => {
      const norm = normalizeWord(inp.value);
      const st = document.getElementById(`st_${inp.dataset.catInput}`);
      inp.classList.remove('valid', 'invalid');
      if (!norm) { if (st) st.textContent = ''; }
      else if (norm.startsWith(d.letter)) {
        validCount++;
        inp.classList.add('valid');
        if (st) { st.textContent = '✅'; st.style.color = '#6ee7b7'; }
      } else {
        inp.classList.add('invalid');
        if (st) { st.textContent = `Commence par ${d.letter}`; st.style.color = '#fda4af'; }
      }
    });

    const bar = document.getElementById('myProgressBar');
    if (bar) bar.style.width = `${Math.round((validCount / d.categories.length) * 100)}%`;

    const stopBtn = document.getElementById('stopRoundBtn');
    if (stopBtn) {
      const allDone = validCount === d.categories.length;
      stopBtn.classList.toggle('ready', allDone);
      stopBtn.textContent = allDone ? '🛑 STOP ! J’AI FINI !' : `🛑 STOP ! (${validCount}/${d.categories.length})`;
    }
  }

  function startLiveCountdown(endsAt) {
    clearCountdown();
    const el = document.getElementById('roundTimerPill');
    if (!endsAt || !el) return;
    const tick = () => {
      const left = (endsAt - Date.now()) / 1000;
      el.textContent = `⏱️ ${formatTimer(left)}`;
      el.classList.toggle('urgent', left <= 15);
      if (left <= 0) clearCountdown();
    };
    tick();
    countdownInterval = setInterval(tick, 500);
  }

  function renderPlaying() {
    const d = state.activeDuel;
    const main = document.getElementById('mainContent');

    main.innerHTML = `
      <div class="anim-enter" style="padding-bottom:96px;">
        <div class="letter-bar">
          <div class="letter-box">${d.letter}</div>
          <div style="flex:1;min-width:0;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <strong style="font-size:14.5px;">Duel #${d.number} · Lettre ${d.letter}</strong>
              ${d.endsAt ? `<span id="roundTimerPill" class="timer-pill">⏱️ --:--</span>` : ''}
            </div>
            <div class="progress-bar-wrap"><div id="myProgressBar" class="progress-bar-fill" style="width:0%"></div></div>
            <div id="liveProgressChips" class="progress-chips"></div>
          </div>
        </div>

        <div class="card">
          <form id="bacForm" autocomplete="off">
            ${d.categories
              .map(
                (cat) => `
                <div class="bac-field">
                  <div class="bac-label">
                    <span>${cat.emoji} ${esc(cat.label)}</span>
                    <span id="st_${cat.id}" style="font-size:11.5px;font-weight:700;"></span>
                  </div>
                  <input type="text" maxlength="60" data-cat-input="${cat.id}" value="${esc(d.myAnswers[cat.id] || '')}" placeholder="${d.letter}…" autocomplete="off" />
                </div>
              `
              )
              .join('')}
          </form>
        </div>

        <div class="stop-dock">
          <button id="stopRoundBtn" type="button" class="btn btn-stop btn-full" style="font-size:15.5px;padding:13px;">🛑 STOP ! J’AI FINI !</button>
          <button id="forceStopBtn" type="button" class="btn-link">Arrêter même si incomplet</button>
        </div>
      </div>
    `;

    updateLiveProgressUI();
    updateLocalFormValidation();
    if (d.endsAt) startLiveCountdown(d.endsAt);

    main.querySelectorAll('[data-cat-input]').forEach((inp) => {
      inp.addEventListener('input', () => {
        updateLocalFormValidation();
        clearTimeout(draftTimer);
        draftTimer = setTimeout(() => apiPost('/api/duel/draft', { duelId: d.id, answers: collectFormAnswers() }).catch(() => {}), 800);
      });
    });

    const handleStop = async (force) => {
      try {
        const data = await apiPost('/api/duel/stop', { duelId: d.id, answers: collectFormAnswers(), force });
        state = data.state;
        if (state.activeDuel && state.activeDuel.status === 'stopping') showStopOverlay(state.me.name);
        else { hideOverlay(); showingReviewDuelId = d.id; spawnConfetti(); }
        renderedViewKey = '';
        renderAll();
      } catch (err) { showToast(err.message); }
    };

    document.getElementById('stopRoundBtn').addEventListener('click', () => handleStop(false));
    document.getElementById('forceStopBtn').addEventListener('click', () => handleStop(true));
  }

  function renderReview(duel) {
    hideOverlay();
    clearCountdown();
    const main = document.getElementById('mainContent');
    const medals = ['🥇', '🥈', '🥉'];
    const winner = duel.winner;

    if (!selectedReviewCat || !duel.categories.some((c) => c.id === selectedReviewCat)) {
      selectedReviewCat = duel.categories[0]?.id || null;
    }

    const activeCatObj = duel.categories.find((c) => c.id === selectedReviewCat);
    const activeCatRows = activeCatObj
      ? duel.participants
          .map((p) => {
            const cell = duel.evaluation?.[p.id]?.details?.[activeCatObj.id] || { raw: '', status: 'empty', points: 0, valid: false };
            const pillClass = cell.points === 20 ? 'pill-green' : cell.points === 10 ? 'pill-gold' : 'pill-red';
            const lbl =
              cell.status === 'unique' ? '+20'
              : cell.status === 'duplicate' ? '+10'
              : cell.status === 'ai_rejected' ? '🤖 IA 0'
              : cell.status === 'auto_rejected' ? 'Auto 0'
              : cell.status === 'invalid' ? 'Refusé'
              : '0';
            const canOverride = cell.raw && cell.status !== 'wrong_letter';
            return `
              <div class="row-item">
                <div style="min-width:0;flex:1;">
                  <div style="font-size:11.5px;color:var(--muted);">${p.avatar} ${esc(p.name)}</div>
                  <div class="review-word ${!cell.valid ? 'strike' : ''}">
                    ${cell.raw ? esc(cell.raw) : '<em style="color:var(--muted);font-weight:400;">— vide —</em>'}
                  </div>
                  ${cell.aiNote ? `<div style="font-size:11px;color:#fda4af;margin-top:2px;">🤖 ${esc(cell.aiNote)}</div>` : ''}
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                  <span class="pill ${pillClass}">${lbl}</span>
                  ${canOverride ? `<button class="btn btn-secondary btn-sm toggle-ov" data-did="${duel.id}" data-pid="${p.id}" data-cid="${activeCatObj.id}">${cell.valid ? '❌' : '✅'}</button>` : ''}
                </div>
              </div>
            `;
          })
          .join('')
      : '';

    main.innerHTML = `
      <div class="anim-enter">
        <div class="hero-card">
          <span class="pill pill-gold">Duel #${duel.number} · Lettre ${duel.letter} ${duel.aiChecked ? '· 🤖 IA' : ''}</span>
          <div style="font-size:48px;margin:8px 0 4px;">${winner ? winner.avatar : '🏆'}</div>
          <h2 style="margin:0 0 4px;">${winner ? `${esc(winner.name)} gagne le duel !` : 'Duel terminé !'}</h2>
          <p class="hint-text" style="margin-bottom:14px;">
            ${duel.stoppedReason === 'timeout' ? '⏱️ Fin au chrono' : `🛑 STOP par ${esc(duel.stoppedByName)}`} · ${winner ? `${winner.score} pts` : ''}
          </p>
          <div style="display:flex;gap:8px;margin-bottom:8px;">
            <button id="rematchBtn" class="btn btn-primary" style="flex:1;">🔁 Revanche directe</button>
            <button id="whatsappShareBtn" class="btn btn-whatsapp">📲 Partager</button>
          </div>
          <button id="backLobbyBtn" class="btn btn-secondary btn-sm btn-full">⚔️ Choisir d’autres adversaires</button>
        </div>

        <div class="card">
          <div class="card-title">⚡ Scores du duel</div>
          ${duel.ranking
            .map(
              (p, i) => `
              <div class="row-item ${p.id === state.me.id ? 'me' : ''}">
                <span><strong>${medals[i] || `#${i + 1}`}</strong> ${p.avatar} ${esc(p.name)}</span>
                <strong style="color:var(--primary);">${p.score} pts</strong>
              </div>
            `
            )
            .join('')}
        </div>

        <button id="toggleAnswersBtn" class="drawer-toggle">
          <span>📋 Détail de la correction automatique</span>
          <span>${reviewAnswersOpen ? '▲ Masquer' : '▼ Voir'}</span>
        </button>

        ${
          reviewAnswersOpen
            ? `<div class="card anim-pop">
                <div class="cat-pills-scroll">
                  ${duel.categories.map((c) => `<button class="cat-pill-btn ${c.id === selectedReviewCat ? 'active' : ''}" data-rcat="${c.id}">${c.emoji} ${esc(c.label)}</button>`).join('')}
                </div>
                ${activeCatRows}
                <p class="hint-text" style="margin-top:10px;">Le système vérifie la lettre, les doublons (10 pts) et rejette les mots trop courts/absurdes. Bouton ❌/✅ disponible en cas d’exception.</p>
              </div>`
            : ''
        }
      </div>
    `;

    document.getElementById('rematchBtn').addEventListener('click', async () => {
      const oppIds = duel.participantIds.filter((id) => id !== state.me.id);
      if (!oppIds.length) { showingReviewDuelId = null; renderedViewKey = ''; renderAll(); return; }
      try {
        state = (await apiPost('/api/duel/challenge', { targetIds: oppIds })).state;
        showingReviewDuelId = null;
        showToast('🔁 Revanche envoyée !');
        renderedViewKey = '';
        renderAll();
      } catch (err) { showToast(err.message); }
    });

    document.getElementById('backLobbyBtn').addEventListener('click', () => {
      showingReviewDuelId = null;
      renderedViewKey = '';
      renderAll();
    });

    document.getElementById('whatsappShareBtn').addEventListener('click', () => {
      const lines = [
        `🎓 *PETIT BAC — Duel #${duel.number} (Lettre ${duel.letter})*`,
        ...duel.ranking.map((p, i) => `${medals[i] || `#${i + 1}`} ${p.avatar} ${p.name} : *${p.score} pts*`),
        ``,
        `👉 Défie-moi : ${window.location.origin}/?room=${encodeURIComponent(state.roomCode)}`
      ];
      const text = lines.join('\n');
      if (navigator.share) { navigator.share({ title: 'Le Petit Bac 🎓', text }).catch(() => {}); return; }
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    });

    document.getElementById('toggleAnswersBtn').addEventListener('click', () => { reviewAnswersOpen = !reviewAnswersOpen; renderedViewKey = ''; renderAll(); });
    main.querySelectorAll('[data-rcat]').forEach((b) => b.addEventListener('click', () => { selectedReviewCat = b.dataset.rcat; renderedViewKey = ''; renderAll(); }));
    main.querySelectorAll('.toggle-ov').forEach((btn) => btn.addEventListener('click', async () => {
      try {
        state = (await apiPost('/api/duel/override', { duelId: btn.dataset.did, targetPlayerId: btn.dataset.pid, categoryId: btn.dataset.cid })).state;
        renderedViewKey = '';
        renderAll();
      } catch (err) { showToast(err.message); }
    }));
  }

  // ====== TAB 2: CLASSEMENT & MEMBRES ======

  function renderRankingTab() {
    clearCountdown();
    const main = document.getElementById('mainContent');
    const top3 = state.players.slice(0, 3);
    const medals = ['🥇', '🥈', '🥉'];

    const podiumHtml =
      top3.length >= 2
        ? `<div class="podium">
            <div class="podium-slot">
              <div style="font-size:16px;">🥈</div>
              <div class="podium-avatar">${top3[1].avatar}</div>
              <div class="podium-name">${esc(top3[1].name)}</div>
              <div class="podium-pts">${top3[1].totalScore} pts</div>
            </div>
            <div class="podium-slot first">
              <div style="font-size:20px;">🥇</div>
              <div class="podium-avatar">${top3[0].avatar}</div>
              <div class="podium-name">${esc(top3[0].name)}</div>
              <div class="podium-pts">${top3[0].totalScore} pts</div>
            </div>
            <div class="podium-slot">
              ${
                top3[2]
                  ? `<div style="font-size:16px;">🥉</div>
                     <div class="podium-avatar">${top3[2].avatar}</div>
                     <div class="podium-name">${esc(top3[2].name)}</div>
                     <div class="podium-pts">${top3[2].totalScore} pts</div>`
                  : `<div class="hint-text">3e place<br>libre</div>`
              }
            </div>
          </div>`
        : '';

    main.innerHTML = `
      <div class="anim-enter">
        <div class="hero-card" style="padding-bottom:14px;">
          <span class="pill pill-gold">Salon ${esc(state.roomCode)} · J-${state.countdown.daysLeft}</span>
          <h2 style="margin:6px 0 4px;">🏆 Classement Général</h2>
          ${podiumHtml || '<p class="hint-text">Lance un premier duel entre amis pour voir le podium !</p>'}
        </div>

        <div class="card">
          <div class="card-title">
            <span>👥 Membres (${state.players.length})</span>
            <span class="pill pill-green">${state.players.filter((p) => p.online).length} en ligne</span>
          </div>
          ${state.players
            .map(
              (p, i) => `
              <div class="row-item ${p.id === state.me.id ? 'me' : ''}">
                <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                  <strong style="width:24px;color:var(--primary);">${medals[i] || `#${i + 1}`}</strong>
                  <span style="font-size:24px;">${p.avatar}</span>
                  <div style="min-width:0;">
                    <div style="font-weight:800;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                      ${esc(p.name)}
                    </div>
                    <div style="font-size:11.5px;color:var(--muted);">
                      <span class="${p.online ? 'dot-online' : 'dot-offline'}"></span>${p.online ? 'En ligne' : 'Hors ligne'} · ${p.wins} victoire${p.wins > 1 ? 's' : ''} · ${p.duelsPlayed} duel${p.duelsPlayed > 1 ? 's' : ''}
                    </div>
                    ${p.badges?.length ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;">${p.badges.map((b) => `<span class="pill pill-gold" style="font-size:10px;padding:2px 6px;">${esc(b)}</span>`).join('')}</div>` : ''}
                  </div>
                </div>
                <strong style="color:var(--primary);font-size:15px;white-space:nowrap;">${p.totalScore} pts</strong>
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    `;
  }

  // ====== TAB 3: HISTORIQUE DES DUELS ======

  function renderDuelsTab() {
    clearCountdown();
    const main = document.getElementById('mainContent');
    const duels = state.duelsHistory || [];

    main.innerHTML = `
      <div class="anim-enter">
        <div class="hero-card">
          <h2 style="margin:0 0 4px;">⚔️ Duels effectués (${duels.length})</h2>
          <p class="hint-text">Tous les matchs joués dans le salon. Clique sur un duel pour voir les scores et les mots validés.</p>
        </div>

        ${
          duels.length === 0
            ? `<div class="card" style="text-align:center;">
                <div style="font-size:36px;margin-bottom:6px;">⚔️</div>
                <p class="hint-text">Aucun duel terminé pour le moment. Défie un ami en ligne dans <strong>🎮 Jouer</strong> !</p>
              </div>`
            : duels
                .map((d) => {
                  const matchup = d.participants.map((p) => p.name).join(' vs ');
                  return `
                    <button class="duel-card" data-duel-id="${d.id}">
                      <div class="duel-letter">${d.letter}</div>
                      <div style="flex:1;min-width:0;">
                        <div style="font-weight:800;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(matchup)}</div>
                        <div style="font-size:12px;color:var(--muted);margin-top:2px;">
                          🏆 ${d.winner ? `${d.winner.avatar} ${esc(d.winner.name)} (${d.winner.score} pts)` : '—'}
                        </div>
                        <div style="font-size:11px;color:var(--muted);margin-top:2px;">
                          Duel #${d.number} · ${d.stoppedReason === 'timeout' ? '⏱️ Fin au chrono' : `🛑 STOP par ${esc(d.stoppedByName)}`}
                        </div>
                      </div>
                      <span style="color:var(--muted);font-weight:800;">›</span>
                    </button>
                  `;
                })
                .join('')
        }
      </div>
    `;

    main.querySelectorAll('[data-duel-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const duel = duels.find((x) => x.id === btn.dataset.duelId);
        if (duel) openDuelModal(duel);
      });
    });
  }

  function openDuelModal(duel) {
    const medals = ['🥇', '🥈', '🥉'];
    document.getElementById('duelModalTitle').textContent = `⚔️ Duel #${duel.number} · Lettre ${duel.letter}`;
    const body = document.getElementById('duelModalBody');
    body.innerHTML = `
      <div class="info-box">
        <div><strong>Match :</strong> ${esc(duel.participants.map((p) => p.name).join(' vs '))}</div>
        <div><strong>Fin :</strong> ${duel.stoppedReason === 'timeout' ? '⏱️ Temps écoulé' : `🛑 STOP par ${esc(duel.stoppedByName)}`}</div>
      </div>
      <div class="card-title">🏅 Scores</div>
      ${duel.ranking.map((p, i) => `<div class="row-item"><span><strong>${medals[i] || `#${i + 1}`}</strong> ${p.avatar} ${esc(p.name)}</span><strong style="color:var(--primary);">${p.score} pts</strong></div>`).join('')}
      <div class="card-title" style="margin-top:14px;">📝 Mots du vainqueur (${duel.winner ? esc(duel.winner.name) : ''})</div>
      ${
        duel.winner
          ? duel.categories.map((cat) => {
              const det = duel.evaluation?.[duel.winner.id]?.details?.[cat.id];
              return `<div class="row-item"><span>${cat.emoji} ${esc(cat.label)}</span><strong>${det?.raw ? esc(det.raw) : '—'}</strong></div>`;
            }).join('')
          : ''
      }
    `;
    document.getElementById('duelModal').classList.remove('hidden');
  }

  // ====== DISPATCHER ======

  function renderAll() {
    renderOnboarding();
    if (!state || !state.me) return;
    renderHeaderAndNav();

    const active = state.activeDuel;
    const reviewDuel = showingReviewDuelId ? state.duelsHistory.find((d) => d.id === showingReviewDuelId) : null;

    const viewKey =
      activeTab === 'ranking'
        ? `ranking:${state.players.map((p) => `${p.id}:${p.online}:${p.totalScore}`).join(',')}`
        : activeTab === 'duels'
          ? `duels:${state.duelsHistory.length}:${state.duelsHistory[0]?.id || ''}`
          : active
            ? `playing:${active.id}:${active.status}`
            : reviewDuel
              ? `review:${reviewDuel.id}:${reviewAnswersOpen}:${selectedReviewCat}:${JSON.stringify(reviewDuel.evaluation)}`
              : `lobby:${state.players.map((p) => `${p.id}:${p.online}`).join(',')}:${state.pendingChallenges.map((c) => `${c.id}:${c.acceptedIds.length}`).join(',')}:${[...selectedTargets].join(',')}:${rulesOpen}:${state.selectedCategories.join(',')}:${state.roundDurationSec}`;

    if (viewKey === renderedViewKey) {
      if (activeTab === 'play' && active && active.status === 'playing') updateLiveProgressUI();
      return;
    }
    renderedViewKey = viewKey;

    if (activeTab === 'ranking') renderRankingTab();
    else if (activeTab === 'duels') renderDuelsTab();
    else if (active && active.status === 'playing') renderPlaying();
    else if (reviewDuel) renderReview(reviewDuel);
    else renderLobby();
  }

  // ====== GLOBAL LISTENERS ======

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      renderedViewKey = '';
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  document.getElementById('soundBtn').addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    localStorage.setItem(SOUND_KEY, soundEnabled ? 'on' : 'off');
    updateSoundBtn();
    if (soundEnabled) SFX.tick();
    showToast(soundEnabled ? '🔊 Sons activés' : '🔇 Sons coupés');
  });

  function openAuthCard(mode) {
    authMode = mode;
    updateAuthModeUI();
    document.getElementById('splashHero')?.classList.add('hidden');
    document.getElementById('authCard')?.classList.remove('hidden');
    SFX.tick();
  }

  document.getElementById('splashPlayBtn')?.addEventListener('click', () => openAuthCard('login'));
  document.getElementById('splashRegisterBtn')?.addEventListener('click', () => openAuthCard('register'));
  document.getElementById('backToSplashBtn')?.addEventListener('click', () => {
    document.getElementById('authCard')?.classList.add('hidden');
    document.getElementById('splashHero')?.classList.remove('hidden');
  });

  document.querySelectorAll('[data-auth-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      authMode = btn.dataset.authMode;
      updateAuthModeUI();
    });
  });

  document.getElementById('togglePassBtn').addEventListener('click', () => {
    const inp = document.getElementById('authPassword');
    inp.type = inp.type === 'password' ? 'text' : 'password';
  });

  document.getElementById('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('authError');
    errEl.classList.add('hidden');

    const name = document.getElementById('authName').value.trim();
    const password = document.getElementById('authPassword').value;
    const room = (document.getElementById('authRoom').value.trim() || 'BAC2026').toUpperCase();
    if (!name || !password) return;

    try {
      const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const data = await apiPost(endpoint, { name, password, avatar: session.avatar, room });
      session.name = name;
      session.room = room;
      session.token = data.token;
      session.playerId = data.playerId;
      saveSession();
      state = data.state;
      document.getElementById('authPassword').value = '';
      renderedViewKey = '';
      window.history.replaceState({}, '', `${window.location.pathname}?room=${encodeURIComponent(state.roomCode)}`);
      connectSSE();
      showToast(authMode === 'register' ? `🎉 Compte créé ! Bienvenue ${name}` : `🔐 Bon retour ${name} !`);
      renderAll();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  document.getElementById('shareBtn').addEventListener('click', async () => {
    const shareUrl = `${window.location.origin}/?room=${encodeURIComponent(state?.roomCode || session.room)}`;
    if (navigator.share) { try { await navigator.share({ title: 'Le Petit Bac 🎓', text: 'Rejoins notre salon pour un Duel de Petit Bac !', url: shareUrl }); return; } catch {} }
    if (navigator.clipboard) { await navigator.clipboard.writeText(shareUrl); showToast('🔗 Lien d’invitation copié !'); }
    else showToast(shareUrl);
  });

  document.getElementById('settingsBtn').addEventListener('click', () => document.getElementById('settingsModal').classList.remove('hidden'));
  document.querySelectorAll('[data-close-modal="true"]').forEach((el) => el.addEventListener('click', () => {
    document.getElementById('settingsModal').classList.add('hidden');
    document.getElementById('duelModal').classList.add('hidden');
  }));

  document.getElementById('switchPlayerBtn').addEventListener('click', async () => {
    document.getElementById('settingsModal').classList.add('hidden');
    try { await apiPost('/api/auth/logout'); } catch {}
    if (eventSource) { eventSource.close(); eventSource = null; }
    session.token = null;
    session.playerId = null;
    saveSession();
    state = null;
    renderedViewKey = '';
    showToast('🚪 Déconnecté');
    renderOnboarding();
  });

  // ====== PWA INSTALL & SERVICE WORKER ======
  let deferredInstallPrompt = null;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(window.navigator.userAgent);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }

  function updatePwaInstallUI() {
    const topBtn = document.getElementById('installBtn');
    const box = document.getElementById('pwaInstallBox');
    const hint = document.getElementById('pwaInstallHint');
    const modalBtn = document.getElementById('modalInstallBtn');
    if (isStandalone) {
      topBtn?.classList.add('hidden');
      box?.classList.add('hidden');
      return;
    }
    if (deferredInstallPrompt) {
      topBtn?.classList.remove('hidden');
      box?.classList.remove('hidden');
      modalBtn?.classList.remove('hidden');
      if (hint) hint.textContent = 'Ajoute Le Petit Bac sur ton écran d’accueil pour jouer en plein écran comme une vraie appli !';
    } else if (isIOS) {
      topBtn?.classList.remove('hidden');
      box?.classList.remove('hidden');
      modalBtn?.classList.add('hidden');
      if (hint) hint.textContent = 'Sur iPhone / Safari : appuie sur le bouton Partager (⬆️) en bas puis « Sur l’écran d’accueil » !';
    }
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    updatePwaInstallUI();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    document.getElementById('installBtn')?.classList.add('hidden');
    document.getElementById('pwaInstallBox')?.classList.add('hidden');
    showToast('🎉 Application installée sur ton écran d’accueil !');
  });

  async function triggerPwaInstall() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') deferredInstallPrompt = null;
      updatePwaInstallUI();
    } else if (isIOS) {
      document.getElementById('settingsModal').classList.remove('hidden');
      showToast('Sur iPhone : Partager ⬆️ → Sur l’écran d’accueil');
    }
  }

  document.getElementById('installBtn')?.addEventListener('click', triggerPwaInstall);
  document.getElementById('modalInstallBtn')?.addEventListener('click', triggerPwaInstall);

  document.getElementById('notifBtn')?.addEventListener('click', async () => {
    if (!('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    updateNotifBtn();
    showToast(perm === 'granted' ? '🔔 Notifications activées !' : '🔕 Notifications refusées');
  });

  updateNotifBtn();
  updatePwaInstallUI();
  updateSoundBtn();
  refreshState(true).then(() => { if (session.token) connectSSE(); }).catch(() => renderOnboarding());
})();
