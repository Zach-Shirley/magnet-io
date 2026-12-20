import { World, ARENA, CRUSH_R, MOUTH_R, TIERS, SURGE, BLAST_CD, type Bot, type Ev } from './sim';
import { SKINS } from './meta';

interface Part { x: number; y: number; vx: number; vy: number; life: number; max: number; col: string; size: number; ring: boolean }
export interface Cam { x: number; y: number; zoom: number }
export interface Hud { stickX: number; stickY: number; stickBase: { x: number; y: number } | null; stickAt: { x: number; y: number } | null }

const sprites = new Map<string, HTMLCanvasElement>();
/** Drop every cached sprite (after a lost canvas context). */
export function clearSprites() { sprites.clear(); }
function cached(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  let c = sprites.get(key);
  if (c) return c;
  c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h);
  draw(c.getContext('2d')!);
  sprites.set(key, c);
  return c;
}
const SS = 1.5; // sprite supersampling
function obstacleSprite(r: number) {
  const half = r + 8;
  return cached('o' + r, half * 2 * SS, half * 2 * SS, g => {
    g.translate(half * SS, half * SS); g.scale(SS, SS);
    const og = g.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    og.addColorStop(0, '#8a94ab'); og.addColorStop(0.7, '#4d5568'); og.addColorStop(1, '#262b38');
    g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = og; g.fill();
    g.lineWidth = 7; g.setLineDash([14, 14]); g.strokeStyle = '#d99a1c'; g.stroke(); g.setLineDash([]);
    g.beginPath(); g.arc(0, 0, r * 0.3, 0, 7); g.fillStyle = 'rgba(15,18,26,0.55)'; g.fill();
  });
}
function crusherSprite(state: number) {
  const half = CRUSH_R + 6, feed = state === 2;
  return cached('crush' + state, half * 2 * SS, half * 2 * SS, g => {
    g.translate(half * SS, half * SS); g.scale(SS, SS);
    const body = g.createRadialGradient(0, 0, 10, 0, 0, CRUSH_R);
    body.addColorStop(0, '#05060a'); body.addColorStop(0.82, '#0c0e15'); body.addColorStop(1, feed ? '#ff7a4d' : '#3c4358');
    g.fillStyle = body; g.beginPath(); g.arc(0, 0, CRUSH_R, 0, 7); g.fill();
    g.lineWidth = 5; g.strokeStyle = feed ? '#ffb27a' : state === 1 ? '#ff8a5c' : '#6b748b'; g.beginPath(); g.arc(0, 0, MOUTH_R, 0, 7); g.stroke();
  });
}
function feedGlowSprite() {
  return cached('feedglow', 256, 256, g => {
    const g2 = g.createRadialGradient(128, 128, 128 * (CRUSH_R / 760), 128, 128, 128);
    g2.addColorStop(0, 'rgba(255,90,60,0.28)'); g2.addColorStop(1, 'rgba(255,90,60,0)');
    g.fillStyle = g2; g.fillRect(0, 0, 256, 256);
  });
}
function coreSprite(skin: number, rb: number) {
  const sk = SKINS[skin], half = rb + 9;
  return cached('c' + skin + ':' + rb, half * 2 * SS, half * 2 * SS, g => {
    g.translate(half * SS, half * SS); g.scale(SS, SS);
    g.beginPath(); g.arc(0, 0, rb + 7, 0, 7); g.fillStyle = sk.glow; g.globalAlpha = 0.16; g.fill(); g.globalAlpha = 1;
    const gr = g.createRadialGradient(-rb * 0.3, -rb * 0.35, rb * 0.1, 0, 0, rb);
    gr.addColorStop(0, sk.b); gr.addColorStop(0.55, sk.a); gr.addColorStop(1, '#10131c');
    g.beginPath(); g.arc(0, 0, rb, 0, 7); g.fillStyle = gr; g.fill();
    g.lineWidth = 2.4; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.stroke();
  });
}
function sprite(tier: number, skin: number): HTMLCanvasElement {
  const key = tier + ':' + skin;
  let c = sprites.get(key);
  if (c) return c;
  const r = TIERS[tier].r, S = Math.ceil(r * 2 * 3 + 8);
  c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.translate(S / 2, S / 2); g.scale(3, 3);
  const rim = tier === 3 ? '#c98a10' : skin < 0 ? '#8895a6' : SKINS[skin].a, hi = tier === 3 ? '#ffe9a0' : skin < 0 ? '#d7dee8' : SKINS[skin].b;
  // a hex nut: rim colour, steel face, dark hole
  g.beginPath();
  for (let k = 0; k < 6; k++) { const a = (Math.PI / 3) * k + 0.3; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath();
  const gr = g.createLinearGradient(-r, -r, r, r); gr.addColorStop(0, hi); gr.addColorStop(1, rim);
  g.fillStyle = gr; g.fill(); g.lineWidth = 0.9; g.strokeStyle = 'rgba(0,0,0,0.45)'; g.stroke();
  g.beginPath(); g.arc(0, 0, r * 0.38, 0, 7); g.fillStyle = 'rgba(8,10,16,0.85)'; g.fill();
  if (tier >= 2) { g.beginPath(); g.arc(0, 0, r * 0.7, 0, 7); g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,0.6)'; g.stroke(); }
  sprites.set(key, c);
  return c;
}

export class Renderer {
  ctx: CanvasRenderingContext2D;
  w = 0; h = 0; dpr = 1; scale = 1;
  parts: Part[] = [];
  shake = 0;
  flash = 0;
  frameMs = 16;
  constructor(public canvas: HTMLCanvasElement) { this.ctx = canvas.getContext('2d', { alpha: false })!; }

  private vig: HTMLCanvasElement | null = null; private vigKey = '';
  private vignette(W: number, H: number) {
    const key = W + 'x' + H;
    if (this.vig && this.vigKey === key) return this.vig;
    const k = 0.25, c = document.createElement('canvas'); c.width = Math.max(2, Math.round(W * k)); c.height = Math.max(2, Math.round(H * k));
    const g = c.getContext('2d')!, w = c.width, h = c.height;
    const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    v.addColorStop(0, 'rgba(255,70,40,0)'); v.addColorStop(1, 'rgba(255,70,40,0.22)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
    this.vig = c; this.vigKey = key; return c;
  }
  reset() { clearSprites(); this.vig = null; this.vigKey = ''; }
  resize(cssW: number, cssH: number, dpr: number) {
    this.dpr = dpr; this.w = cssW; this.h = cssH;
    this.canvas.width = Math.round(cssW * dpr); this.canvas.height = Math.round(cssH * dpr);
  }

  /** React to what the sim reports this frame. */
  fx(evs: Ev[], me: Bot | null, w: World, low: boolean) {
    for (const e of evs) {
      const mine = me && (e.b === me.id || (e.k === 'hit' && e.v === me.id));
      switch (e.k) {
        case 'ram': this.burst(e.x, e.y, '#ffd27a', Math.min(14, 4 + e.v), 220, low); if (mine) this.shake = Math.max(this.shake, 6 + Math.min(8, e.v)); break;
        case 'whip': this.burst(e.x, e.y, '#ffffff', 5, 160, low); if (mine) this.shake = Math.max(this.shake, 3); break;
        case 'hit': this.burst(e.x, e.y, '#ff6a3d', 12, 280, low); if (mine) this.shake = Math.max(this.shake, 8); break;
        case 'blast': this.ring(e.x, e.y, SKINS[w.bots[e.b].skin].glow, 300, true); this.burst(e.x, e.y, SKINS[w.bots[e.b].skin].b, 16, 380, low); if (mine) this.shake = Math.max(this.shake, 9); break;
        case 'bank': if (!low || Math.random() < 0.4) this.burst(e.x, e.y, '#ffe27a', 2, 120, low); break;
        case 'feed': this.flash = 1; this.shake = Math.max(this.shake, 6); break;
        case 'pick': if (e.v >= 25) this.burst(e.x, e.y, '#ffd65a', 10, 200, low); else if (mine && !low) this.burst(e.x, e.y, '#ffffff', 1, 60, low); break;
        case 'gold': this.ring(e.x, e.y, '#ffd65a', 260, true); break;
        default: break;
      }
    }
  }
  burst(x: number, y: number, col: string, n: number, sp: number, low: boolean) {
    if (this.parts.length > (low ? 140 : 360)) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 7, s = sp * (0.3 + Math.random() * 0.7);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5 + Math.random() * 0.4, max: 0.9, col, size: 2 + Math.random() * 2.5, ring: false });
    }
  }
  ring(x: number, y: number, col: string, size: number, ring = true) { this.parts.push({ x, y, vx: 0, vy: 0, life: 0.45, max: 0.45, col, size, ring }); }

  draw(w: World, cam: Cam, me: Bot | null, hud: Hud | null, dt: number, low: boolean) {
    const g = this.ctx, W = this.w, H = this.h, z = cam.zoom, dpr = this.dpr;
    this.shake *= Math.pow(0.001, dt); if (this.shake < 0.3) this.shake = 0;
    const sx = this.shake ? (Math.random() - 0.5) * this.shake : 0, sy = this.shake ? (Math.random() - 0.5) * this.shake : 0;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#121520'; g.fillRect(0, 0, W, H);
    g.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - cam.x * z + sx), dpr * (H / 2 - cam.y * z + sy));
    const vw = W / z / 2 + 40, vh = H / z / 2 + 40;
    const x0 = cam.x - vw, x1 = cam.x + vw, y0 = cam.y - vh, y1 = cam.y + vh;

    // floor: flat colours and thin lines only (gradients over a whole phone screen are slow to rasterise)
    g.lineWidth = 1.5 / z * 0.8 + 0.5; g.strokeStyle = 'rgba(160,190,230,0.05)'; g.beginPath();
    const gs = 120;
    for (let x = Math.floor(x0 / gs) * gs; x <= x1; x += gs) { g.moveTo(x, y0); g.lineTo(x, y1); }
    for (let y = Math.floor(y0 / gs) * gs; y <= y1; y += gs) { g.moveTo(x0, y); g.lineTo(x1, y); }
    g.stroke();
    // darken everything outside the wall (also hides the grid there)
    const cd = Math.hypot(cam.x, cam.y);
    const RAD = w.wallR;
    if (cd + Math.hypot(vw, vh) > RAD) {
      g.beginPath(); g.rect(x0 - 50, y0 - 50, x1 - x0 + 100, y1 - y0 + 100); g.arc(0, 0, RAD, 0, Math.PI * 2, true);
      g.fillStyle = '#05070b'; g.fill('evenodd');
    }
    // wall: hazard stripes, only the stretch that can be on screen
    const diag = Math.hypot(vw, vh);
    if (cd + diag > RAD - 20) {
      const a0 = Math.atan2(cam.y, cam.x), span = cd + diag > RAD * 1.2 ? Math.PI : Math.min(Math.PI, Math.asin(Math.min(1, (diag + 40) / RAD)) + 0.15);
      // hazard stripes as short solid arcs (no dashed strokes)
      const da = 34 / (RAD + 8), i0 = Math.floor((a0 - span) / da / 2) * 2, i1 = Math.ceil((a0 + span) / da), rr = RAD + 8;
      g.lineWidth = 16;
      for (let pass = 0; pass < 2; pass++) {
        g.strokeStyle = pass ? '#14161d' : '#d99a1c'; g.beginPath();
        for (let i = i0 + pass; i < i1; i += 2) { g.moveTo(Math.cos(i * da) * rr, Math.sin(i * da) * rr); g.arc(0, 0, rr, i * da, (i + 1) * da); }
        g.stroke();
      }
    }

    this.crusher(g, w, z, x0, x1, y0, y1);
    for (const o of w.obs) {
      if (o.x + o.r < x0 || o.x - o.r > x1 || o.y + o.r < y0 || o.y - o.r > y1) continue;
      const half = o.r + 8; g.drawImage(obstacleSprite(o.r), o.x - half, o.y - half, half * 2, half * 2);
    }

    // The Corral: mark the gates in the fence
    if (w.map === 2 && !(x1 < -460 || x0 > 460 || y1 < -460 || y0 > 460)) {
      g.beginPath(); g.arc(0, 0, 380, 0, 7); g.strokeStyle = 'rgba(255,176,46,0.14)'; g.lineWidth = 3; g.stroke();
      g.fillStyle = 'rgba(255,176,46,0.75)';
      for (let k = 0; k < 8; k++) {
        const a = ((k + 0.5) * Math.PI * 2) / 8;
        g.save(); g.translate(Math.cos(a) * 380, Math.sin(a) * 380); g.rotate(a + Math.PI);
        g.beginPath(); g.moveTo(24, 0); g.lineTo(-14, -19); g.lineTo(-6, 0); g.lineTo(-14, 19); g.closePath(); g.fill();
        g.restore();
      }
    }
    // free scrap
    const free = sprite;
    for (let i = 0; i < w.top; i++) {
      if (!w.alive[i] || w.own[i] >= 0) continue;
      const x = w.X[i], y = w.Y[i];
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const t = w.tier[i], r = TIERS[t].r, s = free(t, w.hotT[i] > 0 ? w.hotOwner[i] >= 0 ? w.bots[w.hotOwner[i]].skin : -1 : -1);
      const d = (r * 2 + 2.7) * 1.25;
      g.drawImage(s, x - d / 2, y - d / 2, d, d);
      if (t === 3) { g.beginPath(); g.arc(x, y, r + 7 + Math.sin(performance.now() / 220 + x) * 2.5, 0, 7); g.strokeStyle = 'rgba(255,214,90,0.55)'; g.lineWidth = 2.5; g.stroke(); }
    }
    // clusters: chains first, then pieces
    for (const b of w.bots) {
      if (!b.members.length) continue;
      if (b.x < x0 - 260 || b.x > x1 + 260 || b.y < y0 - 260 || b.y > y1 + 260) continue;
      const sk = SKINS[b.skin];
      g.beginPath();
      for (const m of b.members) {
        const p = w.par[m];
        g.moveTo(w.X[m], w.Y[m]);
        if (p >= 0) g.lineTo(w.X[p], w.Y[p]); else g.lineTo(b.x, b.y);
      }
      g.strokeStyle = sk.glow; g.globalAlpha = 0.35; g.lineWidth = 2.2; g.stroke(); g.globalAlpha = 1;
      for (const m of b.members) {
        const x = w.X[m], y = w.Y[m];
        const t = w.tier[m], d = TIERS[t].r * 2 + 2.7;
        g.drawImage(sprite(t, b.skin), x - d / 2, y - d / 2, d, d);
      }
    }
    // cores
    for (const b of w.bots) {
      if (b.x < x0 - 60 || b.x > x1 + 60 || b.y < y0 - 60 || b.y > y1 + 60) continue;
      this.core(g, b, b === me, w, z, low);
    }
    // particles
    this.particlesDraw(g, dt, low);

    // ---- screen space
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.overlay(g, w, cam, me, hud);
  }

  private crusher(g: CanvasRenderingContext2D, w: World, z: number, x0: number, x1: number, y0: number, y1: number) {
    if (x1 < -900 || x0 > 900 || y1 < -900 || y0 > 900) return;
    const feed = w.phase === 'feed', warn = w.phase === 'warn', t = performance.now() / 1000;
    if (feed) {
      g.drawImage(feedGlowSprite(), -760, -760, 1520, 1520);
      g.strokeStyle = 'rgba(255,140,90,0.35)'; g.lineWidth = 3;
      for (let k = 0; k < 4; k++) { const rr = 760 * (((t * 0.6 + k / 4) % 1)); g.beginPath(); g.arc(0, 0, 760 - rr, 0, 7); g.globalAlpha = 1 - (760 - rr) / 760 * 0.2; g.stroke(); }
      g.globalAlpha = 1;
    } else if (warn) {
      const p = (Math.sin(t * 9) + 1) / 2;
      g.strokeStyle = `rgba(255,90,60,${0.25 + 0.4 * p})`; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, 340 + p * 30, 0, 7); g.stroke();
    }
    // teeth
    const rot = t * (feed ? 1.6 : 0.35);
    g.save(); g.rotate(rot);
    g.fillStyle = feed ? '#e0553a' : '#4a5163';
    for (let k = 0; k < 14; k++) {
      g.save(); g.rotate((Math.PI * 2 * k) / 14);
      g.beginPath(); g.moveTo(CRUSH_R - 10, -13); g.lineTo(CRUSH_R + 18, -7); g.lineTo(CRUSH_R + 18, 7); g.lineTo(CRUSH_R - 10, 13); g.closePath(); g.fill();
      g.restore();
    }
    g.restore();
    const half = CRUSH_R + 6; g.drawImage(crusherSprite(feed ? 2 : warn ? 1 : 0), -half, -half, half * 2, half * 2);
    g.fillStyle = feed ? '#ffd9b3' : '#9aa4bd'; g.font = '800 15px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(feed ? 'x2' : 'BANK', 0, 0);
  }

  private core(g: CanvasRenderingContext2D, b: Bot, mine: boolean, w: World, z: number, low: boolean) {
    const sk = SKINS[b.skin], r = b.r;
    const flick = b.invuln > 0 && Math.floor(b.invuln * 8) % 2;
    if (flick) g.globalAlpha = 0.5;
    if (mine) { g.beginPath(); g.arc(b.x, b.y, 55 + r * 2.8, 0, 7); g.strokeStyle = sk.glow; g.globalAlpha = flick ? 0.07 : 0.14; g.lineWidth = 2; g.stroke(); g.globalAlpha = flick ? 0.5 : 1; }
    const rb = Math.max(6, Math.round(r / 2) * 2), half = (rb + 9) * (r / rb);
    g.drawImage(coreSprite(b.skin, rb), b.x - half, b.y - half, half * 2, half * 2);
    // the horseshoe on the facing side
    const fa = Math.atan2(b.fy, b.fx);
    g.beginPath(); g.arc(b.x, b.y, r * 0.66, fa - 1.25, fa + 1.25);
    g.lineWidth = Math.max(3, r * 0.3); g.lineCap = 'round'; g.strokeStyle = 'rgba(10,12,20,0.75)'; g.stroke();
    g.lineWidth = Math.max(1.6, r * 0.14); g.strokeStyle = sk.b; g.stroke(); g.lineCap = 'butt';
    // eyes
    const ex = Math.cos(fa) * r * 0.2, ey = Math.sin(fa) * r * 0.2, px = -Math.sin(fa) * r * 0.26, py = Math.cos(fa) * r * 0.26;
    for (const s of [-1, 1]) {
      g.beginPath(); g.arc(b.x + px * s - ex * 0.5, b.y + py * s - ey * 0.5, r * 0.15, 0, 7); g.fillStyle = '#fff'; g.fill();
      g.beginPath(); g.arc(b.x + px * s + ex * 0.2, b.y + py * s + ey * 0.2, r * 0.07, 0, 7); g.fillStyle = '#10131c'; g.fill();
    }
    g.globalAlpha = 1;
    if (mine && b.blastCd > 0) {
      g.beginPath(); g.arc(b.x, b.y, r + 4, -Math.PI / 2, -Math.PI / 2 + (1 - b.blastCd / BLAST_CD) * Math.PI * 2);
      g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.7)'; g.stroke();
    } else if (mine) { g.beginPath(); g.arc(b.x, b.y, r + 4, 0, 7); g.lineWidth = 3; g.strokeStyle = sk.glow; g.stroke(); }
    // name
    if (z > 0.18 && (mine || b.x * b.x + b.y * b.y > 150 * 150)) {
      g.font = `700 ${Math.max(11, 12 / z * 0.62)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.fillStyle = mine ? '#ffffff' : 'rgba(255,255,255,0.78)';
      g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 3;
      const label = mine ? 'YOU' : b.name;
      g.strokeText(label, b.x, b.y - r - 9); g.fillText(label, b.x, b.y - r - 9);
    }
    void w;
  }

  private particlesDraw(g: CanvasRenderingContext2D, dt: number, low: boolean) {
    void low;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      const k = p.life / p.max;
      if (p.ring) {
        const rr = p.size * (1 - k) + 10;
        g.beginPath(); g.arc(p.x, p.y, rr, 0, 7); g.lineWidth = 5 * k + 1; g.strokeStyle = p.col; g.globalAlpha = k; g.stroke(); g.globalAlpha = 1;
      } else {
        p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94;
        g.globalAlpha = Math.min(1, k * 1.6); g.fillStyle = p.col; g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); g.globalAlpha = 1;
      }
    }
  }

  private overlay(g: CanvasRenderingContext2D, w: World, cam: Cam, me: Bot | null, hud: Hud | null) {
    const W = this.w, H = this.h;
    // pointer to the crusher when it is off screen
    const cx = (0 - cam.x) * cam.zoom + W / 2, cy = (0 - cam.y) * cam.zoom + H / 2;
    if (me && (cx < 20 || cx > W - 20 || cy < 70 || cy > H - 20)) {
      const a = Math.atan2(cy - H / 2, cx - W / 2), px = W / 2 + Math.cos(a) * Math.min(W, H) * 0.36, py = H / 2 + Math.sin(a) * Math.min(W, H) * 0.36;
      g.save(); g.translate(px, py); g.rotate(a);
      g.fillStyle = w.phase === 'feed' ? '#ffb27a' : 'rgba(255,255,255,0.55)';
      g.beginPath(); g.moveTo(14, 0); g.lineTo(-8, -10); g.lineTo(-3, 0); g.lineTo(-8, 10); g.closePath(); g.fill();
      g.restore();
      g.font = '800 11px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,0.55)';
      g.fillText('CRUSHER', px - Math.cos(a) * 26, py - Math.sin(a) * 26 + 4);
    }
    // gold nuts off screen: a small amber pointer at the screen edge toward the nearest one
    if (me && hud) {
      let gi = -1, gd = 1e9;
      for (let i = 0; i < w.top; i++) if (w.alive[i] && w.own[i] < 0 && w.tier[i] === 3) { const dd = (w.X[i] - me.x) ** 2 + (w.Y[i] - me.y) ** 2; if (dd < gd) { gd = dd; gi = i; } }
      if (gi >= 0) {
        const sx = (w.X[gi] - cam.x) * cam.zoom + W / 2, sy = (w.Y[gi] - cam.y) * cam.zoom + H / 2;
        if (sx < 10 || sx > W - 10 || sy < 70 || sy > H - 10) {
          const a = Math.atan2(sy - H / 2, sx - W / 2), k = Math.min((W / 2 - 22) / (Math.abs(Math.cos(a)) || 1e-6), (H / 2 - 60) / (Math.abs(Math.sin(a)) || 1e-6));
          const px = W / 2 + Math.cos(a) * k, py = H / 2 + Math.sin(a) * k;
          g.save(); g.translate(px, py); g.rotate(a); g.globalAlpha = 0.5 + 0.35 * Math.sin(performance.now() / 260);
          g.fillStyle = '#ffd65a'; g.beginPath(); g.moveTo(12, 0); g.lineTo(-7, -8); g.lineTo(-3, 0); g.lineTo(-7, 8); g.closePath(); g.fill(); g.restore();
        }
      }
    }
    // Collapse: a tiny map so the closing wall is visible even when it is off screen
    if (me && w.wallR < ARENA - 1) {
      const mx = 50, my = H - 58, k = 34 / ARENA, pulse = w.wallR > 725 ? 0.7 + 0.3 * Math.sin(performance.now() / 160) : 1;
      g.beginPath(); g.arc(mx, my, 36, 0, 7); g.fillStyle = 'rgba(8,10,16,0.6)'; g.fill();
      g.beginPath(); g.arc(mx, my, 34, 0, 7); g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1; g.stroke();
      g.beginPath(); g.arc(mx, my, w.wallR * k, 0, 7); g.strokeStyle = `rgba(255,150,40,${pulse})`; g.lineWidth = 2.5; g.stroke();
      g.beginPath(); g.arc(mx, my, 2.5, 0, 7); g.fillStyle = '#8c95ab'; g.fill();
      g.beginPath(); g.arc(mx + me.x * k, my + me.y * k, 3.2, 0, 7); g.fillStyle = hudSafe(w, me) ? '#ffffff' : '#ff5a3c'; g.fill();
    }
    if (hud?.stickBase && hud.stickAt) {
      g.beginPath(); g.arc(hud.stickBase.x, hud.stickBase.y, 54, 0, 7); g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 2; g.stroke();
      g.beginPath(); g.arc(hud.stickAt.x, hud.stickAt.y, 24, 0, 7); g.fillStyle = 'rgba(255,255,255,0.28)'; g.fill();
    }
    if (this.flash > 0) { g.fillStyle = `rgba(255,120,80,${this.flash * 0.25})`; g.fillRect(0, 0, W, H); this.flash = Math.max(0, this.flash - 0.04); }
    // danger vignette while feeding
    if (w.phase === 'feed') g.drawImage(this.vignette(W, H), 0, 0, W, H);
    void SURGE;
  }
}
const hudSafe = (w: World, me: Bot) => Math.hypot(me.x, me.y) < w.wallR - 120;
