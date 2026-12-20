import './style.css';
import { World, DT, BLAST_CD, SURGE, type Bot } from './sim';
import { think, SKILL_NAMES } from './ai';
import { Renderer, type Cam, type Hud } from './render';
import { SKINS, ACHS, loadProfile, saveProfile, skinUnlocked, type RoundInfo } from './meta';
import { play, unlock, getPrefs, setMusic, setSfx } from './audio-game';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const profile = loadProfile();
const canvas = $('game') as unknown as HTMLCanvasElement;
const R = new Renderer(canvas);

const NAMES = ['Clank', 'Rivet', 'Sprocket', 'Gizmo', 'Bolt', 'Cog', 'Welder', 'Nova', 'Spark', 'Crusty', 'Magna', 'Ferro', 'Dynamo', 'Gadget', 'Torque', 'Piston', 'Hex', 'Anvil', 'Pulse', 'Flux', 'Rusty', 'Zinc', 'Tinker', 'Widget', 'Ratchet', 'Vector', 'Coil', 'Static', 'Grit', 'Orbit', 'Chip', 'Mag', 'Slag', 'Weld', 'Lug', 'Nuts', 'Pinion', 'Axel', 'Buzz', 'Clamp'];
const MIX: Record<number, number[]> = { 1: [1, 1, 1, 1, 1, 1, 2, 2, 2, 3], 2: [1, 1, 1, 2, 2, 2, 2, 3, 3, 3], 3: [1, 2, 2, 3, 3, 3, 3, 3, 3, 3] };
const BOTS = 30, ROUND = 180;

let world: World, me: Bot, demo = true, paused = false, finalized = false;
let cam: Cam = { x: 0, y: 0, zoom: 0.6 };
let seed = (Date.now() & 0xffff) + 1;

function newWorld(playing: boolean) {
  seed++;
  const timed = profile.mode !== 'endless';
  world = new World(seed * 7919, playing && timed ? ROUND : 0, profile.map, profile.mode === 'collapse');
  world.think = think;
  const mix = MIX[profile.diff] ?? MIX[2];
  me = world.addBot(playing ? 'You' : NAMES[0], playing, 2, playing ? profile.skin : 0);
  const names = NAMES.slice().sort(() => Math.random() - 0.5);
  for (let i = 0; i < BOTS - 1; i++) world.addBot(names[i % names.length] + (i >= names.length ? i : ''), false, mix[i % mix.length], Math.floor(Math.random() * SKINS.length));
  me.invuln = 2.5;
  world.fillArena();
  cam = { x: me.x, y: me.y, zoom: 0.6 };
  demo = !playing; finalized = false; hintStage = 0; roundUnlocks = [];
  $('hud').hidden = !playing;
  banner('');
}

// ───────────── input
const key = new Set<string>();
let mouse: { x: number; y: number } | null = null;
let touch: { id: number; bx: number; by: number; x: number; y: number } | null = null;
const hud: Hud = { stickX: 0, stickY: 0, stickBase: null, stickAt: null };

canvas.addEventListener('pointerdown', e => {
  unlock();
  if (demo || paused) return;
  if (e.pointerType === 'touch') {
    if (touch) return;
    touch = { id: e.pointerId, bx: e.clientX, by: e.clientY, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  } else { mouse = { x: e.clientX, y: e.clientY }; if (e.button === 0) doBlast(); }
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch') { if (touch && touch.id === e.pointerId) { touch.x = e.clientX; touch.y = e.clientY; } }
  else mouse = { x: e.clientX, y: e.clientY };
});
const endTouch = (e: PointerEvent) => { if (touch && touch.id === e.pointerId) touch = null; };
canvas.addEventListener('pointerup', endTouch); canvas.addEventListener('pointercancel', endTouch);
addEventListener('keydown', e => {
  unlock();
  const k = e.key.toLowerCase();
  if (k === 'escape' || k === 'p') { if (!demo) togglePause(); return; }
  if (k === ' ') { e.preventDefault(); if (!demo && !paused) doBlast(); return; }
  key.add(k);
});
addEventListener('keyup', e => key.delete(e.key.toLowerCase()));
addEventListener('blur', () => { key.clear(); touch = null; if (!demo && !paused) togglePause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && !demo && !paused) togglePause(); });
$('blast').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); unlock(); doBlast(); });

