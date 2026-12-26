/*!
 * Rewind2D v1.0.0 — a small 2D game engine in one file. Global: R2D
 *
 * DETERMINISM
 *  Same results in every browser (same file, seed, input and setup): physics, soft bodies, tilemaps,
 *  timers, tweens, game.random, R2D.level, rewind and replays. They use only + - * / sqrt, floor and
 *  the engine's own sin/cos. Your code must use game.random and R2D.math, keep gameplay variables in
 *  game.state or entity.data, and change the world only from inside the game loop.
 *  Not guaranteed identical (cosmetic): rendering, particles, lights, sound, camera shake, squash.
 *
 * REWIND LIMITS
 *  Default history is 10 s or about 32 MB (estimated), whichever comes first: rewind:{seconds, maxMB}.
 *  Restored: entities, game.state, timers, tweens, tiles, soft bodies, random, cameras, dialogue.
 *  Not restored: your own JavaScript variables, particles, sounds already played, save slots.
 *  Replays record at most one hour of steps at 60 per second.
 *
 * MIT License
 * Copyright (c) 2026 Rewind2D contributors
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
 * NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
(function (root) {
'use strict';

const VERSION = '1.0.0';
const PI = 3.141592653589793, TAU = PI * 2;

/* ───────────── errors ───────────── */
function fail(msg) { const e = new Error('R2D: ' + msg); e.name = 'R2DError'; throw e; }
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  // two swapped letters count as one mistake
  for (let i = 1; i < a.length; i++) if (a[i] === b[i - 1] && a[i - 1] === b[i] && a[i] !== a[i - 1]) return d[a.length][b.length] - 1;
  return d[a.length][b.length];
}
function unknown(what, got, list) {
  const best = list.map(k => [distance(String(got).toLowerCase(), k.toLowerCase()), k]).sort((a, b) => a[0] - b[0])[0];
  fail(`unknown ${what} "${got}".${best && best[0] <= 3 ? ` Did you mean "${best[1]}"?` : ''} Valid: ${list.join(', ')}.`);
}
function checkKeys(obj, allowed, where) {
  for (const k in obj) if (!allowed.includes(k)) unknown(`option for ${where}`, k, allowed);
}
function needNumber(v, name) { if (!Number.isFinite(v)) fail(`${name} must be a finite number, got ${v}.`); return v; }
function needFn(v, name) { if (typeof v !== 'function') fail(`${name} needs a function, got ${typeof v}.`); return v; }

/* ───────────── math (identical results in every browser) ───────────── */
/** Sine built only from + - * / and floor, so it gives the same bits everywhere. */
function sin(x) {
  x -= TAU * Math.floor((x + PI) / TAU);
  if (x > PI / 2) x = PI - x; else if (x < -PI / 2) x = -PI - x;
  const s = x * x;
  return x * (1 - s / 6 * (1 - s / 20 * (1 - s / 42 * (1 - s / 72 * (1 - s / 110 * (1 - s / 156))))));
}
/** Deterministic cosine. */
function cos(x) { return sin(x + PI / 2); }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Seeded random numbers (mulberry32). The state is one integer, so it can be saved and restored.
 * @param {number} seed
 */
function Random(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + next() * (b - a),
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),
    pick: arr => arr[Math.floor(next() * arr.length)],
    chance: p => next() < p,
    getState: () => s,
    setState: v => { s = v >>> 0; }
  };
}

const EASE = {
  linear: t => t,
  quadIn: t => t * t,
  quadOut: t => t * (2 - t),
  quadInOut: t => t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t),
  cubicIn: t => t * t * t,
  cubicOut: t => 1 - (1 - t) * (1 - t) * (1 - t),
  sineInOut: t => 0.5 - cos(PI * t) / 2,
  backOut: t => { const u = t - 1; return 1 + u * u * (2.70158 * u + 1.70158); },
  bounceOut: t => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  }
};

/* ───────────── collision ───────────── */
function boxPoints(w, h) { const x = w / 2, y = h / 2; return [[-x, -y], [x, -y], [x, y], [-x, y]]; }
function orient(points) {
  if (!Array.isArray(points) || points.length < 3) fail('a polygon needs at least 3 points like [[x,y], ...] around (0,0).');
  let area = 0;
  points.forEach((p, i) => { const q = points[(i + 1) % points.length]; area += p[0] * q[1] - q[0] * p[1]; });
  if (area === 0) fail('polygon points are all on one line.');
  const pts = area > 0 ? points.map(p => [p[0], p[1]]) : points.map(p => [p[0], p[1]]).reverse();
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], c = pts[(i + 2) % pts.length];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < -1e-9)
      fail('polygons must be convex. Split a concave shape into several entities.');
  });
  return pts;
}
/** World-space form of a shape: {x,y,r} for circles, {x,y,v:[[x,y]]} for polygons. */
function worldShape(e) {
  if (e.shape === 'circle') return { x: e.x, y: e.y, r: e.r };
  const pts = e.shape === 'polygon' ? e.points : boxPoints(e.w, e.h);
  const c = e.angle ? cos(e.angle) : 1, s = e.angle ? sin(e.angle) : 0;
  return { x: e.x, y: e.y, v: pts.map(p => [e.x + p[0] * c - p[1] * s, e.y + p[0] * s + p[1] * c]) };
}
function bounds(S) {
  if (S.r !== undefined) return { l: S.x - S.r, t: S.y - S.r, r: S.x + S.r, b: S.y + S.r };
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const p of S.v) { if (p[0] < l) l = p[0]; if (p[0] > r) r = p[0]; if (p[1] < t) t = p[1]; if (p[1] > b) b = p[1]; }
  return { l, t, r, b };
}
function edgeNormal(v, i) {
  const a = v[i], b = v[(i + 1) % v.length], x = b[1] - a[1], y = a[0] - b[0], len = Math.sqrt(x * x + y * y) || 1;
  return [x / len, y / len];
}
function maxSeparation(A, B) {
  let best = -Infinity, index = 0;
  for (let i = 0; i < A.length; i++) {
    const n = edgeNormal(A, i);
    let min = Infinity;
    for (const p of B) min = Math.min(min, n[0] * (p[0] - A[i][0]) + n[1] * (p[1] - A[i][1]));
    if (min > best) { best = min; index = i; }
    if (best > 0) break;
  }
  return { sep: best, index };
}
function clip(seg, tx, ty, limit) {
  const d0 = tx * seg[0][0] + ty * seg[0][1] - limit, d1 = tx * seg[1][0] + ty * seg[1][1] - limit;
  const out = [];
  if (d0 >= 0) out.push(seg[0]);
  if (d1 >= 0) out.push(seg[1]);
  if (d0 * d1 < 0) {
    const k = d0 / (d0 - d1);
    out.push([seg[0][0] + k * (seg[1][0] - seg[0][0]), seg[0][1] + k * (seg[1][1] - seg[0][1])]);
  }
  return out;
}
function polyPoly(A, B) {
  const a = maxSeparation(A.v, B.v); if (a.sep > 0) return null;
  const b = maxSeparation(B.v, A.v); if (b.sep > 0) return null;
  const flip = b.sep > a.sep + 0.01;
  const R = flip ? B.v : A.v, I = flip ? A.v : B.v, ri = flip ? b.index : a.index;
  const n = edgeNormal(R, ri), v1 = R[ri], v2 = R[(ri + 1) % R.length];
  let ii = 0, low = Infinity;
  for (let i = 0; i < I.length; i++) {
    const m = edgeNormal(I, i), d = m[0] * n[0] + m[1] * n[1];
    if (d < low) { low = d; ii = i; }
  }
  const tx = -n[1], ty = n[0];
  let seg = clip([I[ii], I[(ii + 1) % I.length]], tx, ty, tx * v1[0] + ty * v1[1]);
  if (seg.length < 2) return null;
  seg = clip(seg, -tx, -ty, -(tx * v2[0] + ty * v2[1]));
  const points = [];
  let depth = 0;
  for (const p of seg) {
    const s = n[0] * (p[0] - v1[0]) + n[1] * (p[1] - v1[1]);
    if (s <= 0) { points.push(p); depth = Math.max(depth, -s); }
  }
  return points.length ? { nx: flip ? -n[0] : n[0], ny: flip ? -n[1] : n[1], depth, points } : null;
}
function circleCircle(A, B) {
  const dx = B.x - A.x, dy = B.y - A.y, d2 = dx * dx + dy * dy, r = A.r + B.r;
  if (d2 >= r * r) return null;
  const d = Math.sqrt(d2), nx = d ? dx / d : 0, ny = d ? dy / d : 1, depth = r - d;
  return { nx, ny, depth, points: [[A.x + nx * (A.r - depth / 2), A.y + ny * (A.r - depth / 2)]] };
}
function polyCircle(P, C) {
  let best = -Infinity, bi = 0;
  for (let i = 0; i < P.v.length; i++) {
    const n = edgeNormal(P.v, i), s = n[0] * (C.x - P.v[i][0]) + n[1] * (C.y - P.v[i][1]);
    if (s > C.r) return null;
    if (s > best) { best = s; bi = i; }
  }
  if (best < 0) {
    const n = edgeNormal(P.v, bi);
    return { nx: n[0], ny: n[1], depth: C.r - best, points: [[C.x - n[0] * C.r, C.y - n[1] * C.r]] };
  }
  const a = P.v[bi], b = P.v[(bi + 1) % P.v.length], ex = b[0] - a[0], ey = b[1] - a[1];
  const k = clamp(((C.x - a[0]) * ex + (C.y - a[1]) * ey) / (ex * ex + ey * ey), 0, 1);
  const qx = a[0] + ex * k, qy = a[1] + ey * k, dx = C.x - qx, dy = C.y - qy, d = Math.sqrt(dx * dx + dy * dy);
  if (d >= C.r || d === 0) return null;
  return { nx: dx / d, ny: dy / d, depth: C.r - d, points: [[qx, qy]] };
}
/** Contact between two world shapes, or null. The normal points from A to B. */
function manifold(A, B) {
  if (A.r !== undefined && B.r !== undefined) return circleCircle(A, B);
  if (A.v && B.v) return polyPoly(A, B);
  if (A.v) return polyCircle(A, B);
  const m = polyCircle(B, A);
  if (m) { m.nx = -m.nx; m.ny = -m.ny; }
  return m;
}

/* ───────────── entity ───────────── */
const ENTITY_KEYS = ['x', 'y', 'w', 'h', 'r', 'points', 'shape', 'color', 'physics', 'mass', 'bounce', 'friction', 'angle',
  'rotate', 'vx', 'vy', 'spin', 'gravityScale', 'drag', 'sensor', 'tags', 'name', 'layer', 'sprite', 'frameW', 'frameH',
  'anims', 'speed', 'jump', 'visible', 'ignore', 'data', 'components'];

class Entity {
  constructor(game, o) {
    checkKeys(o, ENTITY_KEYS, 'game.add()');
    o = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
    const shape = o.shape || (o.r ? 'circle' : o.points ? 'polygon' : 'box');
    if (!['box', 'circle', 'polygon', 'none'].includes(shape)) unknown('shape', shape, ['box', 'circle', 'polygon', 'none']);
    const physics = o.physics === true ? 'dynamic' : o.physics || false;
    if (physics && !['dynamic', 'static', 'kinematic'].includes(physics)) unknown('physics type', physics, ['static', 'kinematic', 'dynamic']);
    Object.assign(this, {
      game, id: ++game._ids, shape, physics, x: 0, y: 0, w: 32, h: 32, r: 16, angle: 0, vx: 0, vy: 0, spin: 0,
      color: '#ffb703', mass: 1, bounce: 0, friction: 0.3, gravityScale: 1, drag: 0, sensor: false, name: '', layer: 0,
      speed: 240, jump: 520, visible: true, flipX: false, scaleX: 1, scaleY: 1, alpha: 1,
      rotate: shape === 'circle' || shape === 'polygon', onGround: false, dead: false, data: {},
      timeScale: 1, _thaw: 0, rewinding: false, _backTo: null, _wasGround: false
    });
    const rest = Object.assign({}, o);
    delete rest.tags; delete rest.components; delete rest.physics; delete rest.shape; delete rest.points; delete rest.anims; delete rest.ignore;
    for (const k of ['x', 'y', 'w', 'h', 'r', 'vx', 'vy', 'mass']) if (k in rest) needNumber(rest[k], `"${k}"`);
    Object.assign(this, rest);
    if (shape === 'polygon') {
      this.points = orient(o.points);
      const b = bounds({ v: this.points }); this.w = b.r - b.l; this.h = b.b - b.t;
    }
    if (shape === 'circle') this.w = this.h = this.r * 2;
    if (!(this.w > 0 && this.h > 0 && this.mass > 0)) fail('w, h, r and mass must be greater than 0.');
    this._frictionSet = 'friction' in o;
    this.tags = new Set([].concat(o.tags || []));
    this.ignore = new Set([].concat(o.ignore || []));
    this.anims = o.anims || {};
    this.px = this.x; this.py = this.y;
    this._anim = null; this._frame = 0; this._animTime = 0;
    this._hit = []; this._touch = new Set(); this._prevTouch = new Set(); this._components = new Map();
    for (const c of o.components || []) this.use(c);
  }
  /** Attach a component: {name, added?, update?, draw?, removed?}. */
  use(c) {
    if (!c || !c.name) fail('a component needs a "name", e.g. {name:"spin", update(e, dt){...}}.');
    if (this._components.has(c.name)) fail(`entity already has a component named "${c.name}".`);
    this._components.set(c.name, c);
    if (c.added) c.added(this, this.game);
    return this;
  }
  get(name) { return this._components.get(name); }
  has(tag) { return this.tags.has(tag); }
  drop(name) { const c = this.get(name); if (c) { this._components.delete(name); if (c.removed) c.removed(this, this.game); } return this; }
  /** Call fn(other, contact) when this entity starts touching another. */
  onCollide(fn) { this._hit.push(needFn(fn, 'onCollide')); return this; }
  /** True while touching the given entity, or any entity with the given tag. */
  touching(x) {
    for (const o of this._touch) if (o === x || (typeof x === 'string' && o.tags.has(x))) return true;
    return false;
  }
  /** Move with player input. scheme: "arrows" or "wasd". Platformer if gravity is on, top-down if off. */
  control(scheme = 'arrows', o = {}) {
    if (scheme !== 'arrows' && scheme !== 'wasd') unknown('control scheme', scheme, ['arrows', 'wasd']);
    checkKeys(o, ['speed', 'jump'], 'control()');
    if (this.timeScale === 0 || this.rewinding) return this;
    const p = scheme === 'arrows' ? '' : 'wasd-', i = this.game.input;
    const speed = o.speed === undefined ? this.speed : o.speed, jump = o.jump === undefined ? this.jump : o.jump;
    const dx = (i.down(p + 'right') ? 1 : 0) - (i.down(p + 'left') ? 1 : 0);
    if (!this._frictionSet) this.friction = 0;
    this.vx = dx * speed;
    if (dx) this.flipX = dx < 0;
    const g = this.game.gravity;
    if (g.y * this.gravityScale !== 0) {
      if (i.pressed(p + 'jump') && this.onGround) { this.vy = g.y > 0 ? -jump : jump; this.onGround = false; }
    } else {
      const dy = (i.down(p + 'down') ? 1 : 0) - (i.down(p + 'up') ? 1 : 0), k = dx && dy ? Math.SQRT1_2 : 1;
      this.vx = dx * speed * k; this.vy = dy * speed * k;
    }
    return this;
  }
  /** Apply an instant push (change in momentum). */
  impulse(x, y) { this.vx += x / this.mass; this.vy += y / this.mass; return this; }
  /** Play an animation defined in "anims": {run:{frames:[0,1], fps:8, loop:true}}. */
  play(name) {
    if (!this.anims[name]) unknown('animation', name, Object.keys(this.anims));
    if (this._anim !== name) { this._anim = name; this._frame = 0; this._animTime = 0; }
    return this;
  }
  remove() { this.dead = true; }
  _animate(dt) {
    const a = this.anims[this._anim]; if (!a) return;
    this._animTime += dt;
    const i = Math.floor(this._animTime * (a.fps || 8) + 1e-9), n = a.frames.length;
    this._frame = a.loop === false ? Math.min(i, n - 1) : i % n;
  }
  _draw(ctx, alpha) {
    if (!this.visible) return;
    ctx.save();
    ctx.translate(lerp(this.px, this.x, alpha), lerp(this.py, this.y, alpha));
    if (this.angle) ctx.rotate(this.angle);
    ctx.scale(this.flipX ? -this.scaleX : this.scaleX, this.scaleY);
    ctx.globalAlpha = this.alpha;
    const img = this.sprite && this.game.assets.get(this.sprite);
    if (img && img.width) {
      const fw = this.frameW || img.width, fh = this.frameH || img.height;
      const a = this.anims[this._anim], f = a ? a.frames[this._frame] : 0, cols = Math.max(1, Math.floor(img.width / fw));
      ctx.drawImage(img, (f % cols) * fw, Math.floor(f / cols) * fh, fw, fh, -this.w / 2, -this.h / 2, this.w, this.h);
    } else if (this.shape !== 'none') {
      ctx.fillStyle = this.color; ctx.beginPath();
      if (this.shape === 'circle') { ctx.arc(0, 0, this.r, 0, TAU); }
      else {
        const pts = this.shape === 'polygon' ? this.points : boxPoints(this.w, this.h);
        pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
        ctx.closePath();
      }
      ctx.fill();
      if (this.shape === 'circle' && this.physics === 'dynamic' && this.rotate) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(0, -2, this.r, 4); }
    }
    for (const c of this._components.values()) if (c.draw) c.draw(this, ctx, this.game);
    ctx.restore();
  }
}

