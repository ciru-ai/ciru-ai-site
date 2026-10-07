/* =====================================================================
   GRIDLOCK — veh.js
   Legs.  An outbound leg is one continuous polyline: the turn curve inside
   the junction it leaves, the whole block, and the stop line of the next
   intersection.  A gate leg runs from an off-map stub to a border node's
   stop line.  Two stop lines matter per leg: entry (s = 0, movement
   leg.mvId) and exit (s = len, movement v.mvId).  Car following is IDM
   with a spatial hash, so mixed traffic queues on any lane corridor.
   ===================================================================== */
(function (global) {
'use strict';

const N = () => global.GridlockNet;

/* ------------------------------------------------------------ leg geometry */

function gatePoint(node, arm, lane) {
  const a = node.app[arm];
  const d = node.net.spacing * N().GATE_D;
  const off = a.lw * (Math.min(lane, a.lanes - 1) + 0.5);
  return { x: node.x + a.out[0] * d + a.rgt[0] * off,
           y: node.y + a.out[1] * d + a.rgt[1] * off };
}

/* off-map stub -> stop line of border node `node` (arrival arm) */
function gateLeg(sim, node, arm, lane) {
  const t = N();
  const id = 'g|' + node.id + '|' + arm + '|' + lane;
  let leg = node.legCache.get(id);
  if (leg) return leg;
  const c = t.line(gatePoint(node, arm, lane), t.arrivePt(node, arm, lane, node.rad));
  leg = {
    id, pts: c.pts, len: c.len, phase: 'gate',
    entryS: -1, exitS: c.len, target: node, from: null,
    arriveArm: arm, arriveLane: Math.min(lane, node.app[arm].lanes - 1),
    mvId: null, conflicts: [], crosswalks: [], cls: node.app[arm].cls, lanes: node.app[arm].lanes,
  };
  node.legCache.set(id, leg);
  node.inLegs.push(leg);
  return leg;
}

/* leaves `node` through movement `mv`: junction curve + block + next stop line */
function outboundLeg(sim, node, mv, arriveLane) {
  const t = N();
  const id = 't|' + node.id + '|' + mv.id + '|' + arriveLane;
  let leg = node.legCache.get(id);
  if (leg) return leg;
  const lanesX = node.app[mv.xa].lanes;
  const xIdx = (mv.m === 'L' || mv.m === 'U') ? 0 : mv.m === 'R' ? lanesX - 1 : Math.min(arriveLane, lanesX - 1);
  const curve = t.sampleMv(node, mv, arriveLane);
  const nb = node.app[mv.xa].virtual ? null : t.neighborOf(sim.net, node, mv.xa);

  let pts, target = null, arriveArm = null, arriveLaneOut = xIdx, exitS;
  if (nb) {
    arriveArm = t.ACROSS[mv.xa];
    arriveLaneOut = Math.min(xIdx, nb.app[arriveArm].lanes - 1);
    const straight = t.line(curve[curve.length - 1], t.arrivePt(nb, arriveArm, arriveLaneOut, nb.rad));
    pts = joinPts(curve, straight.pts);
    exitS = pts[pts.length - 1].s;
    target = nb;
  } else {
    const straight = t.line(curve[curve.length - 1],
      t.departPt(node, mv.xa, xIdx, node.net.spacing * t.GATE_D));
    pts = joinPts(curve, straight.pts);
    exitS = Infinity;                      // drains off the map
  }
  const len = pts[pts.length - 1].s;

  leg = {
    id, pts, len, phase: 'out', entryS: 0, exitS, target, from: node,
    arriveArm, arriveLane: arriveLaneOut, mvId: mv.id,
    boxEnd: curve[curve.length - 1].s,
    conflicts: [], crosswalks: [], cls: node.app[mv.xa].cls, lanes: node.app[mv.xa].lanes,
  };
  for (const c of mv.conflicts) {
    leg.conflicts.push({ x: c.x, y: c.y, with: c.with, s: nearestS(pts, c.x, c.y) });
  }
  leg.conflicts.sort((a, b) => a.s - b.s);
  for (const arm of node.arms) {
    if (node.app[arm].virtual) continue;
    const cw = global.GridlockPed.crosswalk(node, arm);
    const s = hitPoly(cw.a, cw.b, pts);
    if (s !== null && s > 0.5 && s < len - 6) leg.crosswalks.push({ s, arm, node });
  }
  node.legCache.set(id, leg);
  return leg;
}

function joinPts(a, b) {
  const off = a[a.length - 1].s;
  const out = a.slice();
  for (let i = 1; i < b.length; i++) out.push({ x: b[i].x, y: b[i].y, s: off + b[i].s });
  return out;
}

function nearestS(pts, x, y) {
  let best = pts[pts.length - 1].s, bd = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = (pts[i].x - x) ** 2 + (pts[i].y - y) ** 2;
    if (d < bd) { bd = d; best = pts[i].s; }
  }
  return best;
}

function hitPoly(a, b, pts) {
  for (let i = 0; i < pts.length - 1; i++) {
    const t = segSeg(a, b, pts[i], pts[i + 1]);
    if (t !== null) return pts[i].s + t * (pts[i + 1].s - pts[i].s);
  }
  return null;
}
function segSeg(p1, p2, p3, p4) {
  const d1 = side(p1, p2, p3), d2 = side(p1, p2, p4);
  if ((d1 > 0) === (d2 > 0)) return null;
  const d3 = side(p3, p4, p1), d4 = side(p3, p4, p2);
  if ((d3 > 0) === (d4 > 0)) return null;
  return d1 / (d1 - d2);
}
function side(a, b, p) { return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); }

