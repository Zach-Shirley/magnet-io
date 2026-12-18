# Magnet.io

A little magnet bot in a scrapyard arena. Scrap clings to you in a dangling cluster that makes you bigger and slower. Ram rivals to knock theirs loose, flip your polarity to fling your whole cluster like a shotgun, and bank it at the crusher in the middle for score nobody can take. Bots only: no server, no sign-up.

**Play:** https://zach-shirley.github.io/magnet-io/

![Magnet.io on a phone](docs/screenshot.png)

## How it plays

- **Move:** drag anywhere (touch), move the mouse, or WASD / arrows. Scrap in reach clings and swings behind you on rope links.
- **Ram:** hit a rival fast and they lose scrap. A fast swing of your tail does it too.
- **Blast:** the ⚡ button, a click or Space. Your cluster flies out in a cone; rivals it hits lose scrap. About 6 seconds to recharge.
- **Bank:** drive into the crusher. Banked points are permanent; bigger hauls pay a bonus.
- **Feeding (the twist):** every 43 seconds the crusher goes hungry, warns for 4 seconds, then drags everything within range toward it for 7 seconds while banks pay double. Greedy clusters get pulled into a crowd.
- 29 rivals at three skill levels (Rookie, Scrapper, Boss). The difficulty setting changes the mix. 3-minute rounds, endless, or Collapse (a 3-minute round where the wall closes from radius 1500 to 720 over the last 75 seconds, banks pay x1.5 while it closes). Three maps: Scrapyard (open), Pillar Works (sixteen pillars make lanes and ambushes) and The Corral (eight posts ring the crusher, so banking means finding a gate; bots route through the nearest one). Sixteen bot skins; fourteen unlock through achievements.

## Balance

`scripts/sim.ts` plays full 3-minute rounds headless with 30 mixed bots. Average banked per bot in the latest run: Rookie about 340, Scrapper about 580, Boss about 680 to 725 (a few seeds each, two maps, so treat the gaps as rough). Scrappers and Bosses will blast at a fat rival who is lined up in range.

## Run it locally

```
npm install
npm run dev        # http://127.0.0.1:5671
npm test
npm run build      # relative paths: works at / or any sub-path
node node_modules/vite-node/vite-node.mjs scripts/sim.ts 3 30   # headless balance run
```

Vite + TypeScript, Canvas 2D, no runtime dependencies. The simulation (`src/sim.ts`) is pure and runs headless for tests and balance. Sound is synthesised with Web Audio.

## License

All rights reserved; source is public to read.

Collapse mode inflates scores (about 490 / 760 / 900 for Rookie / Scrapper / Boss in 4 seeds). Loose scrap thins from 420 to 220 pieces as the wall closes, which keeps the late squeeze cheap to draw. Best scores are kept per mode.

The Corral, 5 seeds, 30 bots: Rookie about 335, Scrapper about 540, Boss about 680 (Collapse, 4 seeds: about 480 / 740 / 825). A first version with twelve narrower gaps jammed the bots (Boss and Scrapper banked less than Rookie, 64k rams per round), so it has eight wide gates.

Gold nuts: every 13 seconds the yard drops a gold nut (worth 25, up to three loose at once) with a pulsing halo and a ring ping where it lands. Everyone, bots included, goes for them. With gold in, the ladder over 5 seeds on the Scrapyard was about 358 / 594 / 667 (Collapse on The Corral, 4 seeds: 532 / 726 / 897).
