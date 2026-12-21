import React, { useEffect, useRef } from 'react';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'L', 'M', 'N', 'P', 'R', 'S', 'T', 'V', 'Z'];

interface Block {
  lane: number;
  z: number;
  letter: string;
  accent: string;
  phase: number;
}

export const CinematicBackdrop: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let time = 0;
    let camX = 0;
    let targetCamX = 0;

    const accents = ['#6366f1', '#818cf8', '#38bdf8', '#a855f7', '#10b981'];
    const blocks: Block[] = Array.from({ length: 14 }, (_, i) => ({
      lane: [-1, 0, 1][i % 3],
      z: 4 + i * 2.5,
      letter: LETTERS[i % LETTERS.length],
      accent: accents[i % accents.length],
      phase: i * 0.7
    }));

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!width) return;
      targetCamX = (e.clientX / width - 0.5) * 0.9;
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const project = (x: number, y: number, z: number, horizonY: number, fov: number) => {
      const scale = fov / Math.max(0.25, z);
      return {
        sx: width * 0.5 + (x - camX) * scale,
        sy: horizonY - y * scale,
        scale
      };
    };

    let lastTs = 0;
    const render = (ts: number) => {
      const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
      lastTs = ts;
      time += dt;

      const autoSway = Math.sin(time * 0.9) * 0.35;
      camX += (targetCamX + autoSway - camX) * Math.min(1, dt * 3.5);

      const horizonY = height * 0.44;
      const fov = Math.min(width, height) * 0.62;
      const camY = -1.35 + Math.sin(time * 4.2) * 0.035;

      // Deep dark zinc-to-indigo sky
      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, '#09090b');
      bg.addColorStop(0.42, '#13132b');
      bg.addColorStop(0.55, '#0c0c14');
      bg.addColorStop(1, '#09090b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // Subtle indigo radial horizon glow
      const glow = ctx.createRadialGradient(
        width * 0.5 - camX * 16,
        horizonY,
        10,
        width * 0.5 - camX * 16,
        horizonY,
        Math.min(width, height) * 0.48
      );
      glow.addColorStop(0, 'rgba(99, 102, 241, 0.28)');
      glow.addColorStop(0.5, 'rgba(79, 70, 229, 0.09)');
      glow.addColorStop(1, 'rgba(9, 9, 11, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // 3-lane perspective tracks
      const zNear = 0.6;
      const zFar = 38;
      const spacing = 1.25;
      const shift = (time * 9.5) % spacing;

      for (let i = 0; i < 30; i++) {
        const z = zFar - i * spacing - shift;
        if (z < zNear) continue;
        const pL = project(-2.1, camY, z, horizonY, fov);
        const pR = project(2.1, camY, z, horizonY, fov);
        const alpha = Math.max(0.03, Math.min(0.28, (1 - z / zFar) * 0.35));
        ctx.strokeStyle = `rgba(129, 140, 248, ${alpha})`;
        ctx.lineWidth = Math.max(1, pL.scale * 0.018);
        ctx.beginPath();
        ctx.moveTo(pL.sx, pL.sy);
        ctx.lineTo(pR.sx, pR.sy);
        ctx.stroke();
      }

      const laneLines = [-2.0, -0.68, 0.68, 2.0];
      for (let i = 0; i < laneLines.length; i++) {
        const p1 = project(laneLines[i], camY, zNear, horizonY, fov);
        const p2 = project(laneLines[i], camY, zFar, horizonY, fov);
        ctx.strokeStyle = i === 0 || i === 3 ? 'rgba(99, 102, 241, 0.55)' : 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = i === 0 || i === 3 ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(p2.sx, p2.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.stroke();
      }

      // 3D floating letter cubes
      blocks.sort((a, b) => b.z - a.z);
      for (const bl of blocks) {
        bl.z -= dt * 9.5;
        if (bl.z < 0.75) {
          bl.z = 35 + Math.random() * 6;
          bl.lane = [-1, 0, 1][Math.floor(Math.random() * 3)];
          bl.letter = LETTERS[Math.floor(Math.random() * LETTERS.length)];
        }
        const x = bl.lane * 1.32;
        const hop = Math.abs(Math.sin(time * 3.2 + bl.phase)) * 0.28;
        const p = project(x, camY + 0.58 + hop, bl.z, horizonY, fov);
        const size = p.scale * 0.74;
        if (size < 7) continue;

        const fade = Math.max(0.12, Math.min(0.95, 1 - bl.z / 38));
        const depth = size * 0.24;
        const left = p.sx - size / 2;
        const top = p.sy - size / 2;

        // Subtle glass cube top & side
        ctx.fillStyle = `rgba(39, 39, 46, ${fade * 0.9})`;
        ctx.beginPath();
        ctx.moveTo(left, top);
        ctx.lineTo(left + depth * 0.5, top - depth * 0.5);
        ctx.lineTo(left + size + depth * 0.5, top - depth * 0.5);
        ctx.lineTo(left + size, top);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = `rgba(24, 24, 28, ${fade * 0.95})`;
        ctx.beginPath();
        ctx.moveTo(left + size, top);
        ctx.lineTo(left + size + depth * 0.5, top - depth * 0.5);
        ctx.lineTo(left + size + depth * 0.5, top + size - depth * 0.5);
        ctx.lineTo(left + size, top + size);
        ctx.closePath();
        ctx.fill();

        // Front face
        ctx.fillStyle = `rgba(17, 17, 22, ${fade * 0.96})`;
        ctx.fillRect(left, top, size, size);

        // Crisp accent border
        ctx.strokeStyle = bl.accent;
        ctx.globalAlpha = fade * 0.8;
        ctx.lineWidth = Math.max(1, size * 0.032);
        ctx.strokeRect(left, top, size, size);
        ctx.globalAlpha = 1;

        // Letter
        ctx.fillStyle = `rgba(244, 244, 245, ${fade})`;
        ctx.font = `800 ${Math.round(size * 0.54)}px Inter, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bl.letter, p.sx, p.sy + size * 0.03);
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, []);

  return <canvas ref={canvasRef} className="fixed inset-0 h-full w-full pointer-events-none" aria-hidden="true" />;
};
