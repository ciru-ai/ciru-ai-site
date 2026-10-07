/* =====================================================================
   GRIDLOCK — sim.js
   Simulation core: network assembly, gate inflows, step order, metrics,
   incidents, and configuration.  Rendering reads sim.net / sim.vehicles.
   ===================================================================== */
(function (global) {
'use strict';

const N = () => global.GridlockNet;

const DEFAULTS = {
  rows: 5, cols: 6, spacing: 230, density: 0.82,
  demand: 1.0,            // inflow multiplier
  pedTraffic: 0.7,        // pedestrian arrival rate
  pedMax: 160,
  patience: 75,           // seconds stuck before a driver gives up
  rtor: true,             // right turn on red permitted
  preemption: true,       // emergency vehicle preemption
  protectedTurns: true,
};

function createSim(opts) {
  const cfg = Object.assign({}, DEFAULTS, opts || {});
  const net = N().buildGrid({
    rows: cfg.rows, cols: cfg.cols, spacing: cfg.spacing,
    density: cfg.density, cycle: 62, arterial: true,
  });
  const sim = {
    cfg, net,
    vehicles: [], peds: [], pedCells: {}, grid: new Map(),
    time: 0, cycle: 62, mode: 'actuated',
    stats: { spawned: 0, despawned: 0, fled: 0, blocked: 0, through: 0,
             tripTime: 0, tripN: 0, tripDist: 0, stops: 0, incidents: 0 },
    history: [], histT: 0,
    incident: null, selected: null, ambulance: null,
  };
  setProtected(sim, cfg.protectedTurns);
  setMode(sim, 'actuated');
  primeGates(sim);
  return sim;
}

function setMode(sim, mode) {
  sim.mode = mode;
  global.GridlockCtl.setMode(sim, mode);
}

function rebuild(sim, opts) {
  const cfg = Object.assign({}, sim.cfg, opts || {});
  const fresh = createSim(cfg);
  sim.cfg = fresh.cfg; sim.net = fresh.net;
  sim.vehicles = []; sim.peds = []; sim.pedCells = {}; sim.grid = new Map();
  sim.gateLegs = fresh.gateLegs;
  sim.stats = fresh.stats; sim.history = []; sim.histT = 0; sim.mark = 0;
  sim.incident = null; sim.selected = null; sim.ambulance = null;
  sim.time = 0; sim.cycle = fresh.cycle;
  setMode(sim, sim.mode);
  warmup(sim, 30);
}

/* pre-roll so the city is already busy when the user looks at it */
function warmup(sim, seconds) {
  const dt = 1 / 30;
  for (let t = 0; t < seconds; t += dt) step(sim, dt, true);
}

/* ------------------------------------------------------------ gate inflow */

/* one stub leg per virtual approach lane, with a Poisson arrival rate */
function primeGates(sim) {
  const t = N();
  sim.gateLegs = [];
  for (const gate of sim.net.gates) {
    for (let lane = 0; lane < gate.lanes; lane++) {
      const leg = global.GridlockVeh.gateLeg(sim, gate.node, gate.arm, lane);
      const nb = t.neighborOf(sim.net, gate.node, t.ACROSS[gate.arm]);
      const e = nb ? sim.net.edges.get(t.ekey(gate.node, nb)) : null;
      // veh per second per lane; 1.0 on the demand slider ≈ network capacity
      const base = e && e.cls === 3 ? 0.021 : e && e.cls === 2 ? 0.016 : 0.011;
      sim.gateLegs.push({ leg, rate: base });
    }
  }
}

function spawnFromGates(sim, dt) {
  const mult = sim.cfg.demand;
  if (mult <= 0 || !sim.gateLegs) return;
  for (const g of sim.gateLegs) {
    if (sim.vehicles.length > 640) return;
    const tail = legTail(g.leg);
    if (tail && tail.s < 24) continue;                       // stub is occupied
    if (Math.random() > g.rate * mult * dt) continue;
    const v = global.GridlockVeh.newVehicle(sim, g.leg, { s: 0, v: 45 });
    global.GridlockVeh.assignNext(sim, v);
    sim.vehicles.push(v);
    sim.stats.spawned++;
  }
}

function legTail(leg) {
  let best = null;
  for (const v of (leg.cars || [])) if (!best || v.s < best.s) best = v;
  return best;
}

/* ------------------------------------------------------------- incidents */

function dropIncident(sim, where) {
  const candidates = sim.vehicles.filter(v => v.incident <= 0 && !v.em);
  if (!candidates.length) return null;
  let v = null;
  if (where) {
    let bd = Infinity;
    for (const c of candidates) {
      const d = Math.hypot(c.x - where.x, c.y - where.y);
      if (d < bd && c.v < 40) { bd = d; v = c; }
    }
    if (!v || bd > 90) v = candidates[(Math.random() * candidates.length) | 0];
  } else {
    v = candidates[(Math.random() * candidates.length) | 0];
  }
  v.incident = 26 + Math.random() * 16;
  v.v = 0;
  sim.stats.incidents++;
  return v;
}

function clearIncidents(sim) {
  let count = 0;
  for (const v of sim.vehicles) { if (v.incident > 0) count++; v.incident = 0; }
  return count;
}

/* ------------------------------------------------------------- emergency */

function sendAmbulance(sim) {
  if (!sim.gateLegs || !sim.gateLegs.length) return null;
  global.GridlockVeh.groupCars(sim);
  const available = sim.gateLegs.filter(g => !legTail(g.leg) || legTail(g.leg).s >= 48);
  if (!available.length) return null;
  const leg = available[(Math.random() * available.length) | 0].leg;
  const v = global.GridlockVeh.newVehicle(sim, leg, {
    s: 0, v: 60, em: true, type: { k: 'amb', len: 34, w: 13, p: 0, vMul: 1.35, col: '#f5f7fa' },
    vmax: 120,
  });
  global.GridlockVeh.assignNext(sim, v);
  sim.vehicles.push(v);
  sim.stats.spawned++;
  v.em = true;
  v.amb = true;
  sim.ambulance = v.id;
  return v;
}

/* ------------------------------------------------------------------- step */

function step(sim, dt, warm) {
  global.GridlockVeh.groupCars(sim);
  if (!warm) spawnFromGates(sim, dt);
  else if (Math.random() < 0.6) spawnFromGates(sim, dt);
  global.GridlockVeh.detect(sim);
  global.GridlockCtl.stepSignals(sim, dt);
  global.GridlockVeh.stepVehicles(sim, dt);
  global.GridlockPed.stepPeds(sim, dt);
  sim.time += dt;

  if (!warm) {
    sim.histT += dt;
    if (sim.histT >= 1) {
      sim.histT = 0;
      sim.history.push({ t: sim.time, q: queueTotals(sim).q, s: speedAvg(sim), n: sim.vehicles.length });
      if (sim.history.length > 180) sim.history.shift();
      decayNodes(sim);
    }
  }
}

function decayNodes(sim) {
  for (const n of sim.net.nodes) { n.tp = n.tp * 0.72; }
}

/* -------------------------------------------------------------- metrics */

function queueTotals(sim) {
  let q = 0, n = 0;
  for (const v of sim.vehicles) { n++; if (v.v < 8) q++; }
  return { q, n };
}

function speedAvg(sim) {
  // moving average: a snapshot mean drops to near zero on every red,
  // which is what the delay metric is for
  let s = 0, n = 0;
  for (const v of sim.vehicles) { if (v.v < 1) continue; s += v.v; n++; }
  return n ? s / n / 6 * 3.6 : 0;           // km/h
}

function metrics(sim) {
  const q = queueTotals(sim);
  const s = speedAvg(sim);
  const avgTrip = sim.stats.tripN ? sim.stats.tripTime / sim.stats.tripN : 0;
  const avgDist = sim.stats.tripN ? sim.stats.tripDist / sim.stats.tripN : 0;
  const avgStops = sim.stats.tripN ? sim.stats.stops / sim.stats.tripN : 0;
  let delaySum = 0, delayN = 0;
  for (const n of sim.net.nodes) { delaySum += n.delaySum; delayN += n.delayN; }
  return {
    vehicles: sim.vehicles.length, queued: q.q, peds: sim.peds.length,
    speed: s, avgTrip, avgDist, avgStops,
    throughput: sim.stats.through,
    delay: delayN ? delaySum / delayN : 0,
    incidents: sim.stats.incidents,
    nodes: sim.net.nodes.length,
    avgDelayPerNode: delayN ? delaySum / delayN : 0,
    tripN: sim.stats.tripN,
  };
}

/* --------------------------------------------------------- configuration */

function setRoadClass(sim, a, b, cls) {
  const ok = N().setRoadClass(sim.net, a, b, cls);
  resetLegs(sim);
  return ok;
}

function setRoadOpen(sim, a, b, open, cls) {
  const ok = N().setRoadOpen(sim.net, a, b, open, cls);
  resetLegs(sim);
  return ok;
}

function resetLegs(sim) {
  for (const n of sim.net.all) { n.legCache.clear(); n.inLegs.length = 0; }
  N().pruneDeadEnds(sim.net);
  const veh = global.GridlockVeh;
  sim.vehicles = sim.vehicles.filter(v => {
    const old = v.leg;
    let leg;
    if (old.phase === 'gate') {
      const n = old.target;
      if (!n.active || !n.app[old.arriveArm]?.virtual) return false;
      leg = veh.gateLeg(sim, n, old.arriveArm, Math.min(old.arriveLane, n.app[old.arriveArm].lanes - 1));
    } else {
      const n = old.from, mv = n.active && n.movements.find(m => m.id === old.mvId);
      if (!mv || (old.target && !sim.net.edges.has(N().ekey(n, old.target)))) return false;
      leg = veh.outboundLeg(sim, n, mv, Math.min(old.arriveLane, n.app[mv.arm].lanes - 1));
    }
    v.s = Math.min(leg.len - 4, v.s / old.len * leg.len); v.leg = leg;
    veh.assignNext(sim, v); veh.sample(v);
    return true;
  });
  sim.peds = sim.peds.filter(p => p.node.active && p.node.app[p.arm] && !p.node.app[p.arm].virtual);
  for (const p of sim.peds) {
    p.cw = global.GridlockPed.crosswalk(p.node, p.arm);
    const a = p.side ? p.cw.a : p.cw.b, b = p.side ? p.cw.b : p.cw.a;
    p.sx = a.x; p.sy = a.y; p.ex = b.x; p.ey = b.y;
    p.x = a.x + (b.x - a.x) * p.u; p.y = a.y + (b.y - a.y) * p.u;
  }
  sim.pedCells = {};
  setMode(sim, sim.mode);
  primeGates(sim); veh.groupCars(sim); veh.rebuildGrid(sim);
}

function setNodeProtected(sim, n, on) {
  n.protectedTurns = on;
  N().buildStages(n);
  n.stage = 0; n.pT = 0; n.sT = 0; n.prevStage = -1;
  n.tKind = 'clr'; n.sKind = 'veh'; n.pending = 'veh';
}
function setProtected(sim, on) {
  sim.cfg.protectedTurns = on;
  for (const n of sim.net.all) setNodeProtected(sim, n, on);
}

global.GRIDLOCK = null;
global.GridlockSim = {
  createSim, rebuild, warmup, step, metrics, dropIncident, clearIncidents,
  sendAmbulance, setMode, setRoadClass, setRoadOpen, setProtected, setNodeProtected, queueTotals, speedAvg,
  DEFAULTS,
};
})(typeof window !== 'undefined' ? window : globalThis);
