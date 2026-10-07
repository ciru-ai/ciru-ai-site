/* =====================================================================
   GRIDLOCK — net.js   (topology, movements, conflict geometry, stages)
   Conventions
     - right-hand traffic; screen x right, y down; row r increases south
     - arm = the side of an intersection. OUTV[arm] points from the node
       toward that side. arm A is real when a road exists there.
     - approach A is the lane group used by vehicles ARRIVING through arm A:
       located outside the junction on side A, on the right of their heading.
       Lane index 0 is the leftmost lane (left turns), last is rightmost.
     - the departure corridor toward arm P shares its geometry with approach
       P (same physical road, opposite direction), mirrored about the
       centreline: depart = node + OUTV[P]*d - rgt*off.
     - a movement exits through EXIT_{T,L,R}[arm]; left/right turns may only
       target real arms.
   ===================================================================== */
(function (global) {
'use strict';

const SPEED = { 1: 34, 2: 48, 3: 62 };   // km/h by road class
const LANEW = { 1: 11, 2: 13, 3: 14 };   // lane width px by class
const ARMS  = ['N', 'E', 'S', 'W'];
const OUTV  = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const ACROSS = { N: 'S', E: 'W', S: 'N', W: 'E' };
const EXIT = { T: { N: 'S', E: 'W', S: 'N', W: 'E' },
               R: { E: 'N', N: 'W', W: 'S', S: 'E' },
               L: { E: 'S', N: 'E', W: 'N', S: 'W' }, U: { N: 'N', E: 'E', S: 'S', W: 'W' } };
const GATE_D = 0.62;    // gate (map edge) distance as a fraction of a block
const MERGE  = 40;      // junction exit point, past the stop line

const key = (r, c) => r + ',' + c;
const nk = n => key(n.r, n.c);
const ekey = (a, b) => (nk(a) < nk(b) ? nk(a) + '|' + nk(b) : nk(b) + '|' + nk(a));

/* ---------------------------------------------------------------- approach */

function approachGeom(node, arm, cls, lanes) {
  const o = OUTV[arm];
  const rgt = [o[1], -o[0]];                 // right of the inbound heading
  const lw = LANEW[cls];
  const laneCenters = [];
  for (let i = 0; i < lanes; i++) {
    const off = lw * (i + 0.5);              // from the road centreline
    laneCenters.push({ x: node.x + o[0] * node.rad + rgt[0] * off,
                       y: node.y + o[1] * node.rad + rgt[1] * off, off });
  }
  return { arm, cls, lanes, lw, gw: lw * lanes, out: o, rgt, node, virtual: false };
}

/* arrival lane point on arm `arm`, distance d from the node centre */
function arrivePt(node, arm, i, d) {
  const a = node.app[arm];
  const off = a.lw * (Math.min(i, a.lanes - 1) + 0.5);
  return { x: node.x + a.out[0] * d + a.rgt[0] * off,
           y: node.y + a.out[1] * d + a.rgt[1] * off };
}

/* departure lane point heading out toward `arm`, distance d from the centre */
function departPt(node, arm, i, d) {
  const a = node.app[arm];
  const off = a.lw * (Math.min(i, a.lanes - 1) + 0.5);
  return { x: node.x + a.out[0] * d - a.rgt[0] * off,
           y: node.y + a.out[1] * d - a.rgt[1] * off };
}

/* --------------------------------------------------------------- geometry */

function bez(p0, c0, c1, p1, t) {
  const m = 1 - t, a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, d = t * t * t;
  return { x: a * p0.x + b * c0.x + c * c1.x + d * p1.x,
           y: a * p0.y + b * c0.y + c * c1.y + d * p1.y };
}
function curve(p0, c0, c1, p1) {
  const chord = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  return build(p0, t => bez(p0, c0, c1, p1, t),
                Math.max(6, Math.min(30, Math.round(chord / 8) + 6)));
}
function line(p0, p1) {
  const n = Math.max(2, Math.round(Math.hypot(p1.x - p0.x, p1.y - p0.y) / 40) + 1);
  return build(p0, t => ({ x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t }), n);
}
function build(p0, f, n) {
  const pts = [{ x: p0.x, y: p0.y, s: 0 }];
  let len = 0;
  for (let i = 1; i <= n; i++) {
    const q = f(i / n);
    len += Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y);
    pts.push({ x: q.x, y: q.y, s: len });
  }
  return { pts, len };
}

/* ------------------------------------------------------------- node object */

function makeNode(r, c) {
  return {
    r, c, id: 'J' + key(r, c), x: 0, y: 0,
    app: {}, arms: [], rad: 40, maxCls: 1, maxLanes: 1,
    movements: [], stageOf: {}, stages: [], vehStages: 0, pedStage: -1,
    demand: [], queue: [],
    stage: 0, sT: 0, sKind: 'veh', tKind: 'grn', pT: 0, prevStage: -1, pending: null,
    mode: 'fixed', offset: 0,
    protectedTurns: true, ped: true, pedWalk: 6, pedMax: 13,
    pedCalls: 0, pedCycle: 120, lastPed: -9999,
    preempt: 0, pSoft: 0, pAxis: null, pRing: 0, pHold: 0,
    delaySum: 0, delayN: 0, tp: 0, legCache: new Map(), inLegs: [],
  };
}

function neighborOf(net, node, arm) {
  const o = OUTV[arm];
  return net.nodeMap.get(key(node.r + o[1], node.c + o[0])) || null;
}

/* geometric + signal rebuild of one intersection */
function rebuildNode(net, node) {
  const sp = net.spacing;
  node.app = {}; node.arms = []; node.movements = []; node.stageOf = {};
  node.maxCls = 1; node.maxLanes = 1;

  const real = [];
  for (const arm of ARMS) {
    const nb = neighborOf(net, node, arm);
    if (!nb) continue;
    const e = net.edges.get(ekey(node, nb));
    if (!e) continue;
    real.push(arm);
    node.maxCls = Math.max(node.maxCls, e.cls);
    node.maxLanes = Math.max(node.maxLanes, e.lanes);
  }
  node.rad = Math.max(30, Math.min(sp * 0.28, node.maxLanes * LANEW[node.maxCls] + 18));

  for (const arm of real) {
    const nb = neighborOf(net, node, arm);
    const e = net.edges.get(ekey(node, nb));
    node.app[arm] = approachGeom(node, arm, e.cls, e.lanes);
    node.arms.push(arm);
  }
  // virtual approach: no road on this side, but the opposite side has one.
  // Vehicles arrive from off-map here, and the corridor drains them again.
  for (const arm of ARMS) {
    const o = OUTV[arm];
    const nr = node.r + o[1], nc = node.c + o[0];
    if ((nr >= 0 && nr < net.rows && nc >= 0 && nc < net.cols) || node.app[arm] || !node.app[ACROSS[arm]]) continue;
    const x = node.app[ACROSS[arm]];
    node.app[arm] = approachGeom(node, arm, x.cls, x.lanes);
    node.app[arm].virtual = true;
    node.arms.push(arm);
  }

  for (const arm of node.arms) {
    const a = node.app[arm];
    for (const m of ['T', 'L', 'R', 'U']) {
      if (m === 'U' && node.arms.length !== 1) continue;
      const xa = EXIT[m][arm];
      // turns must land on a real road; going straight may leave the map
      if (!node.app[xa] || (node.app[xa].virtual && m !== 'T')) continue;
      if (a.virtual && m !== 'T') continue;
      const lane = (m === 'L' || m === 'U') ? 0 : m === 'R' ? a.lanes - 1 : Math.min(1, a.lanes - 1);
      node.movements.push({
        id: arm + m, arm, m, xa, lane,
        ring: (m === 'L' || m === 'U') ? 1 : 0,
        axis: (arm === 'N' || arm === 'S') ? 'NS' : 'EW',
        conflicts: [],
      });
    }
  }
  buildConflicts(node);
  buildStages(node);
  return node;
}

/* --------------------------------------------------------------- conflicts */

function buildConflicts(node) {
  const ms = node.movements;
  for (const mv of ms) mv.conflicts = [];
  for (let i = 0; i < ms.length; i++) {
    for (let j = i + 1; j < ms.length; j++) {
      const A = ms[i], B = ms[j];
      if (A.arm === B.arm) continue;
      if (A.arm === ACROSS[B.arm] && A.m === B.m) continue;      // parallel flow
      for (const p of crossings(node, A, B)) {
        A.conflicts.push({ x: p.x, y: p.y, s: 0, with: B.id });
        B.conflicts.push({ x: p.x, y: p.y, s: 0, with: A.id });
      }
    }
  }
}

/* where two movement centrelines cross inside the junction */
function crossings(node, A, B) {
  const r = node.rad + 6;
  const pa = sampleMv(node, A), pb = sampleMv(node, B);
  const out = [];
  for (let i = 0; i < pa.length - 1; i++) {
    for (let j = 0; j < pb.length - 1; j++) {
      const p = segCross(pa[i], pa[i + 1], pb[j], pb[j + 1]);
      if (p && Math.hypot(p.x - node.x, p.y - node.y) <= r) out.push(p);
    }
  }
  const merged = [];
  for (const p of out) if (!merged.some(q => Math.hypot(p.x - q.x, p.y - q.y) < 8)) merged.push(p);
  return merged;
}

/* turn curve: stop line of the approach -> merge point in the exit corridor */
function sampleMv(node, mv, arriveLane = mv.lane) {
  const lane = (mv.m === 'T' || mv.m === 'U') ? Math.min(arriveLane, node.app[mv.arm].lanes - 1) : mv.lane;
  const p0 = arrivePt(node, mv.arm, lane, node.rad);
  const lanesX = node.app[mv.xa].lanes;
  const xIdx = (mv.m === 'L' || mv.m === 'U') ? 0 : mv.m === 'R' ? lanesX - 1 : Math.min(lane, lanesX - 1);
  const p1 = departPt(node, mv.xa, xIdx, node.rad + MERGE);
  const a = node.app[mv.arm], u = OUTV[mv.xa];
  const k = mv.m === 'T' ? node.rad * 0.9
          : mv.m === 'R' ? Math.max(node.rad * 1.25, a.lw * 2.4)
          : node.rad * 2.2;
  const c0 = { x: p0.x - a.out[0] * k * 0.5, y: p0.y - a.out[1] * k * 0.5 };
  const c1 = { x: p1.x - u[0] * k * 0.5, y: p1.y - u[1] * k * 0.5 };
  return curve(p0, c0, c1, p1).pts;
}

function segCross(a, b, c, d) {
  const r1 = ori(a, b, c), r2 = ori(a, b, d);
  if ((r1 > 0) === (r2 > 0)) return null;
  const r3 = ori(c, d, a), r4 = ori(c, d, b);
  if ((r3 > 0) === (r4 > 0)) return null;
  const t = r3 / (r3 - r4);
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
}
function ori(a, b, c) { return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); }