/* ------------------------------------------------------------ vehicle types */

const TYPES = [
  { k: 'car',   len: 26, w: 12, p: 0.70, vMul: 1.00, col: null },
  { k: 'suv',   len: 31, w: 13, p: 0.13, vMul: 0.97, col: null },
  { k: 'taxi',  len: 27, w: 12, p: 0.07, vMul: 1.04, col: '#f3b018' },
  { k: 'truck', len: 48, w: 14, p: 0.05, vMul: 0.86, col: null },
  { k: 'bus',   len: 64, w: 14, p: 0.02, vMul: 0.83, col: '#2f9e7d' },
  { k: 'bike',  len: 14, w: 6,  p: 0.03, vMul: 0.42, col: '#d0d7de' },
];
const CUM = (() => {
  const tot = TYPES.reduce((s, t) => s + t.p, 0);
  let a = 0; return TYPES.map(t => (a += t.p) / tot);
})();
function pickType() {
  const r = Math.random();
  for (let i = 0; i < CUM.length; i++) if (r <= CUM[i]) return TYPES[i];
  return TYPES[0];
}
const PALETTE = ['#e5533d', '#4a9eda', '#c8ccd4', '#3fb950', '#b48ef5',
                 '#f0883e', '#8b949e', '#e3b341', '#56d4dd', '#db61a2'];

/* ---------------------------------------------------------------- vehicles */

let vid = 1;

function newVehicle(sim, leg, opts) {
  const t = opts.type || pickType();
  const v = {
    id: vid++, kind: t.k, len: t.len, w: t.w,
    col: t.col || PALETTE[(vid * 7 + 3) % PALETTE.length],
    leg, s: opts.s === undefined ? 0 : opts.s, v: opts.v === undefined ? 0 : opts.v,
    vmax: opts.vmax || (N().SPEED[leg.cls || 2] / 3.6) * 6 * t.vMul * (0.9 + Math.random() * 0.2),
    mvId: null, wait: 0, moved: 0, trip: 0, stops: 0, stoppedT: 0,
    born: sim.time, incident: 0, em: !!opts.em, x: 0, y: 0, ang: 0,
  };
  sample(v);
  return v;
}

/* pick the movement this vehicle will make at its target node */
function assignNext(sim, v) {
  v.rtorGranted = null;
  const node = v.leg.target;
  if (!node) { v.mvId = null; return null; }
  const lanes = node.app[v.leg.arriveArm].lanes;
  const lane = v.leg.arriveLane;
  const first = lane === 0, last = lane === lanes - 1;
  const r = Math.random();
  const want = r < 0.18 ? 'L' : r < 0.42 ? 'R' : 'T';
  const order = lanes === 1 ? ['T', 'R', 'L']
              : first ? (want === 'L' ? ['L', 'T'] : ['T', 'L'])
              : last ? (want === 'R' ? ['R', 'T'] : ['T', 'R'])
              : ['T'];
  for (const m of order) {
    const mv = node.movements.find(x => x.arm === v.leg.arriveArm && x.m === m);
    if (mv) { v.mvId = mv.id; return mv; }
  }
  const any = node.movements.find(x => x.arm === v.leg.arriveArm);
  v.mvId = any ? any.id : null;
  return any || null;
}

