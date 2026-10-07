/* =====================================================================
   GRIDLOCK — ctl.js
   Signal control: fixed-time, actuated (loop detectors + pedestrian
   buttons), coordinated progression (green wave), emergency preemption.
   Also the per-vehicle stop decision, including right-turn-on-red.
   ===================================================================== */
(function (global) {
'use strict';

const N = () => global.GridlockNet;
const YELLOW = 2.4, ALLRED = 1.3;

/* signal colour for one movement at one node */
function movementState(node, mvId) {
  if (node.preempt) {
    if (!node.pAxis || !mvId) return 'r';
    const mv = node.movements.find(m => m.id === mvId);
    if (node.pSoft > 0) return node.pSoft > ALLRED && node.pPrev?.[mvId] === 'g' ? 'y' : 'r';
    if (!mv || mv.axis !== node.pAxis || mv.ring !== node.pRing) return 'r';
    return 'g';
  }
  const idx = node.stageOf[mvId];
  if (idx === undefined || idx < 0) return 'r';
  if (node.sKind === 'ped') return idx === node.prevStage && node.tKind === 'clr' ? 'y' : 'r';
  if (node.stage !== idx) return 'r';
  return node.tKind === 'grn' ? 'g' : node.tKind === 'yel' ? 'y' : 'r';
}

/* state a specific vehicle obeys at its exit stop line (RTOR aware) */
function exitState(sim, v) {
  const node = v.leg.target, mvId = v.mvId;
  if (!node || !mvId) return 'g';
  const mv = node.movements.find(m => m.id === mvId);
  if (!mv) return 'g';
  const state = movementState(node, mvId);
  if (global.GridlockPed.occupied(sim, node, mv.arm)) return 'r';
  if (mv.m === 'R' && sim.cfg.rtor && state === 'r' && node.sKind !== 'ped' && !node.preempt) {
    const gap = v.leg.exitS - v.s;
    if (gap < 9 && v.v < 1 && v.stoppedT >= 0.8) v.rtorGranted = node.id;
    if (v.rtorGranted !== node.id) return 'r';
    const crossing = sim.vehicles.some(o => o !== v && (
      (o.leg.from === node && o.s < o.leg.boxEnd) ||
      (o.leg.target === node && o.leg.exitS - o.s < 90 && o.v > 5 && movementState(node, o.mvId) === 'g')));
    return crossing ? 'r' : 'g';
  }
  return state;
}

/* --------------------------------------------------------------- stepping */

function stepSignals(sim, dt) {
  const t = sim.time;
  for (const node of sim.net.nodes) {
    if (sim.cfg.preemption && !node.preempt) {
      const req = preemptFor(sim, node);
      if (req?.axis) {
        node.pPrev = Object.fromEntries(node.movements.map(m => [m.id, movementState(node, m.id)]));
        node.preempt = 1; node.pAxis = req.axis; node.pSoft = YELLOW + ALLRED; node.pRing = req.ring;
      }
    }
    if (!sim.cfg.preemption && node.preempt) {
      node.preempt = 0; node.pAxis = null; node.pHold = 0; node.tKind = 'clr'; node.pT = 0; node.pending = 'veh'; node.sKind = 'veh';
    }
    if (node.preempt) { stepPreempt(sim, node, dt); continue; }

    node.pT += dt; node.sT += dt;

    if (node.tKind === 'grn') {
      if (node.sKind === 'ped') {
        if (node.pT >= pedTime(node)) {
          node.pedCalls = 0; node.tKind = 'clr'; node.pT = 0; node.pending = 'veh';
        }
        continue;
      }
      const st = node.stages[node.stage];
      const isLeft = st.rings.length === 1 && st.rings[0] === 1;
      const minG = isLeft ? 5 : 8;
      let maxG;
      if (node.mode === 'fixed' || node.mode === 'coordinated') {
        const share = sim.cycle / Math.max(1, node.vehStages);
        maxG = Math.max(minG, Math.round(share - YELLOW - ALLRED));
      } else {
        maxG = isLeft ? 15 : 42;
      }
      const demand = node.mode === 'fixed' ? 0 : (node.demand[st.i] || 0) + (node.queue[st.i] || 0) * 0.5;
      const extend = (node.mode !== 'actuated' || demand > 0) && node.pT < maxG;
      const forced = node.mode === 'coordinated' && coordDue(node, t);
      if (node.pT >= minG && (!extend || forced)) {
        const wantPed = node.ped && (node.pedCalls > 0 || t - node.lastPed > node.pedCycle);
        node.tKind = 'yel'; node.pT = 0; node.pending = wantPed ? 'ped' : 'veh';
      }
      continue;
    }
    if (node.tKind === 'yel') {
      if (node.pT >= YELLOW) { node.tKind = 'clr'; node.pT = 0; }
      continue;
    }
    if (node.tKind === 'clr') {
      if (node.pT >= ALLRED) advance(sim, node, t);
      continue;
    }
  }
}

function advance(sim, node, t) {
  node.prevStage = node.stage;
  if (node.pending === 'ped') {
    node.stage = node.pedStage; node.sKind = 'ped'; node.lastPed = t;
  } else if (node.mode !== 'actuated') {
    let s = node.stage;
    for (let i = 0; i < 10; i++) {
      s = (s + 1) % node.stages.length;
      const st = node.stages[s];
      if (st.type !== 'ped') break;
      if (node.ped && (node.pedCalls > 0 || t - node.lastPed > node.pedCycle)) {
        node.stage = s; node.sKind = 'ped'; node.lastPed = t; s = -1; break;
      }
    }
    if (s >= 0) { node.stage = node.mode === 'coordinated' ? coordStage(node, t) : s; node.sKind = 'veh'; }
  } else {
    let s = pickStage(node, t);
    if (s < 0 && node.sKind === 'ped') s = 0;
    if (s >= 0) { node.stage = s; node.sKind = 'veh'; }
  }
  node.tKind = 'grn'; node.pT = 0; node.sT = 0;
  node.stageAt[node.stage] = t;
}

/* NEMA-style choice: serve the busiest stage next, skipping ones with no
   detector call.  A stage that has waited past a fairness window is promoted
   so a quiet approach is never frozen out.  Returning -1 keeps the current
   stage green. */
function pickStage(node, t) {
  let best = -1, bestScore = 0;
  for (let i = 0; i < node.vehStages; i++) {
    if (i === node.prevStage) continue;
    const st = node.stages[i];
    const d = (node.demand[st.i] || 0) + (node.queue[st.i] || 0) * 0.5;
    const waited = t - (node.stageAt[i] || 0);
    const score = d + Math.max(0, waited - 12) * 0.4;
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return best;
}

/* coordinated mode: restart the cycle at the node's offset (progression) */
function coordStage(node, t) {
  const cyc = node.net.cycle;
  const phase = (((t - node.offset) % cyc) + cyc) % cyc;
  return Math.min(node.vehStages - 1, Math.floor(phase / (cyc / node.vehStages)));
}
function coordDue(node, t) { return coordStage(node, t) !== node.stage; }

function pedTime(node) {
  const widest = Math.max(44, node.maxLanes * N().LANEW[node.maxCls] + 22);
  return Math.max(node.pedWalk, Math.min(node.pedMax, widest / 15 + 3));
}

/* ---------------------------------------------------------- preemption */

function preemptFor(sim, node) {
  for (const v of sim.vehicles) {
    if (!v.em || v.leg.target !== node) continue;
    const d = v.leg.exitS - v.s;
    if (d < 240) {
      const mv = node.movements.find(m => m.id === v.mvId);
      return { axis: mv ? mv.axis : null, ring: mv ? mv.ring : 0 };
    }
  }
  return null;
}

function stepPreempt(sim, node, dt) {
  node.pSoft = Math.max(0, node.pSoft - dt);
  let near = false;
  for (const v of sim.vehicles) {
    if (!v.em) continue;
    if (v.leg.target === node && v.leg.exitS - v.s < 300) near = true;
    if (Math.hypot(v.x - node.x, v.y - node.y) < node.rad + 70) near = true;
  }
  if (near) { node.pHold = 0; }
  else {
    node.pHold = (node.pHold || 0) + dt;
    if (node.pHold > 2.2) {
      node.preempt = 0; node.pHold = 0; node.pAxis = null;
      node.tKind = 'clr'; node.pT = 0; node.pending = 'veh'; node.sKind = 'veh';
    }
  }
}

/* ------------------------------------------------------ mode / cycle setup */

function setMode(sim, mode) {
  const cyc = Math.round(sim.cycle);
  for (const node of sim.net.nodes) {
    node.mode = mode;
    node.offset = mode === 'coordinated'
      ? Math.round((node.c * 0.30 + node.r * 0.22) * cyc) % cyc
      : 0;
  }
}

function setCycle(sim, cyc) {
  sim.cycle = cyc;
  sim.net.cycle = cyc;
  setMode(sim, sim.mode);
}

global.GridlockCtl = {
  YELLOW, ALLRED,
  movementState, exitState, stepSignals, setMode, setCycle, pedTime, preemptFor,
};
})(typeof window !== 'undefined' ? window : globalThis);
