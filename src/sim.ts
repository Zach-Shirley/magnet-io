// Magnet.io simulation: pure logic, no DOM. A fixed step of 1/60 s.
export const COLLAPSE_R = 720;
export const ARENA = 1500;          // arena radius
export const CRUSH_R = 95;          // crusher body radius
export const MOUTH_R = 78;          // scrap inside this is eaten
export const MAXP = 3400;
export const MAX_CLUSTER = 150;
export const DT = 1 / 60;
export const hyp = (a: number, b: number) => Math.sqrt(a * a + b * b);
export const TIERS = [
  { r: 5.5, v: 1, p: 0.72 },
  { r: 8.5, v: 3, p: 0.24 },
  { r: 12.5, v: 8, p: 0.04 },
  { r: 10, v: 25, p: 0 },   // gold: never rolled, dropped by the world every so often
] as const;
export const SURGE = { calm: 32, warn: 4, feed: 7 };
export const BLAST_CD = 6.5;

export type Rng = () => number;
export function mulberry(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type EvKind = 'pick' | 'ram' | 'blast' | 'bank' | 'warn' | 'feed' | 'calm' | 'hit' | 'whip' | 'steal' | 'gold' | 'end';
export interface Ev { k: EvKind; x: number; y: number; b: number; v: number }

export interface Stats {
  banked: number; maxCarried: number; stolen: number; blastHits: number; rammed: number; surgeBanked: number; banks: number; blasts: number; lost: number; mode: number[];
}
export interface AiState { t: number; tx: number; ty: number; mode: number; noise: number; bankAt: number; target: number; cd: number; hunt: number }
export interface Bot {
  id: number; name: string; human: boolean; skill: number; skin: number;
  x: number; y: number; vx: number; vy: number;
  ax: number; ay: number;           // steering request, length 0..1
  fx: number; fy: number;           // facing (last non-zero aim)
  r: number; mass: number;
  members: number[]; carried: number; banked: number;
  blastCd: number; invuln: number;
  ramCd: Float32Array;
  stats: Stats; ai: AiState;
  rank: number;
}

export type Phase = 'calm' | 'warn' | 'feed';
export interface Obstacle { x: number; y: number; r: number }
export const MAPS = ['Scrapyard', 'Pillar Works', 'The Corral'];
export function mapObstacles(map: number): Obstacle[] {
  const o: Obstacle[] = [];
  if (map === 2) {
    // eight posts round the crusher: banking means finding a gate
    for (let k = 0; k < 8; k++) { const a = (Math.PI * 2 * k) / 8; o.push({ x: Math.cos(a) * 380, y: Math.sin(a) * 380, r: 28 }); }
    for (let k = 0; k < 8; k++) { const a = (Math.PI * 2 * k) / 8 + 0.39; o.push({ x: Math.cos(a) * 900, y: Math.sin(a) * 900, r: 50 }); }
    return o;
  }
  if (map !== 1) return o;
  for (let k = 0; k < 6; k++) { const a = (Math.PI * 2 * k) / 6 + 0.26; o.push({ x: Math.cos(a) * 520, y: Math.sin(a) * 520, r: 62 }); }
  for (let k = 0; k < 10; k++) { const a = (Math.PI * 2 * k) / 10; o.push({ x: Math.cos(a) * 1010, y: Math.sin(a) * 1010, r: 56 }); }
  return o;
}

export class World {
  t = 0; over = false; duration: number;
  bots: Bot[] = [];
  rng: Rng;
  X = new Float32Array(MAXP); Y = new Float32Array(MAXP); PX = new Float32Array(MAXP); PY = new Float32Array(MAXP);
  own = new Int16Array(MAXP).fill(-1); par = new Int16Array(MAXP).fill(-1);
  tier = new Uint8Array(MAXP); alive = new Uint8Array(MAXP); kids = new Uint8Array(MAXP);
  slot = new Int16Array(MAXP); lastOwner = new Int16Array(MAXP).fill(-1);
  lockOwner = new Int16Array(MAXP).fill(-1); lockT = new Float32Array(MAXP);
  hotOwner = new Int16Array(MAXP).fill(-1); hotT = new Float32Array(MAXP);
  hitT = new Float32Array(MAXP);
  top = 0; freeStack: number[] = []; freeCount = 0;
  phase: Phase = 'calm'; phaseT = 0;
  events: Ev[] = [];
  think: ((w: World, b: Bot, dt: number) => void) | null = null;
  freeTarget = 420;
  goldT = 12;
  wallR = ARENA;
  piles: { x: number; y: number }[] = [];
  static prof: Record<string, number> | null = null;
  private lbT = 0;
  // spatial grid of pieces
  private static CELL = 48;
  private gw = Math.ceil((ARENA * 2 + 100) / 48);
  private cellStart = new Int32Array(this.gw * this.gw + 1);
  private cellItems = new Int32Array(MAXP);
  private cellOf = new Int32Array(MAXP);
  private fill = new Int32Array(this.gw * this.gw);
  private hasOwned = new Uint8Array(this.gw * this.gw);

  obs: Obstacle[] = [];
  constructor(seed: number, duration: number, public map = 0, public collapse = false) {
    this.rng = mulberry(seed); this.obs = mapObstacles(map);
    this.duration = duration;
    for (let i = 0; i < 6; i++) this.piles.push(this.randPoint(ARENA - 200, 260));
  }

  get timeLeft() { return this.duration > 0 ? Math.max(0, this.duration - this.t) : Infinity; }
  get mult() { return this.phase === 'feed' ? 2 : this.wallR < ARENA - 1 ? 1.5 : 1; }

  // ───────────── setup
  addBot(name: string, human: boolean, skill: number, skin: number): Bot {
    const id = this.bots.length;
    const a = this.rng() * Math.PI * 2, d = 500 + this.rng() * 800;
    let sx = Math.cos(a) * d, sy = Math.sin(a) * d;
    for (const o of this.obs) if (hyp(sx - o.x, sy - o.y) < o.r + 60) { sx += (sx - o.x) * 0.8; sy += (sy - o.y) * 0.8; }
    const b: Bot = {
      id, name, human, skill, skin, x: sx, y: sy, vx: 0, vy: 0, ax: 0, ay: 0, fx: 1, fy: 0,
      r: 15, mass: 1, members: [], carried: 0, banked: 0, blastCd: 2, invuln: 2.5, ramCd: new Float32Array(64),
      stats: { banked: 0, maxCarried: 0, stolen: 0, blastHits: 0, rammed: 0, surgeBanked: 0, banks: 0, blasts: 0, lost: 0, mode: [0, 0, 0, 0] },
      ai: { t: 0, tx: 0, ty: 0, mode: 0, noise: 0, bankAt: 40, target: -1, cd: 0, hunt: 0 }, rank: 0,
    };
    this.bots.push(b);
    return b;
  }
  randPoint(maxR: number, minR = 0) {
    const a = this.rng() * Math.PI * 2, d = Math.sqrt(minR * minR + this.rng() * (maxR * maxR - minR * minR));
    return { x: Math.cos(a) * d, y: Math.sin(a) * d };
  }
  private newPiece(x: number, y: number, tier: number): number {
    const i = this.freeStack.length ? this.freeStack.pop()! : this.top < MAXP ? this.top++ : -1;
    if (i < 0) return -1;
    this.X[i] = this.PX[i] = x; this.Y[i] = this.PY[i] = y;
    this.own[i] = -1; this.par[i] = -1; this.tier[i] = tier; this.alive[i] = 1; this.kids[i] = 0;
    this.lastOwner[i] = -1; this.lockOwner[i] = -1; this.lockT[i] = 0; this.hotOwner[i] = -1; this.hotT[i] = 0; this.hitT[i] = 0;
    this.freeCount++;
    return i;
  }
  private kill(i: number) {
    if (!this.alive[i]) return;
    if (this.own[i] < 0) this.freeCount--;
    this.alive[i] = 0; this.own[i] = -1; this.freeStack.push(i);
  }
  private rollTier() {
    const u = this.rng();
    return u < TIERS[2].p ? 2 : u < TIERS[2].p + TIERS[1].p ? 1 : 0;
  }
  spawnFree(n: number) {
    for (let k = 0; k < n; k++) {
      let p: { x: number; y: number };
      if (this.rng() < 0.6) { const c = this.piles[Math.floor(this.rng() * this.piles.length)]; p = { x: c.x + (this.rng() - 0.5) * 340, y: c.y + (this.rng() - 0.5) * 340 }; }
      else p = this.randPoint(ARENA - 40, 160);
      if (hyp(p.x, p.y) > this.wallR - 30 || hyp(p.x, p.y) < CRUSH_R + 70) continue;
      this.newPiece(p.x, p.y, this.rollTier());
    }
  }
  fillArena() { for (let k = 0; k < 40 && this.freeCount < this.freeTarget; k++) this.spawnFree(this.freeTarget - this.freeCount); }

  /** Value of one piece */
  val(i: number) { return TIERS[this.tier[i]].v; }
  rad(i: number) { return TIERS[this.tier[i]].r; }

  // ───────────── attach / detach
  private attach(b: Bot, i: number, parent: number) {
    if (b.members.length >= MAX_CLUSTER) return false;
    this.freeCount--;
    this.own[i] = b.id; this.par[i] = parent; this.slot[i] = b.members.length; b.members.push(i);
    if (parent >= 0) this.kids[parent]++;
    b.carried += this.val(i);
    if (b.carried > b.stats.maxCarried) b.stats.maxCarried = b.carried;
    const lo = this.lastOwner[i];
    if (lo >= 0 && lo !== b.id) { b.stats.stolen++; this.events.push({ k: 'steal', x: this.X[i], y: this.Y[i], b: b.id, v: lo }); }
    this.events.push({ k: 'pick', x: this.X[i], y: this.Y[i], b: b.id, v: this.val(i) });
    this.hotT[i] = 0;
    return true;
  }
  /** Cut piece i loose from its owner and fling it. */
  detach(i: number, vx: number, vy: number, lock = 0.6) {
    const b = this.bots[this.own[i]];
    const par = this.par[i];
    // reparent its children
    for (const m of b.members) if (this.par[m] === i) { this.par[m] = par; if (par >= 0) this.kids[par]++; }
    if (par >= 0) this.kids[par]--;
    const s = this.slot[i], last = b.members.pop()!;
    if (last !== i) { b.members[s] = last; this.slot[last] = s; }
    b.carried -= this.val(i);
    this.own[i] = -1; this.par[i] = -1; this.kids[i] = 0; this.freeCount++;
    this.lastOwner[i] = b.id; this.lockOwner[i] = b.id; this.lockT[i] = lock;
    this.PX[i] = this.X[i] - vx * DT; this.PY[i] = this.Y[i] - vy * DT;
  }
  private knockOff(b: Bot, n: number, fromX: number, fromY: number, speed: number) {
    b.stats.lost += Math.min(n, b.members.length);
    for (let k = 0; k < n && b.members.length; k++) {
      // prefer an outer leaf: best of a few random picks
      let best = -1, bd = -1;
      for (let t = 0; t < 5; t++) {
        const m = b.members[Math.floor(this.rng() * b.members.length)];
        const d = hyp(this.X[m] - b.x, this.Y[m] - b.y) + (this.kids[m] === 0 ? 60 : 0);
        if (d > bd) { bd = d; best = m; }
      }
      const dx = this.X[best] - fromX, dy = this.Y[best] - fromY, l = hyp(dx, dy) || 1;
      const a = Math.atan2(dy, dx) + (this.rng() - 0.5) * 1.4, sp = speed * (0.6 + this.rng() * 0.8);
      this.detach(best, Math.cos(a) * sp + b.vx * 0.3, Math.sin(a) * sp + b.vy * 0.3);
      void l;
    }
  }

  // ───────────── actions
  blast(b: Bot): boolean {
    if (b.blastCd > 0) return false;
    b.blastCd = b.members.length ? BLAST_CD : 2;
    b.stats.blasts++;
    const fl = hyp(b.fx, b.fy) || 1, dx = b.fx / fl, dy = b.fy / fl, base = Math.atan2(dy, dx);
    for (const m of b.members.slice()) {
      const a = base + (this.rng() - 0.5) * 1.15, sp = 620 + this.rng() * 420;
      this.detach(m, Math.cos(a) * sp, Math.sin(a) * sp, 0.9);
      this.hotOwner[m] = b.id; this.hotT[m] = 1.5;
    }
    b.vx -= dx * 190; b.vy -= dy * 190;
    // the polarity flip also shoves everything close and in front of it
    for (const o of this.bots) {
      if (o === b) continue;
      const ox = o.x - b.x, oy = o.y - b.y, d = hyp(ox, oy);
      if (d < 300 && d > 1 && (ox * dx + oy * dy) / d > 0.35) { const f = (1 - d / 300) * 420 / o.mass; o.vx += (ox / d) * f; o.vy += (oy / d) * f; }
    }
    for (let i = 0; i < this.top; i++) {
      if (!this.alive[i] || this.own[i] >= 0 || this.hotOwner[i] === b.id && this.hotT[i] > 0) continue;
      const ox = this.X[i] - b.x, oy = this.Y[i] - b.y, d = hyp(ox, oy);
      if (d < 240 && d > 1) { const f = (1 - d / 240) * 520; this.PX[i] = this.X[i] - (ox / d) * f * DT; this.PY[i] = this.Y[i] - (oy / d) * f * DT; }
    }
    this.events.push({ k: 'blast', x: b.x, y: b.y, b: b.id, v: Math.atan2(dy, dx) });
    return true;
  }

  // ───────────── the step
  step(dt = DT) {
    if (this.over) return;
    this.t += dt;
    this.updatePhase(dt);
    for (const b of this.bots) {
      b.blastCd = Math.max(0, b.blastCd - dt); b.invuln = Math.max(0, b.invuln - dt);
      for (let k = 0; k < b.ramCd.length; k++) if (b.ramCd[k] > 0) b.ramCd[k] -= dt;
      if (!b.human && this.think) this.think(this, b, dt);
      this.moveBot(b, dt);
    }
    const P = World.prof; let t0 = P ? performance.now() : 0; const lap = (k: string) => { if (P) { const n = performance.now(); P[k] = (P[k] || 0) + n - t0; t0 = n; } };
    lap('bots');
    this.buildGrid(); lap('grid');
    this.integratePieces(dt); lap('integrate');
    this.pullAndAttach(); lap('pull');
    this.ropes(); this.separate(); lap('constrain');
    this.contacts(); lap('contacts');
    this.botCollisions(); lap('botcol');
    this.crusher(dt); lap('crusher');
    if (this.collapse && this.duration > 0) { const p = Math.min(1, Math.max(0, (75 - (this.duration - this.t)) / 60)); this.wallR = ARENA - (ARENA - COLLAPSE_R) * p; this.freeTarget = Math.round(420 - 200 * p); }
    // refill the yard
    if ((this.goldT -= dt) <= 0) {
      this.goldT = 13;
      let gold = 0; for (let i = 0; i < this.top; i++) if (this.alive[i] && this.own[i] < 0 && this.tier[i] === 3) gold++;
      if (gold < 3) {
        const p = this.randPoint(this.wallR - 260, 220);
        if (!this.obs.some(o => hyp(p.x - o.x, p.y - o.y) < o.r + 40)) { this.newPiece(p.x, p.y, 3); this.events.push({ k: 'gold', x: p.x, y: p.y, b: -1, v: 0 }); }
      }
    }
    if (this.freeCount < this.freeTarget) this.spawnFree(Math.min(10, this.freeTarget - this.freeCount));
    if ((this.lbT -= dt) <= 0) { this.lbT = 0.25; this.rankBots(); }
    if (this.duration > 0 && this.t >= this.duration) { this.over = true; this.rankBots(); this.events.push({ k: 'end', x: 0, y: 0, b: -1, v: 0 }); }
  }

  private updatePhase(dt: number) {
    this.phaseT += dt;
    if (this.phase === 'calm' && this.phaseT >= SURGE.calm) { this.phase = 'warn'; this.phaseT = 0; this.events.push({ k: 'warn', x: 0, y: 0, b: -1, v: 0 }); }
    else if (this.phase === 'warn' && this.phaseT >= SURGE.warn) { this.phase = 'feed'; this.phaseT = 0; this.events.push({ k: 'feed', x: 0, y: 0, b: -1, v: 0 }); }
    else if (this.phase === 'feed' && this.phaseT >= SURGE.feed) {
      this.phase = 'calm'; this.phaseT = 0; this.events.push({ k: 'calm', x: 0, y: 0, b: -1, v: 0 });
      for (let k = 0; k < 2; k++) this.piles[Math.floor(this.rng() * this.piles.length)] = this.randPoint(ARENA - 200, 260);
    }
  }

  rankBots() {
    const s = this.bots.slice().sort((a, b) => b.banked - a.banked || b.carried - a.carried);
    s.forEach((b, i) => (b.rank = i + 1));
    return s;
  }

  private moveBot(b: Bot, dt: number) {
    const carried = b.carried;
    b.mass = 1 + carried / 60;
    const tr = 15 + 2.3 * Math.sqrt(carried);
    b.r += (tr - b.r) * Math.min(1, dt * 4);
    const al = hyp(b.ax, b.ay);
    if (al > 0.05) { b.fx = b.ax / al; b.fy = b.ay / al; }
    const maxSp = 340 / Math.sqrt(1 + carried / 150);
    const acc = 1500 / Math.pow(b.mass, 0.7);
    const m = Math.min(1, al);
    b.vx += (al > 0.01 ? (b.ax / al) * m : 0) * acc * dt;
    b.vy += (al > 0.01 ? (b.ay / al) * m : 0) * acc * dt;
    const drag = Math.pow(0.93, dt * 60 / 3) ; // gentle drag
    b.vx *= drag; b.vy *= drag;
    // the crusher drags on everything when it is feeding
    const d0 = hyp(b.x, b.y) || 1;
    if (this.phase === 'feed' && d0 < 760) { const f = (1 - d0 / 760) * 1050 / Math.pow(b.mass, 0.5); b.vx -= (b.x / d0) * f * dt; b.vy -= (b.y / d0) * f * dt; }
    else if (d0 < 260) { const f = (1 - d0 / 260) * 260; b.vx -= (b.x / d0) * f * dt; b.vy -= (b.y / d0) * f * dt; }
    const sp = hyp(b.vx, b.vy);
    const cap = (this.phase === 'feed' ? maxSp * 1.5 : maxSp * 1.12) * Math.max(0.35, Math.min(1, al > 0.01 ? m : 1));
    if (sp > cap) { b.vx *= cap / sp; b.vy *= cap / sp; }
    b.x += b.vx * dt; b.y += b.vy * dt;
    for (const o of this.obs) {
      const dx = b.x - o.x, dy = b.y - o.y, dd = hyp(dx, dy), min = o.r + b.r;
      if (dd < min && dd > 0.01) { const nx = dx / dd, ny = dy / dd; b.x = o.x + nx * min; b.y = o.y + ny * min; const vn = b.vx * nx + b.vy * ny; if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vy -= 1.6 * vn * ny; } }
    }
    const d = hyp(b.x, b.y), lim = this.wallR - b.r - 6;
    if (d > lim) { const nx = b.x / d, ny = b.y / d; b.x = nx * lim; b.y = ny * lim; const vn = b.vx * nx + b.vy * ny; if (vn > 0) { b.vx -= 1.5 * vn * nx; b.vy -= 1.5 * vn * ny; } }
  }

  private buildGrid() {
    const G = this.gw, C = World.CELL, off = ARENA + 50;
    this.fill.fill(0); this.hasOwned.fill(0);
    for (let i = 0; i < this.top; i++) {
      if (!this.alive[i]) { this.cellOf[i] = -1; continue; }
      const cx = Math.min(G - 1, Math.max(0, ((this.X[i] + off) / C) | 0)), cy = Math.min(G - 1, Math.max(0, ((this.Y[i] + off) / C) | 0));
      const c = cy * G + cx; this.cellOf[i] = c; this.fill[c]++; if (this.own[i] >= 0) this.hasOwned[c] = 1;
    }
    let s = 0;
    for (let c = 0; c < G * G; c++) { this.cellStart[c] = s; s += this.fill[c]; this.fill[c] = 0; }
    this.cellStart[G * G] = s;
    for (let i = 0; i < this.top; i++) { const c = this.cellOf[i]; if (c >= 0) this.cellItems[this.cellStart[c] + this.fill[c]++] = i; }
  }

  private integratePieces(dt: number) {
    const dt2 = dt * dt;
    for (let i = 0; i < this.top; i++) {
      if (!this.alive[i]) continue;
      let vx = (this.X[i] - this.PX[i]), vy = (this.Y[i] - this.PY[i]);
      const o = this.own[i];
      const damp = o >= 0 ? 0.975 : 0.965;
      vx *= damp; vy *= damp;
      let ax = 0, ay = 0;
      const d = hyp(this.X[i], this.Y[i]) || 1;
      if (this.phase === 'feed' && d < 760) { const f = (1 - d / 760) * 1500; ax -= (this.X[i] / d) * f; ay -= (this.Y[i] / d) * f; }
      else if (o < 0 && d < 300) { const f = (1 - d / 300) * 500; ax -= (this.X[i] / d) * f; ay -= (this.Y[i] / d) * f; }
      if (this.lockT[i] > 0) this.lockT[i] -= dt;
      if (this.hotT[i] > 0) this.hotT[i] -= dt;
      if (this.hitT[i] > 0) this.hitT[i] -= dt;
      if (o < 0 && ax === 0 && ay === 0 && vx * vx + vy * vy < 0.0004) { this.PX[i] = this.X[i]; this.PY[i] = this.Y[i]; continue; }
      this.PX[i] = this.X[i]; this.PY[i] = this.Y[i];
      this.X[i] += vx + ax * dt2; this.Y[i] += vy + ay * dt2;
    }
  }

  private pullAndAttach() {
    const G = this.gw, C = World.CELL, off = ARENA + 50;
    for (const b of this.bots) {
      const pr = 55 + b.r * 2.8;
      const cx0 = Math.max(0, ((b.x - pr + off) / C) | 0), cx1 = Math.min(G - 1, ((b.x + pr + off) / C) | 0);
      const cy0 = Math.max(0, ((b.y - pr + off) / C) | 0), cy1 = Math.min(G - 1, ((b.y + pr + off) / C) | 0);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        const c = cy * G + cx;
        for (let k = this.cellStart[c]; k < this.cellStart[c + 1]; k++) {
          const i = this.cellItems[k];
          if (this.own[i] >= 0) continue;
          if (this.lockT[i] > 0 && this.lockOwner[i] === b.id) continue;
          const dx = b.x - this.X[i], dy = b.y - this.Y[i], d = hyp(dx, dy);
          if (d >= pr) continue;
          if (d < b.r + this.rad(i) + 2) { if (this.attach(b, i, -1)) continue; }
          // pull: stronger the closer it is; a hot (flung) piece ignores its shooter's pull
          const f = Math.pow(1 - d / pr, 1.2) * 2300 * DT * DT;
          this.X[i] += (dx / d) * f; this.Y[i] += (dy / d) * f;
        }
      }
    }
  }

  private ropes() {
    for (let i = 0; i < this.top; i++) {
      const o = this.own[i];
      if (o < 0 || !this.alive[i]) continue;
      const b = this.bots[o], ri = this.rad(i), p = this.par[i];
      let px: number, py: number, rp: number;
      if (p >= 0) { px = this.X[p]; py = this.Y[p]; rp = this.rad(p); } else { px = b.x; py = b.y; rp = b.r; }
      let dx = this.X[i] - px, dy = this.Y[i] - py, d = hyp(dx, dy) || 0.001;
      const rope = ri + rp + (p >= 0 ? 9 : 16);
      if (d > rope) {
        const e = d - rope, nx = dx / d, ny = dy / d;
        if (p >= 0) { this.X[i] -= nx * e * 0.5; this.Y[i] -= ny * e * 0.5; this.X[p] += nx * e * 0.5; this.Y[p] += ny * e * 0.5; }
        else { this.X[i] -= nx * e * 0.9; this.Y[i] -= ny * e * 0.9; b.x += nx * e * 0.004; b.y += ny * e * 0.004; b.vx += nx * e * 0.03; b.vy += ny * e * 0.03; }
      }
      dx = this.X[i] - b.x; dy = this.Y[i] - b.y; d = hyp(dx, dy) || 0.001;
      const min = b.r + ri;
      if (d < min) { this.X[i] += (dx / d) * (min - d); this.Y[i] += (dy / d) * (min - d); }
    }
  }

  private separate() {
    const G = this.gw;
    for (let i = 0; i < this.top; i++) {
      if (!this.alive[i]) continue;
      const c = this.cellOf[i]; if (c < 0) continue;
      const free = this.own[i] < 0, cx = c % G, cy = (c / G) | 0, ri = this.rad(i);
      for (let yy = Math.max(0, cy - 1); yy <= Math.min(G - 1, cy + 1); yy++) for (let xx = Math.max(0, cx - 1); xx <= Math.min(G - 1, cx + 1); xx++) {
        const cc = yy * G + xx;
        if (free && !this.hasOwned[cc]) continue;
        for (let k = this.cellStart[cc]; k < this.cellStart[cc + 1]; k++) {
          const j = this.cellItems[k];
          if (j <= i || !this.alive[j]) continue;
          if (free && this.own[j] < 0) continue;
          const dx = this.X[j] - this.X[i], dy = this.Y[j] - this.Y[i], rr = ri + this.rad(j);
          if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr || d2 < 1e-6) continue;
          const d = Math.sqrt(d2), e = (rr - d) * 0.45, nx = dx / d, ny = dy / d;
          this.X[i] -= nx * e; this.Y[i] -= ny * e; this.X[j] += nx * e; this.Y[j] += ny * e;
        }
      }
      const d = hyp(this.X[i], this.Y[i]);
      if (d > this.wallR - 8) { const k = (this.wallR - 8) / d; this.X[i] *= k; this.Y[i] *= k; }
      for (const o of this.obs) {
        const dx = this.X[i] - o.x, dy = this.Y[i] - o.y;
        if (dx > o.r + 20 || dx < -o.r - 20 || dy > o.r + 20 || dy < -o.r - 20) continue;
        const dd = hyp(dx, dy), min = o.r + ri;
        if (dd < min && dd > 0.01) { this.X[i] = o.x + (dx / dd) * min; this.Y[i] = o.y + (dy / dd) * min; }
      }
    }
  }

  /** Free pieces touching a cluster stick to it; flung pieces and swung clusters hit rivals. */
  private contacts() {
    const G = this.gw;
    for (let i = 0; i < this.top; i++) {
      if (!this.alive[i]) continue;
      const o = this.own[i];
      if (o < 0) {
        const c = this.cellOf[i], cx = c % G, cy = (c / G) | 0, ri = this.rad(i);
        let done = false;
        for (let yy = Math.max(0, cy - 1); yy <= Math.min(G - 1, cy + 1) && !done; yy++) for (let xx = Math.max(0, cx - 1); xx <= Math.min(G - 1, cx + 1) && !done; xx++) {
          const cc = yy * G + xx;
          if (!this.hasOwned[cc]) continue;
          for (let k = this.cellStart[cc]; k < this.cellStart[cc + 1]; k++) {
            const j = this.cellItems[k], oj = this.own[j];
            if (oj < 0 || !this.alive[j]) continue;
            if (this.lockT[i] > 0 && this.lockOwner[i] === oj) continue;
            const dx = this.X[j] - this.X[i], dy = this.Y[j] - this.Y[i], rr = ri + this.rad(j) + 1.5;
            if (dx * dx + dy * dy < rr * rr) {
              if (this.hotT[i] > 0) { if (oj !== this.hotOwner[i] && this.bots[oj].invuln <= 0) { this.hotStrike(i, this.bots[oj]); done = true; break; } continue; }
              if (this.attach(this.bots[oj], i, j)) { done = true; break; }
            }
          }
        }
        // a flung piece that reaches a rival's core
        if (!done && this.hotT[i] > 0) this.hotHit(i);
      } else {
        const sx = this.X[i] - this.PX[i], sy = this.Y[i] - this.PY[i];
        if (sx * sx + sy * sy > 5.6 * 5.6 && this.hitT[i] <= 0) this.whip(i, sx / DT, sy / DT);
      }
    }
  }
  private hotHit(i: number) {
    for (const v of this.bots) {
      if (v.id === this.hotOwner[i] || v.invuln > 0) continue;
      if (hyp(v.x - this.X[i], v.y - this.Y[i]) < v.r + this.rad(i)) { this.hotStrike(i, v); return; }
    }
  }
  /** A flung piece lands on a rival: it knocks scrap off them and is spent. */
  private hotStrike(i: number, v: Bot) {
    const sh = this.bots[this.hotOwner[i]];
    if (v.ramCd[sh.id] > 0) return; // one volley only hurts so much
    v.ramCd[sh.id] = 0.4;
    const n = 2 + Math.floor(Math.sqrt(v.members.length) * 0.45);
    const sx = (this.X[i] - this.PX[i]) / DT, sy = (this.Y[i] - this.PY[i]) / DT;
    this.knockOff(v, n, this.X[i] - sx * 0.05, this.Y[i] - sy * 0.05, 330);
    v.vx += sx * 0.22 / v.mass; v.vy += sy * 0.22 / v.mass;
    this.hotT[i] = 0; sh.stats.blastHits++;
    this.events.push({ k: 'hit', x: v.x, y: v.y, b: sh.id, v: v.id });
  }
  private whip(i: number, vx: number, vy: number) {
    const o = this.own[i];
    for (const v of this.bots) {
      if (v.id === o || v.invuln > 0) continue;
      if (hyp(v.x - this.X[i], v.y - this.Y[i]) < v.r + this.rad(i)) {
        const rel = hyp(vx - v.vx, vy - v.vy);
        if (rel < 340) return;
        this.hitT[i] = 0.6;
        this.knockOff(v, 1 + (rel > 520 ? 1 : 0), this.X[i], this.Y[i], 260);
        v.vx += vx * 0.08 / v.mass; v.vy += vy * 0.08 / v.mass;
        this.bots[o].stats.rammed++;
        this.events.push({ k: 'whip', x: this.X[i], y: this.Y[i], b: o, v: v.id });
        return;
      }
    }
  }

  private botCollisions() {
    const B = this.bots;
    for (let a = 0; a < B.length; a++) for (let c = a + 1; c < B.length; c++) {
      const p = B[a], q = B[c];
      const dx = q.x - p.x, dy = q.y - p.y, rr = p.r + q.r;
      if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      // separate by mass
      const tm = p.mass + q.mass, pen = rr - d;
      p.x -= nx * pen * (q.mass / tm); p.y -= ny * pen * (q.mass / tm);
      q.x += nx * pen * (p.mass / tm); q.y += ny * pen * (p.mass / tm);
      const pin = p.vx * nx + p.vy * ny, qin = -(q.vx * nx + q.vy * ny);
      const closing = pin + qin;
      if (closing > 0) {
        // elastic-ish exchange along the normal
        const rel = (p.vx - q.vx) * nx + (p.vy - q.vy) * ny, j = 1.55 * rel / (1 / p.mass + 1 / q.mass);
        p.vx -= (j / p.mass) * nx; p.vy -= (j / p.mass) * ny; q.vx += (j / q.mass) * nx; q.vy += (j / q.mass) * ny;
      }
      if (closing > 150 && p.ramCd[q.id] <= 0 && p.invuln <= 0 && q.invuln <= 0) {
        p.ramCd[q.id] = q.ramCd[p.id] = 0.9;
        // whoever was driving harder into the other wins the exchange
        const pm = Math.max(0, pin) * p.mass, qm = Math.max(0, qin) * q.mass;
        const [w, l] = pm >= qm ? [p, q] : [q, p];
        const ratio = Math.min(1, (pm >= qm ? qm / (pm + 1) : pm / (qm + 1)));
        const lose = Math.min(l.members.length, Math.round((closing / 150) * Math.sqrt(l.members.length + 1) * 0.32 * (1 - ratio * 0.5)));
        const back = Math.round(lose * 0.2);
        const fx = (p.x + q.x) / 2, fy = (p.y + q.y) / 2;
        this.knockOff(l, lose, fx, fy, 300 + closing * 0.6);
        this.knockOff(w, back, fx, fy, 260);
        w.stats.rammed += lose;
        this.events.push({ k: 'ram', x: fx, y: fy, b: w.id, v: lose });
      }
    }
  }

  private crusher(dt: number) {
    const mult = this.mult;
    // free scrap that reaches the mouth is simply eaten
    for (let i = 0; i < this.top; i++) {
      if (!this.alive[i] || this.own[i] >= 0) continue;
      if (this.X[i] * this.X[i] + this.Y[i] * this.Y[i] < MOUTH_R * MOUTH_R) this.kill(i);
    }
    for (const b of this.bots) {
      const d = hyp(b.x, b.y);
      if (d > 260 || !b.members.length) continue;
      const feeding = d < CRUSH_R + b.r + 30;
      for (const m of b.members.slice()) {
        if (feeding) { // reel the cluster in
          const md = hyp(this.X[m], this.Y[m]) || 1, f = 2200 * dt * dt;
          this.X[m] -= (this.X[m] / md) * f; this.Y[m] -= (this.Y[m] / md) * f;
        }
        if (this.X[m] * this.X[m] + this.Y[m] * this.Y[m] < MOUTH_R * MOUTH_R) {
          const v = this.val(m) * mult * (1 + Math.min(0.75, b.carried / 220));
          // unlink and bank it
          const par = this.par[m];
          for (const k of b.members) if (this.par[k] === m) { this.par[k] = par; if (par >= 0) this.kids[par]++; }
          if (par >= 0) this.kids[par]--;
          const s = this.slot[m], last = b.members.pop()!;
          if (last !== m) { b.members[s] = last; this.slot[last] = s; }
          b.carried -= this.val(m);
          this.kill(m);
          b.banked += v; b.stats.banked += v; b.stats.banks++;
          if (this.phase === 'feed') b.stats.surgeBanked += v;
          this.events.push({ k: 'bank', x: this.X[m], y: this.Y[m], b: b.id, v });
        }
      }
    }
  }
}