/* v.x / v.y is the FRONT BUMPER — the point that must clear a stop line,
   conflict point or crosswalk — sampled from the lane path */
function sample(v) {
  const pts = v.leg.pts;
  const s = Math.max(0, Math.min(v.s, v.leg.len));
  let i = 1;
  while (i < pts.length - 1 && pts[i].s < s) i++;
  const a = pts[i - 1], b = pts[i];
  const f = b.s === a.s ? 0 : (s - a.s) / (b.s - a.s);
  v.x = a.x + (b.x - a.x) * f;
  v.y = a.y + (b.y - a.y) * f;
  if (b.x !== a.x || b.y !== a.y) v.ang = Math.atan2(b.y - a.y, b.x - a.x);
  // rear axle anchor for drawing and for gap measurement
  v.rx = v.x - Math.cos(v.ang) * v.len;
  v.ry = v.y - Math.sin(v.ang) * v.len;
}

/* -------------------------------------------------------------------- IDM */

/* world scale: 6 px = 1 m.  a=1.5 m/s^2, b=2.5 m/s^2, standstill gap 1.6 m */
const A_ACC = 9, B_DEC = 15, S0 = 10, TAU = 1.15, DELTA = 4;

function freeFlow(v) {
  return A_ACC * (1 - Math.pow(Math.min(1, v.v / v.vmax), DELTA));
}

/* standard IDM toward a moving leader */
function accel(v, gap, dv) {
  if (gap <= 0.5) return -B_DEC * 2.2;
  const ds = S0 + Math.max(0, v.v * TAU + (v.v * dv) / (2 * Math.sqrt(A_ACC * B_DEC)));
  return A_ACC * (1 - Math.pow(Math.min(1, v.v / v.vmax), DELTA) - Math.pow(ds / gap, 2));
}

/* Stop-to-obstacle rule: brake exactly as hard as needed to arrive at the
   line with v = 0, capped at comfortable braking.  Keeps cars from crawling
   from three blocks away and gives a correct yellow-light dilemma zone. */
function stopAccel(v, gap) {
  const slack = gap - 4;
  if (slack <= 2) return -B_DEC * 1.6;
  const need = (v.v * v.v) / (2 * slack);
  return -Math.min(B_DEC * 1.4, need);
}

/* ---------------------------------------------------------- spatial hash */

const CELL = 100;
function rebuildGrid(sim) {
  sim.grid.clear();
  for (const v of sim.vehicles) {
    const k = Math.floor(v.x / CELL) + ',' + Math.floor(v.y / CELL);
    let a = sim.grid.get(k);
    if (!a) { a = []; sim.grid.set(k, a); }
    a.push(v);
  }
}
function neighbors(sim, x, y) {
  const out = [];
  const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const a = sim.grid.get((cx + i) + ',' + (cy + j));
    if (a) for (let v of a) out.push(v);
  }
  return out;
}
function leaderOf(sim, v, range) {
  const cs = Math.cos(v.ang), sn = Math.sin(v.ang);
  let best = null, bestGap = Infinity;
  for (const o of neighbors(sim, v.x + cs * range * 0.5, v.y + sn * range * 0.5)) {
    if (o === v) continue;
    const turn = Math.abs(Math.atan2(Math.sin(o.ang - v.ang), Math.cos(o.ang - v.ang)));
    if (turn > 1.05) continue;                       // crossing: conflict rule owns it
    const dx = o.x - v.x, dy = o.y - v.y;
    const lon = dx * cs + dy * sn, lat = Math.abs(-dx * sn + dy * cs);
    if (lon < -4 || lon > range) continue;
    if (lat > v.w * 0.62 + o.w * 0.3) continue;
    const gap = lon - o.len;                      // front-to-rear bumper gap
    // a car from another leg that is already beside us is passing, not a
    // leader — braking for it would deadlock both streams in the junction
    if (gap < 0 && o.leg !== v.leg) continue;
    if (gap < bestGap) { bestGap = gap; best = o; }
  }
  return { lead: best, gap: bestGap };
}

