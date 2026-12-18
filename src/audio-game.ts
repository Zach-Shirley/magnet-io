import { initAudio, sfx, tone, noise, mtof } from './audio';

// Original low industrial loop: slow minor chords with a distant anvil-bell lead.
initAudio('magnet-io', {
  bpm: 88,
  chords: [[38, 45, 50, 53], [36, 43, 48, 51], [34, 41, 46, 50], [36, 43, 48, 53]],
  lead: [[0, 0, 0, 0, 74, 0, 0, 0], [0, 0, 69, 0, 0, 0, 0, 72], [0, 0, 0, 70, 0, 0, 0, 0], [0, 67, 0, 0, 0, 0, 74, 0]],
  wave: 'sawtooth',
  vol: 0.17,
});
export type Fx = 'pick' | 'ram' | 'blast' | 'bank' | 'warn' | 'feed' | 'win' | 'lose' | 'click' | 'unlock' | 'whip';
const last: Record<string, number> = {};
export function play(k: Fx, pitch = 0) {
  const now = performance.now();
  const gap = k === 'pick' ? 55 : k === 'bank' ? 70 : k === 'whip' ? 120 : 0;
  if (gap && now - (last[k] ?? 0) < gap) return;
  last[k] = now;
  sfx(t => {
    switch (k) {
      case 'pick': tone(t, 520 + pitch * 40, 0.045, 0.05, 'triangle', 760 + pitch * 40); break;
      case 'whip': noise(t, 0.12, 0.08, 1800); break;
      case 'ram': noise(t, 0.3, 0.16, 500); tone(t, 150, 0.22, 0.18, 'square', 60); break;
      case 'blast': noise(t, 0.28, 0.4, 1200); tone(t, 700, 0.12, 0.35, 'sawtooth', 90); break;
      case 'bank': tone(t, 880 + pitch * 30, 0.05, 0.08, 'square', 1320 + pitch * 30); noise(t, 0.05, 0.05, 3000); break;
      case 'warn': [0, 0.25, 0.5].forEach(d => tone(t + d, 330, 0.09, 0.2, 'square', 250)); break;
      case 'feed': tone(t, 70, 0.28, 1.2, 'sawtooth', 40); noise(t, 0.18, 0.8, 200); break;
      case 'win': [62, 66, 69, 74, 78].forEach((m, i) => tone(t + i * 0.1, mtof(m), 0.1, 0.6, 'triangle')); break;
      case 'lose': [62, 58, 55, 50].forEach((m, i) => tone(t + i * 0.16, mtof(m), 0.09, 0.5, 'triangle')); break;
      case 'unlock': [72, 79, 84].forEach((m, i) => tone(t + i * 0.09, mtof(m), 0.09, 0.4, 'sine')); break;
      case 'click': tone(t, 880, 0.05, 0.05, 'sine'); break;
    }
  });
}
export { unlock, getPrefs, setMusic, setSfx } from './audio';
