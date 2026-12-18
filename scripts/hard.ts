// Hard-mix rounds on any map/mode: MAP=1 COLL=1 node node_modules/vite-node/vite-node.mjs scripts/hard.ts [rounds]
import { round } from './sim';
import { SKILL_NAMES } from '../src/ai';
const rounds = Number(process.argv[2] || 3);
const mix = Array.from({ length: 30 }, (_, i) => [1, 2, 2, 3, 3, 3, 3, 3, 3, 3][i % 10]);
const tot: Record<number, number[]> = { 1: [], 2: [], 3: [] }; let ms = 0, worst = 0, stuck = 0;
for (let r = 0; r < rounds; r++) {
  const { w, msPerStep } = round(300 + r, mix); ms += msPerStep; worst = Math.max(worst, msPerStep);
  for (const b of w.bots) { tot[b.skill].push(b.banked); if (b.banked < 20) stuck++; }
}
for (const k of [1, 2, 3]) { const a = tot[k]; console.log(SKILL_NAMES[k], 'mean banked', Math.round(a.reduce((x, y) => x + y, 0) / a.length)); }
console.log('ms/step avg', (ms / rounds).toFixed(2), 'worst', worst.toFixed(2), 'bots under 20 banked (stuck?)', stuck);