/* ---------------------------------------------------------------- demand */

function detect(sim) {
  for (const node of sim.net.nodes) {
    for (let i = 0; i < node.stages.length; i++) { node.demand[i] = 0; node.queue[i] = 0; }
  }
  for (const v of sim.vehicles) {
    const node = v.leg.target;
    if (!node || !v.mvId) continue;
    const idx = node.stageOf[v.mvId];
    if (idx === undefined || idx < 0) continue;
    const d = v.leg.exitS - v.s;
    if (d >= 0 && d < 150) {
      node.demand[idx]++;
      if (v.v < 10 && d < 6) node.queue[idx]++;
    }
  }
}
/* ------------------------------------------------------------------- step */

/* bucket vehicles by leg so inflow can test the tail of a gate stub */
function groupCars(sim) {
  for (const g of sim.gateLegs || []) g.leg.cars = [];
  for (const v of sim.vehicles) {
    if (!v.leg.cars) v.leg.cars = [];
    v.leg.carsMark = v.leg.carsMark || 0;
  }
  const mark = (sim.mark = (sim.mark || 0) + 1);
  for (const v of sim.vehicles) {
    if (v.leg.carsMark !== mark) { v.leg.cars = []; v.leg.carsMark = mark; }
    v.leg.cars.push(v);
  }
}

function stepVehicles(sim, dt) {
  rebuildGrid(sim);
  const ctl = global.GridlockCtl;

  for (const v of sim.vehicles) {
    if (v.incident > 0) { v.incident -= dt; v.v = 0; sample(v); continue; }
    // every constraint is an IDM term (each already carries the free-flow
    // term), so the tightest one wins; open road falls back to freeFlow
    const free = freeFlow(v);
    let acc = free;

    // 1 — car following
    const L = leaderOf(sim, v, 170);
    if (L.lead) acc = Math.min(acc, accel(v, L.gap, v.v - L.lead.v));
    // 2 — conflict points inside the junction (committed cross traffic)
    if (v.leg.phase === 'out') {
      for (const c of v.leg.conflicts) {
        if (c.s <= v.s + 1) continue;
        if (zoneOpen(sim, v, c)) continue;
        const g = c.s - 2.5 - v.s;
        acc = Math.min(acc, stopAccel(v, g));
      }
    }

    // 4 — exit stop line (signal at the node we are approaching)
    if (isFinite(v.leg.exitS)) {
      const st = ctl.exitState(sim, v);
      const gap = v.leg.exitS - v.s;
      if (gap > 0 && st !== 'g') {
        // dilemma zone: on yellow a driver already committed keeps going
        const rush = st === 'y' && gap <= v.v * v.v / (2 * B_DEC) + 6;
        if (!rush) {
          acc = Math.min(acc, stopAccel(v, gap));
          if (gap < 10 && v.v < 5) v.wait += dt;
        }
      } else if (gap > 0 && v.leg.target) {
        // green, but if the block ahead cannot discharge us we wait behind
        // the stop line instead of blocking the box.  Room is measured from
        // just past the box exit, so cars crossing now do not count.
        const mv = v.leg.target.movements.find(m => m.id === v.mvId);
        if (mv && gap < 130) {
          const nxt = outboundLeg(sim, v.leg.target, mv, v.leg.arriveLane);
          if (legRoom(sim, nxt, nxt.boxEnd) < v.len + 22) acc = Math.min(acc, stopAccel(v, gap));
        }
      }
    }

    // 5 — pedestrians in the roadway ahead
    for (const cw of v.leg.crosswalks) {
      if (cw.s <= v.s + 1) continue;
      if (!global.GridlockPed.occupied(sim, cw.node, cw.arm)) continue;
      const g = cw.s - 6 - v.s;
      acc = Math.min(acc, stopAccel(v, g));
    }

    // Ambulances request a green; they still obey signals, queues and pedestrians.
    v.v = Math.max(0, Math.min(v.vmax, v.v + acc * dt));
    if (v.v < 5) v.stoppedT += dt;
    else { if (v.stoppedT > 0.6) v.stops++; v.stoppedT = 0; v.moved += dt; }
    const travel = v.v * dt;
    v.s += travel;
    // Enforce a red stop line even when one frame would overshoot it.
    if (Number.isFinite(v.leg.exitS) && ctl.exitState(sim, v) === 'r' && v.s > v.leg.exitS - 3) {
      v.s = Math.max(0, v.leg.exitS - 3); v.v = 0;
    }
    v.trip += travel;
  }

  // handoff / despawn
  let dirty = false;
  for (const v of sim.vehicles) {
    if (v.incident > 0) continue;
    if (v.s < v.leg.len - 0.3) { sample(v); continue; }
    const node = v.leg.target;
    if (!node) { v.done = true; dirty = true; sim.stats.despawned++; recordTrip(sim, v); continue; }
    let mv = node.movements.find(m => m.id === v.mvId);
    if (!mv) mv = assignNext(sim, v);
    if (!mv) { v.done = true; dirty = true; sim.stats.blocked++; recordTrip(sim, v); continue; }
    const over = Math.min(v.s - v.leg.len, 6);
    const lane = v.leg.arriveLane;
    node.delaySum += v.wait; node.delayN++; node.tp++;
    sim.stats.through++;
    v.wait = 0;
    v.leg = outboundLeg(sim, node, mv, lane);
    v.s = over;
    assignNext(sim, v);
    sample(v);
  }
  if (dirty) sim.vehicles = sim.vehicles.filter(v => !v.done);

  let flee = false;
  for (const v of sim.vehicles) if (v.wait > sim.cfg.patience) { v.done = true; flee = true; sim.stats.fled++; }
  if (flee) sim.vehicles = sim.vehicles.filter(v => !v.done);
}

