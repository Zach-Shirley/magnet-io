// Bot brains. Three skill levels share one decision loop; skill changes how fast they re-plan,
// how sloppy they steer, when they bank, and whether they hunt, flee or blast.
import { World, type Bot, ARENA, SURGE } from './sim';

interface Skill { replan: number; jitter: number; bankAt: number; aggr: number; blast: number; aware: number; samples: number; aim: number; flee: number; atk: number }
export const SKILLS: Record<number, Skill> = {
  1: { replan: 1.1, jitter: 0.8, bankAt: 18, aggr: 0.0, blast: 0.0, aware: 0.0, samples: 6, aim: 0.6, flee: 0.0, atk: 0 },
  2: { replan: 0.4, jitter: 0.25, bankAt: 45, aggr: 0.3, blast: 0.35, aware: 0.5, samples: 30, aim: 0.88, flee: 0.6, atk: 0.3 },
  3: { replan: 0.16, jitter: 0.06, bankAt: 90, aggr: 0.7, blast: 0.95, aware: 1.0, samples: 100, aim: 1.0, flee: 1.0, atk: 0.2 },
};
export const SKILL_NAMES = ['', 'Rookie', 'Scrapper', 'Boss'];

// The Corral: the crusher sits inside a picket fence with eight gates. Route through the nearest one.
const GATE_STEP = (Math.PI * 2) / 8, GR = 380;
function gate(bx: number, by: number, tx: number, ty: number): [number, number] {
  const bd = Math.hypot(bx, by), td = Math.hypot(tx, ty);
  const sameSide = (bd < GR) === (td < GR);
  if (sameSide && Math.abs(bd - GR) > 70) return [tx, ty];
  const ga = (Math.round(Math.atan2(by, bx) / GATE_STEP - 0.5) + 0.5) * GATE_STEP;
  const ca = Math.cos(ga), sa = Math.sin(ga);
  const cross = Math.abs(bx * -sa + by * ca);   // distance off the gate's centre line
  if (sameSide) return [tx, ty];
  const going = td < GR ? -1 : 1;              // inward or outward
  if (Math.abs(bd - GR) < 75 && cross < 70) { const r = GR + going * 170; return [ca * r, sa * r]; }
  const r = bd > GR ? GR + 65 : GR - 85;
  return [ca * r, sa * r];
}

const MODE_COLLECT = 0, MODE_BANK = 1, MODE_HUNT = 2, MODE_FLEE = 3;

export function think(w: World, b: Bot, dt: number) {
  const sk = SKILLS[b.skill] ?? SKILLS[2], s = b.ai;
  s.t -= dt;
  if (s.t <= 0) {
    s.t = sk.replan * (0.7 + w.rng() * 0.6);
    s.noise = (w.rng() - 0.5) * 2 * sk.jitter;
    plan(w, b, sk); b.stats.mode[s.mode]++;
  }
  // steer at the target, with wobble, away from the wall
  let gx = s.tx, gy = s.ty;
  if (w.map === 2) { const q = gate(b.x, b.y, gx, gy); gx = q[0]; gy = q[1]; }
  let dx = gx - b.x, dy = gy - b.y;
  const d = Math.hypot(dx, dy) || 1;
  dx /= d; dy /= d;
  const c = Math.cos(s.noise), n = Math.sin(s.noise);
  let ax = dx * c - dy * n, ay = dx * n + dy * c;
  const bd = Math.hypot(b.x, b.y);
  if (bd > w.wallR - 170) { const k = (bd - (w.wallR - 170)) / 170; ax -= (b.x / bd) * k * 1.6; ay -= (b.y / bd) * k * 1.6; }
  for (const o of w.obs) {
    const ox = b.x - o.x, oy = b.y - o.y, od = Math.hypot(ox, oy), gap = od - o.r - b.r;
    if (gap < 110 && od > 1) { const k = (1 - Math.max(0, gap) / 110) * 2.2; ax += (ox / od) * k; ay += (oy / od) * k; ax += (-oy / od) * k * 0.6; ay += (ox / od) * k * 0.6; }
  }
  const l = Math.hypot(ax, ay) || 1;
  // close to the goal, ease off so they do not orbit it
  const m = Math.min(1, d / 60) * sk.aim;
  b.ax = (ax / l) * m; b.ay = (ay / l) * m;
}

