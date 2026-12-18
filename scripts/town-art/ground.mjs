/**
 * The ground of Heartsease-on-Sea: everything people walk on, the boating lake, the shore, and the sea in four frames.
 *
 * It is painted as one picture, not laid in tiles: the map says which ground lies where (ground/plan.mjs), fields over
 * the whole town say where each really ends (ground/survey.mjs), and every ground has a painter of its own that works
 * back to front: hard grounds, then sand, then the grass that hangs over all of them, then flowers and litter.
 */
import { plan } from "./ground/plan.mjs";
import { survey } from "./ground/survey.mjs";
import { findTrails } from "./ground/trails.mjs";
import { paintRoad } from "./ground/road.mjs";
import { paintYards } from "./ground/yard.mjs";
import { paintGrass } from "./ground/grass.mjs";
import { paintPlaza } from "./ground/plaza.mjs";
import { paintGravel } from "./ground/gravel.mjs";
import { layCobbles } from "./ground/cobbles.mjs";
import { layFlags } from "./ground/flags.mjs";
import { paintShingle } from "./ground/shingle.mjs";
import { paintBoards, settleDecks } from "./ground/boards.mjs";
import { paintDunes, paintPrints, paintSand } from "./ground/beach.mjs";
import { endWalls, paintWall } from "./ground/seawall.mjs";
import { findShore, paintBank, paintShore } from "./ground/shore.mjs";
import { paintLake } from "./ground/lake.mjs";
import { mend } from "./ground/mend.mjs";
import { paintSteps } from "./ground/steps.mjs";
import { seaFrame } from "./ground/sea.mjs";
import { dressCoast, findCoast, layCoast } from "./ground/coast.mjs";

export function drawGround(world) {
  const c = survey(plan(world));
  findCoast(c);
  paintPlaza(c);
  paintGravel(c);
  paintBoards(c);
  findTrails(c);
  paintRoad(c);
  paintYards(c);
  findShore(c);
  paintSand(c);
  paintWall(c);
  paintShore(c);
  paintShingle(c);
  paintPrints(c);
  paintDunes(c);
  layCobbles(c);
  layFlags(c);
  paintSteps(c);
  paintLake(c);
  settleDecks(c);
  layCoast(c);
  paintGrass(c);
  endWalls(c);
  paintBank(c);
  c.reeds?.();
  dressCoast(c);
  mend(c);
  return c.sheet.toPix();
}

/** The open sea, in four frames the game lays under the empty tiles. */
export function sprites() {
  return [0, 1, 2, 3].map((f) => ({ name: `water.${f}`, pix: seaFrame(f), anchor: [0, 0] }));
}
