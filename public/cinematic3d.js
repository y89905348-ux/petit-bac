// Moteur de cinématique 3D temps réel façon Subway Surfers (60 FPS, 0 dépendance)
(() => {
  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'L', 'M', 'N', 'P', 'R', 'S', 'T', 'V', 'Z'];
  const COLORS = [
    { top: '#fde047', front: '#f59e0b', side: '#b45309' },
    { top: '#fb7185', front: '#f43f5e', side: '#9f1239' },
    { top: '#38bdf8', front: '#0284c7', side: '#075985' },
    { top: '#34d399', front: '#10b981', side: '#065f46' },
    { top: '#c084fc', front: '#9333ea', side: '#581c87' }
  ];

  let canvas = null;
  let ctx = null;
  let rafId = null;
  let running = false;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let time = 0;
  let camOffsetX = 0;
  let targetCamX = 0;

  // 3D objects rushing down the 3 lanes (-1, 0, +1)
  const blocks = [];
  const coins = [];
  const buildings = [];
  const speedLines = [];

  function initObjects() {
    blocks.length = 0;
    coins.length = 0;
    buildings.length = 0;
    speedLines.length = 0;

    for (let i = 0; i < 14; i++) {
      blocks.push(spawnBlock(4 + i * 2.4));
    }
    for (let i = 0; i < 24; i++) {
      coins.push({
        lane: [-1, 0, 1][i % 3],
        z: 2 + i * 1.4,
        phase: Math.random() * Math.PI * 2
      });
    }
    for (let i = 0; i < 22; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      buildings.push({
        side,
        x: side * (2.6 + Math.random() * 1.8),
        z: 2 + i * 1.8,
        w: 0.9 + Math.random() * 0.9,
        h: 2.2 + Math.random() * 3.8,
        hue: [220, 260, 290, 330][i % 4]
      });
    }
    for (let i = 0; i < 28; i++) {
      speedLines.push({
        angle: Math.random() * Math.PI * 2,
        r: 0.25 + Math.random() * 0.75,
        speed: 0.8 + Math.random() * 1.4
      });
    }
  }

  function spawnBlock(z) {
    return {
      lane: [-1, 0, 1][Math.floor(Math.random() * 3)],
      z,
      letter: LETTERS[Math.floor(Math.random() * LETTERS.length)],
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      jumpPhase: Math.random() * Math.PI * 2
    };
  }

  function resize() {
    if (!canvas) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Project 3D world coords (x, y, z) -> 2D screen coords
  function project(x, y, z, horizonY, fov) {
    const scale = fov / Math.max(0.2, z);
    return {
      sx: width * 0.5 + (x - camOffsetX) * scale,
      sy: horizonY - y * scale,
      scale
    };
  }

  function drawSky(horizonY) {
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 30);
    sky.addColorStop(0, '#090d1f');
    sky.addColorStop(0.45, '#1d1447');
    sky.addColorStop(0.8, '#581c87');
    sky.addColorStop(1, '#f43f5e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, horizonY + 30);

    // Glowing arcade sun at horizon
    const sunR = Math.min(width, height) * 0.16;
    const sunX = width * 0.5 - camOffsetX * 18;
    const sunY = horizonY - sunR * 0.2;
    const sunGrad = ctx.createRadialGradient(sunX, sunY, sunR * 0.1, sunX, sunY, sunR * 1.5);
    sunGrad.addColorStop(0, 'rgba(253, 224, 71, 0.95)');
    sunGrad.addColorStop(0.5, 'rgba(244, 63, 94, 0.55)');
    sunGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Ground plane
    const ground = ctx.createLinearGradient(0, horizonY, 0, height);
    ground.addColorStop(0, '#1e1b4b');
    ground.addColorStop(0.3, '#0f172a');
    ground.addColorStop(1, '#050814');
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizonY, width, height - horizonY);
  }

  function drawTracks(horizonY, fov, speedOffset) {
    const camY = -1.35 + Math.sin(time * 5.2) * 0.05; // Subway Surfers running bob!
    const zNear = 0.6;
    const zFar = 38;

    // 3 subway track beds
    const laneEdges = [-1.85, -0.62, 0.62, 1.85];
    const bedNearL = project(-1.95, camY, zNear, horizonY, fov);
    const bedNearR = project(1.95, camY, zNear, horizonY, fov);
    const bedFarL = project(-1.95, camY, zFar, horizonY, fov);
    const bedFarR = project(1.95, camY, zFar, horizonY, fov);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.moveTo(bedFarL.sx, bedFarL.sy);
    ctx.lineTo(bedFarR.sx, bedFarR.sy);
    ctx.lineTo(bedNearR.sx, bedNearR.sy);
    ctx.lineTo(bedNearL.sx, bedNearL.sy);
    ctx.closePath();
    ctx.fill();

    // Moving sleepers / railroad ties rushing toward camera
    const spacing = 1.1;
    const shift = speedOffset % spacing;
    for (let i = 0; i < 34; i++) {
      const z = zFar - i * spacing - shift;
      if (z < zNear) continue;
      const pL = project(-1.82, camY, z, horizonY, fov);
      const pR = project(1.82, camY, z, horizonY, fov);
      const alpha = Math.max(0.08, Math.min(0.75, 1 - z / zFar));
      ctx.strokeStyle = `rgba(251, 191, 36, ${alpha * 0.45})`;
      ctx.lineWidth = Math.max(1, pL.scale * 0.04);
      ctx.beginPath();
      ctx.moveTo(pL.sx, pL.sy);
      ctx.lineTo(pR.sx, pR.sy);
      ctx.stroke();
    }

    // Glowing neon rails
    for (let i = 0; i < laneEdges.length; i++) {
      const x = laneEdges[i];
      const p1 = project(x, camY, zNear, horizonY, fov);
      const p2 = project(x, camY, zFar, horizonY, fov);
      ctx.strokeStyle = i === 0 || i === 3 ? '#38bdf8' : '#f43f5e';
      ctx.lineWidth = i === 0 || i === 3 ? 3 : 2;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(p2.sx, p2.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }

  function drawBuildings(horizonY, fov, dt) {
    const camY = -1.35 + Math.sin(time * 5.2) * 0.05;
    buildings.sort((a, b) => b.z - a.z);

    for (const b of buildings) {
      b.z -= dt * 11;
      if (b.z < 0.8) {
        b.z = 38 + Math.random() * 4;
        b.h = 2.2 + Math.random() * 3.8;
      }
      const base = project(b.x, camY, b.z, horizonY, fov);
      const top = project(b.x, camY + b.h, b.z, horizonY, fov);
      const bw = b.w * base.scale;
      const bh = base.sy - top.sy;
      if (bw < 2 || bh < 2) continue;

      const fade = Math.max(0.15, Math.min(1, 1 - b.z / 40));
      ctx.fillStyle = `hsla(${b.hue}, 55%, 16%, ${fade})`;
      ctx.fillRect(base.sx - bw / 2, top.sy, bw, bh);

      ctx.strokeStyle = `hsla(${b.hue}, 95%, 65%, ${fade * 0.65})`;
      ctx.lineWidth = Math.max(1, base.scale * 0.02);
      ctx.strokeRect(base.sx - bw / 2, top.sy, bw, bh);
    }
  }

  function drawCoins(horizonY, fov, dt) {
    const camY = -1.35 + Math.sin(time * 5.2) * 0.05;
    for (const c of coins) {
      c.z -= dt * 11;
      if (c.z < 0.7) {
        c.z = 35 + Math.random() * 4;
        c.lane = [-1, 0, 1][Math.floor(Math.random() * 3)];
      }
      const x = c.lane * 1.22;
      const y = camY + 0.42 + Math.sin(time * 6 + c.phase) * 0.1;
      const p = project(x, y, c.z, horizonY, fov);
      const r = Math.max(2, p.scale * 0.14);
      const spin = Math.abs(Math.cos(time * 5 + c.phase));

      ctx.save();
      ctx.translate(p.sx, p.sy);
      ctx.scale(Math.max(0.22, spin), 1);
      ctx.fillStyle = '#fbbf24';
      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawLetterBlocks(horizonY, fov, dt) {
    const camY = -1.35 + Math.sin(time * 5.2) * 0.05;
    blocks.sort((a, b) => b.z - a.z);

    for (const bl of blocks) {
      bl.z -= dt * 11;
      if (bl.z < 0.75) {
        Object.assign(bl, spawnBlock(34 + Math.random() * 6));
      }
      const x = bl.lane * 1.22;
      const hop = Math.abs(Math.sin(time * 4 + bl.jumpPhase)) * 0.35;
      const p = project(x, camY + 0.55 + hop, bl.z, horizonY, fov);
      const size = p.scale * 0.78;
      if (size < 6) continue;

      const depth = size * 0.28;
      const left = p.sx - size / 2;
      const top = p.sy - size / 2;

      // Ground shadow
      const sh = project(x, camY + 0.02, bl.z, horizonY, fov);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.ellipse(sh.sx, sh.sy, size * 0.48, size * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3D Top face
      ctx.fillStyle = bl.color.top;
      ctx.beginPath();
      ctx.moveTo(left, top);
      ctx.lineTo(left + depth * 0.5, top - depth * 0.5);
      ctx.lineTo(left + size + depth * 0.5, top - depth * 0.5);
      ctx.lineTo(left + size, top);
      ctx.closePath();
      ctx.fill();

      // 3D Right side face
      ctx.fillStyle = bl.color.side;
      ctx.beginPath();
      ctx.moveTo(left + size, top);
      ctx.lineTo(left + size + depth * 0.5, top - depth * 0.5);
      ctx.lineTo(left + size + depth * 0.5, top + size - depth * 0.5);
      ctx.lineTo(left + size, top + size);
      ctx.closePath();
      ctx.fill();

      // 3D Front face
      ctx.fillStyle = bl.color.front;
      ctx.fillRect(left, top, size, size);

      // Gloss border
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = Math.max(1, size * 0.04);
      ctx.strokeRect(left, top, size, size);

      // Bold Letter on front face
      ctx.fillStyle = '#0b1120';
      ctx.font = `900 ${Math.round(size * 0.62)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bl.letter, p.sx, p.sy + size * 0.04);
    }
  }

  function drawSpeedLines(horizonY, dt) {
    ctx.save();
    for (const sl of speedLines) {
      sl.r += dt * sl.speed;
      if (sl.r > 1.35) {
        sl.r = 0.22 + Math.random() * 0.2;
        sl.angle = Math.random() * Math.PI * 2;
      }
      const maxR = Math.hypot(width, height) * 0.55;
      const r1 = sl.r * maxR;
      const r2 = (sl.r + 0.14) * maxR;
      const cx = width * 0.5;
      const cy = horizonY;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(sl.angle) * r1, cy + Math.sin(sl.angle) * r1);
      ctx.lineTo(cx + Math.cos(sl.angle) * r2, cy + Math.sin(sl.angle) * r2);
      ctx.stroke();
    }
    ctx.restore();
  }

  let lastTs = 0;
  function loop(ts) {
    if (!running) return;
    const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
    lastTs = ts;
    time += dt;

    // Smooth Subway-Surfers camera sway
    const autoSway = Math.sin(time * 1.15) * 0.42;
    camOffsetX += ((targetCamX + autoSway) - camOffsetX) * Math.min(1, dt * 4);

    const horizonY = height * 0.42;
    const fov = Math.min(width, height) * 0.62;

    drawSky(horizonY);
    drawTracks(horizonY, fov, time * 11);
    drawBuildings(horizonY, fov, dt);
    drawCoins(horizonY, fov, dt);
    drawLetterBlocks(horizonY, fov, dt);
    drawSpeedLines(horizonY, dt);

    rafId = requestAnimationFrame(loop);
  }

  function start() {
    canvas = document.getElementById('cinematic3d');
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    resize();
    if (blocks.length === 0) initObjects();
    if (!running) {
      running = true;
      lastTs = 0;
      rafId = requestAnimationFrame(loop);
    }
  }

  function stop() {
    running = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  }

  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', (e) => {
    if (!running || !width) return;
    targetCamX = ((e.clientX / width) - 0.5) * 1.1;
  }, { passive: true });

  window.PetitBac3D = { start, stop };
})();