/* ───────────── tilemap ───────────── */
/** Grid of characters. legend: {'#': {color, solid, sprite}}. "." and " " are empty. */
function Tilemap(game, o) {
  checkKeys(o, ['tiles', 'size', 'legend', 'x', 'y'], 'game.tilemap()');
  if (!Array.isArray(o.tiles) || !o.tiles.length) fail('tilemap needs "tiles": an array of strings, one per row.');
  const size = o.size || 32, rows = o.tiles.map(r => r.split('')), x = o.x || 0, y = o.y || 0;
  const cols = Math.max(...rows.map(r => r.length));
  for (const r of rows) while (r.length < cols) r.push('.');
  const legend = Object.assign({ '#': { color: '#4a5a75', solid: true } }, o.legend);
  for (const r of rows) for (const ch of r) if (ch !== '.' && ch !== ' ' && !legend[ch]) fail(`tile "${ch}" is not in the legend.`);
  let grid = null;
  const map = {
    _snapshot: () => grid || (grid = rows.map(r => r.join(''))),
    _restore(g) { if (g !== grid) { g.forEach((r, i) => { rows[i] = r.split(''); }); grid = g; } },
    size, x, y, cols, rows: rows.length, width: cols * size, height: rows.length * size,
    get: (c, r) => (rows[r] && rows[r][c]) || '.',
    set(c, r, ch) {
      if (!rows[r] || c < 0 || c >= cols) fail(`tile (${c}, ${r}) is outside the ${cols}x${rows.length} map.`);
      if (ch !== '.' && ch !== ' ' && !legend[ch]) unknown('tile', ch, Object.keys(legend));
      rows[r][c] = ch; grid = null;
    },
    solid: (c, r) => !!(legend[map.get(c, r)] || {}).solid,
    carve(wx, wy, radius) {
      let n = 0;
      const a = map.cellAt(wx - radius, wy - radius), z = map.cellAt(wx + radius, wy + radius);
      for (let r = Math.max(0, a.row); r <= Math.min(rows.length - 1, z.row); r++) for (let c = Math.max(0, a.col); c <= Math.min(cols - 1, z.col); c++) {
        const t = legend[rows[r][c]], dx = x + (c + 0.5) * size - wx, dy = y + (r + 0.5) * size - wy;
        if (t && !t.hard && dx * dx + dy * dy <= radius * radius) { map.set(c, r, '.'); n++; }
      }
      return n;
    },
    /** World points from one position to another around solid tiles, or null. */
    findPath(from, to, opt) {
      const p = findPath(map, map.cellAt(from.x, from.y), map.cellAt(to.x, to.y), opt);
      return p && p.map(k => ({ x: x + (k.col + 0.5) * size, y: y + (k.row + 0.5) * size }));
    },
    cellAt: (wx, wy) => ({ col: Math.floor((wx - x) / size), row: Math.floor((wy - y) / size) }),
    /** Cells of character ch overlapped by an entity. */
    touching(e, ch) {
      const b = bounds(worldShape(e)), a = map.cellAt(b.l, b.t), z = map.cellAt(b.r - 1e-6, b.b - 1e-6), out = [];
      for (let r = a.row; r <= z.row; r++) for (let c = a.col; c <= z.col; c++) if (map.get(c, r) === ch) out.push({ col: c, row: r });
      return out;
    },
    draw(ctx) {
      for (let r = 0; r < rows.length; r++) for (let c = 0, end = 1; c < cols; c = end) {
        const t = legend[rows[r][c]];
        for (end = c + 1; end < cols && rows[r][end] === rows[r][c] && !(t && t.sprite); end++);
        if (!t) continue;
        const img = t.sprite && game.assets.get(t.sprite);
        if (img) ctx.drawImage(img, x + c * size, y + r * size, size, size);
        else { ctx.fillStyle = t.color || '#888'; ctx.fillRect(x + c * size, y + r * size, size * (end - c), size); }
      }
    }
  };
  return map;
}

/* ───────────── physics ───────────── */
const isSweeper = e => e.shape === 'box' && !e.rotate && !e.angle;
const moving = e => e.timeScale !== 0 && !e.rewinding;
const invMass = e => e.physics === 'dynamic' && moving(e) ? 1 / e.mass : 0;
function invInertia(e) {
  if (e.physics !== 'dynamic' || !e.rotate || !moving(e)) return 0;
  return 1 / (e.mass * (e.shape === 'circle' ? e.r * e.r / 2 : (e.w * e.w + e.h * e.h) / 12));
}
function wall(id, x, y, w, h) {
  return { id, wall: true, physics: 'static', shape: 'box', x, y, w, h, angle: 0, vx: 0, vy: 0, spin: 0, mass: 1, bounce: 0, friction: 0.3 };
}

/** Move a non-rotating box along one axis, stopping at solid tiles. Cannot tunnel at any speed. */
function sweep(e, maps, axis, delta, gravity) {
  if (!delta) return;
  const horizontal = axis === 'x', half = (horizontal ? e.w : e.h) / 2, other = (horizontal ? e.h : e.w) / 2;
  const oldEdge = e[axis] + (delta > 0 ? half : -half);
  e[axis] += delta;
  for (const m of maps) {
    const s = m.size, o = horizontal ? m.x : m.y, oo = horizontal ? m.y : m.x, cross = horizontal ? e.y : e.x;
    const a = Math.floor((cross - other - oo + 1e-6) / s), b = Math.floor((cross + other - oo - 1e-6) / s);
    const dir = delta > 0 ? 1 : -1;
    const from = Math.floor((oldEdge - dir * 1e-6 - o) / s) + dir;
    const to = Math.floor((e[axis] + dir * (half - 1e-6) - o) / s);
    for (let i = from; dir > 0 ? i <= to : i >= to; i += dir) {
      let hit = false;
      for (let j = a; j <= b; j++) if (horizontal ? m.solid(i, j) : m.solid(j, i)) { hit = true; break; }
      if (!hit) continue;
      if (horizontal && m.stepUp && e._wasGround && gravity.y > 0 && climb(e, m)) continue;
      e[axis] = o + (dir > 0 ? i * s - half : (i + 1) * s + half);
      const v = horizontal ? 'vx' : 'vy';
      if (!horizontal && gravity.y * dir > 0) e.onGround = true;
      e[v] = Math.abs(e[v]) > 80 ? -e[v] * e.bounce : 0;
      break;
    }
  }
}

/** Lift a walking box over a small bump if there is room. */
function climb(e, m) {
  const s = m.size;
  const free = y => {
    for (let c = Math.floor((e.x - e.w / 2 + 1e-6 - m.x) / s); c <= Math.floor((e.x + e.w / 2 - 1e-6 - m.x) / s); c++)
      for (let r = Math.floor((y - e.h / 2 + 1e-6 - m.y) / s); r <= Math.floor((y + e.h / 2 - 1e-6 - m.y) / s); r++) if (m.solid(c, r)) return false;
    return true;
  };
  const bottom = e.y + e.h / 2;
  for (let line = Math.floor((bottom - m.y - 1e-6) / s); ; line--) {
    const top = m.y + line * s;
    if (bottom - top > m.stepUp + 1e-6) return false;
    if (free(top - e.h / 2)) { e.y = top - e.h / 2; e.onGround = true; return true; }
  }
}
/** Static tile bodies near a rotating or non-box body, ignoring hidden inner edges. */
function tileContacts(e, maps, add) {
  const B = bounds(worldShape(e));
  for (const m of maps) {
    const a = m.cellAt(B.l, B.t), z = m.cellAt(B.r, B.b);
    for (let r = a.row; r <= z.row; r++) for (let c = a.col; c <= z.col; c++) {
      if (!m.solid(c, r)) continue;
      const t = wall(`tile${c},${r}`, m.x + (c + 0.5) * m.size, m.y + (r + 0.5) * m.size, m.size, m.size);
      const hit = manifold(worldShape(e), worldShape(t));
      if (!hit) continue;
      const horizontal = Math.abs(hit.nx) > Math.abs(hit.ny);
      if (m.solid(c - (horizontal ? Math.sign(hit.nx) : 0), r - (horizontal ? 0 : Math.sign(hit.ny)))) continue;
      // low bumps are walked over by the step-up in sweep(), so they must not stop the box here
      if (horizontal && m.stepUp && isSweeper(e) && e.y + e.h / 2 - (m.y + r * m.size) <= m.stepUp) continue;
      add(e, t, hit);
    }
  }
}

function physicsStep(scene, game, dt) {
  const bodies = scene.entities.filter(e => e.physics && !e.dead && e.shape !== 'none');
  const g = game.gravity, maps = scene.maps;
  let sub = bodies.some(e => e.rotate && e.physics === 'dynamic') ? 4 : 1; // rotation needs smaller steps to stack well
  const held = bodies.filter(e => !moving(e)).map(e => [e, e.vx, e.vy, e.spin]);
  for (const [e] of held) e.vx = e.vy = e.spin = 0;
  for (const e of bodies) {
    e._wasGround = e.onGround;
    e.onGround = false;
    sub = Math.max(sub, Math.min(6, Math.ceil(Math.sqrt(e.vx * e.vx + e.vy * e.vy) * dt / 10)));
  }
  const h = dt / sub, b = game.bounds;
  const walls = b ? [wall('left', b.x - 500, b.y + b.h / 2, 1000, b.h + 2000), wall('right', b.x + b.w + 500, b.y + b.h / 2, 1000, b.h + 2000),
    wall('top', b.x + b.w / 2, b.y - 500, b.w + 2000, 1000), wall('floor', b.x + b.w / 2, b.y + b.h + 500, b.w + 2000, 1000)] : [];
  for (let s = 0; s < sub; s++) {
    for (const e of bodies) if (e.physics === 'dynamic' && moving(e)) {
      e.vx += g.x * e.gravityScale * h * e.timeScale; e.vy += g.y * e.gravityScale * h * e.timeScale;
      const damp = 1 / (1 + e.drag * h); e.vx *= damp; e.vy *= damp; e.spin *= damp;
    }
    const list = bodies.map(e => ({ e, S: worldShape(e) }));
    for (const it of list) it.b = bounds(it.S);
    list.sort((p, q) => p.b.l - q.b.l || p.e.id - q.e.id);
    const contacts = [];
    const add = (A, B, m) => {
      if (!A.wall && !B.wall) { A._touch.add(B); B._touch.add(A); A._info.set(B, m); B._info.set(A, { nx: -m.nx, ny: -m.ny, depth: m.depth, points: m.points }); }
      if (A.sensor || B.sensor) return;
      const len = Math.sqrt(g.x * g.x + g.y * g.y);
      if (len) {
        const d = (m.nx * g.x + m.ny * g.y) / len;
        if (d > 0.5) A.onGround = true; else if (d < -0.5) B.onGround = true;
      }
      if (invMass(A) || invMass(B)) contacts.push({ A, B, m });
    };
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      for (let j = i + 1; j < list.length && list[j].b.l < p.b.r; j++) {
        const q = list[j];
        if (p.b.t >= q.b.b || q.b.t >= p.b.b) continue;
        if (p.e.physics !== 'dynamic' && q.e.physics !== 'dynamic' && !p.e.sensor && !q.e.sensor) continue;
        if ([...p.e.ignore].some(t => q.e.tags.has(t)) || [...q.e.ignore].some(t => p.e.tags.has(t))) continue;
        const m = manifold(p.S, q.S);
        if (m) add(p.e, q.e, m);
      }
      if (p.e.physics === 'dynamic') {
        for (const w of walls) { const m = manifold(p.S, worldShape(w)); if (m) add(p.e, w, m); }
        if (!p.e.sensor) tileContacts(p.e, maps, add);
      }
    }
    // sequential impulses
    const points = [];
    for (const { A, B, m } of contacts) {
      const bounce = Math.max(A.bounce, B.bounce), mu = Math.sqrt(A.friction * B.friction);
      m.points.forEach((p, k) => {
        const c = { key: `${A.id}:${B.id}:${k}`, A, B, nx: m.nx, ny: m.ny, mu, ax: p[0] - A.x, ay: p[1] - A.y, bx: p[0] - B.x, by: p[1] - B.y,
          ma: invMass(A), mb: invMass(B), ia: invInertia(A), ib: invInertia(B), jn: 0, jt: 0, target: 0 };
        const mass = (tx, ty) => {
          const ra = c.ax * ty - c.ay * tx, rb = c.bx * ty - c.by * tx;
          return c.ma + c.mb + ra * ra * c.ia + rb * rb * c.ib;
        };
        c.kn = mass(c.nx, c.ny); c.kt = mass(-c.ny, c.nx);
        const v = relative(c, c.nx, c.ny);
        if (v < -60) c.target = -bounce * v;
        points.push(c);
      });
    }
    // warm start: begin from the impulses that held things up last step
    for (const c of points) {
      const old = scene.impulses.get(c.key);
      if (!old) continue;
      c.jn = old[0]; c.jt = old[1];
      push(c, c.nx, c.ny, c.jn); push(c, -c.ny, c.nx, c.jt);
    }
    for (let it = 0; it < 10; it++) for (const c of points) {
      const jn = Math.max(c.jn + (c.target - relative(c, c.nx, c.ny)) / c.kn, 0);
      push(c, c.nx, c.ny, jn - c.jn); c.jn = jn;
      const tx = -c.ny, ty = c.nx, max = c.mu * c.jn;
      const jt = clamp(c.jt - relative(c, tx, ty) / c.kt, -max, max);
      push(c, tx, ty, jt - c.jt); c.jt = jt;
    }
    scene.impulses = new Map(points.map(c => [c.key, [c.jn, c.jt]]));
    for (const e of bodies) {
      if (e.physics === 'static' || !moving(e)) continue;
      const t = h * e.timeScale;
      if (e.physics === 'dynamic' && isSweeper(e) && !e.sensor) { sweep(e, maps, 'x', e.vx * t, g); sweep(e, maps, 'y', e.vy * t, g); }
      else { e.x += e.vx * t; e.y += e.vy * t; }
      e.angle += e.spin * t;
    }
    for (const { A, B, m } of contacts) {
      const ma = invMass(A), mb = invMass(B), k = Math.max(m.depth - 0.3, 0) * 0.5 / (ma + mb);
      shift(A, -m.nx * k * ma, -m.ny * k * ma, maps, g); shift(B, m.nx * k * mb, m.ny * k * mb, maps, g);
    }
    if (b) for (const e of bodies) if (e.physics === 'dynamic' && !e.sensor) {
      const q = bounds(worldShape(e));
      // leave a 0.01px overlap so the wall contact is found again next step
      if (q.l < b.x - 0.01) e.x += b.x - q.l - 0.01; else if (q.r > b.x + b.w + 0.01) e.x -= q.r - b.x - b.w - 0.01;
      if (q.t < b.y - 0.01) e.y += b.y - q.t - 0.01; else if (q.b > b.y + b.h + 0.01) e.y -= q.b - b.y - b.h - 0.01;
    }
  }
  for (const [e, vx, vy, spin] of held) { e.vx = vx; e.vy = vy; e.spin = spin; }
}
/** Position correction that never pushes a box into solid tiles. */
function shift(e, dx, dy, maps, g) {
  if (isSweeper(e) && e.physics === 'dynamic') { sweep(e, maps, 'x', dx, g); sweep(e, maps, 'y', dy, g); }
  else { e.x += dx; e.y += dy; }
}
function relative(c, nx, ny) {
  const { A, B } = c;
  return (B.vx - B.spin * c.by - A.vx + A.spin * c.ay) * nx + (B.vy + B.spin * c.bx - A.vy - A.spin * c.ax) * ny;
}
function push(c, nx, ny, j) {
  const x = nx * j, y = ny * j, { A, B } = c;
  if (c.ma) { A.vx -= x * c.ma; A.vy -= y * c.ma; A.spin -= (c.ax * y - c.ay * x) * c.ia; }
  if (c.mb) { B.vx += x * c.mb; B.vy += y * c.mb; B.spin += (c.bx * y - c.by * x) * c.ib; }
}