function plan(w: World, b: Bot, sk: Skill) {
  const s = b.ai;
  if (!s.bankAt || s.bankAt < 1) s.bankAt = sk.bankAt * (0.75 + w.rng() * 0.5);
  const timed = w.duration > 0, left = w.timeLeft;
  const hungry = w.phase !== 'calm' && sk.aware > 0 && w.rng() < sk.aware;

  // nearest rival
  let near: Bot | null = null, nd = 1e9;
  for (const o of w.bots) { if (o === b) continue; const d = Math.hypot(o.x - b.x, o.y - b.y); if (d < nd) { nd = d; near = o; } }

  // 1. danger: a heavier rival closing in while we carry something worth saving
  if (near && b.carried > 10 && nd < 230 && near.mass > b.mass * 1.1 && w.rng() < sk.flee) {
    const rvx = near.vx - b.vx, rvy = near.vy - b.vy;
    const closing = -((near.x - b.x) * rvx + (near.y - b.y) * rvy) / (nd || 1);
    if (closing > 90) {
      if (sk.blast > 0 && b.blastCd <= 0 && nd < 190 && b.members.length > 6 && w.rng() < sk.blast) {
        b.fx = (near.x - b.x) / nd; b.fy = (near.y - b.y) / nd;
        w.blast(b);
        s.mode = MODE_FLEE; s.tx = b.x - (near.x - b.x); s.ty = b.y - (near.y - b.y);
        return;
      }
      s.mode = MODE_FLEE; s.tx = b.x - (near.x - b.x) * 2; s.ty = b.y - (near.y - b.y) * 2;
      return;
    }
  }

  // 1b. attack blast: a modest cluster, a fat target in a close, lined-up shot (the scrap can be picked back up)
  if (sk.atk > 0 && b.blastCd <= 0 && b.members.length >= 8 && b.carried < s.bankAt * 0.7 && w.rng() < sk.atk) {
    for (const o of w.bots) {
      if (o === b || o.invuln > 0 || o.carried < Math.max(55, b.carried * 2)) continue;
      const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy);
      if (d < 120 || d > 300) continue;
      if ((dx * b.fx + dy * b.fy) / d < 0.9) continue;
      b.fx = dx / d; b.fy = dy / d; w.blast(b);
      return;
    }
  }

  // 2. bank
  const full = b.carried >= s.bankAt || b.members.length >= 120;
  const lateBank = timed && left < 22 && b.carried > 5;
  const surgeBank = hungry && b.carried > 12;
  if (s.mode === MODE_BANK && b.carried > 2) { s.tx = 0; s.ty = 0; return; }
  if (full || lateBank || surgeBank) {
    s.mode = MODE_BANK; s.tx = 0; s.ty = 0;
    if (full) s.bankAt = sk.bankAt * (0.75 + w.rng() * 0.5);
    return;
  }

  // 3. hunt a rival who is carrying plenty (short bursts, then back to work)
  s.cd -= sk.replan;
  if (s.hunt > 0) {
    s.hunt -= sk.replan;
    const o = w.bots[s.target];
    if (o && Math.hypot(o.x - b.x, o.y - b.y) < 600) { s.mode = MODE_HUNT; s.tx = o.x + o.vx * 0.35; s.ty = o.y + o.vy * 0.35; return; }
    s.hunt = 0;
  }
  if (sk.aggr > 0 && s.cd <= 0 && b.carried < s.bankAt * 0.85 && w.rng() < sk.aggr) {
    let best: Bot | null = null, bs = 0;
    for (const o of w.bots) {
      if (o === b || o.invuln > 0) continue;
      const d = Math.hypot(o.x - b.x, o.y - b.y);
      if (d > 420 || o.carried < 25 || o.mass > b.mass * 1.6 + 0.5) continue;
      const sc = o.carried / (d + 120);
      if (sc > bs) { bs = sc; best = o; }
    }
    if (best) { s.mode = MODE_HUNT; s.target = best.id; s.hunt = 2.5; s.cd = 6 + w.rng() * 5; s.tx = best.x; s.ty = best.y; return; }
  }

  // 4. collect: the best-looking piece out of a handful of samples
  s.mode = MODE_COLLECT;
  let bx = 0, by = 0, bv = -1;
  for (let k = 0; k < sk.samples; k++) {
    const i = Math.floor(w.rng() * w.top);
    if (!w.alive[i] || w.own[i] >= 0) continue;
    const dx = w.X[i] - b.x, dy = w.Y[i] - b.y, d = Math.hypot(dx, dy);
    if (d > 1100) continue;
    // a feeding crusher is no place to browse
    if (w.phase === 'feed' && Math.hypot(w.X[i], w.Y[i]) < 700 && b.carried < 12) continue;
    const sc = w.val(i) ** 1.2 / (d + 90);
    if (sc > bv) { bv = sc; bx = w.X[i]; by = w.Y[i]; }
  }
  if (bv < 0) { const p = w.randPoint(w.wallR - 300, 100); bx = p.x; by = p.y; }
  s.tx = bx; s.ty = by;
  void SURGE;
}