function readInput() {
  let ax = 0, ay = 0;
  const kx = (key.has('d') || key.has('arrowright') ? 1 : 0) - (key.has('a') || key.has('arrowleft') ? 1 : 0);
  const ky = (key.has('s') || key.has('arrowdown') ? 1 : 0) - (key.has('w') || key.has('arrowup') ? 1 : 0);
  if (kx || ky) { const l = Math.hypot(kx, ky); ax = kx / l; ay = ky / l; }
  else if (touch) {
    const dx = touch.x - touch.bx, dy = touch.y - touch.by, d = Math.hypot(dx, dy), max = 56;
    if (d > 6) { const m = Math.min(1, d / max); ax = (dx / d) * m; ay = (dy / d) * m; }
    // let the stick base follow a long drag so the thumb never runs out of room
    if (d > max * 1.6) { touch.bx += (dx / d) * (d - max * 1.6); touch.by += (dy / d) * (d - max * 1.6); }
  } else if (mouse) {
    const dx = mouse.x - R.w / 2, dy = mouse.y - R.h / 2, d = Math.hypot(dx, dy), full = Math.min(R.w, R.h) * 0.22;
    if (d > 18) { const m = Math.min(1, (d - 18) / full); ax = (dx / d) * m; ay = (dy / d) * m; }
  }
  me.ax = ax; me.ay = ay;
  hud.stickBase = touch ? { x: touch.bx, y: touch.by } : null;
  const mag = Math.min(1, Math.hypot(touch ? touch.x - touch.bx : 0, touch ? touch.y - touch.by : 0) / 56);
  hud.stickAt = touch ? (() => { const d = Math.hypot(touch.x - touch.bx, touch.y - touch.by) || 1; return { x: touch.bx + ((touch.x - touch.bx) / d) * mag * 56, y: touch.by + ((touch.y - touch.by) / d) * mag * 56 }; })() : null;
}
function doBlast() { if (!demo && !paused && world.blast(me)) hintDone(2); }

// ───────────── round flow
function startRound() {
  newWorld(true);
  $('menu').hidden = true; $('results').hidden = true; $('pausemenu').hidden = true; paused = false;
  hintStage = profile.seenHelp ? 9 : 0;
  play('click');
}
function togglePause() {
  if (demo) return;
  paused = !paused;
  $('pausemenu').hidden = !paused;
  if (paused) { syncSound(); $('resume').focus(); }
}
function toMenu() {
  if (!demo) finishRound(false);
  newWorld(false);
  $('pausemenu').hidden = true; $('results').hidden = true; paused = false;
  renderMenu(); $('menu').hidden = false;
}
function roundInfo(over: boolean): RoundInfo {
  const s = me.stats;
  world.rankBots();
  return { banked: s.banked, maxCarried: s.maxCarried, stolen: s.stolen, blastHits: s.blastHits, rammed: s.rammed, surgeBanked: s.surgeBanked, banks: s.banks, rank: me.rank, mode: profile.mode, diff: profile.diff, map: profile.map, secs: world.t, over };
}
let roundUnlocks: string[] = [];
function checkAchs(info: RoundInfo): string[] {
  const got: string[] = [];
  for (const a of ACHS) {
    if (profile.unlocked.includes(a.id) || !a.test(profile.totals, info)) continue;
    profile.unlocked.push(a.id); got.push(a.id); roundUnlocks.push(a.id);
    toast(`${a.name}${a.skin !== null ? ` · new bot: ${SKINS[a.skin].name}` : ''}`);
  }
  if (got.length) { play('unlock'); saveProfile(profile); }
  return got;
}
function finishRound(over: boolean): string[] {
  if (finalized) return [];
  finalized = true;
  const info = roundInfo(over), t = profile.totals;
  const fresh = checkAchs(info);
  t.banked += info.banked; t.rammed += info.rammed; t.stolen += info.stolen; t.blastHits += info.blastHits; t.surgeBanked += info.surgeBanked;
  if (over) { t.rounds++; if (info.rank === 1) t.wins++; }
  const k = bestKey();
  if (info.banked > (profile.best[k] ?? 0)) profile.best[k] = Math.round(info.banked);
  checkAchs(info);
  saveProfile(profile);
  return fresh;
}
function showResults() {
  finishRound(true);
  const unlocked = roundUnlocks;
  const rk = world.rankBots();
  $('res-title').textContent = me.rank === 1 ? 'You won the yard!' : `You finished #${me.rank}`;
  const rows = rk.slice(0, 7);
  if (!rows.includes(me)) rows.push(me);
  $('res-table').innerHTML = rows.map(b => `<div class="${b === me ? 'me' : ''}"><span>${b.rank}. ${b === me ? 'You' : b.name}</span><span>${Math.round(b.banked)}</span></div>`).join('');
  const k = bestKey();
  $('res-note').textContent = `Best on this setting: ${Math.round(profile.best[k] ?? 0)}`
  if (world.duration > 0 && me.carried >= 1) $('res-note').textContent += `. ${Math.round(me.carried)} scrap unbanked — reach the crusher before time.`;
  $('res-unlocks').textContent = unlocked.length ? 'New unlock: ' + unlocked.map(id => ACHS.find(a => a.id === id)!.name).join(', ') : '';
  play(me.rank <= 3 ? 'win' : 'lose');
  $('results').hidden = false; $('again').focus();
}
$('play').onclick = startRound;
$('again').onclick = startRound;
$('restart').onclick = () => { finishRound(false); startRound(); };
$('tomenu').onclick = toMenu; $('res-menu').onclick = toMenu;
$('pause').onclick = () => { play('click'); togglePause(); };
$('resume').onclick = () => { play('click'); togglePause(); };