/* ───────────── input ───────────── */
function Input(game) {
  const held = new Set(), tapped = new Set(), bindings = {}, touches = new Map();
  const live = { x: 0, y: 0, down: false, tapped: false };
  const empty = () => ({ keys: new Set(), x: 0, y: 0, down: false, touches: [] });
  let now = empty(), before = empty();
  const dirs = ['left', 'right', 'up', 'down', 'jump'];
  const defaults = {
    left: ['ArrowLeft', 'Pad1:Left', 'Touch:left'], right: ['ArrowRight', 'Pad1:Right', 'Touch:right'],
    up: ['ArrowUp', 'Pad1:Up', 'Touch:up'], down: ['ArrowDown', 'Pad1:Down', 'Touch:down'],
    jump: ['Space', 'ArrowUp', 'Pad1:A', 'Touch:jump'],
    'wasd-left': ['KeyA', 'Pad2:Left'], 'wasd-right': ['KeyD', 'Pad2:Right'], 'wasd-up': ['KeyW', 'Pad2:Up'],
    'wasd-down': ['KeyS', 'Pad2:Down'], 'wasd-jump': ['KeyW', 'Pad2:A']
  };
  for (const k in defaults) bindings[k] = defaults[k].slice();
  const RAW = /^(Key[A-Z]|Digit\d|Numpad\w+|Arrow\w+|Space|Enter|Escape|Tab|Backspace|Shift\w+|Control\w+|Alt\w+|F\d+|Pad[1-4]:\w+|Touch:\w+|Minus|Equal|Comma|Period|Slash)$/;
  const codes = name => {
    if (bindings[name]) return bindings[name];
    if (RAW.test(name)) return [name];
    unknown('input action or key', name, Object.keys(bindings));
  };
  const api = {
    down: n => codes(n).some(c => now.keys.has(c)),
    pressed: n => codes(n).some(c => now.keys.has(c)) && !codes(n).some(c => before.keys.has(c)),
    released: n => !codes(n).some(c => now.keys.has(c)) && codes(n).some(c => before.keys.has(c)),
    /** Replace the keys for an action, e.g. bind('jump', ['KeyZ']). */
    bind(name, list) { bindings[name] = [].concat(list); },
    bindings: () => JSON.parse(JSON.stringify(bindings)),
    get pointer() { return { x: now.x, y: now.y, down: now.down, pressed: now.down && !before.down, released: !now.down && before.down }; },
    get touches() { return now.touches; },
    /** Simulate a key, for tests and bots. */
    press(code) { held.add(code); tapped.add(code); },
    release(code) { held.delete(code); },
    movePointer(x, y, down) { live.x = x; live.y = y; if (down !== undefined) { live.down = down; if (down) live.tapped = true; } },
    releaseAll() { held.clear(); tapped.clear(); touches.clear(); live.down = live.tapped = false; },
    touchVisible: false,
    _buttons() {
      const h = game.height, w = game.width;
      return [['left', 12, h - 68], ['right', 132, h - 68], ['up', 72, h - 128], ['down', 72, h - 68], ['jump', w - 68, h - 68]];
    },
    /** Called once per fixed step: freezes the live state into this step's frame. */
    held: n => codes(n).some(c => held.has(c)),
    _get: () => now,
    _set: f => { now = f; },
    _sample(forced) {
      before = now;
      if (forced) { now = forced; tapped.clear(); live.tapped = false; return; }
      const keys = new Set([...held, ...tapped]);
      const nav = root.navigator;
      if (nav && nav.getGamepads) {
        Array.from(nav.getGamepads() || []).forEach((p, i) => {
          if (!p || i > 3) return;
          const pre = `Pad${i + 1}:`, b = n => p.buttons[n] && p.buttons[n].pressed;
          [['A', 0], ['B', 1], ['X', 2], ['Y', 3], ['Start', 9], ['Up', 12], ['Down', 13], ['Left', 14], ['Right', 15]]
            .forEach(([n, k]) => { if (b(k)) keys.add(pre + n); });
          if (p.axes[0] < -0.4) keys.add(pre + 'Left'); if (p.axes[0] > 0.4) keys.add(pre + 'Right');
          if (p.axes[1] < -0.4) keys.add(pre + 'Up'); if (p.axes[1] > 0.4) keys.add(pre + 'Down');
        });
      }
      if (api.touchVisible) for (const t of touches.values())
        for (const [n, x, y] of api._buttons()) if (t.x >= x && t.x < x + 56 && t.y >= y && t.y < y + 56) keys.add('Touch:' + n);
      now = { keys, x: live.x, y: live.y, down: live.down || live.tapped, touches: [...touches.values()].map(t => ({ x: t.x, y: t.y })) };
      tapped.clear(); live.tapped = false;
    },
    _attach(canvas) {
      const offs = [];
      const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); offs.push(() => t.removeEventListener(ev, fn, opt)); };
      const typing = e => e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      on(root, 'keydown', e => {
        if (typing(e)) return;
        if (e.code === game.options.bugKey) { e.preventDefault(); game.exportCapsule(); return; }
        if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
        if (!e.repeat) api.press(e.code);
      });
      on(root, 'keyup', e => api.release(e.code));
      on(root, 'blur', () => api.releaseAll());
      const pos = e => {
        const r = canvas.getBoundingClientRect();
        return { x: (e.clientX - r.left) * game.width / r.width, y: (e.clientY - r.top) * game.height / r.height };
      };
      for (const ev of ['keydown', 'pointerdown']) on(root, ev, () => game.sound._unlock(), true);
      on(canvas, 'pointerdown', e => {
        const p = pos(e);
        if (e.pointerType === 'touch') { if (game.options.touchControls !== false) api.touchVisible = true; touches.set(e.pointerId, p); }
        api.movePointer(p.x, p.y, true);
      });
      on(canvas, 'pointermove', e => { const p = pos(e); if (touches.has(e.pointerId)) touches.set(e.pointerId, p); api.movePointer(p.x, p.y); });
      const up = e => { touches.delete(e.pointerId); if (!touches.size) live.down = false; };
      on(root, 'pointerup', up); on(root, 'pointercancel', up);
      canvas.style.touchAction = 'none';
      return () => offs.forEach(f => f());
    }
  };
  return api;
}

/* ───────────── camera ───────────── */
const CAMERA_KEYS = ['x', 'y', 'zoom', 'viewport', 'target', 'lerp', 'bounds'];
function Camera(game, o = {}) {
  checkKeys(o, CAMERA_KEYS, 'camera');
  let shakeTime = 0, shakeLen = 0, power = 0;
  const cam = Object.assign({ x: game.width / 2, y: game.height / 2, zoom: 1, viewport: { x: 0, y: 0, w: 1, h: 1 },
    target: null, lerp: 1, bounds: null, ox: 0, oy: 0 }, o, {
    follow(target, opt = {}) {
      cam.target = target; cam.lerp = opt.lerp === undefined ? 0.15 : opt.lerp;
      if (opt.zoom) cam.zoom = opt.zoom;
      if (target) { cam.x = target.x; cam.y = target.y; cam._limit(); }
      return cam;
    },
    shake(pixels = 8, seconds = 0.25) { power = needNumber(pixels, 'shake strength'); shakeTime = shakeLen = seconds; return cam; },
    rect: () => ({ x: cam.viewport.x * game.width, y: cam.viewport.y * game.height, w: cam.viewport.w * game.width, h: cam.viewport.h * game.height }),
    worldToScreen(x, y) { const r = cam.rect(); return { x: (x - cam.x) * cam.zoom + r.x + r.w / 2, y: (y - cam.y) * cam.zoom + r.y + r.h / 2 }; },
    screenToWorld(x, y) { const r = cam.rect(); return { x: (x - r.x - r.w / 2) / cam.zoom + cam.x, y: (y - r.y - r.h / 2) / cam.zoom + cam.y }; },
    _limit() {
      const b = cam.bounds; if (!b) return;
      const r = cam.rect(), hw = r.w / 2 / cam.zoom, hh = r.h / 2 / cam.zoom;
      cam.x = b.w < hw * 2 ? b.x + b.w / 2 : clamp(cam.x, b.x + hw, b.x + b.w - hw);
      cam.y = b.h < hh * 2 ? b.y + b.h / 2 : clamp(cam.y, b.y + hh, b.y + b.h - hh);
    },
    _update(dt) {
      if (cam.target) { cam.x = lerp(cam.x, cam.target.x, cam.lerp); cam.y = lerp(cam.y, cam.target.y, cam.lerp); }
      cam._limit();
      shakeTime = Math.max(0, shakeTime - dt);
      const k = shakeLen ? power * shakeTime / shakeLen : 0;
      cam.ox = k && !game.access.reducedMotion ? game.fxRandom.range(-k, k) : 0; cam.oy = k && !game.access.reducedMotion ? game.fxRandom.range(-k, k) : 0;
    }
  });
  return cam;
}

/* ───────────── UI ───────────── */
const UI_KEYS = ['x', 'y', 'w', 'h', 'text', 'onClick', 'value', 'min', 'max', 'onChange', 'color', 'size', 'visible'];
function UI(game, scene) {
  const make = (type, o, defaults) => {
    checkKeys(o, UI_KEYS, `ui.${type}()`);
    const w = Object.assign({ type, x: 0, y: 0, w: 140, h: 30, text: '', color: '#ffffff', size: 16, visible: true },
      defaults, o, { remove() { scene.widgets.splice(scene.widgets.indexOf(w), 1); } });
    scene.widgets.push(w); return w;
  };
  return {
    label: o => make('label', o),
    panel: o => make('panel', o, { color: 'rgba(10,20,40,.8)' }),
    button: o => make('button', o),
    checkbox: o => make('checkbox', o, { value: false }),
    slider: o => make('slider', o, { min: 0, max: 1, value: 0 }),
    bar: o => make('bar', o, { min: 0, max: 1, value: 1, h: 10, color: '#7ee787' })
  };
}
function uiUpdate(game, scene) {
  const p = game.input.pointer;
  if (!p.down) scene.drag = null;
  for (const w of scene.widgets.slice()) {
    if (!w.visible) continue;
    const over = p.x >= w.x && p.x <= w.x + w.w && p.y >= w.y && p.y <= w.y + w.h;
    w.hover = over;
    if (p.pressed && over) {
      if (w.type === 'button' && w.onClick) w.onClick(w);
      if (w.type === 'checkbox') { w.value = !w.value; if (w.onChange) w.onChange(w.value); }
      if (w.type === 'slider') scene.drag = w;
    }
    if (scene.drag === w) {
      const v = lerp(w.min, w.max, clamp((p.x - w.x) / w.w, 0, 1));
      if (v !== w.value) { w.value = v; if (w.onChange) w.onChange(v); }
    }
  }
}
function uiDraw(ctx, scene) {
  ctx.textBaseline = 'middle';
  for (const w of scene.widgets) {
    if (!w.visible) continue;
    const text = String(typeof w.text === 'function' ? w.text() : w.text);
    const value = typeof w.value === 'function' ? w.value() : w.value;
    ctx.font = `${w.size}px system-ui, sans-serif`; ctx.textAlign = 'left';
    const k = w.type === 'bar' || w.type === 'slider' ? clamp((value - w.min) / (w.max - w.min), 0, 1) : 0;
    if (w.type === 'panel') { ctx.fillStyle = w.color; ctx.fillRect(w.x, w.y, w.w, w.h); continue; }
    if (w.type === 'button') {
      ctx.fillStyle = w.hover ? '#3d5a8a' : '#2b4066'; ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.fillStyle = w.color; ctx.textAlign = 'center'; ctx.fillText(text, w.x + w.w / 2, w.y + w.h / 2); continue;
    }
    if (w.type === 'checkbox') {
      ctx.strokeStyle = w.color; ctx.lineWidth = 2; ctx.strokeRect(w.x + 4, w.y + w.h / 2 - 8, 16, 16);
      ctx.fillStyle = w.color; if (value) ctx.fillRect(w.x + 8, w.y + w.h / 2 - 4, 8, 8);
      ctx.fillText(text, w.x + 28, w.y + w.h / 2); continue;
    }
    if (w.type === 'bar' || w.type === 'slider') {
      ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.fillStyle = w.type === 'bar' ? w.color : '#5b8def'; ctx.fillRect(w.x, w.y, w.w * k, w.h);
    }
    ctx.fillStyle = w.color;
    if (text) ctx.fillText(text, w.x + (w.type === 'slider' ? 6 : 0), w.type === 'bar' ? w.y - w.size * 0.7 : w.y + w.h / 2);
  }
}

