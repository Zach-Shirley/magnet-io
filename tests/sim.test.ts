import { describe, it, expect } from 'vitest';
import { World, DT, MAXP, CRUSH_R, ARENA } from '../src/sim';
import { think } from '../src/ai';

function make(seed = 1, bots = 6, secs = 60) {
  const w = new World(seed, secs); w.think = think;
  for (let i = 0; i < bots; i++) w.addBot('b' + i, false, 1 + (i % 3), i);
  w.fillArena();
  return w;
}
const run = (w: World, s: number) => { for (let i = 0; i < s * 60; i++) { w.step(DT); w.events.length = 0; } };

describe('world', () => {
  it('is deterministic for a seed', () => {
    const a = make(5), b = make(5);
    run(a, 20); run(b, 20);
    expect(a.bots.map(x => Math.round(x.banked))).toEqual(b.bots.map(x => Math.round(x.banked)));
    expect(a.bots.map(x => Math.round(x.x))).toEqual(b.bots.map(x => Math.round(x.x)));
  }, 60000);
  it('keeps every bot inside the arena and the books balanced', () => {
    const w = make(2, 12);
    for (let i = 0; i < 60 * 40; i++) {
      w.step(DT); w.events.length = 0;
      for (const b of w.bots) expect(Math.hypot(b.x, b.y)).toBeLessThanOrEqual(ARENA + 1);
      if (i % 300 === 0) {
        for (const b of w.bots) {
          const sum = b.members.reduce((t, m) => t + w.val(m), 0);
          expect(Math.round(b.carried)).toBe(sum);
          for (const m of b.members) { expect(w.own[m]).toBe(b.id); expect(w.alive[m]).toBe(1); }
        }
        let free = 0; for (let k = 0; k < w.top; k++) if (w.alive[k] && w.own[k] < 0) free++;
        expect(free).toBe(w.freeCount);
        expect(w.top).toBeLessThanOrEqual(MAXP);
      }
    }
  }, 60000);
  it('pillars stop bots and scrap', () => {
    const w = new World(8, 0, 1); const b = w.addBot('me', true, 1, 0); const o = w.obs[0];
    b.x = o.x - 200; b.y = o.y; b.invuln = 0;
    for (let i = 0; i < 240; i++) { b.ax = 1; b.ay = 0; w.step(DT); w.events.length = 0; expect(Math.hypot(b.x - o.x, b.y - o.y)).toBeGreaterThanOrEqual(o.r + b.r - 1); }
  }, 30000);
  it('scrap in reach clings to a bot and makes it bigger', () => {
    const w = new World(3, 0); const b = w.addBot('me', true, 1, 0); b.x = 800; b.y = 0; b.invuln = 0;
    w.spawnFree(0);
    for (let k = 0; k < 30; k++) (w as any).newPiece(b.x + 40 + k * 2, b.y + ((k % 5) - 2) * 6, 0);
    const r0 = b.r;
    for (let i = 0; i < 180; i++) { w.step(DT); w.events.length = 0; }
    expect(b.members.length).toBeGreaterThan(20);
    expect(b.r).toBeGreaterThan(r0);
    expect(b.mass).toBeGreaterThan(1);
  });
  it('banking at the crusher turns carried scrap into permanent score', () => {
    const w = new World(4, 0); const b = w.addBot('me', true, 1, 0); b.x = 0; b.y = 420; b.invuln = 0;
    for (let k = 0; k < 20; k++) (w as any).newPiece(b.x + (k - 10) * 4, b.y + 22, 0);
    for (let i = 0; i < 120; i++) { w.step(DT); w.events.length = 0; }
    expect(b.carried).toBeGreaterThan(10);
    const before = b.carried;
    for (let i = 0; i < 360; i++) { const d = Math.hypot(b.x, b.y) || 1; b.ax = -b.x / d * Math.min(1, d / 80); b.ay = -b.y / d * Math.min(1, d / 80); w.step(DT); w.events.length = 0; }
    expect(b.banked).toBeGreaterThanOrEqual(before * 0.8);
    expect(Math.hypot(b.x, b.y)).toBeLessThan(CRUSH_R + 80);
  });
  it('a blast flings the whole cluster forwards and goes on cooldown', () => {
    const w = new World(6, 0); const b = w.addBot('me', true, 1, 0); b.x = 700; b.y = 0; b.invuln = 0; b.blastCd = 0;
    for (let k = 0; k < 25; k++) (w as any).newPiece(b.x + (k % 5) * 6, b.y + Math.floor(k / 5) * 6, 0);
    for (let i = 0; i < 100; i++) { w.step(DT); w.events.length = 0; }
    const n = b.members.length; expect(n).toBeGreaterThan(10);
    b.fx = 1; b.fy = 0; b.ax = 0; b.ay = 0;
    expect(w.blast(b)).toBe(true);
    expect(b.members.length).toBe(0);
    expect(w.blast(b)).toBe(false);
    for (let i = 0; i < 12; i++) { w.step(DT); w.events.length = 0; }
    let ahead = 0; for (let k = 0; k < w.top; k++) if (w.alive[k] && w.own[k] < 0 && w.X[k] > b.x + 40) ahead++;
    expect(ahead).toBeGreaterThan(n * 0.5);
  }, 30000);
  it('a hard ram shakes scrap loose from the loser', () => {
    const w = new World(7, 0); const a = w.addBot('a', true, 1, 0), v = w.addBot('v', true, 1, 1);
    a.invuln = v.invuln = 0; a.x = 600; a.y = 0; v.x = 640; v.y = 0; v.vx = 0;
    for (let k = 0; k < 40; k++) (w as any).newPiece(v.x + 40 + (k % 8) * 5, v.y + Math.floor(k / 8) * 5 - 12, 0);
    for (let i = 0; i < 60; i++) { w.step(DT); w.events.length = 0; }
    const before = v.members.length; expect(before).toBeGreaterThan(15);
    a.x = v.x - v.r - a.r - 10; a.y = v.y; a.vx = 330; a.vy = 0;
    for (let i = 0; i < 6; i++) { a.vx = 330; w.step(DT); w.events.length = 0; }
    expect(v.members.length).toBeLessThan(before);
  });
  it('higher skill banks more over full rounds (simulation)', () => {
    const tot = [0, 0, 0, 0];
    for (const seed of [11, 12, 13]) {
      const w = new World(seed, 180); w.think = think;
      for (let i = 0; i < 30; i++) w.addBot('b' + i, false, (i % 3) + 1, i % 12);
      w.fillArena();
      while (!w.over) { w.step(DT); w.events.length = 0; }
      for (const s of [1, 2, 3]) { const l = w.bots.filter(b => b.skill === s); tot[s] += l.reduce((t, b) => t + b.banked, 0) / l.length / 3; }
    }
    console.log('avg banked: rookie', tot[1].toFixed(0), 'scrapper', tot[2].toFixed(0), 'boss', tot[3].toFixed(0));
    expect(tot[3]).toBeGreaterThan(tot[1] * 1.4);
    expect(tot[2]).toBeGreaterThan(tot[1] * 1.3);
    expect(tot[3]).toBeGreaterThan(tot[2] * 0.95);
  }, 240000);
  it('collapse mode closes the wall and keeps everything inside it', () => {
    const w = new World(5, 180, 0, true); w.think = think;
    for (let i = 0; i < 12; i++) w.addBot('b' + i, false, (i % 3) + 1, i);
    w.fillArena();
    while (w.t < 170) { w.step(DT); w.events.length = 0; }
    expect(w.wallR).toBeCloseTo(720, 0);
    for (const b of w.bots) expect(Math.hypot(b.x, b.y)).toBeLessThanOrEqual(720);
    for (let k = 0; k < w.top; k++) if (w.alive[k]) expect(Math.hypot(w.X[k], w.Y[k])).toBeLessThanOrEqual(720);
  }, 60000);
  it('the Corral keeps bots and scrap out of its posts and still lets them bank', () => {
    const w = new World(21, 90, 2); w.think = think;
    for (let i = 0; i < 12; i++) w.addBot('b' + i, false, 3, i);
    w.fillArena();
    while (!w.over) { w.step(DT); w.events.length = 0; }
    for (const b of w.bots) for (const o of w.obs) expect(Math.hypot(b.x - o.x, b.y - o.y)).toBeGreaterThan(o.r - 1);
    expect(w.bots.filter(b => b.banked > 30).length).toBeGreaterThan(8);
  }, 60000);
});
