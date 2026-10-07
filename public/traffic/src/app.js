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
let running = true, speed = 1;
let dpr = 1, vw = 0, vh = 0;
const cam = { x: 0, y: 0, k: 1 };
let sel = null;                       // {t:'node'|'edge'|'veh', ref}
let hover = null;
const ckHeat = $('ckHeat');

/* ---------------------------------------------------------------- camera */

function fit() {
  const W = sim.net.W, H = sim.net.H;
  cam.k = Math.min((vw - 90) / W, (vh - 90) / H);
  cam.x = W / 2; cam.y = H / 2;
}
function toScreen(x, y) {
  return [vw / 2 + (x - cam.x) * cam.k, vh / 2 + (y - cam.y) * cam.k];
}
function toWorld(sx, sy) {
  return [(sx - vw / 2) / cam.k + cam.x, (sy - vh / 2) / cam.k + cam.y];
}

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  vw = wrap.clientWidth; vh = wrap.clientHeight;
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
      const m = sim.net.nodeMap.get(t.key(n.r + o[1], n.c + o[0]));
      if (!m) continue;
      const e = sim.net.edges.get(t.ekey(n, m));
      out.push({ a: n, b: m, e });
    }
  }
  return out;
}

/* ---------------------------------------------------------------- drawing */

function draw() {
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
    const bx = x0 + right, by = y0 + bot;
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
    if (!s.e) {                                    // closed road: ghost
      ctx.strokeStyle = 'rgba(120,140,170,.16)';
      ctx.setLineDash([6, 10]); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
      ctx.setLineDash([]);
      continue;
    }
    const w = s.e.lanes * global.GridlockNet.LANEW[s.e.cls] + 6;
    ctx.strokeStyle = '#232a33';
    ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
  }
  // intersection boxes
  for (const n of sim.net.nodes) {
    ctx.fillStyle = '#232a33';
    const R = n.rad + 3;
    ctx.beginPath(); ctx.arc(n.x, n.y, R, 0, 6.283); ctx.fill();
  }
}