/* ───────────── assets and saves ───────────── */
function Assets(game) {
  const items = new Map(), pending = new Set();
  let done = 0, total = 0;
  const api = {
    errors: [],
    get: name => items.get(name),
    add(name, value) { items.set(name, value); return value; },
    /** Build a sprite from text rows: pixels('p', ['.##.'], {'#':'red'}). Frames can sit side by side. */
    pixels(name, rows, palette, scale = 4) {
      if (!root.document) return api.add(name, { width: rows[0].length * scale, height: rows.length * scale });
      const c = root.document.createElement('canvas');
      c.width = rows[0].length * scale; c.height = rows.length * scale;
      const x = c.getContext('2d');
      rows.forEach((row, j) => row.split('').forEach((ch, i) => { if (palette[ch]) { x.fillStyle = palette[ch]; x.fillRect(i * scale, j * scale, scale, scale); } }));
      return api.add(name, c);
    },
    /** load({hero:'hero.png', level:'level.json', hit:'hit.wav'}) returns a Promise. */
    load(list) {
      return Promise.all(Object.entries(list).map(([name, url]) => {
        total++;
        const p = new Promise((resolve, reject) => {
          const bad = () => reject(new Error(`R2D: could not load "${name}" from "${url}". Check the path; pages opened from file:// cannot fetch JSON or text.`));
          const ext = url.split('?')[0].split('.').pop().toLowerCase();
          if (/^(png|jpe?g|gif|webp|svg)$/.test(ext) && root.Image) {
            const i = new root.Image(); i.onload = () => resolve(i); i.onerror = bad; i.src = url;
          } else if (/^(mp3|wav|ogg|m4a)$/.test(ext) && root.Audio) {
            const a = new root.Audio(); a.oncanplaythrough = () => resolve(a); a.onerror = bad; a.preload = 'auto'; a.src = url; a.load();
          } else if (root.fetch) {
            root.fetch(url).then(r => { if (!r.ok) throw r; return ext === 'json' ? r.json() : r.text(); }).then(resolve, bad);
          } else bad();
        }).then(v => { items.set(name, v); done++; return v; }, e => { done++; api.errors.push(e.message); throw e; });
        pending.add(p);
        const clear = () => pending.delete(p);
        p.then(clear, e => { clear(); if (root.console) root.console.error(e.message); });
        return p;
      }));
    },
    get progress() { return total ? done / total : 1; },
    ready: () => Promise.allSettled([...pending]),
    get busy() { return pending.size > 0; }
  };
  return api;
}
function Saves(id) {
  const memory = new Map(), prefix = `r2d:${id}:`;
  let store = null;
  try { store = root.localStorage; store.setItem(prefix + '?', '1'); store.removeItem(prefix + '?'); } catch (e) { store = null; }
  const api = {
    /** False when the browser blocks storage; saves then last only until the page closes. */
    persistent: !!store,
    write(slot, data) {
      const text = JSON.stringify(data);
      if (text === undefined) fail('save data must be JSON (objects, arrays, numbers, strings, booleans).');
      if (store) { try { store.setItem(prefix + slot, text); memory.delete(String(slot)); return true; } catch (e) { api.persistent = false; } }
      memory.set(String(slot), text); return false;
    },
    read(slot, fallback = null) {
      const text = memory.has(String(slot)) ? memory.get(String(slot)) : store && store.getItem(prefix + slot);
      if (text === null || text === undefined || text === false) return fallback;
      try { return JSON.parse(text); } catch (e) { return fallback; }
    },
    has(slot) { const none = {}; return api.read(slot, none) !== none; },
    delete(slot) { memory.delete(String(slot)); if (store) store.removeItem(prefix + slot); },
    list() {
      const out = new Set(memory.keys());
      if (store) for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k.startsWith(prefix)) out.add(k.slice(prefix.length)); }
      return [...out].sort();
    }
  };
  return api;
}

/* ───────────── game ───────────── */
const GAME_KEYS = ['width', 'height', 'canvas', 'parent', 'background', 'gravity', 'bounds', 'seed', 'fps', 'headless', 'id', 'touchControls', 'pixelArt', 'rewind', 'bugKey'];
function makeScene(name) {
  return { name, entities: [], updates: [], draws: [], uiDraws: [], maps: [], tweens: [], timers: [], particles: [], emitters: [], widgets: [], softs: [], lights: [], dialogue: null, drag: null, impulses: new Map() };
}

class Game {
  constructor(options = {}) {
    checkKeys(options, GAME_KEYS, 'R2D.create()');
    const o = this.options = options;
    this.width = needNumber(o.width === undefined ? 800 : o.width, 'width');
    this.height = needNumber(o.height === undefined ? 450 : o.height, 'height');
    this.background = o.background || '#14213d';
    const g = o.gravity === undefined ? 1400 : o.gravity;
    this.gravity = typeof g === 'number' ? { x: 0, y: g } : { x: g.x || 0, y: g.y || 0 };
    this.bounds = o.bounds === false ? null : o.bounds || { x: 0, y: 0, w: this.width, h: this.height };
    this.dt = 1 / (o.fps || 60);
    this.seed = o.seed === undefined ? 1 : o.seed;
    this.random = Random(this.seed);
    this.fxRandom = Random(this.seed ^ 0x5f3759df);
    this.frame = 0; this.time = 0; this.running = false;
    this._ids = 0; this._acc = 0; this._alpha = 1; this._next = null;
    this._updates = []; this._draws = []; this._uiDraws = []; this._factories = new Map();
    this.input = Input(this);
    this.assets = Assets(this);
    this.save = Saves(o.id || (root.location && root.location.pathname) || 'game');
    const write = this.save.write;
    this.save.write = (slot, data) => this.quiet ? false : write(slot, data);
    this.state = {}; this.quiet = false; this.crash = null; this.timeScale = 1;
    const rw = o.rewind === undefined || o.rewind === true ? {} : o.rewind;
    if (rw) checkKeys(rw, ['seconds', 'maxMB'], 'rewind');
    this._rewind = rw && { seconds: rw.seconds || 10, maxMB: rw.maxMB || 32 };
    this._history = []; this._bytes = 0; this._steps = 0; this._begun = false; this._back = 0; this._stopLeft = 0;
    this._rec = { frames: [], hashes: [], events: [], last: '' }; this._ghosts = []; this._play = null; this._first = null;
    this.sound = Sound(this); this.access = Access(this); this.darkness = 0;
    this._scene = makeScene('main'); this._setup = false;
    this.cameras = [Camera(this)];
    if (!o.headless) this._canvas();
  }
  _canvas() {
    const doc = root.document;
    if (!doc) fail('no document found. Use R2D.create({headless:true}) outside a browser.');
    let c = this.options.canvas;
    if (typeof c === 'string') { c = doc.querySelector(c); if (!c) fail(`no element matches canvas "${this.options.canvas}". Put the script after the <canvas>.`); }
    const own = !c;
    if (own) c = doc.createElement('canvas');
    const ratio = root.devicePixelRatio || 1;
    c.width = this.width * ratio; c.height = this.height * ratio;
    c.style.width = this.width + 'px'; c.style.maxWidth = '100%'; c.style.aspectRatio = `${this.width} / ${this.height}`;
    this.canvas = c; this.ctx = c.getContext('2d'); this._ratio = ratio;
    if (own) {
      const attach = () => {
        const p = typeof this.options.parent === 'string' ? doc.querySelector(this.options.parent) : this.options.parent;
        (p || doc.body).appendChild(c);
      };
      if (doc.body) attach(); else doc.addEventListener('DOMContentLoaded', attach);
    }
    this._detach = this.input._attach(c);
  }
  get camera() { return this.cameras[0]; }
  get entities() { return this._scene.entities; }
  get sceneName() { return this._scene.name; }
  get ui() { return UI(this, this._scene); }

  /** Create an entity in the current scene. */
  add(o = {}) { const e = new Entity(this, o); e._info = new Map(); this._scene.entities.push(e); return e; }
  /** All entities with a tag or name. */
  find(q) { return this._scene.entities.filter(e => !e.dead && (e.name === q || e.tags.has(q))); }
  tilemap(o) { const m = Tilemap(this, o); this._scene.maps.push(m); return m; }
  onUpdate(fn) { (this._setup ? this._scene.updates : this._updates).push(needFn(fn, 'onUpdate')); return this; }
  onDraw(fn) { (this._setup ? this._scene.draws : this._draws).push(needFn(fn, 'onDraw')); return this; }
  onDrawUI(fn) { (this._setup ? this._scene.uiDraws : this._uiDraws).push(needFn(fn, 'onDrawUI')); return this; }
  /** Define a scene. Switch to it with go(). */
  scene(name, setup) { this._factories.set(name, needFn(setup, `scene "${name}"`)); return this; }
  /** Switch scenes (takes effect at the end of the current step). */
  go(name, data) {
    if (!this._factories.has(name)) unknown('scene', name, [...this._factories.keys()]);
    this._next = { name, data };
    if (!this._stepping) this._switch();
    return this;
  }
  _switch() {
    const { name, data } = this._next; this._next = null;
    if (!this._begun) this._first = { name, data, ids: this._ids, rnd: this.random.getState(), fx: this.fxRandom.getState(),
      state: clone(this.state), gravity: { x: this.gravity.x, y: this.gravity.y } };
    this._scene = makeScene(name); this.cameras = [Camera(this)];
    this._setup = true;
    try { this._factories.get(name)(this, data); } finally { this._setup = false; }
  }
  /** One camera per target, side by side. */
  split(...targets) {
    if (!targets.length) fail('split() needs at least one entity, e.g. game.split(p1, p2).');
    this.cameras = targets.map((t, i) => Camera(this, { viewport: { x: i / targets.length, y: 0, w: 1 / targets.length, h: 1 } }).follow(t));
    return this.cameras;
  }
  after(seconds, fn) { return this._timer(seconds, fn, false); }
  every(seconds, fn) { return this._timer(seconds, fn, true); }
  _timer(seconds, fn, repeat) {
    needNumber(seconds, 'timer seconds'); needFn(fn, 'timer');
    const steps = Math.max(1, Math.round(seconds / this.dt));
    const t = { left: steps, steps, repeat, fn, done: false, cancel() { t.done = true; } };
    this._scene.timers.push(t); return t;
  }
  /** Animate numeric properties: tween(hero, {x:300}, 1, {ease:'quadOut', yoyo, repeat, delay, onDone}). */
  tween(target, props, seconds, o = {}) {
    checkKeys(o, ['ease', 'delay', 'repeat', 'yoyo', 'onDone'], 'tween()');
    const ease = typeof o.ease === 'function' ? o.ease : EASE[o.ease || 'linear'] || unknown('ease', o.ease, Object.keys(EASE));
    for (const k in props) { needNumber(target[k], `tween: target.${k}`); needNumber(props[k], `tween value "${k}"`); }
    needNumber(seconds, 'tween seconds');
    const t = { target, props, ease, steps: Math.max(1, Math.round(seconds / this.dt)), i: -Math.round((o.delay || 0) / this.dt),
      from: null, repeat: o.repeat || 0, yoyo: !!o.yoyo, onDone: o.onDone, done: false, stop() { t.done = true; } };
    this._scene.tweens.push(t); return t;
  }
  /** Burst of particles. Cosmetic: uses its own random stream. */
  particles(o = {}) {
    checkKeys(o, ['x', 'y', 'count', 'color', 'speed', 'life', 'size', 'gravity', 'angle', 'spread'], 'particles()');
    const r = this.fxRandom, list = this._scene.particles;
    const count = Math.ceil((o.count === undefined ? 20 : o.count) * (this.access.reducedMotion ? 0.25 : 1)), speed = o.speed === undefined ? 160 : o.speed;
    for (let i = 0; i < count; i++) {
      const a = (o.angle || 0) + r.range(-0.5, 0.5) * (o.spread === undefined ? TAU : o.spread), v = speed * r.range(0.4, 1), life = (o.life || 0.6) * r.range(0.6, 1);
      list.push({ x: o.x || 0, y: o.y || 0, vx: cos(a) * v, vy: sin(a) * v, life, max: life, size: o.size || 4,
        g: o.gravity === undefined ? 300 : o.gravity, color: Array.isArray(o.color) ? r.pick(o.color) : o.color || '#ffd166' });
    }
    if (list.length > 3000) list.splice(0, list.length - 3000);
  }
  /** Continuous particles: emitter({x, y, rate: 30, ...particle options}). Move it by setting x and y. */
  emitter(o = {}) {
    const em = Object.assign({ rate: 20 }, o, { carry: 0, done: false, stop() { em.done = true; } });
    this._scene.emitters.push(em); return em;
  }

  /** Advance the simulation by n fixed steps. Called by start(); call it directly in tests. */
  step(n = 1) {
    for (let i = 0; i < n; i++) this._step();
    return this;
  }
  _step() {
    this._begin();
    const dt = this.dt, sc = this._scene;
    this.input._sample(this._play ? this._replayInput() : null);
    this._record(this.input._get());
    this._stepping = true;
    this._timeEntities(sc);
    this._before(sc);
    uiUpdate(this, sc);
    for (const e of sc.entities) { e.px = e.x; e.py = e.y; }
    for (const fn of this._updates) fn(dt, this);
    for (const fn of sc.updates) fn(dt, this);
    for (const e of sc.entities.slice()) if (!e.dead && moving(e)) for (const c of e._components.values()) if (c.update) c.update(e, dt * e.timeScale, this);
    for (const t of sc.timers.slice()) if (!t.done && --t.left <= 0) { if (t.repeat) t.left = t.steps; else t.done = true; t.fn(); }
    for (const t of sc.tweens.slice()) {
      if (t.done || ++t.i <= 0) continue;
      if (!t.from) { t.from = {}; for (const k in t.props) t.from[k] = t.target[k]; }
      const k = t.ease(Math.min(1, t.i / t.steps));
      for (const p in t.props) t.target[p] = lerp(t.from[p], t.props[p], k);
      if (t.i >= t.steps) {
        if (t.repeat > 0) { t.repeat--; t.i = 0; if (t.yoyo) { const f = t.from; t.from = t.props; t.props = f; } }
        else { t.done = true; if (t.onDone) t.onDone(); }
      }
    }
    for (const e of sc.entities) { e._prevTouch = e._touch; e._touch = new Set(); e._info.clear(); }
    physicsStep(sc, this, dt);
    this._after(sc);
    for (const e of sc.entities) {
      if (e._hit.length) for (const o of e._touch) if (!e._prevTouch.has(o) && !e.dead && !o.dead) for (const fn of e._hit) fn(o, e._info.get(o));
      e._animate(dt * e.timeScale);
    }
    for (const em of sc.emitters) {
      em.carry += em.rate * dt;
      const count = Math.floor(em.carry); em.carry -= count;
      if (count && !em.done) { const o = Object.assign({}, em, { count }); delete o.rate; delete o.carry; delete o.done; delete o.stop; this.particles(o); }
    }
    for (const p of sc.particles) { p.life -= dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    sc.particles = sc.particles.filter(p => p.life > 0);
    for (const e of sc.entities) if (e.dead) for (const name of [...e._components.keys()]) e.drop(name);
    sc.entities = sc.entities.filter(e => !e.dead);
    sc.timers = sc.timers.filter(t => !t.done);
    sc.tweens = sc.tweens.filter(t => !t.done);
    sc.emitters = sc.emitters.filter(e => !e.done);
    for (const c of this.cameras) c._update(dt);
    this.frame++; this.time = this.frame * dt;
    this._stepping = false;
    if (this._next) this._switch();
    this._steps++;
    if (this._steps % 60 === 0) {
      const h = this.hash(), p = this._play;
      this._rec.hashes.push([this._steps, h]);
      if (p && p.divergedAt === null) { const want = p.data.hashes.find(x => x[0] === this._steps); if (want && want[1] !== h) p.divergedAt = this._steps; }
    }
    this._remember();
    if (this._play && this._steps >= this._play.data.steps) this._play.done();
    const live = !this._play && this.quiet !== 'bot';
    if (this._pending) { const n = this._pending; this._pending = 0; if (live) this.rewind(n); }
    if (this._pendingRestart) { this._pendingRestart = false; if (live) this.restart(); }
  }
  _timeEntities(sc) {
    for (const e of sc.entities) {
      if (e._thaw && --e._thaw === 0) e.timeScale = 1;
      if (!e.rewinding) { e._backTo = null; continue; }
      const h = this._history;
      if (!h.length) continue;
      e._backTo = Math.max(h[0].step, (e._backTo === null ? this._steps : e._backTo) - 1);
      this._restoreOne(e, h[e._backTo - h[0].step]);
    }
  }
  _before() {}
  _after() {}
  render() {
    const ctx = this.ctx; if (!ctx) return;
    const sc = this._scene, a = this._alpha;
    ctx.setTransform(this._ratio, 0, 0, this._ratio, 0, 0);
    ctx.imageSmoothingEnabled = !this.options.pixelArt;
    ctx.fillStyle = this.background; ctx.fillRect(0, 0, this.width, this.height);
    const order = sc.entities.slice().sort((p, q) => p.layer - q.layer || p.id - q.id);
    for (const cam of this.cameras) {
      const r = cam.rect();
      ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
      ctx.translate(r.x + r.w / 2 + cam.ox, r.y + r.h / 2 + cam.oy); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x, -cam.y);
      for (const m of sc.maps) m.draw(ctx);
      for (const b of sc.softs) b.draw(ctx);
      for (const e of order) e._draw(ctx, a);
      for (const p of sc.particles) { ctx.globalAlpha = p.life / p.max; ctx.fillStyle = p.color; ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
      ctx.globalAlpha = 1;
      if (sc.lights.length) drawLight(this, ctx, cam);
      for (const fn of this._draws.concat(sc.draws)) fn(ctx, cam, this);
      this._overlay(ctx);
      ctx.restore();
      if (this.cameras.length > 1) { ctx.fillStyle = '#000'; ctx.fillRect(r.x + r.w - 1, r.y, 2, r.h); }
    }
    uiDraw(ctx, sc);
    this._talk(ctx);
    for (const fn of this._uiDraws.concat(sc.uiDraws)) fn(ctx, this);
    if (this.input.touchVisible) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '20px system-ui, sans-serif';
      const icon = { left: '◀', right: '▶', up: '▲', down: '▼', jump: '●' };
      for (const [n, x, y] of this.input._buttons()) {
        ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fillRect(x, y, 56, 56);
        ctx.fillStyle = '#fff'; ctx.fillText(icon[n], x + 28, y + 28);
      }
    }
  }
  /** Start the loop (after any pending assets finish loading). */
  start() {
    if (this.running) return this;
    if (this.options.headless) fail('headless games have no loop; call game.step(n) instead.');
    this.running = true; this._acc = 0;
    let last = null;
    const tick = t => {
      if (!this.running) return;
      this._raf = root.requestAnimationFrame(tick);
      if (this.assets.busy) {
        const x = this.ctx; x.setTransform(this._ratio, 0, 0, this._ratio, 0, 0);
        x.fillStyle = this.background; x.fillRect(0, 0, this.width, this.height);
        x.fillStyle = '#fff'; x.fillRect(this.width / 4, this.height / 2, this.width / 2 * this.assets.progress, 8);
        last = t; return;
      }
      const real = last === null ? this.dt : Math.min(0.1, (t - last) / 1000);
      last = t;
      try { this.advance(real); this.render(); }
      catch (e) {
        this.crash = String((e && e.stack) || e); this._stepping = false; this.stop();
        if (root.console) root.console.error('R2D: the game stopped on an error. game.exportCapsule() saves a replay of it.', e);
      }
    };
    this._raf = root.requestAnimationFrame(tick);
    return this;
  }
  stop() { this.running = false; if (this._raf) root.cancelAnimationFrame(this._raf); this.input.releaseAll(); return this; }
  /** Stop, remove listeners and remove the canvas if the engine created it. */
  destroy() {
    this.stop(); this.sound.stopMusic(); if (this._tweak) this._tweak.close(); if (this._detach) this._detach();
    if (this.canvas && !this.options.canvas && this.canvas.remove) this.canvas.remove();
  }
}