/* ------------------------------------------------------------------ stages */
/* NEMA-style dual ring: ring 0 = through (+ right on red), ring 1 = left.
   protected: [NS thru][NS left][EW thru][EW left]; permissive: [NS][EW].
   A final pedestrian stage holds every vehicle red.                      */

function buildStages(node) {
  for (const mv of node.movements) node.stageOf[mv.id] = -1;
  const list = [];
  const add = (axis, rings) => {
    const mv = node.movements.filter(m => m.axis === axis && rings.indexOf(m.ring) >= 0);
    if (!mv.length) return;
    const i = list.length;
    list.push({ i, type: 'veh', axis, rings, mv });
    for (const m of mv) node.stageOf[m.id] = i;
  };
  if (node.protectedTurns) { add('NS', [0]); add('NS', [1]); add('EW', [0]); add('EW', [1]); }
  else                      { add('NS', [0, 1]); add('EW', [0, 1]); }
  node.vehStages = list.length;
  list.push({ i: list.length, type: 'ped', axis: 'PED', rings: [], mv: [] });
  node.pedStage = list.length - 1;
  node.stages = list;
  node.demand = list.map(() => 0);
  node.queue = list.map(() => 0);
  node.stageAt = list.map(() => 0);
  if (node.stage >= list.length || node.stages[node.stage].type === 'ped') {
    node.stage = 0; node.sT = 0; node.tKind = 'grn'; node.sKind = 'veh';
  }
}