// ───────────── menu
const bestKey = () => `${profile.mode}-${profile.diff}${profile.map ? '-m' + profile.map : ''}`;
const bestLabel = (k: string) => { const [m, d, mp] = k.split('-'); return `${m === 'timed' ? '3-min' : m === 'collapse' ? 'collapse' : 'endless'} ${['', 'easy', 'normal', 'hard'][Number(d)]}${mp === 'm1' ? ' pillars' : mp === 'm2' ? ' corral' : ''}`; };
function renderMenu() {
  for (const b of document.querySelectorAll<HTMLElement>('#seg-diff button')) b.setAttribute('aria-pressed', String(Number(b.dataset.v) === profile.diff));
  for (const b of document.querySelectorAll<HTMLElement>('#seg-map button')) b.setAttribute('aria-pressed', String(Number(b.dataset.v) === profile.map));
  for (const b of document.querySelectorAll<HTMLElement>('#seg-mode button')) b.setAttribute('aria-pressed', String(b.dataset.v === profile.mode));
  $('skins').innerHTML = SKINS.map(s => {
    const open = skinUnlocked(profile, s.id), a = ACHS.find(x => x.skin === s.id);
    return `<button type="button" class="${open ? '' : 'locked'}" data-i="${s.id}" aria-pressed="${profile.skin === s.id}" title="${open ? s.name : `${s.name}: ${a ? a.desc : ''}`}" aria-label="${s.name}${open ? '' : ', locked: ' + (a?.desc ?? '')}" style="background:radial-gradient(circle at 35% 30%, ${s.b}, ${s.a} 65%, #10131c)"></button>`;
  }).join('');
  const best = Object.entries(profile.best).map(([k, v]) => `${bestLabel(k)} ${Math.round(v)}`);
  $('records').textContent = best.length ? 'Best: ' + best.join(' · ') : '';
}
$('seg-diff').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (b) { profile.diff = Number(b.dataset.v); saveProfile(profile); play('click'); renderMenu(); } });
$('seg-map').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (b) { profile.map = Number(b.dataset.v); saveProfile(profile); play('click'); renderMenu(); newWorld(false); } });
$('seg-mode').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (b) { profile.mode = b.dataset.v as 'timed' | 'endless' | 'collapse'; saveProfile(profile); play('click'); renderMenu(); } });
$('skins').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
  const id = Number(b.dataset.i);
  if (!skinUnlocked(profile, id)) { toastMenu(ACHS.find(a => a.skin === id)?.desc ?? ''); return; }
  profile.skin = id; saveProfile(profile); play('click'); renderMenu();
});
function toastMenu(text: string) { $('records').textContent = 'Locked: ' + text; }
$('how-btn').onclick = () => { $('how').hidden = false; $('how-close').focus(); };
$('how-close').onclick = () => { $('how').hidden = true; };
$('ach-btn').onclick = () => {
  $('ach-list').innerHTML = ACHS.map(a => {
    const d = profile.unlocked.includes(a.id), s = a.skin !== null ? SKINS[a.skin] : null;
    return `<div class="${d ? 'done' : ''}"><span class="dot" style="background:${s ? `radial-gradient(circle at 35% 30%, ${s.b}, ${s.a})` : '#3b4152'}"></span><span><b>${a.name} ${d ? '✓' : ''}</b><small>${a.desc}${s ? ' Unlocks ' + s.name + '.' : ''}</small></span></div>`;
  }).join('');
  $('ach').hidden = false; $('ach-close').focus();
};
$('ach-close').onclick = () => { $('ach').hidden = true; };

