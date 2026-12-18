// Headless balance run: node node_modules/vite-node/vite-node.mjs scripts/sim.ts [rounds] [bots]
import { World, DT } from '../src/sim';
import { think, SKILL_NAMES } from '../src/ai';

export function round(seed: number, mix: number[], secs = 180, map = Number(process.env.MAP || 0)) {
  const w = new World(seed, secs, map, !!process.env.COLL);
  w.think = think;
  mix.forEach((sk, i) => w.addBot(`b${i}`, false, sk, i % 12));
  w.fillArena();
  const t0 = performance.now(); let steps = 0;
  while (!w.over) { w.step(DT); w.events.length = 0; steps++; }
  return { w, msPerStep: (performance.now() - t0) / steps };
}
if (!process.env.NOSIM) {
  const rounds = Number(process.argv[2] || 3), n = Number(process.argv[3] || 30);
  const mix = Array.from({ length: n }, (_, i) => (i % 3) + 1);
  const tot: Record<number, number[]> = { 1: [], 2: [], 3: [] }, wins: Record<number, number> = { 1: 0, 2: 0, 3: 0 };
  const ex = { maxCarried: 0, rammed: 0, blasts: 0, hits: 0, stolen: 0 }; const per: Record<number, any> = { 1: { lost: 0, banks: 0, stolen: 0, blasts: 0, n: 0, mode: [] }, 2: { lost: 0, banks: 0, stolen: 0, blasts: 0, n: 0, mode: [] }, 3: { lost: 0, banks: 0, stolen: 0, blasts: 0, n: 0, mode: [] } };
  let ms = 0, free = 0; if (process.env.PROF) World.prof = {};
  for (let r = 0; r < rounds; r++) {
    const { w, msPerStep } = round(100 + r, mix); ms += msPerStep; free += w.freeCount;
    const rk = w.rankBots(); wins[rk[0].skill]++;
    for (const b of w.bots) { tot[b.skill].push(b.banked); ex.maxCarried = Math.max(ex.maxCarried, b.stats.maxCarried); ex.rammed += b.stats.rammed; ex.blasts += b.stats.blasts; ex.hits += b.stats.blastHits; ex.stolen += b.stats.stolen; const t = per[b.skill]; t.lost += b.stats.lost; t.banks += b.stats.banks; t.stolen += b.stats.stolen; t.blasts += b.stats.blasts; t.n++; for (let m = 0; m < 4; m++) t.mode[m] = (t.mode[m] || 0) + b.stats.mode[m]; }
  }
  for (const k of [1, 2, 3]) { const a = tot[k]; a.sort((x, y) => x - y); console.log(SKILL_NAMES[k], 'mean banked', Math.round(a.reduce((x, y) => x + y, 0) / a.length), 'median', Math.round(a[a.length >> 1]), 'wins', wins[k]); }
  if (World.prof) console.log(Object.entries(World.prof).map(([k, v]) => k + ' ' + (v / rounds / 10800).toFixed(3)).join('  '));
  for (const k of [1, 2, 3]) { const t = per[k]; console.log(SKILL_NAMES[k], 'per bot: lost', Math.round(t.lost / t.n), 'banked pieces', Math.round(t.banks / t.n), 'stolen', Math.round(t.stolen / t.n), 'blasts', Math.round(t.blasts / t.n), t.mode.map((x: number) => Math.round(x / t.n)).join('/')); }
  console.log('ms/step', (ms / rounds).toFixed(3), 'free left', Math.round(free / rounds), JSON.stringify(ex));
}