/* ═════════════ time control, replays, capsules ═════════════ */
function clone(v, size) {
  if (size) size.n += 24;
  if (Array.isArray(v)) return v.map(x => clone(x, size));
  if (v && Object.getPrototypeOf(v) === Object.prototype) { const o = {}; for (const k in v) o[k] = clone(v[k], size); return o; }
  return v;
}
const extend = (target, more) => Object.defineProperties(target, Object.getOwnPropertyDescriptors(more));
function copyEntity(from, to) {
  for (const k in from) {
    if (k === 'game' || k === '_state') continue;
    const v = from[k];
    to[k] = v instanceof Set ? new Set(v) : v instanceof Map ? new Map(v) : k === 'data' ? clone(v) : k === '_hit' ? v.slice() : v;
  }
  return to;
}
const LIVE_ONLY = ['timeScale', '_thaw', 'rewinding', '_backTo'];
function packFrame(f) { return [[...f.keys].sort(), f.x, f.y, f.down ? 1 : 0, f.touches.map(t => [t.x, t.y])]; }
function unpackFrame(a) { return { keys: new Set(a[0]), x: a[1], y: a[2], down: !!a[3], touches: a[4].map(t => ({ x: t[0], y: t[1] })) }; }

extend(Entity.prototype, {
  /** Freeze this entity (optionally for some seconds of game time). */
  freeze(seconds) { return this.slow(0, seconds); },
  /** Run this entity at a fraction of normal speed: slow(0.5). */
  slow(scale, seconds) {
    this.timeScale = clamp(needNumber(scale, 'time scale'), 0, 1);
    this._thaw = seconds ? Math.max(1, Math.round(seconds / this.game.dt)) : 0;
    return this;
  },
  resume() { this.timeScale = 1; this._thaw = 0; this.rewinding = false; return this; },
  /** Jump only this entity back in time. Returns the seconds actually rewound. */
  rewind(seconds = 1) {
    const g = this.game, h = g._history;
    if (!h.length) return 0;
    const i = Math.max(0, h.length - 1 - Math.round(seconds / g.dt));
    return g._restoreOne(this, h[i]) ? (h.length - 1 - i) * g.dt : 0;
  }
});

extend(Game.prototype, {
  _capture() {
    const sc = this._scene, size = { n: 200 };
    const s = {
      step: this._steps, frame: this.frame, ids: this._ids, rnd: this.random.getState(), fx: this.fxRandom.getState(),
      state: clone(this.state, size), gravity: { x: this.gravity.x, y: this.gravity.y }, input: this.input._get(), sc,
      entities: sc.entities.slice(),
      es: sc.entities.map(e => {
        size.n += 500;
        const c = copyEntity(e, {});
        c._state = [...e._components.values()].map(k => [k, clone(k.state, size)]);
        return c;
      }),
      timers: sc.timers.map(t => [t, t.left, t.done]), tweens: sc.tweens.map(t => [t, Object.assign({}, t)]),
      emitters: sc.emitters.map(e => [e, Object.assign({}, e)]), widgets: sc.widgets.map(w => [w, w.value, w.visible]),
      maps: sc.maps.map(m => [m, m._snapshot()]), softs: sc.softs.map(b => [b, b._snapshot()]),
      impulses: sc.impulses, drag: sc.drag, dialogue: sc.dialogue && [sc.dialogue, sc.dialogue.id],
      cams: this.cameras.map(c => [c, c.x, c.y, c.target, c.zoom]), camList: this.cameras
    };
    size.n += sc.softs.reduce((n, b) => n + b.nodes.length * 80, 0);
    for (const [, grid] of s.maps) if (grid !== this._lastGrid) { size.n += grid.reduce((n, r) => n + r.length, 0); this._lastGrid = grid; }
    s.bytes = size.n;
    return s;
  },
  _restore(s) {
    const sc = this._scene = s.sc;
    this.frame = s.frame; this.time = s.frame * this.dt; this._steps = s.step; this._ids = s.ids;
    this.random.setState(s.rnd); this.fxRandom.setState(s.fx);
    this.state = clone(s.state); this.gravity.x = s.gravity.x; this.gravity.y = s.gravity.y; this.input._set(s.input);
    sc.entities = s.entities.slice();
    s.entities.forEach((e, i) => {
      copyEntity(s.es[i], e);
      for (const [c, st] of s.es[i]._state) if (st !== undefined) c.state = clone(st);
    });
    sc.timers = s.timers.map(([t, left, done]) => Object.assign(t, { left, done }));
    sc.tweens = s.tweens.map(([t, c]) => Object.assign(t, c));
    sc.emitters = s.emitters.map(([e, c]) => Object.assign(e, c));
    sc.widgets = s.widgets.map(([w, value, visible]) => Object.assign(w, { value, visible }));
    for (const [m, grid] of s.maps) m._restore(grid);
    sc.maps = s.maps.map(x => x[0]);
    for (const [b, data] of s.softs) b._restore(data);
    sc.softs = s.softs.map(x => x[0]);
    sc.impulses = s.impulses; sc.drag = s.drag; sc.particles = [];
    sc.dialogue = null;
    if (s.dialogue) { sc.dialogue = s.dialogue[0]; sc.dialogue.id = s.dialogue[1]; }
    this.cameras = s.camList;
    for (const [c, x, y, target, zoom] of s.cams) Object.assign(c, { x, y, target, zoom });
  },
  _restoreOne(e, snap) {
    const i = snap.entities.indexOf(e);
    if (i < 0) return false;
    const keep = {};
    for (const k of LIVE_ONLY) keep[k] = e[k];
    copyEntity(snap.es[i], e); Object.assign(e, keep); e.dead = false;
    if (!this._scene.entities.includes(e)) this._scene.entities.push(e);
    return true;
  },
  _remember() {
    const cfg = this._rewind;
    if (!cfg || this.quiet === 'bot') return;
    const s = this._capture();
    this._history.push(s); this._bytes += s.bytes;
    while (this._history.length > 1 && (this._history.length > cfg.seconds / this.dt + 1 || this._bytes > cfg.maxMB * 1048576))
      this._bytes -= this._history.shift().bytes;
  },
  _begin() {
    if (this._begun) return;
    this._begun = true; this._steps = 0;
    this._initial = this._capture();
    this._ghostStart = this._ghosts.map(g => g.past);
    this._remember();
  },
  /** How many seconds can be rewound right now. */
  get history() { return this._history.length ? (this._history.length - 1) * this.dt : 0; },
  get historyBytes() { return this._bytes; },
  /** Rewind the whole world. Safe to call from game code. Returns seconds rewound. */
  rewind(seconds = 1) {
    if (!this._rewind) fail('rewind is off. Remove "rewind: false" from R2D.create().');
    if (this._stepping) { this._pending = seconds; return 0; }
    if (this._play) this._play.done();
    const h = this._history;
    if (h.length < 2) return 0;
    const n = Math.min(h.length - 1, Math.max(1, Math.round(seconds / this.dt)));
    for (const s of h.splice(h.length - n)) this._bytes -= s.bytes;
    const s = h[h.length - 1];
    this._restore(s);
    this._rec.frames = this._rec.frames.filter(f => f[0] < s.step);
    this._rec.hashes = this._rec.hashes.filter(f => f[0] <= s.step);
    this._rec.events = this._rec.events.filter(f => f[0] < s.step);
    this._rec.events.push([s.step, 'floor', h[0].step]);
    if (this._tweak) this._tweak.reapply();
    return n * this.dt;
  },
  /** Slow motion for the world (real-time seconds optional). Does not change simulation results. */
  slow(scale, seconds) { this.timeScale = clamp(needNumber(scale, 'time scale'), 0, 4); this._slowLeft = seconds || 0; return this; },
  freeze(seconds) { return this.slow(0, seconds); },
  resume() { return this.slow(1); },
  /** One line time controls (hold the key): timeKeys({rewind:'KeyR', slow:'KeyT', freeze:'KeyF'}). */
  timeKeys(keys = { rewind: 'KeyR', slow: 'KeyT', freeze: 'KeyF' }) {
    checkKeys(keys, ['rewind', 'slow', 'freeze'], 'timeKeys()'); this._timeKeys = keys; return this;
  },
  /** Move real time forward. The browser loop calls this; tests can call it too. */
  advance(real) {
    const k = this._timeKeys || {}, held = c => c && this.input.held(c);
    if (this._slowLeft > 0 && (this._slowLeft -= real) <= 0) this.timeScale = 1;
    if (held(k.rewind)) { this._back += real; const n = Math.floor(this._back / this.dt + 1e-9); if (n) { this._back -= n * this.dt; this.rewind(n * this.dt); } this._acc = 0; return this; }
    this._back = 0;
    if (this._stopLeft > 0) { this._stopLeft -= real; return this; }
    if (held(k.freeze)) return this;
    this._acc += real * this.timeScale * (held(k.slow) ? 0.3 : 1) * this.access.speed;
    let n = 0;
    while (this._acc >= this.dt - 1e-9 && n < 8) { this._step(); this._acc -= this.dt; n++; }
    if (n === 8) this._acc = 0;
    this._alpha = clamp(this._acc / this.dt, 0, 1);
    return this;
  },
  /** Fingerprint of the simulation state, used to detect replay divergence. */
  hash() {
    let text = `${this.random.getState()}|${JSON.stringify(this.state)}`;
    for (const e of this._scene.entities) if (e.id > 0) text += `|${e.id},${e.x},${e.y},${e.vx},${e.vy},${e.angle}`;
    for (const b of this._scene.softs) text += `|${b.x},${b.y}`;
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  },
  /** Go back to the start of the run. Scenes made with scene() are rebuilt from scratch. */
  restart(keepTweaks = true) {
    if (this._stepping) { this._pendingRestart = true; return this; }
    if (!this._begun) return this;
    if (this._play) this._play.done();
    for (const g of this._ghosts) g.finish();
    const first = this._first;
    if (first) {
      this.random.setState(first.rnd); this.fxRandom.setState(first.fx); this._ids = first.ids; this.state = clone(first.state);
      this.gravity.x = first.gravity.x; this.gravity.y = first.gravity.y;
      this._next = { name: first.name, data: first.data }; this._switch();
    } else this._restore(this._initial);
    this.input._set({ keys: new Set(), x: 0, y: 0, down: false, touches: [] });
    this.frame = this.time = this._steps = 0; this._acc = 0; this._history = []; this._bytes = 0;
    this._rec = { frames: [], hashes: [], events: [], last: '' };
    this._begun = false; this._begin();
    if (keepTweaks && this._tweak) this._tweak.reapply();
    return this;
  },
  _record(frame) {
    if (this._steps >= 216000) return;
    const packed = packFrame(frame), key = JSON.stringify(packed), r = this._rec.frames;
    if (!r.length || JSON.stringify(r[r.length - 1][1]) !== key) r.push([this._steps, packed]);
  },
  /** A replay of this run: seed + input. Attach it to a bug report. */
  capsule(note = '') {
    this._begin();
    return JSON.parse(JSON.stringify({
      format: 'r2d-capsule', version: VERSION, seed: this.seed, fps: Math.round(1 / this.dt), note, steps: this._steps,
      rewind: this._rewind, bindings: this.input.bindings(), ghosts: this._ghostStart,
      frames: this._rec.frames, events: this._rec.events, hashes: this._rec.hashes,
      final: this.hash(), error: this.crash || null, truncated: this._steps >= 216000
    }));
  },
  /** Download the capsule as a .json file. */
  exportCapsule(note, filename = 'bug-capsule.json') {
    const data = this.capsule(note);
    if (root.document && root.Blob) {
      const a = root.document.createElement('a');
      a.href = root.URL.createObjectURL(new root.Blob([JSON.stringify(data)], { type: 'application/json' }));
      a.download = filename; a.click(); root.setTimeout(() => root.URL.revokeObjectURL(a.href), 1000);
    }
    return data;
  },
  /** Restart and play a capsule (object or JSON text). Live input is ignored until it ends. */
  replay(data, o = {}) {
    checkKeys(o, ['onDone'], 'replay()');
    if (typeof data === 'string') data = JSON.parse(data);
    if (!data || data.format !== 'r2d-capsule') fail('that is not a capsule. Make one with game.capsule().');
    if (data.seed !== this.seed || data.fps !== Math.round(1 / this.dt)) fail(`capsule needs seed ${data.seed} and fps ${data.fps} in R2D.create().`);
    if (this._play) this._play.done();
    this._begin();
    const bindings = this.input.bindings(), history = this._rewind;
    this._rewind = data.rewind;
    this._ghosts.forEach((g, i) => { g.path = []; g.past = (data.ghosts && data.ghosts[i]) || []; });
    this.restart(false);
    this._ghosts.forEach((g, i) => { g.path = []; g.past = (data.ghosts && data.ghosts[i]) || []; });
    for (const k in data.bindings) this.input.bind(k, data.bindings[k]);
    this._play = { data, i: 0, divergedAt: null, done: () => {
      for (const k in bindings) this.input.bind(k, bindings[k]);
      this._rewind = history; this._play = null; if (o.onDone) o.onDone();
    } };
    if (!data.steps) this._play.done();
    return this;
  },
  get replaying() { return !!this._play; },
  /** Run a capsule as fast as possible and report whether it reproduced exactly. */
  verify(data) {
    if (typeof data === 'string') data = JSON.parse(data);
    const quiet = this.quiet; this.quiet = 'replay';
    let play, error = null;
    try {
      this.replay(data); play = this._play;
      while (this._play) this._step();
    } catch (e) { error = e.message; if (this._play) this._play.done(); this._stepping = false; }
    this.quiet = quiet;
    const divergedAt = play ? play.divergedAt : null;
    return { ok: !error && divergedAt === null && this.hash() === data.final, divergedAt, steps: this._steps, error };
  },
  _replayInput() {
    const p = this._play, d = p.data;
    for (const ev of d.events) if (ev[0] === this._steps) {
      if (ev[1] === 'floor') while (this._history.length > 1 && this._history[0].step < ev[2]) this._bytes -= this._history.shift().bytes;
      else if (ev[1] === 'tweak') this._applyTweak(ev[2], ev[3], ev[4]);
    }
    while (p.i + 1 < d.frames.length && d.frames[p.i + 1][0] <= this._steps) p.i++;
    return unpackFrame(d.frames[p.i][1]);
  },
  _applyTweak(id, name, value) {
    if (name === 'gravity') this.gravity.y = value;
    else { const e = this._scene.entities.find(x => x.id === id); if (e) e[name] = value; }
  }
});