/* ------------------------------------------------------------------- grid */

function rollCls() {
  const r = Math.random();
  return r < 0.36 ? 1 : r < 0.84 ? 2 : 3;
}

function buildGrid(opts) {
  const rows = opts.rows, cols = opts.cols, sp = opts.spacing;
  const net = { rows, cols, spacing: sp, W: (cols - 1) * sp, H: (rows - 1) * sp,
                nodes: [], nodeMap: new Map(), edges: new Map(),
                cycle: opts.cycle || 62 };

  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const n = makeNode(r, c);
    n.x = c * sp; n.y = r * sp;
    net.nodeMap.set(key(r, c), n); net.nodes.push(n);
  }
  const put = (a, b, cls) => net.edges.set(ekey(a, b), {
    a: nk(a), b: nk(b), cls, lanes: cls === 1 ? 1 : cls === 2 ? 2 : 3,
    dir: a.r === b.r ? 'H' : 'V',
  });
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols - 1; c++) {
    if (Math.random() < opts.density) put(net.nodeMap.get(key(r, c)), net.nodeMap.get(key(r, c + 1)), rollCls());
  }
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols; c++) {
    if (Math.random() < opts.density) put(net.nodeMap.get(key(r, c)), net.nodeMap.get(key(r + 1, c)), rollCls());
  }
  if (opts.arterial) {
    const ar = Math.min(1, rows - 1), ac = Math.min(1, cols - 1);
    for (let c = 0; c < cols - 1; c++) {
      const e = net.edges.get(ekey(net.nodeMap.get(key(ar, c)), net.nodeMap.get(key(ar, c + 1))));
      if (e) { e.cls = 3; e.lanes = 2; }
    }
    for (let r = 0; r < rows - 1; r++) {
      const e = net.edges.get(ekey(net.nodeMap.get(key(r, ac)), net.nodeMap.get(key(r + 1, ac))));
      if (e) { e.cls = 3; e.lanes = 2; }
    }
  }
  for (const n of net.nodes) { n.net = net; n.offset = (n.c * 0.30 + n.r * 0.22) * net.cycle; }
  net.all = net.nodes.slice();
  pruneDeadEnds(net);
  return net;
}

