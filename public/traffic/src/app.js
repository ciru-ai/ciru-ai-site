/* =====================================================================
   GRIDLOCK — app.js
   Canvas renderer, camera, picking, inspector panel, metrics charts.
   Reads sim.net / sim.vehicles; writes only sim.cfg and UI state.
   ===================================================================== */
(function (global) {
'use strict';

const $ = id => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
const wrap = $('wrap');

let sim = null;
let running = true, speed = 1, follow = false, acc = 0;
let inspectorKey = "";
let dpr = 1, vw = 0, vh = 0;
const cam = { x: 0, y: 0, k: 1 };
let sel = null;                       // {t:'node'|'edge'|'veh', ref}
let hover = null;
const ckHeat = $('ckHeat');

/* ---------------------------------------------------------------- camera */

function fit() {
  if (!sim || !vw || !vh) return;
  const margin = sim.net.spacing * global.GridlockNet.GATE_D + 40;
  const W = sim.net.W + margin * 2, H = sim.net.H + margin * 2;
  cam.k = Math.max(0.06, Math.min((vw - 28) / W, Math.max(80, vh - 180) / H));
  cam.x = sim.net.W / 2; cam.y = sim.net.H / 2;
  follow = false;
}
function toScreen(x, y) {
  return [vw / 2 + (x - cam.x) * cam.k, vh / 2 + (y - cam.y) * cam.k];
}
function toWorld(sx, sy) {
  return [(sx - vw / 2) / cam.k + cam.x, (sy - vh / 2) / cam.k + cam.y];
}

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  vw = Math.max(1, wrap.clientWidth); vh = Math.max(1, wrap.clientHeight);
  cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
  cv.style.width = vw + 'px'; cv.style.height = vh + 'px';
}

/* ----------------------------------------------------------- background */

const RND = (seed => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)(42);
const blockMemo = new Map();

function blockArt(r, c) {
  const k = r + ',' + c;
  if (blockMemo.has(k)) return blockMemo.get(k);
  const art = [];
  let s = (r * 73856093) ^ (c * 19349663);
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const n = 2 + ((rnd() * 3) | 0);
  for (let i = 0; i < n; i++) {
    const w = 0.24 + rnd() * 0.4, h = 0.24 + rnd() * 0.4;
    const x = rnd() * (1 - w), y = rnd() * (1 - h);
    art.push({ x, y, w, h, tone: rnd(), lit: rnd() < 0.55, seed: (rnd() * 1e6) | 0 });
  }
  const trees = [];
  for (let i = 0; i < 4; i++) if (rnd() < 0.3) trees.push({ x: rnd(), y: rnd(), r: 0.5 + rnd() * 0.8 });
  const out = { art, trees };
  blockMemo.set(k, out);
  return out;
}

function edgeHalf(e) { return e ? e.lanes * (global.GridlockNet.LANEW[e.cls]) / 2 : 0; }

function halfAt(node, arm) {
  const a = node.app[arm];
  return a ? a.gw / 2 : 0;
}

/* road corridor between two adjacent nodes (both directions) */
function roadSegments() {
  const out = [];
  const t = global.GridlockNet;
  for (const n of sim.net.all) {
    for (const arm of ['E', 'S']) {
      const o = t.OUTV[arm];
      const m = sim.net.all.find(m => m.r === n.r + o[1] && m.c === n.c + o[0]);
      if (!m) continue;
      const e = sim.net.edges.get(t.ekey(n, m));
      out.push({ a: n, b: m, e });
    }
  }
  return out;
}

/* ---------------------------------------------------------------- drawing */

function draw() {
  if (follow && sel?.t === 'veh') { cam.x = sel.ref.x; cam.y = sel.ref.y; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, 0, vw, vh);

  ctx.save();
  ctx.translate(vw / 2, vh / 2);
  ctx.scale(cam.k, cam.k);
  ctx.translate(-cam.x, -cam.y);

  drawBlocks();
  drawRoads();
  drawMarkings();
  drawCrosswalks();
  if (ckHeat.checked) drawHeat();
  drawSignals();
  drawPeds();
  drawVehicles();
  drawSelection();
  if ($('ckIds').checked) drawLabels();

  ctx.restore();
}

function drawBlocks() {
  const sp = sim.net.spacing, Nt = global.GridlockNet;
  for (let r = 0; r < sim.net.rows - 1; r++) for (let c = 0; c < sim.net.cols - 1; c++) {
    const x0 = c * sp, y0 = r * sp;
    // curb insets from the four bordering roads
    const seg = (a, b) => {
      const na = sim.net.nodeMap.get(Nt.key(a[0], a[1])), nb = sim.net.nodeMap.get(Nt.key(b[0], b[1]));
      if (!na || !nb) return 8;
      const e = sim.net.edges.get(Nt.ekey(na, nb));
      return e ? e.lanes * Nt.LANEW[e.cls] / 2 + 9 : 14;
    };
    const top = seg([r, c], [r, c + 1]), bot = seg([r + 1, c], [r + 1, c + 1]);
    const left = seg([r, c], [r + 1, c]), right = seg([r, c + 1], [r + 1, c + 1]);
    const bx = x0 + left, by = y0 + top;
    const bw = sp - right - left, bh = sp - top - bot;
    if (bw < 30 || bh < 30) continue;

    ctx.fillStyle = '#141b23';
    rr(bx, by, bw, bh, 6); ctx.fill();

    const { art, trees } = blockArt(r, c);
    for (const b of art) {
      const px = bx + b.x * bw, py = by + b.y * bh, pw = b.w * bw, ph = b.h * bh;
      const tone = 24 + b.tone * 16;
      ctx.fillStyle = `rgb(${tone | 0},${(tone + 7) | 0},${(tone + 15) | 0})`;
      rr(px, py, pw, ph, 3); ctx.fill();
      ctx.fillStyle = 'rgba(140,170,210,.045)';
      rr(px, py, pw, ph * 0.42, 3); ctx.fill();
      if (b.lit && cam.k > 0.55) {
        ctx.fillStyle = 'rgba(240,200,120,.10)';
        let s = b.seed;
        for (let i = 0; i < 10; i++) {
          s = (s * 1103515245 + 12345) >>> 0;
          const fx = px + 4 + (s % Math.max(1, pw - 10));
          s = (s * 1103515245 + 12345) >>> 0;
          const fy = py + 4 + (s % Math.max(1, ph - 8));
          ctx.fillRect(fx, fy, 3.2, 4.4);
        }
      }
    }
    for (const t of trees) {
      ctx.fillStyle = 'rgba(60,110,70,.5)';
      ctx.beginPath();
      ctx.arc(bx + t.x * bw, by + t.y * bh, 5 * t.r, 0, 6.283);
      ctx.fill();
    }
  }
}

function drawRoads() {
  ctx.lineCap = 'butt';
  for (const s of roadSegments()) {
    if (!s.e || !s.a.active || !s.b.active) { // closed or inactive road
      ctx.strokeStyle = 'rgba(120,140,170,.16)';
      ctx.setLineDash([6, 10]); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
      ctx.setLineDash([]);
      continue;
    }
    const w = 2 * s.e.lanes * global.GridlockNet.LANEW[s.e.cls] + 6;
    ctx.strokeStyle = '#232a33';
    ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
  }
  // Show entry and exit roads instead of leaving cars floating off the city.
  for (const gate of sim.net.gates) {
    const n = gate.node, a = n.app[gate.arm], d = sim.net.spacing * global.GridlockNet.GATE_D;
    ctx.strokeStyle = '#232a33'; ctx.lineWidth = a.gw * 2 + 6;
    ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.lineTo(n.x + a.out[0] * d, n.y + a.out[1] * d); ctx.stroke();
  }
  // intersection boxes
  for (const n of sim.net.nodes) {
    ctx.fillStyle = '#232a33';
    const R = n.rad + 3;
    rr(n.x - R, n.y - R, R * 2, R * 2, 12); ctx.fill();
  }
}

function drawMarkings() {
  const t = global.GridlockNet;
  for (const s of roadSegments()) {
    if (!s.e || !s.a.active || !s.b.active) continue;
    const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
    const L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
    const start = s.a.rad + 12, end = s.b.rad + 12;
    const line = off => {
      ctx.beginPath();
      ctx.moveTo(s.a.x - uy * off + ux * start, s.a.y + ux * off + uy * start);
      ctx.lineTo(s.b.x - uy * off - ux * end, s.b.y + ux * off - uy * end); ctx.stroke();
    };
    ctx.strokeStyle = 'rgba(230,204,135,.65)'; ctx.lineWidth = 1.5; ctx.setLineDash([]);
    line(-2); line(2);
    ctx.strokeStyle = 'rgba(230,235,242,.35)'; ctx.lineWidth = 1; ctx.setLineDash([12, 14]);
    for (let i = 1; i < s.e.lanes; i++) { line(i * t.LANEW[s.e.cls]); line(-i * t.LANEW[s.e.cls]); }
  }
  ctx.setLineDash([]);
}

function drawCrosswalks() {
  for (const n of sim.net.nodes) for (const arm of n.arms) {
    if (n.app[arm].virtual) continue;
    const cw = global.GridlockPed.crosswalk(n, arm);
    const dx = cw.b.x - cw.a.x, dy = cw.b.y - cw.a.y;
    const len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    ctx.fillStyle = 'rgba(225,232,240,.20)';
    const nZ = 7, zw = len / nZ;
    for (let i = 0; i < nZ; i++) {
      const t0 = i * zw + 2;
      ctx.save();
      ctx.translate(cw.a.x + ux * t0, cw.a.y + uy * t0);
      ctx.rotate(Math.atan2(uy, ux));
      ctx.fillRect(0, -9, zw - 4, 18);
      ctx.restore();
    }
  }
}

function drawHeat() {
  ctx.globalCompositeOperation = 'lighter';
  for (const v of sim.vehicles) {
    if (v.v > 26) continue;
    const a = 0.05 + 0.13 * (1 - v.v / 26);
    const g = ctx.createRadialGradient(v.rx, v.ry, 2, v.rx, v.ry, 46);
    g.addColorStop(0, `rgba(229,83,61,${a.toFixed(3)})`);
    g.addColorStop(1, 'rgba(229,83,61,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(v.rx, v.ry, 46, 0, 6.283); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawSignals() {
  const ctl = global.GridlockCtl;
  for (const n of sim.net.nodes) {
    for (const arm of n.arms) {
      const a = n.app[arm];
      if (a.virtual) continue;
      const d = n.rad + 7;
      const bx = n.x + a.out[0] * d, by = n.y + a.out[1] * d;
      const rgt = a.rgt;
      // signal head beside the right-hand stop line
      const hx = bx + rgt[0] * (a.gw + 7), hy = by + rgt[1] * (a.gw + 7);
      const main = n.movements.find(m => m.arm === arm && m.m === 'T') || n.movements.find(m => m.arm === arm);
      const thru = main ? ctl.movementState(n, main.id) : 'r';
      const left = ctl.movementState(n, arm + (n.stageOf[arm + 'L'] === undefined ? 'U' : 'L'));
      ctx.fillStyle = '#0c1117';
      rr(hx - 4.5, hy - 12.5, 9, 25, 3); ctx.fill();
      dot(hx, hy - 7.5, lamp(thru, 'g'));
      dot(hx, hy, lamp(thru, 'y'));
      dot(hx, hy + 7.5, lamp(thru, 'r'));
      // left-turn arrow head on the far left of the same approach
      if (n.movements.some(m => m.arm === arm && (m.m === 'L' || m.m === 'U')) && cam.k > 0.5) {
        const lx = bx - rgt[0] * (a.gw + 7), ly = by - rgt[1] * (a.gw + 7);
        ctx.fillStyle = '#0c1117';
        rr(lx - 4.5, ly - 8, 9, 16, 3); ctx.fill();
        dot(lx, ly, left === 'g' ? '#3fb950' : left === 'y' ? '#e3b341' : '#5b2222');
      }
    }
  }
}

function lamp(state, which) {
  if (which === 'g') return state === 'g' ? '#3fb950' : '#16351f';
  if (which === 'y') return state === 'y' ? '#e3b341' : '#3a2f14';
  return state === 'r' ? '#e5533d' : '#3a1a16';
}
function dot(x, y, col) {
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 6.283); ctx.fill();
}

function drawVehicles() {
  for (const v of sim.vehicles) {
    ctx.save();
    ctx.translate(v.rx, v.ry);
    ctx.rotate(v.ang);
    ctx.translate(0, -v.w / 2);
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    rr(1, 1.5, v.len, v.w, 3); ctx.fill();
    ctx.fillStyle = v.col;
    rr(0, 0, v.len, v.w, 3); ctx.fill();
    // windshield / roof shading
    ctx.fillStyle = 'rgba(10,15,22,.35)';
    if (v.kind === 'bus' || v.kind === 'truck') rr(v.len * 0.62, 1.2, v.len * 0.22, v.w - 2.4, 2);
    else rr(v.len * 0.55, 1.4, v.len * 0.24, v.w - 2.8, 2);
    ctx.fill();
    // brake lights
    const braking = v.v < 3 || v.brake === true;
    ctx.fillStyle = braking ? '#ff5a48' : '#7a2c25';
    ctx.fillRect(0.5, 1.5, 2, 2.6); ctx.fillRect(0.5, v.w - 4.1, 2, 2.6);
    // headlights
    ctx.fillStyle = 'rgba(255,240,190,.85)';
    ctx.fillRect(v.len - 2.4, 1.4, 2, 2.2); ctx.fillRect(v.len - 2.4, v.w - 3.6, 2, 2.2);
    if (v.em) {
      const t = (sim.time * 6) | 0;
      ctx.fillStyle = t % 2 ? '#ff3b30' : 'rgba(255,59,48,.15)';
      ctx.fillRect(v.len * 0.35, 0.8, 5, 3.4);
      ctx.fillStyle = t % 2 ? 'rgba(48,120,255,.15)' : '#3078ff';
      ctx.fillRect(v.len * 0.35 + 5.5, 0.8, 5, 3.4);
    }
    if (v.incident > 0) {
      ctx.rotate(-v.ang);
      ctx.fillStyle = sim.time % 1 < 0.6 ? '#e3b341' : '#8a6d1f';
      ctx.beginPath();
      ctx.moveTo(v.len / 2, -8); ctx.lineTo(v.len / 2 + 5, -1); ctx.lineTo(v.len / 2 - 5, -1);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

function drawPeds() {
  for (const p of sim.peds) {
    const bob = Math.sin(p.bob) * 0.8;
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.beginPath(); ctx.ellipse(p.x + 0.8, p.y + 1.6, 2.6, 1.4, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = p.coat;
    rr(p.x - 2.2, p.y - 3 + bob * 0.3, 4.4, 6.2, 1.8); ctx.fill();
    ctx.fillStyle = p.skin;
    ctx.beginPath(); ctx.arc(p.x, p.y - 4 + bob * 0.4, 1.9, 0, 6.283); ctx.fill();
  }
}

function drawSelection() {
  ctx.lineWidth = 2 / cam.k;
  if (sel?.t === 'node') {
    ctx.strokeStyle = '#81c7ef';
    ctx.beginPath(); ctx.arc(sel.ref.x, sel.ref.y, sel.ref.rad + 18, 0, 6.283); ctx.stroke();
  } else if (sel?.t === 'edge') {
    ctx.strokeStyle = 'rgba(129,199,239,.9)';
    ctx.beginPath(); ctx.moveTo(sel.a.x, sel.a.y); ctx.lineTo(sel.b.x, sel.b.y); ctx.stroke();
  } else if (sel?.t === 'veh') {
    ctx.strokeStyle = '#f2c76b';
    const v = sel.ref;
    ctx.beginPath(); ctx.arc((v.x + v.rx) / 2, (v.y + v.ry) / 2, v.len * 0.6 + 6, 0, 6.283); ctx.stroke();
  }
  if (hover?.t === 'node' && hover.ref !== sel?.ref) {
    ctx.strokeStyle = 'rgba(129,199,239,.5)';
    ctx.beginPath(); ctx.arc(hover.ref.x, hover.ref.y, hover.ref.rad + 16, 0, 6.283); ctx.stroke();
  }
}
function drawLabels() {
  ctx.font = `${Math.max(11, 11 / cam.k)}px sans-serif`; ctx.textAlign = 'center';
  for (const n of sim.net.nodes) {
    const y = n.y - n.rad - 24;
    const width = ctx.measureText(n.id).width + 12 / cam.k;
    ctx.fillStyle = '#131c26'; rr(n.x - width / 2, y - 14 / cam.k, width, 20 / cam.k, 3 / cam.k); ctx.fill();
    ctx.fillStyle = '#edf3f8'; ctx.fillText(n.id, n.x, y);
  }
  ctx.textAlign = 'left';
}

function rr(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ------------------------------------------------------------- picking */

function pick(mx, my) {
  const [wx, wy] = toWorld(mx, my);
  let best = null, bd = Math.min(30, 9 / cam.k);
  for (const v of sim.vehicles) {
    const d = Math.hypot((v.rx + v.x) / 2 - wx, (v.ry + v.y) / 2 - wy);
    if (d < bd) { bd = d; best = { t: 'veh', ref: v }; }
  }
  if (best) return best;
  for (const n of sim.net.nodes) {
    const d = Math.hypot(n.x - wx, n.y - wy);
    if (d < n.rad + 10) return { t: 'node', ref: n };
  }
  for (const s of roadSegments()) {
    const d = distSeg(wx, wy, s.a.x, s.a.y, s.b.x, s.b.y);
    const half = s.e ? s.e.lanes * global.GridlockNet.LANEW[s.e.cls] / 2 + 8 : 12;
    if (d < half + 6) {
      const dd = d - half * 0.5;
      if (dd < bd) { bd = dd; best = { t: 'edge', a: s.a, b: s.b, e: s.e }; }
    }
  }
  return best;
}
function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const L2 = dx * dx + dy * dy;
  let t = L2 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0;
  t = Math.max(0.12, Math.min(0.88, t));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

/* ---------------------------------------------------------------- metrics */

/* HCM signal LOS, control delay in seconds per vehicle */
function losOf(dly) {
  return dly <= 10 ? ['A', '#3fb950'] : dly <= 20 ? ['B', '#7ee787']
       : dly <= 35 ? ['C', '#e3b341'] : dly <= 55 ? ['D', '#f0883e']
       : dly <= 80 ? ['E', '#e5533d'] : ['F', '#ff7b72'];
}

function updMetrics() {
  const m = global.GridlockSim.metrics(sim);
  $('mVeh').textContent = m.vehicles;
  $('mThr').textContent = m.tripN;
  $('mSpd').textContent = m.speed.toFixed(0);
  const [l, c] = losOf(m.delay);
  $('mLos').textContent = l; $('mLos').style.color = c;
  $('losHint').textContent = `Grade ${l}: average signal delay ${m.delay.toFixed(1)} seconds.`;
  $('mQ').textContent = m.queued; $('mDel').textContent = m.delay.toFixed(1) + ' s';
  $('mFled').textContent = sim.stats.fled;
  const incidents = sim.vehicles.filter(v => v.incident > 0).length;
  $('mBlk').textContent = incidents;
  $('bClrInc').disabled = incidents === 0;
  $('bInc').disabled = !sim.vehicles.some(v => v.incident <= 0 && !v.em);
  $('bAmb').disabled = !sim.gateLegs.length;
  const mm = Math.floor(sim.time / 60), ss = Math.floor(sim.time % 60);
  $('clock').textContent = `${mm}:${String(ss).padStart(2, '0')}`;
  $('mapSummary').textContent = `${sim.cfg.rows} × ${sim.cfg.cols} grid · ${m.nodes} intersections`;
  $('mapGuide').textContent = m.nodes ? 'Drag to explore. Select a road, intersection, or vehicle.' : 'No connected roads. Increase road coverage or rebuild the city.';
  const proto = $('ckProt');
  proto.indeterminate = sim.net.nodes.some(n => n.protectedTurns !== sim.cfg.protectedTurns);
  drawSpark();
  if (sel?.t === 'veh' && !sim.vehicles.includes(sel.ref)) { sel = null; follow = false; inspectorKey = ''; toast('Vehicle trip finished or removed by a road edit.'); }
  if (sel?.t === 'node' && !sel.ref.active) { sel = null; inspectorKey = ''; }
  renderInspector();
}

function drawSpark() {
  const c = $('spark'), g = c.getContext('2d');
  const w = c.clientWidth, h = c.clientHeight;
  if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const H = sim.history;
  if (H.length < 2) return;
  const maxQ = Math.max(30, ...H.map(x => x.q));
  const line = (key, col, max, off) => {
    g.strokeStyle = col; g.lineWidth = 1.4; g.beginPath();
    H.forEach((x, i) => {
      const px = (i / (H.length - 1)) * (w - 8) + 4;
      const py = h - 5 - (Math.min(max, x[key]) / max) * (h - 12) + off;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    });
    g.stroke();
  };
  line('q', 'rgba(229,83,61,.85)', maxQ, 0);
  line('s', 'rgba(74,158,218,.85)', 60, 0);

}

/* ------------------------------------------------------------ inspector */

function phaseLabel(st) { return st?.rings.length === 2 ? 'traffic' : st?.rings.includes(1) ? 'left turns' : 'through traffic'; }
const modes = {
  fixed: 'Each signal uses a set green duration, whether traffic is waiting or not.',
  actuated: 'Signals respond to traffic waiting at each approach.',
  coordinated: 'Timed greens use offsets between intersections to help traffic progress.',
};
function selectItem(item, track = false) {
  sel = item; follow = track; inspectorKey = '';
  if (track && item?.t === 'veh') { cam.x = item.ref.x; cam.y = item.ref.y; cam.k = Math.max(cam.k, 0.8); }
  renderInspector();
  if (item) setPanel('inspector');
}
function setPanel(name) {
  document.body.dataset.panel = name;
  document.querySelectorAll('.panel-nav button').forEach(b => {
    const on = b.dataset.panel === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
  });
}
function renderInspector() {
  const body = $('inspBody');
  const key = sel ? sel.t === 'edge' ? `edge:${sel.a.id}:${sel.b.id}:${sim.net.edges.get(global.GridlockNet.ekey(sel.a,sel.b))?.cls || 0}`
    : `${sel.t}:${sel.ref.id}:${sel.t === 'node' ? sel.ref.protectedTurns : follow}` : `empty:${sim.net.nodes.length}:${!!sim.vehicles.length}`;
  if (key !== inspectorKey) {
    inspectorKey = key;
    if (!sel) {
      body.innerHTML = `<div class="empty-inspector"><h3>Explore the network</h3><p>Select an intersection to tune signals, a road to change its lanes, or a vehicle to follow its trip.</p><div class="inspect-list"><button class="btn" data-act="picknode" ${sim.net.nodes.length ? '' : 'disabled'}>Inspect an intersection</button><button class="btn" data-act="pickroad">Inspect a road</button><button class="btn" data-act="pickveh" ${sim.vehicles.length ? '' : 'disabled'}>Follow a vehicle</button></div></div>`;
      return;
    }
    if (sel.t === 'veh') {
      const v = sel.ref;
      body.innerHTML = `<div class="kv"><span>Vehicle</span><b>${v.kind === 'amb' ? 'Ambulance' : v.kind} #${v.id}</b></div>
        <div class="kv"><span>Speed</span><b data-live="speed"></b></div><div class="kv"><span>Distance traveled</span><b data-live="distance"></b></div><div class="kv"><span>Stops</span><b data-live="stops"></b></div><div class="kv"><span>Current wait</span><b data-live="wait"></b></div><div class="kv"><span>Next turn</span><b data-live="movement"></b></div><div class="kv"><span>Lane incident</span><b data-live="incident"></b></div><div class="inspector-actions"><button class="btn ${follow ? 'on' : ''}" data-act="follow" aria-pressed="${follow}">${follow ? 'Stop following' : 'Follow vehicle'}</button><button class="btn" data-act="unsel">Deselect</button></div>`;
    } else if (sel.t === 'edge') {
      const e = sim.net.edges.get(global.GridlockNet.ekey(sel.a, sel.b)); sel.e = e || null;
      body.innerHTML = `<div class="kv"><span>Road</span><b>${sel.a.id} to ${sel.b.id}</b></div><div class="kv"><span>Status</span><b>${e ? sel.a.active && sel.b.active ? 'Open' : 'Disconnected' : 'Closed'}</b></div>` + (e ?
        `<div class="kv"><span>Speed limit</span><b>${global.GridlockNet.SPEED[e.cls]} km/h</b></div><p class="hint">Lanes in each direction</p><div class="seg full" role="group" aria-label="Road lanes">${[1,2,3].map(i=>`<button class="btn ${e.cls===i?'on':''}" data-act="cls" data-v="${i}" aria-pressed="${e.cls===i}">${i} ${i===1?'lane':'lanes'}</button>`).join('')}</div><p class="hint">Road edits reroute existing traffic. Vehicles on a closed road are removed.</p><div class="inspector-actions"><button class="btn" data-act="close">Close road</button><button class="btn" data-act="unsel">Deselect</button></div>` :
        `<div class="field"><label for="reopenCls">Lanes on reopening</label><select id="reopenCls"><option value="1">1 lane · local</option><option value="2" selected>2 lanes · arterial</option><option value="3">3 lanes · avenue</option></select></div><div class="inspector-actions"><button class="btn" data-act="reopen">Reopen road</button><button class="btn" data-act="unsel">Deselect</button></div>`);
    } else {
      const n = sel.ref;
      body.innerHTML = `<div class="field"><label for="nodeJump">Intersection</label><select id="nodeJump">${sim.net.nodes.map(x=>`<option value="${x.id}" ${x===n?'selected':''}>${x.id}</option>`).join('')}</select></div><div class="kv"><span>Current phase</span><b class="phase" data-live="phase"></b></div><p class="hint">Demand by signal phase</p><div class="bars">${n.stages.slice(0,n.vehStages).map((st,i)=>`<div class="bar" title="${st.axis} ${phaseLabel(st)}"><em>${st.axis}${st.rings.length===1&&st.rings.includes(1)?' L':''}</em><i data-bar="${i}"></i></div>`).join('')}</div><div class="kv"><span>Vehicles waiting</span><b data-live="queue"></b></div><div class="kv"><span>Average signal delay</span><b data-live="delay"></b></div><div class="kv"><span>Crossing requests</span><b data-live="calls"></b></div><div class="kv"><span>Coordination offset</span><b data-live="offset"></b></div><div class="inspector-actions"><button class="btn" data-act="pedreq">Request crossing</button><button class="btn ${n.protectedTurns?'on':''}" data-act="prot" aria-pressed="${n.protectedTurns}">${n.protectedTurns?'Protected left turns':'Permissive left turns'}</button><button class="btn" data-act="unsel">Deselect</button></div>`;
    }
  }
  if (!sel) return;
  const put = (key,text) => { const el=body.querySelector(`[data-live="${key}"]`); if(el) el.textContent=text; };
  if (sel.t === 'veh') {
    const v=sel.ref; put('speed', (v.v/6*3.6).toFixed(1)+' km/h'); put('distance',(v.trip/6000).toFixed(2)+' km'); put('stops',v.stops); put('wait',v.wait.toFixed(1)+' s'); put('movement',v.mvId ? ({T:'Straight',L:'Left turn',R:'Right turn',U:'U-turn'}[v.mvId.slice(1)] || v.mvId) : 'Leaving city'); put('incident',v.incident>0 ? Math.ceil(v.incident)+' s remaining' : 'None');
  } else if (sel.t === 'node') {
    const n=sel.ref, st=n.stages[n.stage];
    const phase=n.preempt?'Ambulance priority':n.sKind==='ped'?'Pedestrian crossing':`${st?.axis || ''} ${phaseLabel(st)} · ${{grn:'green',yel:'yellow',clr:'all red'}[n.tKind]}`;
    put('phase',phase); put('queue',n.queue.reduce((a,b)=>a+b,0)); put('delay',(n.delayN?n.delaySum/n.delayN:0).toFixed(1)+' s'); put('calls',n.pedCalls); put('offset',n.offset.toFixed(1)+' s');
    body.querySelectorAll('[data-bar]').forEach(bar=>{const i=+bar.dataset.bar;bar.style.height=Math.max(4,Math.min(100,((n.demand[i]||0)+(n.queue[i]||0)*.7)*12))+'%';bar.style.background=n.stage===i&&n.tKind==='grn'?'#62ca96':'#81c7ef';});
  }
}
$('inspBody').addEventListener('change', e => {
  if(e.target.id==='nodeJump') selectItem({t:'node',ref:sim.net.nodes.find(n=>n.id===e.target.value)});
});
$('inspBody').addEventListener('click', ev => {
  const btn=ev.target.closest('button[data-act]'); if(!btn) return;
  const act=btn.dataset.act;
  if(act==='picknode') { const n=sim.net.nodes[0]; if(n) { selectItem({t:'node',ref:n}); cam.x=n.x;cam.y=n.y;cam.k=Math.max(cam.k,.6); } return; }
  if(act==='pickroad') { const roads=roadSegments(); const road=roads.find(s=>s.e&&s.a.active&&s.b.active)||roads[0]; if(road) selectItem({t:'edge',...road}); return; }
  if(act==='pickveh') { if(sim.vehicles[0]) selectItem({t:'veh',ref:sim.vehicles[0]},true); return; }
  if(act==='unsel') { selectItem(null); return; }
  if(!sel) return;
  if(act==='follow') { follow=!follow; if(follow) cam.k=Math.max(cam.k,.8); }
  else if(act==='cls') { global.GridlockSim.setRoadClass(sim,sel.a,sel.b,+btn.dataset.v); toast('Road updated. Traffic rerouted.'); }
  else if(act==='close') { global.GridlockSim.setRoadOpen(sim,sel.a,sel.b,false); toast('Road closed. Other routes stay active.'); }
  else if(act==='reopen') { global.GridlockSim.setRoadOpen(sim,sel.a,sel.b,true,+$('reopenCls').value); toast('Road reopened.'); }
  else if(act==='pedreq') { sel.ref.pedCalls+=1; toast(running?'Crossing requested for the next available phase.':'Crossing requested. Resume to serve it.'); }
  else if(act==='prot') { global.GridlockSim.setNodeProtected(sim,sel.ref,!sel.ref.protectedTurns); toast('Left-turn phases updated at this intersection.'); }
  inspectorKey=''; updMetrics();
  const replacement=$('inspBody').querySelector(`[data-act="${act}"]${btn.dataset.v?`[data-v="${btn.dataset.v}"]`:''}`);
  replacement?.focus({preventScroll:true});
});

let drag=null;
cv.addEventListener('pointerdown',e=>{
  if(drag||e.button!==0) return;
  follow=false; drag={id:e.pointerId,x:e.clientX,y:e.clientY,camx:cam.x,camy:cam.y,moved:0}; cv.classList.add('dragging'); cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove',e=>{
  const r=cv.getBoundingClientRect();
  if(!drag){hover=pick(e.clientX-r.left,e.clientY-r.top);return;}
  if(e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  drag.moved=Math.max(drag.moved,Math.abs(dx)+Math.abs(dy)); cam.x=drag.camx-dx/cam.k; cam.y=drag.camy-dy/cam.k;
});
function endDrag(){drag=null;cv.classList.remove('dragging');}
cv.addEventListener('pointerup',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const wasDrag=drag.moved>5; endDrag();
  if(wasDrag)return;
  const r=cv.getBoundingClientRect();selectItem(pick(e.clientX-r.left,e.clientY-r.top));
});
cv.addEventListener('pointercancel',endDrag);cv.addEventListener('lostpointercapture',endDrag);window.addEventListener('blur',endDrag);
cv.addEventListener('pointerleave',()=>{hover=null;});
function zoom(factor,sx=vw/2,sy=vh/2){
  const [wx,wy]=toWorld(sx,sy);cam.k=Math.max(.06,Math.min(3.4,cam.k*factor));cam.x=wx-(sx-vw/2)/cam.k;cam.y=wy-(sy-vh/2)/cam.k;follow=false;
}
cv.addEventListener('wheel',e=>{e.preventDefault();const r=cv.getBoundingClientRect();zoom(Math.pow(1.0013,-e.deltaY),e.clientX-r.left,e.clientY-r.top);},{passive:false});
cv.addEventListener('keydown',e=>{
  const shifts={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if(shifts[e.key]){e.preventDefault();follow=false;cam.x+=shifts[e.key][0]*60/cam.k;cam.y+=shifts[e.key][1]*60/cam.k;}
  else if(e.key==='+'||e.key==='='){e.preventDefault();zoom(1.3);}
  else if(e.key==='-'){e.preventDefault();zoom(1/1.3);}
  else if(e.key==='Enter'){e.preventDefault();const n=sim.net.nodes.slice().sort((a,b)=>Math.hypot(a.x-cam.x,a.y-cam.y)-Math.hypot(b.x-cam.x,b.y-cam.y))[0];if(n)selectItem({t:'node',ref:n});}
});
$('bZoomIn').addEventListener('click',()=>zoom(1.3));$('bZoomOut').addEventListener('click',()=>zoom(1/1.3));$('bFit').addEventListener('click',()=>{fit();inspectorKey='';renderInspector();});
document.querySelector('.panel-nav').addEventListener('click',e=>{const b=e.target.closest('button[data-panel]');if(b)setPanel(b.dataset.panel);});

let toastT=0;
function toast(msg){const t=$('toast');t.textContent=msg;t.style.opacity=1;clearTimeout(toastT);toastT=setTimeout(()=>{t.style.opacity=0;},3200);}
function setRun(v){
  running=v;acc=0;document.body.dataset.running=String(v);
  $('bPlay').innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true">${v?'<path d="M8 5v14M16 5v14"/>':'<path d="m8 5 11 7-11 7V5Z"/>'}</svg><span>${v?'Pause':'Resume'}</span>`;
  $('bPlay').title='Pause or resume (Space)';$('runState').textContent=v?'Running':'Paused';$('metricsState').textContent=v?'Live':'Paused';
}
$('bPlay').addEventListener('click',()=>setRun(!running));
function syncGroup(id,key,value){[...$(id).children].forEach(b=>{const on=b.dataset[key]===String(value);b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));});}
$('speedseg').addEventListener('click',e=>{const b=e.target.closest('button[data-s]');if(!b)return;speed=+b.dataset.s;syncGroup('speedseg','s',speed);});
$('modeseg').addEventListener('click',e=>{const b=e.target.closest('button[data-m]');if(!b)return;global.GridlockSim.setMode(sim,b.dataset.m);syncGroup('modeseg','m',sim.mode);$('modeHint').textContent=modes[sim.mode];toast('Signal mode updated.');updMetrics();});
$('bReset').addEventListener('click',()=>rebuild());
$('bAmb').addEventListener('click',()=>{const v=global.GridlockSim.sendAmbulance(sim);if(v)selectItem({t:'veh',ref:v},true);toast(v?(running?(sim.cfg.preemption?'Ambulance dispatched. Signals will give it priority.':'Ambulance dispatched. Signal priority is off.'):'Ambulance ready. Resume to start its trip.'):'All entry lanes are occupied. Try again shortly.');updMetrics();});
$('bInc').addEventListener('click',()=>{const v=global.GridlockSim.dropIncident(sim,sel?.t==='veh'?sel.ref:null);if(v)selectItem({t:'veh',ref:v},true);toast(v?`Vehicle #${v.id} blocks its lane for ${Math.ceil(v.incident)} simulation seconds.`:'No available vehicle to block.');updMetrics();});
$('bClrInc').addEventListener('click',()=>{const n=global.GridlockSim.clearIncidents(sim);toast(`${n} ${n===1?'incident':'incidents'} cleared.`);updMetrics();});
window.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.repeat||e.target.closest('button,input,select,textarea,[contenteditable]'))return;
  if(e.code==='Space'){e.preventDefault();setRun(!running);}
  else if(e.key.toLowerCase()==='r')rebuild();
  else if(e.key.toLowerCase()==='a')$('bAmb').click();
  else if(e.key.toLowerCase()==='i')$('bInc').click();
  else if(e.key==='0')fit();
});
function bindDemand(id,valId,key){$(id).addEventListener('input',()=>{$(valId).textContent=$(id).value+'%';sim.cfg[key]=+$(id).value/100;});}
bindDemand('slDem','vDem','demand');bindDemand('slPed','vPed','pedTraffic');
function networkPending(){const grid=sim.cfg.rows+' × '+sim.cfg.cols;$('bApply').disabled=$('selGrid').value===grid&&+$('slDens').value===Math.round(sim.cfg.density*100);}
$('slDens').addEventListener('input',()=>{$('vDens').textContent=$('slDens').value+'%';networkPending();});$('selGrid').addEventListener('change',networkPending);
$('bApply').addEventListener('click',()=>{const [rows,cols]=$('selGrid').value.split(' × ').map(Number);rebuild({rows,cols,density:+$('slDens').value/100});toast(running?'Network applied. A new simulation is running.':'Network applied. Resume when you are ready.');});
$('ckProt').addEventListener('change',()=>{global.GridlockSim.setProtected(sim,$('ckProt').checked);inspectorKey='';updMetrics();toast('Left-turn setting applied to every intersection.');});
$('ckRtor').addEventListener('change',()=>{sim.cfg.rtor=$('ckRtor').checked;});
$('ckPre').addEventListener('change',()=>{sim.cfg.preemption=$('ckPre').checked;if(!sim.cfg.preemption){global.GridlockCtl.stepSignals(sim,0);}updMetrics();});
function rebuild(opts={}){
  global.GridlockSim.rebuild(sim,Object.assign({},opts,{demand:+$('slDem').value/100,pedTraffic:+$('slPed').value/100,rtor:$('ckRtor').checked,preemption:$('ckPre').checked,protectedTurns:$('ckProt').checked}));
  sel=null;hover=null;follow=false;inspectorKey='';blockMemo.clear();acc=0;fit();
  $('selGrid').value=sim.cfg.rows+' × '+sim.cfg.cols;$('slDens').value=Math.round(sim.cfg.density*100);$('vDens').textContent=$('slDens').value+'%';networkPending();syncGroup('modeseg','m',sim.mode);updMetrics();
  toast(running?'New city ready. Signal settings preserved.':'New city ready. Resume when you are ready.');
}
function boot(){
  resize();const compact=window.matchMedia('(max-width:600px)').matches;sim=global.GridlockSim.createSim({rows:compact?3:5,cols:compact?3:6,spacing:230,density:.85,demand:+$('slDem').value/100,pedTraffic:+$('slPed').value/100});global.GRIDLOCK=sim;$('selGrid').value=sim.cfg.rows+' × '+sim.cfg.cols;global.GridlockSim.warmup(sim,40);fit();setRun(true);updMetrics();
  let last=performance.now(),macc=0;
  const DT=1/30;
  function frame(now){
    const elapsed=Math.min(.25,(now-last)/1000);last=now;
    if(running){acc+=elapsed*speed;let steps=0;while(acc>=DT&&steps<30){global.GridlockSim.step(sim,DT);acc-=DT;steps++;}if(acc>DT*30)acc=0;}
    draw();macc+=elapsed;if(macc>.4){macc=0;updMetrics();}requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  new ResizeObserver(()=>{resize();if(!follow)fit();}).observe(wrap);
}
global.GridlockApp={boot,get sim(){return sim;},get running(){return running;},get speed(){return speed;},get camera(){return {...cam};},get selection(){return sel;},rebuild};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})(typeof window!=='undefined'?window:globalThis);