function recordTrip(sim, v) {
  sim.stats.tripTime += sim.time - v.born;
  sim.stats.tripN++;
  sim.stats.tripDist += v.trip;
  sim.stats.stops += v.stops;
}

/* Can we commit to this conflict point?  Right of way goes to whoever is
   closer to the point along their own path — a strict order, so two cars
   stopped nose-to-nose can never deadlock: the nearer one moves, clears the
   circle, and the other becomes the nearer one. */
function zoneOpen(sim, v, c) {
  const cs = Math.cos(v.ang), sn = Math.sin(v.ang);
  const myDist = c.s - v.s;
  for (const o of neighbors(sim, c.x, c.y)) {
    if (o === v || o.leg === v.leg) continue;
    if (Math.hypot((o.rx + o.x) / 2 - c.x, (o.ry + o.y) / 2 - c.y) > 56) continue;
    const dx = o.x - v.x, dy = o.y - v.y;
    if (dx * cs + dy * sn < 2) continue;
    const turn = Math.abs(Math.atan2(Math.sin(o.ang - v.ang), Math.cos(o.ang - v.ang)));
    if (turn < 0.5) continue;                         // parallel, not a conflict
    const oc = o.leg.conflicts.find(k => k.with === v.mvId);
    if (!oc) continue;
    if (myDist <= oc.s - o.s) continue;               // we are at least as close
    return false;
  }
  return true;
}

/* how far we can drive along `leg` from `fromS` before a stopped vehicle
   blocks us; used to keep the junction box clear ("don't block the box") */
function legRoom(sim, leg, fromS) {
  const reach = 150;
  for (let d = 8; d < reach; d += 10) {
    const p = pointAt(leg, fromS + d);
    if (!p) return Infinity;
    for (const o of neighbors(sim, p.x, p.y)) {
      if (o.v > 12) continue;                        // flowing traffic clears
      if (Math.hypot((o.rx + o.x) / 2 - p.x, (o.ry + o.y) / 2 - p.y) < o.len * 0.5 + 8) return d;
    }
  }
  return Infinity;
}

function pointAt(leg, s) {
  const pts = leg.pts;
  if (s <= 0) return pts[0];
  if (s >= leg.len) return null;
  let i = 1;
  while (i < pts.length - 1 && pts[i].s < s) i++;
  const a = pts[i - 1], b = pts[i];
  const f = b.s === a.s ? 0 : (s - a.s) / (b.s - a.s);
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

global.GridlockVeh = {
  accel, sample, newVehicle, assignNext, stepVehicles, detect, groupCars,
  gateLeg, outboundLeg, gatePoint, leaderOf, rebuildGrid, neighbors,
  TYPES, pickType, hitPoly, nearestS, CELL, A_ACC, B_DEC, S0, TAU,
};
})(typeof window !== 'undefined' ? window : globalThis);