/* Keep connected roads selectable. A closure must not recursively erase
   unrelated streets. A one-road junction gets a U-turn; entries exist only
   at the city boundary, never on the road that the user just closed. */
function pruneDeadEnds(net) {
  net.nodeMap = new Map(net.all.map(n => [key(n.r, n.c), n]));
  for (const n of net.all) n.active = countRoads(net, n) > 0;
  net.nodes = net.all.filter(n => n.active);
  net.nodeMap = new Map(net.nodes.map(n => [key(n.r, n.c), n]));
  for (const n of net.nodes) rebuildNode(net, n);
  net.gates = computeGates(net);
}

/* off-map entry points: one per virtual approach */
function computeGates(net) {
  const gates = [];
  for (const n of net.nodes) for (const arm of n.arms) {
    if (!n.app[arm].virtual) continue;
    const a = n.app[arm];
    gates.push({ id: n.id + ':' + arm, node: n, arm, cls: a.cls, lanes: a.lanes, lw: a.lw });
  }
  return gates;
}

function countRoads(net, n) {
  let k = 0;
  for (const arm of ARMS) {
    const nb = neighborOf(net, n, arm);
    if (nb && net.edges.has(ekey(n, nb))) k++;
  }
  return k;
}

/* ------------------------------------------------------- configuration API */

/* change the class of the road between two adjacent nodes; 1 = single lane
   local, 2 = two-lane arterial, 3 = three-lane avenue. Paths, conflicts and
   stages downstream rebuild. */
function setRoadClass(net, a, b, cls) {
  const e = net.edges.get(ekey(a, b));
  if (!e) return false;
  e.cls = cls;
  e.lanes = cls === 1 ? 1 : cls === 2 ? 2 : 3;
  rebuildNode(net, a); rebuildNode(net, b);
  net.gates = computeGates(net);
  return true;
}

function setRoadOpen(net, a, b, open, cls) {
  const k = ekey(a, b);
  if (open) net.edges.set(k, { a: nk(a), b: nk(b), cls: cls || 2,
                               lanes: (cls || 2) === 1 ? 1 : (cls || 2) === 2 ? 2 : 3,
                               dir: a.r === b.r ? 'H' : 'V' });
  else net.edges.delete(k);
  rebuildNode(net, a); rebuildNode(net, b);
  net.gates = computeGates(net);
  return true;
}

function setLaneCount(net, a, b, lanes) {
  const e = net.edges.get(ekey(a, b));
  if (!e) return false;
  e.lanes = Math.max(1, Math.min(3, lanes));
  rebuildNode(net, a); rebuildNode(net, b);
  return true;
}

global.GridlockNet = {
  SPEED, LANEW, ARMS, OUTV, ACROSS, EXIT, GATE_D, MERGE,
  key, nk, ekey, neighborOf, makeNode, rebuildNode, buildGrid, countRoads, pruneDeadEnds,
  approachGeom, arrivePt, departPt, curve, line, sampleMv,
  setRoadClass, setRoadOpen, setLaneCount, buildStages,
};
})(typeof window !== 'undefined' ? window : globalThis);
