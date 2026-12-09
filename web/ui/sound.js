// Subtle 16-bit pentatonic studio chimes via Web Audio API (zero dependencies, lazy context).

function initialMuted() {
  try {
    if (typeof location !== 'undefined') {
      const p = new URLSearchParams(location.search);
      if (p.has('mute') && p.get('mute') !== '0' && p.get('mute') !== 'false') return true;
    }
  } catch { /* ignore */ }
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem('team.mute');
      if (v === '1') return true;
      if (v === '0') return false;
    }
  } catch { /* ignore */ }
  try {
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  } catch { /* ignore */ }
  return false;
}

let muted = initialMuted();
let ctx = null;

function audio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume?.().catch(() => {});
    return ctx;
  }
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  ctx = new AC();
  if (ctx.state === 'suspended') ctx.resume?.().catch(() => {});
  return ctx;
}

function tone(ac, base, { at = 0, dur = 0.08, freq = 523.25, endFreq = null, type = 'triangle', gain = 0.055 }) {
  const t0 = base + at;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (endFreq && endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.008, dur * 0.25));
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp);
  amp.connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

// C major pentatonic palette (C5, D5, E5, G5, A5, C6, E6, G6)
const SOUNDS = {
  // upbeat 2-note chirp (~150ms)
  go: [
    { at: 0, dur: 0.075, freq: 659.25, type: 'triangle', gain: 0.055 },
    { at: 0.055, dur: 0.095, freq: 880.0, type: 'triangle', gain: 0.06 },
  ],
  // bright 3-note triumph arpeggio (~220ms)
  deliver: [
    { at: 0, dur: 0.08, freq: 523.25, type: 'triangle', gain: 0.05 },
    { at: 0.055, dur: 0.085, freq: 659.25, type: 'triangle', gain: 0.055 },
    { at: 0.11, dur: 0.11, freq: 1046.5, type: 'triangle', gain: 0.06 },
    { at: 0.11, dur: 0.1, freq: 783.99, type: 'sine', gain: 0.022 },
  ],
  // sparkling golden 4-note Zelda-like chime (~220ms)
  rule: [
    { at: 0, dur: 0.065, freq: 783.99, type: 'triangle', gain: 0.045 },
    { at: 0.04, dur: 0.065, freq: 880.0, type: 'triangle', gain: 0.05 },
    { at: 0.08, dur: 0.075, freq: 1046.5, type: 'triangle', gain: 0.055 },
    { at: 0.12, dur: 0.1, freq: 1318.51, type: 'sine', gain: 0.06 },
    { at: 0.135, dur: 0.085, freq: 1567.98, type: 'sine', gain: 0.02 },
  ],
  // warm 3-note step unlock chord (~210ms)
  unlock: [
    { at: 0, dur: 0.17, freq: 523.25, type: 'sine', gain: 0.032 },
    { at: 0.025, dur: 0.165, freq: 659.25, type: 'triangle', gain: 0.028 },
    { at: 0.05, dur: 0.16, freq: 783.99, type: 'triangle', gain: 0.032 },
  ],
  // playful descending power-down blip + tidy confirm chime (~220ms)
  unplug: [
    { at: 0, dur: 0.095, freq: 659.25, endFreq: 261.63, type: 'triangle', gain: 0.05 },
    { at: 0.105, dur: 0.055, freq: 783.99, type: 'sine', gain: 0.045 },
    { at: 0.145, dur: 0.075, freq: 1046.5, type: 'sine', gain: 0.05 },
  ],
  // warm, joyful 3-note uplifting resolve chord (~205ms)
  keep: [
    { at: 0, dur: 0.14, freq: 659.25, type: 'triangle', gain: 0.046 },
    { at: 0.035, dur: 0.14, freq: 783.99, type: 'triangle', gain: 0.05 },
    { at: 0.07, dur: 0.135, freq: 1046.5, type: 'sine', gain: 0.058 },
  ],
  // super-subtle micro-chime for guided step transitions (~70ms)
  pop: [
    { at: 0, dur: 0.045, freq: 783.99, endFreq: 1046.5, type: 'sine', gain: 0.032 },
    { at: 0.025, dur: 0.045, freq: 1046.5, type: 'sine', gain: 0.026 },
  ],
  // soft muted wood-tap (~75ms)
  stop: [
    { at: 0, dur: 0.075, freq: 330.0, endFreq: 165.0, type: 'triangle', gain: 0.055 },
  ],
  // tiny soft UI tick (~60ms)
  tap: [
    { at: 0, dur: 0.06, freq: 783.99, endFreq: 587.33, type: 'sine', gain: 0.04 },
  ],
};

// Gentle tactile haptic patterns layered onto key studio moments
const HAPTICS = {
  go: 12,
  unplug: [16, 28, 12],
  rule: [10, 22, 18],
  deliver: 14,
  keep: [10, 20, 14],
  stop: 8,
};

export const sound = {
  isMuted() {
    return muted;
  },
  toggle() {
    muted = !muted;
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem('team.mute', muted ? '1' : '0');
    } catch { /* ignore */ }
    return muted;
  },
  play(kind) {
    if (muted) return;
    const notes = SOUNDS[kind];
    if (!notes) return;
    const vib = HAPTICS[kind];
    if (vib !== undefined) {
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(vib);
      } catch { /* ignore browsers without vibration support */ }
    }
    try {
      const ac = audio();
      if (!ac) return;
      const base = ac.currentTime + 0.005;
      for (let i = 0; i < notes.length; i++) tone(ac, base, notes[i]);
    } catch { /* silent in headless/restricted browsers */ }
  },
};