function drawMarkings() {
  const t = global.GridlockNet;
  ctx.strokeStyle = 'rgba(220,200,120,.55)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([10, 12]);
  for (const s of roadSegments()) {
    if (!s.e || s.e.lanes < 2) continue;
    // double centre line between the two carriageways
    const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
    const L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
    const hw = s.e.lanes * t.LANEW[s.e.cls] / 2;
    const gap = 2.2;
    for (const off of [-gap, gap]) {
      const px = -uy * off, py = ux * off;
      ctx.beginPath();
      ctx.moveTo(s.a.x + px + ux * (hw + 14), s.a.y + py + uy * (hw + 14));
      ctx.lineTo(s.b.x + px - ux * (hw + 14), s.b.y + py - uy * (hw + 14));
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  // white lane dashes inside each carriageway
  ctx.strokeStyle = 'rgba(230,235,242,.18)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([12, 14]);
  for (const s of roadSegments()) {
    if (!s.e || s.e.lanes < 2) continue;
    const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
    const L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
    const hw = s.e.lanes * t.LANEW[s.e.cls] / 2, lw = t.LANEW[s.e.cls];
    for (const sign of [-1, 1]) {
      const off = sign * (hw - lw / 2);
      const px = -uy * off * sign, py = ux * off * sign;
      ctx.beginPath();
      ctx.moveTo(s.a.x + px + ux * (hw + 20), s.a.y + py + uy * (hw + 20));
      ctx.lineTo(s.b.x + px - ux * (hw + 20), s.b.y + py - uy * (hw + 20));
      ctx.stroke();
    }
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
      const hx = bx + rgt[0] * (a.gw / 2 + 7), hy = by + rgt[1] * (a.gw / 2 + 7);
      const thru = ctl.movementState(n, arm + 'T');
      const left = ctl.movementState(n, arm + 'L');
      ctx.fillStyle = '#0c1117';
      rr(hx - 4.5, hy - 12.5, 9, 25, 3); ctx.fill();
      dot(hx, hy - 7.5, lamp(thru, 'g'));
      dot(hx, hy, lamp(thru, 'y'));
      dot(hx, hy + 7.5, lamp(thru, 'r'));
      // left-turn arrow head on the far left of the same approach
      if (n.movements.some(m => m.arm === arm && m.m === 'L') && cam.k > 0.5) {
        const lx = bx - rgt[0] * (a.gw / 2 + 7), ly = by - rgt[1] * (a.gw / 2 + 7);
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
  if (!sel) return;
  ctx.lineWidth = 2;
  if (sel.t === 'node') {
    ctx.strokeStyle = '#4a9eda';
    ctx.beginPath(); ctx.arc(sel.ref.x, sel.ref.y, sel.ref.rad + 16, 0, 6.283); ctx.stroke();
  } else if (sel.t === 'edge') {
    ctx.strokeStyle = 'rgba(74,158,218,.75)';
    ctx.beginPath(); ctx.moveTo(sel.a.x, sel.a.y); ctx.lineTo(sel.b.x, sel.b.y); ctx.stroke();
  } else if (sel.t === 'veh') {
    ctx.strokeStyle = '#e3b341';
    ctx.beginPath(); ctx.arc(sel.ref.x, sel.ref.y, sel.ref.len * 0.8 + 6, 0, 6.283); ctx.stroke();
  }
  if (hover && hover !== sel && hover.t === 'node') {
    ctx.strokeStyle = 'rgba(74,158,218,.35)';
    ctx.beginPath(); ctx.arc(hover.ref.x, hover.ref.y, hover.ref.rad + 16, 0, 6.283); ctx.stroke();
  }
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
  let best = null, bd = 26 / cam.k + 10;
  for (const v of sim.vehicles) {
    const d = Math.hypot((v.rx + v.x) / 2 - wx, (v.ry + v.y) / 2 - wy);
    if (d < bd) { bd = d; best = { t: 'veh', ref: v }; }
  }
  if (best) return best;
  for (const n of sim.net.nodes) {
    const d = Math.hypot(n.x - wx, n.y - wy);
    if (d < n.rad + 14) return { t: 'node', ref: n };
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
  const el = $('mLos'); el.textContent = l; el.style.color = c;
  $('mQ').textContent = m.queued;
  $('mDel').textContent = m.delay.toFixed(1) + ' s';
  $('mFled').textContent = sim.stats.fled;
  $('mBlk').textContent = sim.stats.blocked;
  const mm = Math.floor(sim.time / 60), ss = Math.floor(sim.time % 60);
  $('clock').textContent = `t ${mm}:${String(ss).padStart(2, '0')} · ${m.nodes} signals`;
  drawSpark();
  // a followed vehicle may have finished its trip between ticks
  if (sel && sel.t === 'veh' && !sim.vehicles.includes(sel.ref)) { sel = null; renderInspector(); }
  else if (sel && !document.querySelector('#inspBody select')) renderInspector();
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
  g.fillStyle = 'rgba(126,141,160,.8)'; g.font = '8.5px sans-serif';
  g.fillText('queue', 6, 10);
  g.fillStyle = 'rgba(74,158,218,.9)';
  g.fillText('speed', 42, 10);
}

/* ------------------------------------------------------------ inspector */

function renderInspector() {
  const body = $('inspBody');
  if (!sel) { body.innerHTML = hintDefault; return; }
  if (sel.t === 'veh') {
    const v = sel.ref;
    body.innerHTML = `
      <div class="kv"><span>vehicle</span><b>${v.kind} #${v.id}</b></div>
      <div class="kv"><span>speed</span><b>${(v.v / 6 * 3.6).toFixed(1)} km/h</b></div>
      <div class="kv"><span>trip so far</span><b>${(v.trip / 6 / 1000).toFixed(2)} km</b></div>
      <div class="kv"><span>stops</span><b>${v.stops}</b></div>
      <div class="kv"><span>waiting now</span><b>${v.wait.toFixed(1)} s</b></div>
      <div class="kv"><span>next movement</span><b>${v.mvId || 'exit map'}</b></div>
      <div style="height:8px"></div>
      <button class="btn" data-act="unsel">Deselect</button>`;
    return;
  }
  if (sel.t === 'edge') {
    const { a, b } = sel;
    const e = sim.net.edges.get(global.GridlockNet.ekey(a, b));
    sel.e = e || null;
    if (!e) {
      body.innerHTML = `
        <div class="kv"><span>segment</span><b>${a.id} — ${b.id}</b></div>
        <div class="kv"><span>status</span><b style="color:#e5533d">closed</b></div>
        <div style="height:8px"></div>
        <div class="row"><label class="k">Class on reopen</label>
          <select id="reopenCls"><option value="1">1 lane · local</option>
          <option value="2" selected>2 lanes · arterial</option>
          <option value="3">3 lanes · avenue</option></select></div>
        <button class="btn acc" data-act="reopen">Reopen road</button>`;
      return;
    }
    const names = { 1: '1 lane · local', 2: '2 lanes · arterial', 3: '3 lanes · avenue' };
    body.innerHTML = `
      <div class="kv"><span>segment</span><b>${a.id} — ${b.id}</b></div>
      <div class="kv"><span>lanes each direction</span><b>${e.lanes}</b></div>
      <div class="kv"><span>speed limit</span><b>${global.GridlockNet.SPEED[e.cls]} km/h</b></div>
      <div style="height:8px"></div>
      <div class="seg" style="width:100%">
        <button class="btn ${e.cls === 1 ? 'on' : ''}" data-act="cls" data-v="1" style="flex:1">1</button>
        <button class="btn ${e.cls === 2 ? 'on' : ''}" data-act="cls" data-v="2" style="flex:1">2</button>
        <button class="btn ${e.cls === 3 ? 'on' : ''}" data-act="cls" data-v="3" style="flex:1">3</button>
      </div>
      <div style="height:6px"></div>
      <div class="hint">${names[e.cls]} per direction. Changing rebuilds paths and signal stages at both ends.</div>
      <div style="height:8px"></div>
      <button class="btn" data-act="close">🚧 Close this road</button>`;
    return;
  }
  const n = sel.ref;
  const st = n.stages;
  const bars = st.slice(0, n.vehStages).map((s, i) => {
    const d = Math.max(0.5, (n.demand[i] || 0) + (n.queue[i] || 0) * 0.7);
    const hgt = Math.min(100, d * 12);
    const on = n.stage === i && n.sKind === 'veh';
    return `<div class="bar" title="stage ${i}"><em>${s.mv.map(m => m.id).join('+')}</em><i style="height:${hgt}%;${on ? 'background:#3fb950' : ''}"></i></div>`;
  }).join('');
  const cur = n.stages[n.stage];
  const phaseName = n.sKind === 'ped' ? 'pedestrian scramble'
    : `${cur.axis} ${cur.rings.includes(1) ? 'left turn' : 'through'} · ${n.tKind === 'grn' ? 'GREEN' : n.tKind === 'yel' ? 'YELLOW' : 'ALL-RED'}`;
  body.innerHTML = `
    <div class="kv"><span>intersection</span><b>${n.id}</b></div>
    <div class="kv"><span>phase</span><b style="color:${n.tKind === 'grn' ? '#3fb950' : n.tKind === 'yel' ? '#e3b341' : '#e5533d'}">${phaseName}</b></div>
    <div class="kv"><span>detector demand by phase</span></div>
    <div class="bars">${bars}</div>
    <div class="kv" style="margin-top:10px"><span>queue length (veh)</span><b>${(n.queue || []).reduce((a, b) => a + b, 0)}</b></div>
    <div class="kv"><span>avg delay recorded</span><b>${n.delayN ? (n.delaySum / n.delayN).toFixed(1) : '0.0'} s</b></div>
    <div class="kv"><span>pedestrian calls</span><b>${n.pedCalls}</b></div>
    <div class="kv"><span>coordination offset</span><b>${n.offset.toFixed(1)} s</b></div>
    <div style="height:10px"></div>
    <button class="btn" data-act="pedreq">🚶 Request crossing</button>
    <button class="btn ${n.protectedTurns ? 'on' : ''}" data-act="prot">${n.protectedTurns ? 'protected turns ✓' : 'permissive turns'}</button>
    <button class="btn" data-act="unsel">Deselect</button>`;
}

const hintDefault = `<div class="hint">Nothing selected.<br><br>Click an intersection to see its signal phases, detector demand and pedestrian calls. Click a road to change its class or close it. Click a vehicle to follow its trip.</div>`;

/* inspector click handling */
$('inspBody').addEventListener('click', ev => {
  const btn = ev.target.closest('button[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'unsel') { sel = null; renderInspector(); return; }
  if (!sel) return;
  if (act === 'cls') global.GridlockSim.setRoadClass(sim, sel.a, sel.b, +btn.dataset.v);
  else if (act === 'close') global.GridlockSim.setRoadOpen(sim, sel.a, sel.b, false);
  else if (act === 'reopen') global.GridlockSim.setRoadOpen(sim, sel.a, sel.b, true, +($('reopenCls') || { value: 2 }).value);
  else if (act === 'pedreq') { sel.ref.pedCalls += 3; toast('pedestrian call registered'); }
  else if (act === 'prot') sel.ref.protectedTurns = !sel.ref.protectedTurns;
  renderInspector();
});

/* ---------------------------------------------------------------- events */

let drag = null;
cv.addEventListener('pointerdown', e => {
  drag = { x: e.clientX, y: e.clientY, camx: cam.x, camy: cam.y, moved: 0 };
  cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', e => {
  if (!drag) {
    const r = cv.getBoundingClientRect();
    hover = pick(e.clientX - r.left, e.clientY - r.top);
    return;
  }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.moved = Math.max(drag.moved, Math.abs(dx) + Math.abs(dy));
  cam.x = drag.camx - dx / cam.k;
  cam.y = drag.camy - dy / cam.k;
});
cv.addEventListener('pointerup', e => {
  const wasDrag = drag && drag.moved > 4;
  drag = null;
  if (wasDrag) return;
  const r = cv.getBoundingClientRect();
  sel = pick(e.clientX - r.left, e.clientY - r.top);
  renderInspector();
});
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const r = cv.getBoundingClientRect();
  const [wx, wy] = toWorld(e.clientX - r.left, e.clientY - r.top);
  cam.k = Math.max(0.22, Math.min(3.4, cam.k * Math.pow(1.0013, -e.deltaY)));
  cam.x = wx - ((e.clientX - r.left) - vw / 2) / cam.k;
  cam.y = wy - ((e.clientY - r.top) - vh / 2) / cam.k;
}, { passive: false });

let toastT = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.style.opacity = 1;
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.style.opacity = 0; }, 2200);
}

/* header controls */
$('bPlay').addEventListener('click', () => setRun(true));
$('bPause').addEventListener('click', () => setRun(false));
function setRun(v) {
  running = v;
  $('bPlay').classList.toggle('on', v);
  $('bPause').classList.toggle('on', !v);
  $('bPlay').textContent = v ? '▶ Running' : '▶ Run';
}
$('speedseg').addEventListener('click', e => {
  const b = e.target.closest('button[data-s]'); if (!b) return;
  speed = +b.dataset.s;
  [...$('speedseg').children].forEach(x => x.classList.toggle('on', x === b));
});
$('modeseg').addEventListener('click', e => {
  const b = e.target.closest('button[data-m]'); if (!b) return;
  global.GridlockSim.setMode(sim, b.dataset.m);
  [...$('modeseg').children].forEach(x => x.classList.toggle('on', x === b));
  toast('signal control: ' + b.textContent.toLowerCase());
});
$('bReset').addEventListener('click', rebuild);
$('bAmb').addEventListener('click', () => {
  const v = global.GridlockSim.sendAmbulance(sim);
  toast(v ? '🚑 ambulance dispatched — signals preempting' : 'no gate available');
});
$('bInc').addEventListener('click', () => {
  const v = global.GridlockSim.dropIncident(sim);
  toast(v ? '⚠ lane blocked (vehicle ' + v.id + ')' : 'no vehicles to block');
});
$('bClrInc').addEventListener('click', () => { global.GridlockSim.clearIncidents(sim); toast('incidents cleared'); });

window.addEventListener('keydown', e => {
  if (e.target.matches('input:not([type=checkbox]), select, textarea')) return;
  if (e.code === 'Space') { e.preventDefault(); setRun(!running); }
  else if (e.key === 'r') rebuild();
  else if (e.key === 'a') $('bAmb').click();
  else if (e.key === 'i') $('bInc').click();
});

/* left panel */
function bindSlider(id, valId, fn) {
  const el = $(id);
  el.addEventListener('input', () => fn(+el.value / 100));
}
bindSlider('slDem', 'vDem', x => { $('vDem').textContent = x.toFixed(2); sim.cfg.demand = x; });
bindSlider('slPed', 'vPed', x => { $('vPed').textContent = x.toFixed(2); sim.cfg.pedTraffic = x; });
$('slDens').addEventListener('input', () => { $('vDens').textContent = Math.round(+$('slDens').value) + '%'; });
$('slDens').addEventListener('change', () => rebuild({ density: +$('slDens').value / 100 }));

$('selGrid').addEventListener('change', () => {
  const [r, c] = $('selGrid').value.split(' × ').map(Number);
  rebuild({ rows: r, cols: c });
});
$('ckProt').addEventListener('change', () => global.GridlockSim.setProtected(sim, $('ckProt').checked));
$('ckRtor').addEventListener('change', () => { sim.cfg.rtor = $('ckRtor').checked; });
$('ckPre').addEventListener('change', () => { sim.cfg.preemption = $('ckPre').checked; });

/* ---------------------------------------------------------------- rebuild */

function rebuild(opts) {
  const base = {
    rows: sim ? sim.cfg.rows : 5, cols: sim ? sim.cfg.cols : 6,
    density: sim ? sim.cfg.density : 0.85,
  };
  const o = Object.assign({}, base, opts || {});
  global.GridlockSim.rebuild(sim, Object.assign(o, {
    demand: +$('slDem').value / 100, pedTraffic: +$('slPed').value / 100,
    pedMax: 160, patience: 70, rtor: $('ckRtor').checked, preemption: $('ckPre').checked,
  }));
  sel = null; hover = null; blockMemo.clear();
  fit();
  updMetrics();
  toast('city rebuilt · ' + sim.net.nodes.length + ' signals warmed up');
}

/* ------------------------------------------------------------------ boot */

function boot() {
  resize();
  sim = global.GridlockSim.createSim({
    rows: 5, cols: 6, spacing: 230, density: 0.85,
    demand: +$('slDem').value / 100, pedTraffic: +$('slPed').value / 100,
  });
  global.GRIDLOCK = sim;
  global.GridlockSim.warmup(sim, 40);
  fit();
  renderInspector();

  let last = performance.now(), acc = 0, macc = 0;
  const DT = 1 / 30;
  function frame(now) {
    const elapsed = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (running) {
      acc += elapsed * speed;
      let steps = 0;
      while (acc >= DT && steps < 6) { global.GridlockSim.step(sim, DT); acc -= DT; steps++; }
      if (acc > DT) acc = 0;
    }
    draw();
    macc += elapsed;
    if (macc > 0.4) { macc = 0; updMetrics(); }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.addEventListener('resize', () => { resize(); });
}

global.GridlockApp = { boot, get sim() { return sim; }, rebuild };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
})(typeof window !== 'undefined' ? window : globalThis);
