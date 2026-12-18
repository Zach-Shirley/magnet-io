// Cosmetics, achievements and the save file.
export interface Skin { id: number; name: string; a: string; b: string; glow: string }
export const SKINS: Skin[] = [
  { id: 0, name: 'Ember', a: '#ff7a3d', b: '#ffd27a', glow: '#ff9a5c' },
  { id: 1, name: 'Cobalt', a: '#3d8bff', b: '#9fe0ff', glow: '#6fb2ff' },
  { id: 2, name: 'Verdigris', a: '#2bd1a0', b: '#b9ffe6', glow: '#5cf0c2' },
  { id: 3, name: 'Magenta', a: '#e03dcb', b: '#ffb3f3', glow: '#ff6fe6' },
  { id: 4, name: 'Chrome', a: '#aeb9c7', b: '#ffffff', glow: '#d8e4f2' },
  { id: 5, name: 'Gold Rush', a: '#f2b81c', b: '#fff2a8', glow: '#ffd44d' },
  { id: 6, name: 'Obsidian', a: '#3b3f55', b: '#8e7bff', glow: '#7a6bff' },
  { id: 7, name: 'Crimson', a: '#d4263b', b: '#ff9aa8', glow: '#ff5468' },
  { id: 8, name: 'Neon', a: '#b6ff3d', b: '#f4ffb0', glow: '#d2ff6b' },
  { id: 9, name: 'Furnace', a: '#ff4a1c', b: '#ffe14d', glow: '#ff8a3a' },
  { id: 10, name: 'Aurora', a: '#7a5cff', b: '#5cffd9', glow: '#9a8cff' },
  { id: 11, name: 'Overlord', a: '#ffffff', b: '#ff3d6e', glow: '#ffe3ea' },
  { id: 12, name: 'Frost', a: '#8fd8ff', b: '#ffffff', glow: '#c9eeff' },
  { id: 13, name: 'Sunset', a: '#ff6b8a', b: '#ffc46b', glow: '#ff9a7a' },
  { id: 14, name: 'Toxic', a: '#7dff3d', b: '#2a8a2a', glow: '#a6ff6b' },
  { id: 15, name: 'Royal', a: '#5b3dd6', b: '#ffd24d', glow: '#9a7dff' },
];
export const FREE_SKINS = [0, 1];
export const BOT_SKINS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

export interface Totals { banked: number; rounds: number; rammed: number; stolen: number; blastHits: number; wins: number; surgeBanked: number }
export interface RoundInfo { banked: number; maxCarried: number; stolen: number; blastHits: number; rammed: number; surgeBanked: number; banks: number; rank: number; mode: string; diff: number; map: number; secs: number; over: boolean }
export interface Ach { id: string; name: string; desc: string; skin: number | null; test: (t: Totals, r: RoundInfo) => boolean }
export const ACHS: Ach[] = [
  { id: 'first', name: 'First haul', desc: 'Bank any scrap.', skin: 2, test: (t, r) => t.banked + r.banked > 0 },
  { id: 'r50', name: 'Pocket money', desc: 'Bank 50 in one round.', skin: 4, test: (_, r) => r.banked >= 50 },
  { id: 'r200', name: 'Gold rush', desc: 'Bank 200 in one round.', skin: 5, test: (_, r) => r.banked >= 200 },
  { id: 'hoard', name: 'Hoarder', desc: 'Carry 80 worth of scrap at once.', skin: 6, test: (_, r) => r.maxCarried >= 80 },
  { id: 'steal', name: 'Pickpocket', desc: 'Steal 25 pieces from rivals in total.', skin: 3, test: (t, r) => t.stolen + r.stolen >= 25 },
  { id: 'blast', name: 'Shotgun', desc: 'Hit rivals with 5 blast pieces in total.', skin: 8, test: (t, r) => t.blastHits + r.blastHits >= 5 },
  { id: 'wreck', name: 'Wrecker', desc: 'Knock 40 pieces off rivals in total.', skin: 7, test: (t, r) => t.rammed + r.rammed >= 40 },
  { id: 'surge', name: 'Feeding time', desc: 'Bank 60 while the crusher is feeding.', skin: 9, test: (t, r) => r.surgeBanked >= 60 },
  { id: 'win', name: 'Top of the yard', desc: 'Finish a timed round in first place.', skin: 10, test: (_, r) => r.over && r.mode !== 'endless' && r.rank === 1 },
  { id: 'winhard', name: 'Overlord', desc: 'Win a timed round on Hard.', skin: 11, test: (_, r) => r.over && r.mode !== 'endless' && r.rank === 1 && r.diff === 3 },
  { id: 'pillar', name: 'Pillar dancer', desc: 'Bank 150 in one round on Pillar Works.', skin: 12, test: (_, r) => r.map === 1 && r.banked >= 150 },
  { id: 'blast20', name: 'Scattergun', desc: 'Hit rivals with 20 blast pieces in total.', skin: 13, test: (t, r) => t.blastHits + r.blastHits >= 20 },
  { id: 'wins3', name: 'Regular champion', desc: 'Win 3 timed rounds.', skin: 14, test: (t, r) => t.wins + (r.over && r.mode !== 'endless' && r.rank === 1 ? 1 : 0) >= 3 },
  { id: 'endless10', name: 'Long haul', desc: 'Last ten minutes in an endless round.', skin: 15, test: (_, r) => r.mode === 'endless' && r.secs >= 600 },
  { id: 'endless', name: 'Marathon', desc: 'Last five minutes in an endless round.', skin: null, test: (_, r) => r.mode === 'endless' && r.secs >= 300 },
  { id: 'life', name: 'Veteran', desc: 'Bank 1000 in total.', skin: null, test: (t, r) => t.banked + r.banked >= 1000 },
  { id: 'reg', name: 'Regular', desc: 'Finish 10 timed rounds.', skin: null, test: (t, r) => t.rounds + (r.over ? 1 : 0) >= 10 },
];

export interface Profile {
  v: 1; skin: number; unlocked: string[]; totals: Totals; best: Record<string, number>;
  diff: number; map: number; mode: 'timed' | 'endless' | 'collapse'; seenHelp: boolean;
}
const KEY = 'magnet-io.profile';
const fresh = (): Profile => ({
  v: 1, skin: 0, unlocked: [], totals: { banked: 0, rounds: 0, rammed: 0, stolen: 0, blastHits: 0, wins: 0, surgeBanked: 0 },
  best: {}, diff: 2, map: 0, mode: 'timed', seenHelp: false,
});
export function loadProfile(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (p && p.v === 1) { const f = fresh(); return { ...f, ...p, totals: { ...f.totals, ...p.totals } }; }
  } catch { /* fall through */ }
  return fresh();
}
export const saveProfile = (p: Profile) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ } };
export const skinUnlocked = (p: Profile, id: number) => FREE_SKINS.includes(id) || ACHS.some(a => a.skin === id && p.unlocked.includes(a.id));