/* ═════════════ procedural levels and pathfinding ═════════════ */
const level = {
  /** Cave made with cellular automata. Returns rows of "#" and "."; only the largest open area is kept. */
  cave(cols = 40, rows = 24, seed = 1, fill = 0.43) {
    const r = Random(seed);
    let g = Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) => !x || !y || x === cols - 1 || y === rows - 1 || r.next() < fill));
    for (let n = 0; n < 4; n++) g = g.map((row, y) => row.map((v, x) => {
      let c = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (g[y + j] === undefined || g[y + j][x + i] !== false) c++;
      return c >= 5;
    }));
    const seen = new Set();
    let best = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (!g[y][x] && !seen.has(y * cols + x)) {
      const area = [[x, y]]; seen.add(y * cols + x);
      for (let i = 0; i < area.length; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = area[i][0] + dx, b = area[i][1] + dy;
        if (g[b] && g[b][a] === false && !seen.has(b * cols + a)) { seen.add(b * cols + a); area.push([a, b]); }
      }
      if (area.length > best.length) best = area;
    }
    const out = Array.from({ length: rows }, () => Array(cols).fill('#'));
    for (const [x, y] of best) out[y][x] = '.';
    return out.map(x => x.join(''));
  },
  /** Side-view level: gaps are at most 2 tiles wide and steps at most 2 tiles high. */
  platformer(cols = 60, rows = 14, seed = 1) {
    const r = Random(seed), out = Array.from({ length: rows }, () => Array(cols).fill('.'));
    let h = 2, x = 0;
    while (x < cols) {
      const len = x === 0 ? 6 : r.int(3, 7);
      for (let i = 0; i < len && x < cols; i++, x++) for (let y = rows - h; y < rows; y++) out[y][x] = '#';
      if (x < cols - 4) x += r.int(0, 2);
      h = clamp(h + r.int(-2, 2), 1, Math.max(1, rows - 6));
    }
    return out.map(a => a.join(''));
  },
  /** Top-down rooms joined by corridors; every room is reachable. rows.rooms lists their centres. */
  dungeon(cols = 48, rows = 30, seed = 1, count = 8) {
    const r = Random(seed), out = Array.from({ length: rows }, () => Array(cols).fill('#')), rooms = [];
    for (let t = 0; t < 200 && rooms.length < count; t++) {
      const w = r.int(4, 8), h = r.int(3, 6), x = r.int(1, cols - w - 2), y = r.int(1, rows - h - 2);
      if (rooms.some(o => x <= o.x + o.w && x + w >= o.x && y <= o.y + o.h && y + h >= o.y)) continue;
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) out[j][i] = '.';
      const room = { x, y, w, h, col: x + (w >> 1), row: y + (h >> 1) }, last = rooms[rooms.length - 1];
      if (last) {
        for (let i = Math.min(last.col, room.col); i <= Math.max(last.col, room.col); i++) out[last.row][i] = '.';
        for (let j = Math.min(last.row, room.row); j <= Math.max(last.row, room.row); j++) out[j][room.col] = '.';
      }
      rooms.push(room);
    }
    const text = out.map(a => a.join(''));
    text.rooms = rooms.map(o => ({ col: o.col, row: o.row }));
    return text;
  }
};

/** A* on a grid. grid is rows of strings ("#" blocks) or a tilemap. Returns [{col,row}] or null. */
function findPath(grid, start, goal, o = {}) {
  const isMap = !Array.isArray(grid);
  const rows = isMap ? grid.rows : grid.length, cols = isMap ? grid.cols : Math.max(...grid.map(r => r.length));
  const open = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !(isMap ? grid.solid(c, r) : grid[r][c] === '#');
  if (!open(start.col, start.row) || !open(goal.col, goal.row)) return null;
  const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1]];
  if (o.diagonal) dirs.push([1, 1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, -1, Math.SQRT2]);
  const heur = (c, r) => {
    const dx = Math.abs(c - goal.col), dy = Math.abs(r - goal.row);
    return o.diagonal ? Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy) : dx + dy;
  };
  const heap = [], cost = new Map(), from = new Map();
  const put = item => { let i = heap.push(item) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p].f <= item.f) break; heap[i] = heap[p]; i = p; } heap[i] = item; };
  const take = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let j = i * 2 + 1; if (j >= heap.length) break;
        if (j + 1 < heap.length && heap[j + 1].f < heap[j].f) j++;
        if (heap[j].f >= last.f) break;
        heap[i] = heap[j]; i = j;
      }
      heap[i] = last;
    }
    return top;
  };
  const first = start.row * cols + start.col;
  cost.set(first, 0); put({ k: first, f: 0, g: 0 });
  while (heap.length) {
    const cur = take();
    if (cur.g > cost.get(cur.k)) continue;
    const c = cur.k % cols, r = (cur.k - c) / cols;
    if (c === goal.col && r === goal.row) {
      const path = [];
      for (let k = cur.k; k !== undefined; k = from.get(k)) path.push({ col: k % cols, row: Math.floor(k / cols) });
      return path.reverse();
    }
    for (const [dx, dy, d] of dirs) {
      const a = c + dx, b = r + dy;
      if (!open(a, b) || (dx && dy && (!open(c + dx, r) || !open(c, r + dy)))) continue;
      const k = b * cols + a, g = cur.g + d;
      if (cost.has(k) && cost.get(k) <= g) continue;
      cost.set(k, g); from.set(k, cur.k); put({ k, g, f: g + heur(a, b) });
    }
  }
  return null;
}

/* ═════════════ sound and music synthesizer ═════════════ */
const SOUNDS = {
  jump: { wave: 'square', freq: 260, to: 620, time: 0.14 }, coin: { wave: 'square', freq: 988, to: 1319, time: 0.12, step: true },
  hit: { wave: 'sawtooth', freq: 220, to: 60, time: 0.15 }, land: { wave: 'noise', freq: 600, to: 100, time: 0.1 },
  explode: { wave: 'noise', freq: 1500, to: 40, time: 0.5 }, laser: { wave: 'sawtooth', freq: 1200, to: 200, time: 0.2 },
  powerup: { wave: 'triangle', freq: 300, to: 1200, time: 0.4 }, blip: { wave: 'square', freq: 660, to: 660, time: 0.05 }
};
/** "A4" → 440. */
function noteFreq(name) {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) fail(`"${name}" is not a note. Use forms like C4, F#3 or Bb5; "-" is a rest.`);
  const n = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] ? -1 : 0) + (+m[3] - 4) * 12 - 9;
  return 440 * Math.pow(2, n / 12);
}
/** A repeatable random tune: pass the result to game.sound.music(). */
function composeMusic(seed = 1, bpm = 112) {
  const r = Random(seed), scale = ['C', 'D', 'E', 'G', 'A'], chords = [['C', 'A'], ['A', 'F'], ['F', 'D'], ['G', 'E']];
  const lead = [], bass = [];
  for (let bar = 0; bar < 4; bar++) {
    const c = r.pick(chords)[0];
    for (let i = 0; i < 8; i++) {
      lead.push(r.chance(0.25) ? '-' : r.pick(scale) + (r.chance(0.3) ? 5 : 4));
      bass.push(i % 2 ? '-' : c + '2');
    }
  }
  return { bpm, tracks: [{ wave: 'square', volume: 0.15, notes: lead.join(' ') }, { wave: 'triangle', volume: 0.35, notes: bass.join(' ') }] };
}
function Sound(game) {
  let ac = null, out = null, noise = null, timer = null, volume = 0.6, muted = false, unlocked = false;
  const audio = () => {
    const A = root.AudioContext || root.webkitAudioContext;
    const used = root.navigator && root.navigator.userActivation && root.navigator.userActivation.hasBeenActive;
    if (!A || game.options.headless || !(unlocked || used)) return null;
    if (!ac) {
      ac = new A(); out = ac.createGain(); out.gain.value = muted ? 0 : volume; out.connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noise.getChannelData(0), r = Random(1);
      for (let i = 0; i < d.length; i++) d[i] = r.next() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  };
  const tone = (s, when, level) => {
    const gain = ac.createGain();
    gain.gain.setValueAtTime(level, when); gain.gain.exponentialRampToValueAtTime(0.001, when + s.time);
    gain.connect(out);
    let src, freq;
    if (s.wave === 'noise') {
      src = ac.createBufferSource(); src.buffer = noise;
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; freq = f.frequency; src.connect(f); f.connect(gain);
    } else { src = ac.createOscillator(); src.type = s.wave; freq = src.frequency; src.connect(gain); }
    freq.setValueAtTime(s.freq, when);
    if (s.step) freq.setValueAtTime(s.to, when + s.time / 3); else freq.exponentialRampToValueAtTime(Math.max(1, s.to), when + s.time);
    src.start(when); src.stop(when + s.time);
  };
  const api = {
    last: null,
    /** play('coin') or play({wave:'square', freq:440, to:220, time:0.2, volume:0.4}). */
    play(sound) {
      const s = typeof sound === 'string' ? SOUNDS[sound] || unknown('sound', sound, Object.keys(SOUNDS)) : Object.assign({ wave: 'square', freq: 440, to: 440, time: 0.2 }, sound);
      if (game.quiet) return;
      api.last = sound;
      if (audio()) tone(s, ac.currentTime, s.volume === undefined ? 0.3 : s.volume);
    },
    /** Loop a tune: {bpm, tracks:[{wave, volume, notes:'C4 E4 - G4'}]}. Each note is an eighth. */
    music(song) {
      api.stopMusic();
      const tracks = song.tracks.map(t => ({ wave: t.wave || 'square', volume: t.volume === undefined ? 0.2 : t.volume,
        notes: t.notes.trim().split(/\s+/).map(n => n === '-' ? 0 : noteFreq(n)) }));
      if (!audio()) return;
      const beat = 30 / (song.bpm || 120);
      let next = ac.currentTime + 0.05, i = 0;
      timer = root.setInterval(() => {
        if (next < ac.currentTime) next = ac.currentTime;
        while (next < ac.currentTime + 0.2) {
          for (const t of tracks) { const f = t.notes[i % t.notes.length]; if (f) tone({ wave: t.wave, freq: f, to: f, time: beat * 0.9 }, next, t.volume); }
          next += beat; i++;
        }
      }, 50);
    },
    stopMusic() { if (timer !== null) root.clearInterval(timer); timer = null; },
    get volume() { return volume; },
    set volume(v) { volume = clamp(v, 0, 1); if (out) out.gain.value = muted ? 0 : volume; },
    get muted() { return muted; },
    set muted(v) { muted = !!v; if (out) out.gain.value = muted ? 0 : volume; },
    _unlock() { unlocked = true; audio(); }
  };
  return api;
}

/* ═════════════ game feel ═════════════ */
const FEELS = {
  heavy: { squash: 0.35, spring: 140, shake: 7, hitstop: 0.07, pitch: 0.5 },
  bouncy: { squash: 0.55, spring: 320, shake: 2, hitstop: 0, pitch: 1.5 },
  snappy: { squash: 0.2, spring: 600, shake: 3, hitstop: 0.03, pitch: 1.2 },
  floaty: { squash: 0.15, spring: 60, shake: 0, hitstop: 0, pitch: 0.9 }
};
extend(Entity.prototype, {
  /** feel('heavy' | 'bouncy' | 'snappy' | 'floaty' | {squash, spring, shake, hitstop, pitch}). Cosmetic only. */
  feel(preset) {
    const f = typeof preset === 'string' ? FEELS[preset] || unknown('feel', preset, Object.keys(FEELS)) : preset;
    this._feel = Object.assign({}, FEELS.snappy, f); this._squash = 0; this._squashV = 0; this._fall = 0;
    return this;
  },
  /** Walk toward a point along a path around walls (top-down, gravity off). Returns false if there is none. */
  moveTo(x, y, speed = this.speed) {
    const m = this.game._scene.maps[0];
    let points = [{ x, y }];
    if (m) {
      const path = findPath(m, m.cellAt(this.x, this.y), m.cellAt(x, y));
      if (!path) return false;
      points = path.slice(1).map(p => ({ x: m.x + (p.col + 0.5) * m.size, y: m.y + (p.row + 0.5) * m.size }));
    }
    this._path = { points, i: 0, speed };
    return true;
  }
});

/* ═════════════ soft bodies ═════════════ */
function SoftBody(game, scene, o) {
  checkKeys(o, ['x', 'y', 'r', 'points', 'stiffness', 'damping', 'color', 'friction'], 'game.softBody()');
  const r = o.r || 40, n = o.points || 18, rest = [], stiffness = o.stiffness === undefined ? 180 : o.stiffness;
  for (let i = 0; i < n; i++) rest.push([cos(TAU * i / n) * r, sin(TAU * i / n) * r]);
  const nodes = rest.map(p => ({ x: (o.x || 0) + p[0], y: (o.y || 0) + p[1], vx: 0, vy: 0 }));
  const body = {
    nodes, x: o.x || 0, y: o.y || 0, onGround: false, color: o.color || '#c77dff',
    _snapshot: () => nodes.map(p => [p.x, p.y, p.vx, p.vy]).concat([[body.x, body.y, body.onGround]]),
    _restore(d) { nodes.forEach((p, i) => { [p.x, p.y, p.vx, p.vy] = d[i]; }); [body.x, body.y, body.onGround] = d[n]; },
    push(vx, vy) { for (const p of nodes) { p.vx += vx; p.vy += vy; } return body; },
    remove() { scene.softs.splice(scene.softs.indexOf(body), 1); },
    _step(dt) {
      const sub = 4, h = dt / sub, g = game.gravity;
      body.onGround = false;
      for (let s = 0; s < sub; s++) {
        let cx = 0, cy = 0;
        for (const p of nodes) { cx += p.x / n; cy += p.y / n; }
        // shape matching: find the rotation that best fits the rest shape, then pull toward it
        let a = 0, b = 0;
        nodes.forEach((p, i) => { const dx = p.x - cx, dy = p.y - cy, q = rest[i]; a += q[0] * dx + q[1] * dy; b += q[0] * dy - q[1] * dx; });
        const len = Math.sqrt(a * a + b * b) || 1, c = a / len, sn = b / len;
        let mx = 0, my = 0;
        for (const p of nodes) { mx += p.vx / n; my += p.vy / n; }
        nodes.forEach((p, i) => {
          const q = rest[i], gx = cx + q[0] * c - q[1] * sn, gy = cy + q[0] * sn + q[1] * c;
          p.vx += ((gx - p.x) * stiffness * 2 + g.x) * h; p.vy += ((gy - p.y) * stiffness * 2 + g.y) * h;
          const k = (o.damping === undefined ? 3 : o.damping) * h;
          p.vx += (mx - p.vx) * k; p.vy += (my - p.vy) * k;
          p.x += p.vx * h; p.y += p.vy * h;
          collideNode(p);
        });
      }
      body.x = 0; body.y = 0;
      for (const p of nodes) { body.x += p.x / n; body.y += p.y / n; }
    },
    draw(ctx) {
      ctx.fillStyle = body.color; ctx.beginPath();
      nodes.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.closePath(); ctx.fill();
    }
  };
  function out(p, nx, ny, depth, other) {
    p.x += nx * depth; p.y += ny * depth;
    const vn = (p.vx - (other ? other.vx : 0)) * nx + (p.vy - (other ? other.vy : 0)) * ny;
    if (vn < 0) {
      p.vx -= nx * vn; p.vy -= ny * vn;
      const keep = 1 - (o.friction === undefined ? 0.02 : o.friction);
      p.vx *= keep; p.vy *= keep;
      if (other && other.physics === 'dynamic') { const k = vn / n / other.mass; other.vx += nx * k; other.vy += ny * k; }
    }
    const g = game.gravity;
    if (nx * g.x + ny * g.y < 0) body.onGround = true;
  }
  function collideNode(p) {
    for (const e of scene.entities) {
      if (!e.physics || e.sensor || e.dead || e.shape === 'none') continue;
      const m = polyCircleOrCircle(worldShape(e), { x: p.x, y: p.y, r: 2 });
      if (m) out(p, m.nx, m.ny, m.depth, e);
    }
    for (const m of scene.maps) {
      const { col, row } = m.cellAt(p.x, p.y);
      if (!m.solid(col, row)) continue;
      const l = m.x + col * m.size, t = m.y + row * m.size;
      const faces = [[-1, 0, p.x - l, -1, 0], [1, 0, l + m.size - p.x, 1, 0], [0, -1, p.y - t, 0, -1], [0, 1, t + m.size - p.y, 0, 1]]
        .filter(f => !m.solid(col + f[3], row + f[4])).sort((a, b) => a[2] - b[2]);
      if (faces[0]) out(p, faces[0][0], faces[0][1], faces[0][2]);
    }
    const b = game.bounds;
    if (b) {
      if (p.x < b.x) out(p, 1, 0, b.x - p.x); if (p.x > b.x + b.w) out(p, -1, 0, p.x - b.x - b.w);
      if (p.y < b.y) out(p, 0, 1, b.y - p.y); if (p.y > b.y + b.h) out(p, 0, -1, p.y - b.y - b.h);
    }
  }
  scene.softs.push(body);
  return body;
}
function polyCircleOrCircle(A, C) { return A.r !== undefined ? circleCircle(A, C) : polyCircle(A, C); }

/* ═════════════ 2D light and shadows ═════════════ */
/** Polygon visible from (x, y) within radius, given wall segments [x1,y1,x2,y2]. */
function visibility(x, y, radius, segments) {
  const l = x - radius, t = y - radius, r = x + radius, b = y + radius;
  const all = segments.concat([[l, t, r, t], [r, t, r, b], [r, b, l, b], [l, b, l, t]]);
  const angles = [];
  for (const s of all) for (const i of [0, 2]) { const a = Math.atan2(s[i + 1] - y, s[i] - x); angles.push(a - 1e-5, a, a + 1e-5); }
  angles.sort((p, q) => p - q);
  return angles.map(a => {
    const dx = Math.cos(a), dy = Math.sin(a);
    let best = radius * 1.5;
    for (const [x1, y1, x2, y2] of all) {
      const ex = x2 - x1, ey = y2 - y1, den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const d = ((x1 - x) * ey - (y1 - y) * ex) / den, k = ((x1 - x) * dy - (y1 - y) * dx) / den;
      if (d >= 0 && d < best && k >= -1e-9 && k <= 1 + 1e-9) best = d;
    }
    return [x + dx * best, y + dy * best];
  });
}
function occluders(scene, light) {
  const segs = [], near = (x, y) => Math.abs(x - light.x) < light.radius * 1.5 && Math.abs(y - light.y) < light.radius * 1.5;
  for (const e of scene.entities) {
    if (!(e.castsShadow || e.physics === 'static') || e.sensor || e === light.follow || !near(e.x, e.y)) continue;
    const s = worldShape(e), v = s.v || Array.from({ length: 12 }, (_, i) => [s.x + s.r * cos(TAU * i / 12), s.y + s.r * sin(TAU * i / 12)]);
    v.forEach((p, i) => { const q = v[(i + 1) % v.length]; segs.push([p[0], p[1], q[0], q[1]]); });
  }
  for (const m of scene.maps) {
    const a = m.cellAt(light.x - light.radius, light.y - light.radius), z = m.cellAt(light.x + light.radius, light.y + light.radius);
    // only faces between solid and open cells, merged into long runs
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const flat = dy !== 0;
      for (let i = flat ? a.row : a.col; i <= (flat ? z.row : z.col); i++) {
        let start = null;
        for (let j = flat ? a.col : a.row; j <= (flat ? z.col : z.row) + 1; j++) {
          const c = flat ? j : i, r = flat ? i : j;
          const face = j <= (flat ? z.col : z.row) && m.solid(c, r) && !m.solid(c + dx, r + dy);
          if (face && start === null) start = j;
          if (!face && start !== null) {
            const line = (flat ? m.y : m.x) + (i + ((dx + dy) > 0 ? 1 : 0)) * m.size, o = flat ? m.x : m.y;
            segs.push(flat ? [o + start * m.size, line, o + j * m.size, line] : [line, o + start * m.size, line, o + j * m.size]);
            start = null;
          }
        }
      }
    }
  }
  return segs;
}
function drawLight(game, ctx, cam) {
  const sc = game._scene;
  if (!game.darkness || !root.document) return;
  const make = () => { const c = root.document.createElement('canvas'); c.width = game.canvas.width; c.height = game.canvas.height; return c; };
  const L = game._layers || (game._layers = [make(), make()]), [dark, one] = L.map(c => c.getContext('2d'));
  const world = ctx.getTransform();
  dark.setTransform(1, 0, 0, 1, 0, 0); dark.globalCompositeOperation = 'copy';
  dark.fillStyle = `rgba(0,0,10,${game.darkness})`; dark.fillRect(0, 0, L[0].width, L[0].height);
  for (const light of sc.lights) {
    const poly = visibility(light.x, light.y, light.radius, occluders(sc, light));
    one.setTransform(1, 0, 0, 1, 0, 0); one.clearRect(0, 0, L[1].width, L[1].height); one.setTransform(world);
    const grad = one.createRadialGradient(light.x, light.y, 0, light.x, light.y, light.radius);
    grad.addColorStop(0, light.color); grad.addColorStop(1, 'rgba(0,0,0,0)');
    one.fillStyle = grad; one.beginPath(); poly.forEach((p, i) => i ? one.lineTo(p[0], p[1]) : one.moveTo(p[0], p[1])); one.closePath(); one.fill();
    dark.globalCompositeOperation = 'destination-out'; dark.drawImage(L[1], 0, 0);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.15; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(L[1], 0, 0); ctx.restore();
  }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(L[0], 0, 0); ctx.restore();
}

