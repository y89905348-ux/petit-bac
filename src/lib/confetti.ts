// Lightweight 60fps Canvas Confetti burst (zero external deps)

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rot: number;
  vrot: number;
  life: number;
  maxLife: number;
}

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#38bdf8', '#ffffff'];

export function fireVictoryConfetti() {
  if (typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.style.cssText =
    'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9999;';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }
  ctx.scale(dpr, dpr);

  const W = window.innerWidth;
  const H = window.innerHeight;
  const particles: Particle[] = [];

  // Two side cannons + center burst
  for (let i = 0; i < 85; i++) {
    const side = i % 3;
    const startX = side === 0 ? W * 0.2 : side === 1 ? W * 0.8 : W * 0.5;
    const startY = H * 0.58;
    const angle =
      side === 0
        ? -Math.PI * (0.25 + Math.random() * 0.35)
        : side === 1
          ? -Math.PI * (0.4 + Math.random() * 0.35)
          : -Math.PI * (0.15 + Math.random() * 0.7);
    const speed = 7 + Math.random() * 11;
    particles.push({
      x: startX,
      y: startY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 3,
      w: 5 + Math.random() * 6,
      h: 3 + Math.random() * 5,
      color: COLORS[i % COLORS.length],
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.25,
      life: 0,
      maxLife: 75 + Math.floor(Math.random() * 45)
    });
  }

  let frame = 0;
  const step = () => {
    frame++;
    ctx.clearRect(0, 0, W, H);
    let alive = 0;
    for (const p of particles) {
      p.life++;
      if (p.life >= p.maxLife) continue;
      alive++;
      p.vy += 0.32; // gravity
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vrot;
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (alive > 0 && frame < 140) {
      requestAnimationFrame(step);
    } else {
      canvas.remove();
    }
  };
  requestAnimationFrame(step);
}
