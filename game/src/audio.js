// Tiny WebAudio synth: no audio files, every sound is an oscillator.
// Browsers only allow audio after a gesture, so the context wakes lazily.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensureContext() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch {
    ctx = null;
  }
  return ctx;
}

function tone(freq, seconds, type, gain, slideTo) {
  if (muted) return;
  const ac = ensureContext();
  if (!ac) return;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ac.currentTime);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + seconds);
  amp.gain.setValueAtTime(gain, ac.currentTime);
  amp.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + seconds);
  osc.connect(amp).connect(ac.destination);
  osc.start();
  osc.stop(ac.currentTime + seconds);
}

export const sfx = {
  step() { tone(90 + Math.random() * 30, 0.05, 'triangle', 0.015); },
  bump() { tone(70, 0.09, 'square', 0.03, 50); },
  gem() { tone(1320, 0.16, 'sine', 0.06, 1980); },
  key() { tone(880, 0.12, 'triangle', 0.07); setTimeout(() => tone(1174, 0.18, 'triangle', 0.07), 90); },
  door() { tone(160, 0.35, 'sawtooth', 0.05, 70); },
  locked() { tone(220, 0.1, 'square', 0.04); setTimeout(() => tone(196, 0.12, 'square', 0.04), 110); },
  trap() { tone(400, 0.22, 'sawtooth', 0.08, 90); },
  oil() { tone(520, 0.2, 'sine', 0.06, 780); },
  torch() { tone(340, 0.25, 'triangle', 0.05, 510); },
  compass() { tone(1046, 0.4, 'sine', 0.05, 1568); },
  chalk() { tone(2400, 0.05, 'square', 0.012); },
  win() {
    [523, 659, 784, 1046].forEach((f, i) =>
      setTimeout(() => tone(f, 0.35, 'triangle', 0.08), i * 130));
  },
};