/* ═════════════ dialogue trees ═════════════ */
function Dialogue(game, scene, tree, o = {}) {
  checkKeys(o, ['start', 'onEnd'], 'game.dialogue()');
  const ids = Object.keys(tree);
  const check = go => { if (go !== undefined && go !== null && !tree[go]) unknown('dialogue node', go, ids); };
  for (const id of ids) { check(tree[id].next); (tree[id].choices || []).forEach(c => check(c.go)); }
  const d = {
    tree, id: o.start || ids[0],
    get done() { return d.id === null; },
    get node() { return d.done ? null : tree[d.id]; },
    get choices() { return d.done ? [] : (d.node.choices || []).filter(c => !c.if || c.if(game.state)); },
    choose(i) {
      const c = d.choices[i]; if (!c) return d;
      if (c.do) c.do(game.state);
      return go(c.go);
    },
    next() { return d.done || d.choices.length ? d : go(d.node.next); }
  };
  function go(id) {
    d.id = id === undefined || id === null ? null : id;
    if (d.done) { if (scene.dialogue === d) scene.dialogue = null; if (o.onEnd) o.onEnd(game.state); }
    else if (d.node.do) d.node.do(game.state);
    return d;
  }
  check(d.id); scene.dialogue = d; if (d.node.do) d.node.do(game.state);
  return d;
}
function dialogueRows(game, d) {
  return d.choices.map((c, i) => ({ x: 24, y: game.height - 88 + i * 24, w: game.width - 48, h: 22, text: `${i + 1}. ${c.text}` }));
}

/* ═════════════ accessibility ═════════════ */
const SIM = { // how each type of colour vision sees RGB
  protanopia: [0.567, 0.433, 0, 0.558, 0.442, 0, 0, 0.242, 0.758],
  deuteranopia: [0.625, 0.375, 0, 0.7, 0.3, 0, 0, 0.3, 0.7],
  tritanopia: [0.95, 0.05, 0, 0, 0.433, 0.567, 0, 0.475, 0.525]
};
/** 3x3 correction matrix (daltonization) that moves lost colour differences into visible channels. */
function colorMatrix(type) {
  const s = SIM[type] || unknown('colorblind filter', type, Object.keys(SIM));
  const shift = type === 'tritanopia' ? [1, 0, 0.7, 0, 1, 0.7, 0, 0, 0] : [0, 0, 0, 0.7, 1, 0, 0.7, 0, 1];
  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], out = I.slice();
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) out[r * 3 + c] += shift[r * 3 + k] * (I[k * 3 + c] - s[k * 3 + c]);
  return out;
}
function Access(game) {
  const media = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)');
  let filter = 'none', speed = 1, menu = null;
  const api = {
    reducedMotion: !!(media && media.matches),
    get speed() { return speed; },
    set speed(v) { speed = clamp(needNumber(v, 'game speed'), 0.25, 1); },
    get colorblind() { return filter; },
    set colorblind(type) {
      const m = type === 'none' ? null : colorMatrix(type);
      filter = type;
      const doc = root.document;
      if (!doc || !game.canvas) return;
      const id = `r2d-cb-${type}`;
      if (m && !doc.getElementById(id)) {
        const holder = doc.createElement('div');
        const rows = [0, 1, 2].map(r => `${m.slice(r * 3, r * 3 + 3).join(' ')} 0 0`).join(' ');
        holder.innerHTML = `<svg width="0" height="0" style="position:absolute"><filter id="${id}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${rows} 0 0 0 1 0"/></filter></svg>`;
        doc.body.appendChild(holder);
      }
      game.canvas.style.filter = m ? `url(#${id})` : '';
    },
    /** Wait for the next key and use it for an action. Returns a Promise of the key code. */
    remap(action) {
      game.input.bindings()[action] || unknown('action', action, Object.keys(game.input.bindings()));
      return new Promise(resolve => {
        const grab = e => {
          e.preventDefault(); e.stopPropagation(); root.removeEventListener('keydown', grab, true);
          if (e.code !== 'Escape') { game.input.bind(action, [e.code].concat(game.input.bindings()[action].filter(c => /^(Pad|Touch)/.test(c)))); api.save(); }
          resolve(e.code);
        };
        root.addEventListener('keydown', grab, true);
      });
    },
    save() { game.save.write('access', { reducedMotion: api.reducedMotion, speed, colorblind: filter, bindings: game.input.bindings() }); },
    load() {
      const s = game.save.read('access');
      if (!s) return false;
      api.reducedMotion = s.reducedMotion; api.speed = s.speed; api.colorblind = s.colorblind;
      for (const k in s.bindings) game.input.bind(k, s.bindings[k]);
      return true;
    },
    /** Ready-made settings panel under the canvas. Call again to close it. */
    menu() {
      if (menu) { menu.remove(); menu = null; return null; }
      if (!root.document || !game.canvas) return null;
      menu = panel(game, 'Accessibility');
      menu.row('Game speed', 'range', { min: 0.25, max: 1, step: 0.05, value: speed }, v => { api.speed = +v; api.save(); });
      menu.row('Reduced motion', 'checkbox', { checked: api.reducedMotion }, v => { api.reducedMotion = v; api.save(); });
      menu.select('Colour filter', ['none', ...Object.keys(SIM)], filter, v => { api.colorblind = v; api.save(); });
      for (const a of ['left', 'right', 'up', 'down', 'jump']) {
        const b = menu.button(`Change ${a} key`, () => { b.textContent = 'Press a key (Esc cancels)'; api.remap(a).then(code => { b.textContent = code === 'Escape' ? `Change ${a} key` : `${a}: ${code}`; }); });
      }
      return menu;
    }
  };
  return api;
}
function panel(game, title) {
  const doc = root.document, el = (tag, props, parent) => { const n = Object.assign(doc.createElement(tag), props); if (parent) parent.appendChild(n); return n; };
  const box = el('fieldset', {}); box.style.cssText = 'font:14px system-ui,sans-serif;display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0';
  el('legend', { textContent: title }, box);
  game.canvas.insertAdjacentElement('afterend', box);
  const control = (label, node, fn) => { const l = el('label', { textContent: label + ' ' }, box); l.appendChild(node); node.addEventListener('input', () => fn(node.type === 'checkbox' ? node.checked : node.value)); node.addEventListener('keydown', e => e.stopPropagation()); return node; };
  return {
    el: box,
    row: (label, type, props, fn) => { const n = el('input', { type }); for (const k of ['min', 'max', 'step']) if (k in props) n[k] = props[k]; if ('value' in props) n.value = props.value; if ('checked' in props) n.checked = props.checked; return control(label, n, fn); },
    select: (label, options, value, fn) => { const n = el('select', {}); options.forEach(o => el('option', { value: o, textContent: o }, n)); n.value = value; return control(label, n, fn); },
    button: (text, fn) => { const b = el('button', { type: 'button', textContent: text }, box); b.addEventListener('click', () => { fn(); b.blur(); }); return b; },
    remove: () => box.remove()
  };
}