// ───────────── sound buttons
function syncSound() {
  const p = getPrefs(), muted = !p.music && !p.sfx;
  $('mute').textContent = muted ? '🔇' : '🔊';
  $('mute').setAttribute('aria-pressed', String(muted));
  $('mute').setAttribute('aria-label', muted ? 'Turn sound on' : 'Mute all sound');
  $('music').setAttribute('aria-pressed', String(p.music));
  $('sfx').setAttribute('aria-pressed', String(p.sfx));
}
$('mute').onclick = () => { const p = getPrefs(), on = !p.music && !p.sfx; setMusic(on); setSfx(on); unlock(); syncSound(); };
$('music').onclick = () => { setMusic(!getPrefs().music); syncSound(); };
$('sfx').onclick = () => { setSfx(!getPrefs().sfx); syncSound(); play('click'); };

// ───────────── hud
let hintStage = 0;
function hintDone(n: number) { if (hintStage <= n) hintStage = n + 1; if (hintStage >= 3 && !profile.seenHelp) { profile.seenHelp = true; saveProfile(profile); } }
function toast(t: string) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = '★ ' + t;
  const box = $('toasts'); const cap = matchMedia('(pointer: coarse)').matches ? 1 : 2; while (box.children.length >= cap) box.firstElementChild!.remove();
  box.appendChild(d); setTimeout(() => d.remove(), 3700);
}
let bannerT = 0;
function banner(t: string, ms = 0) { const b = $('banner'); b.textContent = t; b.classList.toggle('on', !!t); bannerT = ms ? performance.now() + ms : 0; }
let lbT = 0, hintLast = '';
function updateHud(dt: number) {
  const left = world.timeLeft;
  $('timer').textContent = world.duration > 0 ? `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}` : `Endless ${Math.floor(world.t / 60)}:${String(Math.floor(world.t % 60)).padStart(2, '0')}`;
  $('s-bank').textContent = String(Math.round(me.banked));
  $('s-carry').textContent = `carrying ${Math.round(me.carried)}`;
  const cd = me.blastCd > 0 ? me.blastCd / (me.members.length ? BLAST_CD : 2) : 0;
  const bl = $('blast'); bl.classList.toggle('cool', cd > 0); (bl.querySelector('i') as HTMLElement).style.transform = `scaleY(${cd})`;
  if ((lbT -= dt) <= 0) {
    lbT = 0.25;
    const rk = world.rankBots(), top = rk.slice(0, 5);
    let html = top.map(b => `<div class="${b === me ? 'me' : ''}"><b>${b.rank}. ${b === me ? 'You' : b.name}</b><span>${Math.round(b.banked)}</span></div>`).join('');
    if (!top.includes(me)) html += `<div class="gap">···</div><div class="me"><b>${me.rank}. You</b><span>${Math.round(me.banked)}</span></div>`;
    $('lb').innerHTML = html;
  }
  // surge banner
  if (world.duration > 0 && !world.over && world.timeLeft <= 10 && me.carried >= 1) banner(`BANK NOW · ${Math.round(me.carried)} carried · ${Math.ceil(world.timeLeft)}`);
  else if (world.phase === 'warn') banner(`CRUSHER HUNGRY · ${Math.ceil(SURGE.warn - world.phaseT)}`);
  else if (world.collapse && world.duration > 0 && world.wallR < 1499 && world.wallR > 722) banner(`WALLS CLOSING · x1.5`);
  else if (world.phase === 'feed') banner(`FEEDING · BANKS x2 · ${Math.ceil(SURGE.feed - world.phaseT)}`);
  else if (bannerT && performance.now() > bannerT) banner('');
  else if (!bannerT && $('banner').classList.contains('on')) banner('');
  // first-minute hints
  let h = '';
  if (hintStage < 9) {
    if (hintStage === 0) { h = matchMedia('(pointer: coarse)').matches ? 'Drag anywhere to move. Roll over scrap to collect it.' : 'Move the mouse to steer. Roll over scrap to collect it.'; if (me.carried > 0 && world.t > 6) hintDone(0); }
    else if (hintStage === 1) { h = 'Carry scrap to the crusher in the middle to bank it. Follow the arrow.'; if (me.stats.banks > 0) hintDone(1); }
    else if (hintStage === 2) { h = matchMedia('(pointer: coarse)').matches ? 'Tap ⚡ to fling your scrap at rivals like a shotgun.' : 'Click or press Space to blast your scrap at rivals.'; if (world.t > 75) hintDone(2); }
  }
  if (h !== hintLast) { hintLast = h; $('hint').textContent = h; $('hint').classList.toggle('on', !!h); }
}

