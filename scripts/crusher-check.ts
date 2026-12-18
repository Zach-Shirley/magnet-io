// Does scrap near the crusher get picked up and banked? NOSIM=1 node node_modules/vite-node/vite-node.mjs scripts/crusher-check.ts
import { World, DT } from '../src/sim';
for (const r0 of [130, 160, 220]) {
  const w = new World(3, 0, 0); const me = w.addBot('me', true, 2, 0); me.invuln = 0;
  w.freeTarget = 0; me.x = r0 + 120; me.y = 0;
  for (let k = 0; k < 6; k++) (w as any).newPiece(r0, (k - 2.5) * 22, 1);
  let picked = 0, maxCarried = 0, steps = 0;
  const alive0 = () => { let n = 0; for (let i = 0; i < w.top; i++) if (w.alive[i] && w.own[i] < 0) n++; return n; };
  const free0 = alive0();
  for (; steps < 60 * 12; steps++) {
    const goal = me.carried > 3 || steps > 150 ? { x: 0, y: 0 } : { x: r0, y: 0 };
    const dx = goal.x - me.x, dy = goal.y - me.y, d = Math.hypot(dx, dy) || 1;
    me.ax = dx / d; me.ay = dy / d;
    w.step(DT); w.events.length = 0;
    maxCarried = Math.max(maxCarried, me.carried); picked = Math.max(picked, me.members.length);
  }
  console.log(`scrap ring r=${r0}: free ${free0} -> ${alive0()} left, max carried ${maxCarried.toFixed(0)}, max cluster ${picked}, banked ${me.banked.toFixed(0)}, phase ${w.phase}`);
}
