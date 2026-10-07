/* =====================================================================
   GRIDLOCK — ped.js
   Pedestrians: crosswalk crossings, call buttons, jaywalking, and the
   sidewalk network around every block.
   ===================================================================== */
(function (global) {
'use strict';

const N = () => global.GridlockNet;

/* crosswalk geometry across the mouth of `arm` (full road width) */
function crosswalk(node, arm) {
  const a = node.app[arm];
  const d = node.rad - 4;
  const cx = node.x + a.out[0] * d, cy = node.y + a.out[1] * d;
  const hw = a.gw + 3;
  return {
    node, arm, a: { x: cx - a.rgt[0] * hw, y: cy - a.rgt[1] * hw },
    b: { x: cx + a.rgt[0] * hw, y: cy + a.rgt[1] * hw },
    mx: cx, my: cy, ux: a.rgt[0], uy: a.rgt[1], hw, len: hw * 2,
  };
}

/* pedestrians standing in a crosswalk that vehicles must respect */
function occupied(sim, node, arm) {
  const k = node.id + ':' + arm;
  const c = sim.pedCells[k];
  return !!c && c > 0;
}

/* --------------------------------------------------------------- spawning */

let pid = 1;

const SKIN = ['#e8b88a', '#c98d5f', '#8a5a3b', '#f0cfa9', '#5f3b26'];
const COAT = ['#4a9eda', '#e5533d', '#8b5cf6', '#3fb950', '#e3b341', '#ec6cb9', '#f0883e', '#c8ccd4'];

function spawnAt(sim, node, arm) {
  const cw = crosswalk(node, arm);
  const side = Math.random() < 0.5 ? 0 : 1;
  const start = side ? cw.a : cw.b;
  const end = side ? cw.b : cw.a;
  const p = {
    id: pid++, x: start.x, y: start.y, sx: start.x, sy: start.y,
    ex: end.x, ey: end.y, u: 0, speed: 26 + Math.random() * 16,
    skin: SKIN[(pid * 5) % SKIN.length], coat: COAT[(pid * 3 + 1) % COAT.length],
    node, arm, phase: 'wait', wait: 0, bob: Math.random() * 6.28,
    cw, side,
  };
  sim.peds.push(p);
  return p;
}

/* --------------------------------------------------------------- stepping */

function stepPeds(sim, dt) {
  const ctl = global.GridlockCtl;
  const counts = Object.create(null);

  for (const p of sim.peds) {
    p.bob += dt * 9;
    const mv = p.node.movements.find(m => m.arm === p.arm);
    const state = mv ? ctl.movementState(p.node, mv.id) : 'r';
    const walkOK = p.node.sKind === 'ped' && p.node.tKind === 'grn' && !p.node.preempt;

    if (p.phase === 'wait') {
      p.wait += dt;
      if (walkOK) { p.phase = 'walk'; }
      continue;
    }
    if (p.phase === 'walk') {
      const slow = p.node.sKind !== 'ped' && state !== 'r' ? 1.6 : 1;
      p.u += (p.speed * slow * dt) / p.cw.len;
      if (p.u >= 1) { p.phase = 'done'; continue; }
      p.x = p.sx + (p.ex - p.sx) * p.u;
      p.y = p.sy + (p.ey - p.sy) * p.u;
      const key = p.node.id + ':' + p.arm;
      counts[key] = (counts[key] || 0) + 1;
      continue;
    }
  }
  sim.pedCells = counts;

  // remove finished, respawn at the far corner (sidewalk circuit)
  const done = [];
  for (const p of sim.peds) if (p.phase === 'done') done.push(p);
  if (done.length) sim.peds = sim.peds.filter(p => p.phase !== 'done');

  // demand: random arrivals at crossings, weighted by nearby activity
  const rate = sim.cfg.pedTraffic;
  if (rate > 0 && sim.peds.length < sim.cfg.pedMax) {
    for (const node of sim.net.nodes) {
      for (const arm of node.arms) {
        if (node.app[arm].virtual) continue;
        if (sim.peds.length < sim.cfg.pedMax && Math.random() < rate * dt * 0.35) {
          const c = counts[node.id + ':' + arm] || 0;
          const waiting = sim.peds.filter(x => x.phase === 'wait' && x.node === node && x.arm === arm).length;
          if (c + waiting < 7) {
            const p = spawnAt(sim, node, arm);
            p.node.pedCalls++;
          }
        }
      }
    }
  }
}

/*jaywalker: someone crosses against the light anyway */
function jaywalk(sim) {
  const nodes = sim.net.nodes;
  if (!nodes.length) return null;
  const node = nodes[(Math.random() * nodes.length) | 0];
  const arms = node.arms.filter(a => !node.app[a].virtual);
  if (!arms.length) return null;
  const p = spawnAt(sim, node, arms[(Math.random() * arms.length) | 0]);
  p.speed *= 1.5;
  return p;
}

global.GridlockPed = { crosswalk, occupied, spawnAt, stepPeds, jaywalk };
})(typeof window !== 'undefined' ? window : globalThis);