// ───────────── events → sound
let pickPitch = 0, pickT = 0;
function handleEvents() {
  const near = (x: number, y: number) => Math.hypot(x - cam.x, y - cam.y) < 700 / cam.zoom * 0.6;
  for (const e of world.events) {
    switch (e.k) {
      case 'pick': if (e.b === me.id) { pickPitch = performance.now() - pickT < 400 ? Math.min(12, pickPitch + 1) : 0; pickT = performance.now(); play('pick', pickPitch); } break;
      case 'ram': if (near(e.x, e.y)) play('ram'); break;
      case 'whip': if (near(e.x, e.y)) play('whip'); break;
      case 'hit': if (near(e.x, e.y)) play('ram'); break;
      case 'blast': if (near(e.x, e.y)) play('blast'); break;
      case 'bank': if (e.b === me.id) play('bank', Math.min(12, Math.floor(e.v))); break;
      case 'warn': if (!demo) play('warn'); break;
      case 'feed': if (!demo) { play('feed'); } break;
      default: break;
    }
  }
  R.fx(world.events, me, world, low);
  world.events.length = 0;
}

// ───────────── loop
let acc = 0, last = performance.now(), achT = 0, slow = 0, low = false, dprScale = 1;
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, innerWidth > 1400 ? 1.25 : 1.5) * dprScale;
  R.resize(innerWidth, innerHeight, dpr);
}
addEventListener('resize', resize);
// the loop: no drawing while the tab is hidden or the canvas context is lost, and at most ~72 draws a second
let raf = 0, gfxLost = false;
function schedule() { if (!raf && !document.hidden && !gfxLost) raf = requestAnimationFrame(frame); }
document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = performance.now(); schedule(); } });
canvas.addEventListener('contextlost', e => {
  e.preventDefault(); gfxLost = true;
  if (raf) { cancelAnimationFrame(raf); raf = 0; }
  if (!demo && !paused) togglePause();
  $('gfx').hidden = false;
});
canvas.addEventListener('contextrestored', () => {
  R.reset(); R.ctx = canvas.getContext('2d', { alpha: false })!; resize();
  gfxLost = false; last = performance.now(); schedule();
});
$('gfx').addEventListener('pointerdown', () => { if (!gfxLost) $('gfx').hidden = true; });
function frame(now: number) {
  raf = 0;
  if (document.hidden || gfxLost) return;
  schedule();
  if (now - last < 12.5) return;
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!paused) {
    acc += dt;
    let n = 0;
    if (!demo) readInput();
    while (acc >= DT && n < 4) { world.step(DT); handleEvents(); acc -= DT; n++; }
    if (n === 4) acc = 0;
    if (world.over && !demo && !finalized) showResults();
  }
  // camera: follow, zoom out as the cluster grows
  const viewUnits = 470 + me.r * 9 + Math.sqrt(me.members.length) * 14;
  const z = Math.min(R.w, R.h) / viewUnits * (R.w > R.h ? 1.0 : 1.18);
  cam.zoom += (z - cam.zoom) * Math.min(1, dt * 2.5);
  cam.x += (me.x + me.vx * 0.18 - cam.x) * Math.min(1, dt * 6);
  cam.y += (me.y + me.vy * 0.18 - cam.y) * Math.min(1, dt * 6);
  const t0 = performance.now();
  R.draw(world, cam, me, demo ? null : hud, dt, low);
  if (!demo && !paused) updateHud(dt);
  // live achievements
  if (!demo && !paused && (achT -= dt) <= 0) { achT = 1; checkAchs(roundInfo(false)); }
  // adaptive quality: if frames run long for a couple of seconds, draw fewer pixels and effects
  R.frameMs += (performance.now() - t0 + (dt * 1000 - 16.7 > 0 ? dt * 1000 - 16.7 : 0) - R.frameMs) * 0.05;
  if (dt > 0.023 && !demo) slow += dt; else slow = Math.max(0, slow - dt * 0.5);
  if (slow > 1.6 && dprScale > 0.55) { dprScale -= 0.2; low = true; slow = 0; resize(); }
}

syncSound();
renderMenu();
newWorld(false);
resize();
schedule();
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
(window as unknown as Record<string, unknown>).__mag = { R, cam: () => cam, get world() { return world; }, get me() { return me; }, get demo() { return demo; }, get paused() { return paused; }, profile, SKILL_NAMES };
