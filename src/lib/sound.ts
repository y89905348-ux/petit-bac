let audioCtx: AudioContext | null = null;
let enabled = typeof window !== 'undefined' ? localStorage.getItem('petit_bac_sound') !== 'off' : true;

export function isSoundEnabled(): boolean {
  return enabled;
}

export function toggleSound(): boolean {
  enabled = !enabled;
  localStorage.setItem('petit_bac_sound', enabled ? 'on' : 'off');
  if (enabled) SFX.tick();
  return enabled;
}

function getCtx(): AudioContext | null {
  if (!enabled || typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', gainVal = 0.06, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
  gain.gain.setValueAtTime(gainVal, ctx.currentTime + delay);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + delay);
  osc.stop(ctx.currentTime + delay + dur);
}

export const SFX = {
  tick: () => tone(580, 0.04, 'triangle', 0.05),
  land: () => {
    tone(523, 0.11, 'triangle', 0.08, 0);
    tone(784, 0.2, 'triangle', 0.1, 0.09);
  },
  stop: () => {
    tone(240, 0.2, 'sawtooth', 0.09, 0);
    tone(175, 0.28, 'sawtooth', 0.09, 0.16);
  },
  win: () => {
    tone(523, 0.11, 'sine', 0.07, 0);
    tone(659, 0.11, 'sine', 0.07, 0.09);
    tone(784, 0.2, 'sine', 0.09, 0.18);
  },
  challenge: () => {
    tone(440, 0.09, 'sine', 0.07, 0);
    tone(660, 0.15, 'sine', 0.08, 0.09);
  }
};

export function vibrate(pattern: number | number[]) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {}
}