/* ═════════════ ghosts, tweak panel, playtester and the rest ═════════════ */
extend(Game.prototype, {
  /** Race or cooperate with earlier runs: game.ghost(hero). Call restart() to start a new run. */
  ghost(entity, o = {}) {
    checkKeys(o, ['solid', 'runs', 'color', 'save'], 'ghost()');
    const game = this, id = entity.id, index = this._ghosts.length;
    const existing = this._ghosts.find(x => x.id === id);
    if (existing) return existing;
    const g = {
      id, index, path: [], past: (o.save && this.save.read(o.save)) || [],
      finish() {
        if (g.path.length > 30) { g.past = [g.path, ...g.past].slice(0, o.runs || 1); if (o.save) game.save.write(o.save, g.past); }
        g.path = [];
      },
      clear() { g.past = []; g.path = []; if (o.save) game.save.delete(o.save); },
      _place() {
        const src = game._scene.entities.find(e => e.id === id);
        if (!src) return;
        g.past.forEach((path, k) => {
          const gid = -(1 + index * 100 + k);
          let e = game._scene.entities.find(x => x.id === gid);
          if (!e) {
            const before = game._ids;
            e = game.add({ x: path[0][0], y: path[0][1], w: src.w, h: src.h, shape: src.shape === 'circle' ? 'circle' : 'box', r: src.r,
              color: o.color || '#ffffff', physics: o.solid ? 'kinematic' : false, sensor: true, tags: 'ghost' });
            game._ids = before; e.id = gid; e.alpha = 0.35; e.layer = src.layer - 1;
          }
          const at = path[Math.min(game._steps, path.length - 1)];
          e.x = at[0]; e.y = at[1];
          if (o.solid && e.sensor && (Math.abs(src.x - e.x) > (src.w + e.w) / 2 || Math.abs(src.y - e.y) > (src.h + e.h) / 2)) e.sensor = false;
        });
      },
      _track() {
        const src = game._scene.entities.find(e => e.id === id);
        g.path.length = Math.min(g.path.length, game._steps);
        if (src && game._steps < 36000) g.path[game._steps] = [Math.round(src.x * 10) / 10, Math.round(src.y * 10) / 10];
        for (let i = g.path.length - 1; i >= 0 && !g.path[i]; i--) g.path[i] = g.path[g.path.length - 1];
      }
    };
    this._ghosts.push(g);
    return g;
  },
  _before(sc) {
    if (this.quiet !== 'bot') for (const g of this._ghosts) g._place();
    for (const e of sc.entities) {
      const p = e._path;
      if (!p || !moving(e)) continue;
      const t = p.points[p.i];
      if (!t) { e.vx = e.vy = 0; e._path = null; continue; }
      const dx = t.x - e.x, dy = t.y - e.y, d = Math.sqrt(dx * dx + dy * dy), max = p.speed * this.dt;
      if (d <= max) { e.x = t.x; e.y = t.y; e.vx = e.vy = 0; e._path = Object.assign({}, p, { i: p.i + 1 }); }
      else { e.vx = dx / d * p.speed; e.vy = dy / d * p.speed; }
    }
    const d = sc.dialogue;
    if (d) {
      const i = this.input, hit = d.choices.findIndex((c, n) => i.pressed(`Digit${n + 1}`));
      const p = i.pointer, row = p.pressed ? dialogueRows(this, d).findIndex(r => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) : -1;
      if (hit >= 0) d.choose(hit); else if (row >= 0) d.choose(row);
      else if (i.pressed('Enter') || (p.pressed && !d.choices.length)) d.next();
    }
  },
  _after(sc) {
    for (const b of sc.softs) b._step(this.dt);
    if (this.quiet !== 'bot') for (const g of this._ghosts) g._track();
    for (const l of sc.lights) if (l.follow) { l.x = l.follow.x; l.y = l.follow.y; }
    for (const e of sc.entities) {
      const f = e._feel;
      if (!f) continue;
      const still = this.access.reducedMotion;
      const react = (kind, amount, shake) => {
        const s = { land: SOUNDS.land, jump: SOUNDS.jump, hit: SOUNDS.hit }[kind];
        this.sound.play(Object.assign({}, s, { freq: s.freq * f.pitch, to: s.to * f.pitch, volume: 0.25 }));
        if (still || this.quiet) return;
        e._squash = amount;
        if (shake && f.shake) this.cameras.forEach(c => c.shake(f.shake, 0.15));
        if (shake) this._stopLeft = Math.max(this._stopLeft, f.hitstop);
      };
      if (e.onGround && !e._wasGround && e._fall > 150) react('land', -f.squash * Math.min(1, e._fall / 700), e._fall > 350);
      else if (!e.onGround && e._wasGround && e.vy * this.gravity.y < 0) react('jump', f.squash * 0.7, false);
      else for (const o of e._touch) if (!e._prevTouch.has(o) && !o.sensor && Math.abs(e.vx - o.vx) > 150) { react('hit', -f.squash * 0.6, true); break; }
      e._fall = e.onGround ? 0 : e.vy;
      e._squashV += (-f.spring * e._squash - 12 * e._squashV) * this.dt; e._squash += e._squashV * this.dt;
      e.scaleY = still ? 1 : 1 + e._squash; e.scaleX = still ? 1 : 1 - e._squash * 0.6;
    }
  },
  softBody(o = {}) { return SoftBody(this, this._scene, o); },
  /** Fine-grained destructible ground. surface(x) gives the ground height in pixels. */
  terrain(o = {}) {
    checkKeys(o, ['width', 'height', 'cell', 'surface', 'color', 'x', 'y'], 'game.terrain()');
    const cell = o.cell || 8, w = o.width || this.width, h = o.height || this.height;
    const surface = o.surface || (() => h * 0.6);
    const tiles = [];
    for (let r = 0; r < Math.ceil(h / cell); r++) {
      let row = '';
      for (let c = 0; c < Math.ceil(w / cell); c++) row += (r + 0.5) * cell >= surface((c + 0.5) * cell) ? '#' : '.';
      tiles.push(row);
    }
    const map = this.tilemap({ tiles, size: cell, x: o.x, y: o.y, legend: { '#': { color: o.color || '#6b8f3a', solid: true } } });
    map.stepUp = cell * 1.5;
    return map;
  },
  /** Blow a round hole in every tilemap (tiles with hard: true survive). Returns the number removed. */
  destroy(x, y, radius, o = {}) {
    let count = 0;
    for (const m of this._scene.maps) count += m.carve(x, y, radius);
    if (count) { this.particles({ x, y, count: Math.min(60, count), color: o.color || '#a98467', speed: 260 }); if (!this.access.reducedMotion) this.cameras.forEach(c => c.shake(6, 0.2)); this.sound.play('explode'); }
    return count;
  },
  /** Add a light. Darkness turns on automatically. Static and castsShadow entities block light. */
  light(o = {}) {
    checkKeys(o, ['x', 'y', 'radius', 'color', 'follow'], 'game.light()');
    const sc = this._scene, l = Object.assign({ x: 0, y: 0, radius: 200, color: '#fff1c1', follow: null }, o, { remove() { sc.lights.splice(sc.lights.indexOf(l), 1); } });
    if (l.follow) { l.x = l.follow.x; l.y = l.follow.y; }
    sc.lights.push(l);
    if (this.darkness === 0) this.darkness = 0.85;
    return l;
  },
  /** Start a dialogue tree: {start:{who, say, choices:[{text, go, if, do}], next}}. */
  dialogue(tree, o) { return Dialogue(this, this._scene, tree, o); },
  /** Live sliders for speed, jump and gravity, with a "Copy code" button. */
  tweak(entity, o = {}) {
    checkKeys(o, ['name'], 'tweak()');
    if (this._tweak) this._tweak.close();
    const game = this, id = entity.id, name = o.name || 'hero', set = {};
    let ui = null;
    const target = () => game._scene.entities.find(e => e.id === id) || entity;
    const t = {
      set(key, value) {
        if (!['speed', 'jump', 'gravity'].includes(key)) unknown('tweak', key, ['speed', 'jump', 'gravity']);
        if (game.replaying) return t;
        set[key] = needNumber(+value, key);
        game._applyTweak(id, key, set[key]);
        game._rec.events.push([game._steps, 'tweak', id, key, set[key]]);
        return t;
      },
      reapply() { for (const k in set) t.set(k, set[k]); },
      values: () => ({ speed: target().speed, jump: target().jump, gravity: game.gravity.y }),
      code() { const v = t.values(); return `game.gravity.y = ${v.gravity};\n${name}.speed = ${v.speed};\n${name}.jump = ${v.jump};`; },
      close() { if (ui) ui.remove(); ui = null; game._tweak = null; }
    };
    if (root.document && this.canvas) {
      ui = panel(this, 'Tweak');
      for (const [key, max] of [['speed', 800], ['jump', 1200], ['gravity', 3000]]) {
        const out = root.document.createElement('output');
        const slider = ui.row(key, 'range', { min: 0, max, step: 10, value: t.values()[key] }, v => { t.set(key, v); out.textContent = v; });
        out.textContent = t.values()[key]; slider.parentNode.appendChild(out);
      }
      const area = root.document.createElement('textarea'); area.rows = 3; area.cols = 28; area.readOnly = true; area.hidden = true;
      ui.button('Copy code', () => { area.value = t.code(); area.hidden = false; area.select(); if (root.navigator.clipboard) root.navigator.clipboard.writeText(area.value).catch(() => {}); });
      ui.el.appendChild(area);
    }
    this._tweak = t;
    return t;
  },
  /**
   * Robot playtester. Explores from saved states with random and goal-seeking input, then restores the game.
   * playtest({player: hero, goals: 'coin' or [{x,y}], seconds: 120, seed: 1, cell: 32})
   * Only game.state and entity fields are restored; variables in your own closures are not.
   */
  playtest(o = {}) {
    checkKeys(o, ['player', 'goals', 'seconds', 'seed', 'cell'], 'playtest()');
    if (!o.player) fail('playtest needs {player: yourEntity}.');
    if (!this._rewind) fail('playtest needs rewind on.');
    if (this._play) this._play.done();
    this._begin();
    const save = this._capture(), quiet = this.quiet, id = o.player.id, cell = o.cell || 32, r = Random(o.seed || 1);
    const goalList = typeof o.goals === 'string' ? this.find(o.goals) : o.goals || [];
    const goals = goalList.map(g => ({ x: g.x, y: g.y, w: g.w || cell, h: g.h || cell, reached: false }));
    const budget = Math.round((o.seconds || 120) / this.dt), flat = !this.gravity.y;
    const key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    const player = () => this._scene.entities.find(e => e.id === id && !e.dead);
    const seen = new Set(), archive = new Map();
    let here = null, home = null;
    let steps = 0;
    this.quiet = 'bot';
    const recording = this._rec;
    this._rec = { frames: [], hashes: [], events: [], last: '' };
    const note = e => {
      const k = key(e.x, e.y); seen.add(k);
      for (const g of goals) if (Math.abs(e.x - g.x) < (e.w + g.w) / 2 && Math.abs(e.y - g.y) < (e.h + g.h) / 2) g.reached = true;
      if (!flat && !e.onGround) return;
      if (!archive.has(k)) archive.set(k, { snap: this._capture(), x: e.x, y: e.y, picks: 0, tries: 0, moved: 0, next: new Set() });
      if (here && here !== archive.get(k)) here.next.add(k);
      if (home === null) home = k;
    };
    try {
      const start = player();
      if (!start) fail('the player is not in this scene.');
      note(start);
      if (!archive.size) { home = key(start.x, start.y); archive.set(home, { snap: save, x: start.x, y: start.y, picks: 0, tries: 0, moved: 0, next: new Set() }); }
      while (steps < budget) {
        const nodes = [...archive.values()], open = goals.filter(g => !g.reached);
        const seek = open.length && r.chance(0.4) ? r.pick(open) : null;
        let node = r.pick(nodes);
        for (let i = 0; i < 7; i++) {
          const other = r.pick(nodes);
          const score = n => seek ? Math.abs(n.x - seek.x) + Math.abs(n.y - seek.y) + n.picks * cell : n.picks;
          if (score(other) < score(node)) node = other;
        }
        node.picks++; here = node;
        this._restore(node.snap);
        const dir = seek && r.chance(0.75) ? (seek.x > node.x ? 'right' : 'left') : r.pick(['left', 'right', 'left', 'right', null]);
        const keys = dir ? [dir] : [];
        if (flat) { const v = seek && r.chance(0.75) ? (seek.y > node.y ? 'down' : 'up') : r.pick(['up', 'down', null]); if (v) keys.push(v); }
        else if (r.chance(0.5)) keys.push('jump');
        const codes = keys.map(k => this.input.bindings()[k][0]), length = r.int(12, 60);
        this.input._set({ keys: new Set(), x: 0, y: 0, down: false, touches: [] });
        let moved = 0;
        for (let i = 0; i < length && steps < budget; i++, steps++) {
          codes.forEach(c => this.input.press(c));
          this._step();
          const e = player();
          if (!e) break;
          moved = Math.max(moved, Math.abs(e.x - node.x) + Math.abs(e.y - node.y));
          note(e);
        }
        this.input.releaseAll();
        node.tries++; node.moved = Math.max(node.moved, moved);
      }
    } finally {
      this.input.releaseAll(); this._restore(save); this.quiet = quiet; this._rec = recording;
    }
    const stuck = [...archive.values()].filter(n => n.tries >= 6 && n.moved < cell * 0.75).map(n => ({ x: n.x, y: n.y, reason: 'cannot move' }));
    // traps: groups of spots you can enter but, after many tries, never got back from
    const trapped = new Set();
    for (const [k, node] of archive) {
      if (trapped.has(k)) continue;
      const group = new Set([k]);
      for (const g of group) for (const n of archive.get(g).next) group.add(n);
      if (group.has(home) || [...group].some(g => archive.get(g).tries < 5)) continue;
      group.forEach(g => trapped.add(g));
      stuck.push({ x: node.x, y: node.y, reason: 'no way back' });
    }
    // open floor (or any open cell when top-down) that was never entered
    const area = this.bounds || { x: 0, y: 0, w: this.width, h: this.height }, maps = this._scene.maps;
    const solid = (x, y) => maps.some(m => { const c = m.cellAt(x, y); return m.solid(c.col, c.row); });
    const missing = new Set();
    for (let row = Math.floor(area.y / cell); row * cell < area.y + area.h; row++) for (let col = Math.floor(area.x / cell); col * cell < area.x + area.w; col++) {
      const x = (col + 0.5) * cell, y = (row + 0.5) * cell;
      if (solid(x, y) || seen.has(`${col},${row}`)) continue;
      if (flat || solid(x, y + cell) || y + cell > area.y + area.h) missing.add(`${col},${row}`);
    }
    const unreachable = [];
    for (const first of missing) {
      missing.delete(first);
      const cells = [first.split(',').map(Number)];
      for (let i = 0; i < cells.length; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${cells[i][0] + dx},${cells[i][1] + dy}`;
        if (missing.delete(k)) cells.push([cells[i][0] + dx, cells[i][1] + dy]);
      }
      const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
      unreachable.push({ x: Math.min(...xs) * cell, y: Math.min(...ys) * cell, w: (Math.max(...xs) - Math.min(...xs) + 1) * cell, h: (Math.max(...ys) - Math.min(...ys) + 1) * cell, cells: cells.length });
    }
    unreachable.sort((a, b) => b.cells - a.cells);
    const report = {
      steps, visited: seen.size, stuck, unreachable,
      goals: { total: goals.length, reached: goals.filter(g => g.reached).length, missed: goals.filter(g => !g.reached).map(g => ({ x: g.x, y: g.y })) },
      toString: () => `Playtest: ${Math.round(steps * this.dt)}s simulated, ${seen.size} cells visited, goals ${report.goals.reached}/${goals.length}, ${stuck.length} stuck spots, ${unreachable.length} areas never reached (not proof that they are impossible).`
    };
    return report;
  },
  /** Draw a playtest report over the game: red = never reached, yellow = stuck. Pass null to hide it. */
  showReport(report) { this._report = report; return this; },
  _overlay(ctx) {
    const p = this._report;
    if (!p) return;
    ctx.fillStyle = 'rgba(255,60,60,.35)'; for (const a of p.unreachable) ctx.fillRect(a.x, a.y, a.w, a.h);
    ctx.fillStyle = '#ffd60a'; for (const s of p.stuck) ctx.fillRect(s.x - 6, s.y - 6, 12, 12);
  },
  _talk(ctx) {
    const d = this._scene.dialogue;
    if (!d) return;
    ctx.fillStyle = 'rgba(5,10,30,.92)'; ctx.fillRect(12, this.height - 140, this.width - 24, 128);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = '#ffd166'; ctx.fillText(d.node.who || '', 24, this.height - 124, this.width - 48);
    ctx.fillStyle = '#fff'; ctx.fillText(d.node.say || '', 24, this.height - 104, this.width - 48);
    const rows = dialogueRows(this, d);
    ctx.fillStyle = '#9ecbff';
    if (rows.length) rows.forEach(r => ctx.fillText(r.text, r.x, r.y + r.h / 2, r.w));
    else ctx.fillText('Enter or tap to continue', 24, this.height - 30);
  }
});

/** The single global. */
const R2D = {
  version: VERSION,
  /** @returns {Game} */
  create: options => new Game(options),
  Random,
  level, findPath, visibility, noteFreq, composeMusic, colorMatrix,
  feels: FEELS,
  math: { sin, cos, clamp, lerp, PI, TAU },
  ease: EASE,
  /** Overlap test for two entity-like shapes {shape, x, y, w, h, r, points, angle}. Returns a contact or null. */
  collide(a, b) {
    const norm = s => Object.assign({ shape: s.r ? 'circle' : s.points ? 'polygon' : 'box', angle: 0 }, s, s.points ? { points: orient(s.points) } : null);
    return manifold(worldShape(norm(a)), worldShape(norm(b)));
  }
};

root.R2D = R2D;
if (typeof module !== 'undefined' && module.exports) module.exports = R2D;
})(typeof globalThis !== 'undefined' ? globalThis : this);
