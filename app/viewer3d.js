// ============================================================
//  Blockprint  -  viewer3d.js
//  The 3D preview. It stacks your layers into real 3D blocks:
//  Layer 1 on the ground, Layer 2 on top, and so on.
//
//  It draws each block in its real SHAPE (stairs, slabs,
//  fences...), uses real textures when you've loaded them,
//  animates fire, lava, water and torches, and has a night
//  mode where light blocks glow.
//
//  It uses three.js, a free 3D library in the app/vendor folder.
//
//  Moving around:  Left-drag = spin · Scroll = zoom · Right-drag = slide
// ============================================================

import * as THREE from "./vendor/three.module.min.js";

const TAU = Math.PI * 2;
let renderer, scene, camera, host;
let hemi, sun, fill;
let buildGroup = null, groundGroup = null, layerFrame = null;
let lastKey = "", lastSize = -1, lastGroundKey = "";
let autoSpin = false, night = false, needsRender = true;
let animated = [];      // textures that flip through frames
let flickers = [];      // glowing sprites that flicker
let pointLights = [];   // real lights, used at night
const clock = new THREE.Clock();

const orbit = { theta: Math.PI * 0.25, phi: Math.PI * 0.32, radius: 30, target: new THREE.Vector3(0, 2, 0) };
let defaultView = { radius: 30, y: 2 };
let world = null; // what's built, so walking can bump into it

/* ============================================================
   1. TEXTURES MADE BY CODE (used when real textures are off)
   ============================================================ */

function canvasTex(c, frames = 1) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  if (frames > 1) { t.repeat.set(1, 1 / frames); t.offset.set(0, 1 - 1 / frames); }
  return t;
}

// A plain block with a darker edge and a few speckles
let speckleTex;
function speckle() {
  if (speckleTex) return speckleTex;
  const c = document.createElement("canvas"); c.width = c.height = 16;
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, 16, 16);
  g.fillStyle = "#d9d9d9"; g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16);
  g.fillStyle = "#a8a8a8"; g.fillRect(0, 15, 16, 1); g.fillRect(15, 0, 1, 16);
  g.fillStyle = "#efefef"; [[4, 3], [10, 5], [6, 11], [12, 12], [3, 8]].forEach(([x, y]) => g.fillRect(x, y, 2, 1));
  return (speckleTex = canvasTex(c));
}

// Fire: a tiny "doom fire" simulation. Heat rises and cools off,
// and we save 32 moments of it as frames of a flipbook.
let fireTexCache = {};
function fireStrip(soul) {
  const key = soul ? "soul" : "fire";
  if (fireTexCache[key]) return fireTexCache[key];
  const W = 16, H = 20, F = 32;
  const pal = soul
    ? [[0, 0, 0, 0], [20, 60, 90, 120], [40, 140, 180, 200], [80, 210, 230, 235], [170, 245, 250, 255], [240, 255, 255, 255]]
    : [[0, 0, 0, 0], [120, 20, 0, 130], [210, 70, 10, 210], [245, 140, 20, 240], [255, 205, 60, 255], [255, 250, 200, 255]];
  const heat = new Float32Array(W * H);
  const c = document.createElement("canvas"); c.width = W; c.height = 16 * F;
  const g = c.getContext("2d"), img = g.createImageData(W, 16 * F);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let step = 0; step < F + 40; step++) {
    for (let x = 0; x < W; x++) heat[(H - 1) * W + x] = 0.75 + rnd() * 0.25;
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W; x++) {
      const sx = Math.min(W - 1, Math.max(0, x + Math.round(rnd() * 2 - 1)));
      heat[y * W + x] = Math.max(0, heat[(y + 1) * W + sx] - rnd() * 0.11);
    }
    if (step < 40) continue;
    const f = step - 40;
    for (let y = 0; y < 16; y++) for (let x = 0; x < W; x++) {
      const edge = 1 - Math.abs(x - 7.5) / 9;
      const h = heat[(y + H - 16) * W + x] * (0.55 + edge * 0.6);
      const p = pal[Math.min(pal.length - 1, Math.floor(h * pal.length))];
      const i = ((f * 16 + y) * W + x) * 4;
      img.data.set(p, i);
    }
  }
  g.putImageData(img, 0, 0);
  return (fireTexCache[key] = { tex: canvasTex(c, F), frames: F, fps: 16 });
}

// Lava and water: soft moving blobs of color
function liquidStrip(kind) {
  const key = "liq-" + kind;
  if (fireTexCache[key]) return fireTexCache[key];
  const F = 32, c = document.createElement("canvas"); c.width = 16; c.height = 16 * F;
  const g = c.getContext("2d"), img = g.createImageData(16, 16 * F);
  const lava = kind === "lava";
  for (let f = 0; f < F; f++) {
    const t = (f / F) * TAU;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const v = (Math.sin(x * 0.7 + t) + Math.sin(y * 0.9 - t * 1) + Math.sin((x + y) * 0.45 + t * 2) + 3) / 6;
      const i = ((f * 16 + y) * 16 + x) * 4;
      if (lava) img.data.set([200 + 55 * v, 60 + 120 * v * v, 10 + 40 * v * v * v, 255], i);
      else { const b = 0.75 + v * 0.35; img.data.set([255 * b, 255 * b, 255 * b, 255], i); }
    }
  }
  g.putImageData(img, 0, 0);
  return (fireTexCache[key] = { tex: canvasTex(c, F), frames: F, fps: lava ? 6 : 8 });
}

// Iron bars when real textures are off: gray bars with gaps you can see through
let barsTex;
function barsPicture() {
  if (barsTex) return barsTex;
  const c = document.createElement("canvas"); c.width = c.height = 16;
  const g = c.getContext("2d");
  for (const x of [0, 4, 8, 12]) { g.fillStyle = "#cfd2d6"; g.fillRect(x + 1, 0, 2, 16); g.fillStyle = "#7d8288"; g.fillRect(x + 2, 0, 1, 16); }
  g.fillStyle = "#9aa0a6"; g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1);
  return (barsTex = canvasTex(c));
}

// A lantern when real textures are off. It's laid out like Minecraft's
// lantern picture, so the same picture spots work for both.
const lanternTex = {};
function lanternPicture(soul) {
  const k = soul ? "soul" : "fire";
  if (lanternTex[k]) return lanternTex[k];
  const c = document.createElement("canvas"); c.width = c.height = 16;
  const g = c.getContext("2d");
  const lit = soul ? "#7ff0ff" : "#ffd25a", deep = soul ? "#2fb8d0" : "#ff9a2a";
  g.fillStyle = "#3b3a42"; g.fillRect(0, 0, 16, 16);
  g.fillStyle = lit; g.fillRect(1, 3, 4, 5);          // the glowing glass on each side
  g.fillStyle = deep; g.fillRect(2, 5, 2, 3);
  g.fillStyle = "#56555e"; g.fillRect(1, 0, 4, 2);    // the cap
  g.fillStyle = "#2a2a30"; g.fillRect(0, 9, 6, 6);    // top and bottom
  g.fillStyle = lit; g.fillRect(2, 11, 2, 2);
  g.fillStyle = "#6a6a72"; g.fillRect(11, 1, 3, 11);  // the handle and chain
  g.fillStyle = "#3b3a42"; for (let y = 2; y < 12; y += 2) g.fillRect(12, y, 1, 1);
  return (lanternTex[k] = canvasTex(c));
}

// Rails when real textures are off: wooden ties and two metal tracks.
// "curve" bends from the south side to the east side, like Minecraft's.
const railTex = {};
function railPicture(kind) {
  if (railTex[kind]) return railTex[kind];
  const c = document.createElement("canvas"); c.width = c.height = 16;
  const g = c.getContext("2d");
  const wood = "#7a5634", woodDark = "#5a3e24", metal = "#a9adb3", metalDark = "#6e7278";
  if (kind === "curve") {
    // ties fan around the corner; tracks are two quarter circles
    for (let i = 0; i < 5; i++) {
      const a = (i + 0.5) / 5 * Math.PI / 2;
      g.save(); g.translate(16, 16); g.rotate(-a - Math.PI / 2 + Math.PI); g.fillStyle = i % 2 ? woodDark : wood; g.fillRect(2, -1, 12, 2.4); g.restore();
    }
    g.lineWidth = 1.4;
    for (const [r, col] of [[5, metal], [11, metal]]) { g.strokeStyle = col; g.beginPath(); g.arc(16, 16, r, Math.PI, Math.PI * 1.5); g.stroke(); }
    g.strokeStyle = metalDark; g.lineWidth = 0.6;
    for (const r of [4.3, 10.3]) { g.beginPath(); g.arc(16, 16, r, Math.PI, Math.PI * 1.5); g.stroke(); }
  } else {
    for (let y = 1; y < 16; y += 4) { g.fillStyle = wood; g.fillRect(1, y, 14, 2); g.fillStyle = woodDark; g.fillRect(1, y + 1, 14, 1); }
    for (const x of [3, 11]) { g.fillStyle = metal; g.fillRect(x, 0, 2, 16); g.fillStyle = metalDark; g.fillRect(x + 1, 0, 1, 16); }
  }
  return (railTex[kind] = canvasTex(c));
}

// The soft round glow used for flames and night-time light
let glowTex;
function glow() {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(0.25, "rgba(255,255,255,0.55)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c); glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

/* ============================================================
   2. SHAPES: every block shape is a list of little boxes,
   measured in "pixels" from 0 to 16, like Minecraft models.
   ============================================================ */

// The 6 sides of a box. Each lists its 4 corners as you'd see them
// from outside (top-left, top-right, bottom-right, bottom-left),
// plus where its picture comes from on a 16x16 texture.
const FACES = {
  north: { n: [0, 0, -1], c: (a, b) => [[b[0], b[1], a[2]], [a[0], b[1], a[2]], [a[0], a[1], a[2]], [b[0], a[1], a[2]]], uv: (a, b) => [16 - b[0], 16 - b[1], 16 - a[0], 16 - a[1]], slot: 2 },
  south: { n: [0, 0, 1], c: (a, b) => [[a[0], b[1], b[2]], [b[0], b[1], b[2]], [b[0], a[1], b[2]], [a[0], a[1], b[2]]], uv: (a, b) => [a[0], 16 - b[1], b[0], 16 - a[1]], slot: 2 },
  west: { n: [-1, 0, 0], c: (a, b) => [[a[0], b[1], a[2]], [a[0], b[1], b[2]], [a[0], a[1], b[2]], [a[0], a[1], a[2]]], uv: (a, b) => [a[2], 16 - b[1], b[2], 16 - a[1]], slot: 2 },
  east: { n: [1, 0, 0], c: (a, b) => [[b[0], b[1], b[2]], [b[0], b[1], a[2]], [b[0], a[1], a[2]], [b[0], a[1], b[2]]], uv: (a, b) => [16 - b[2], 16 - b[1], 16 - a[2], 16 - a[1]], slot: 2 },
  up: { n: [0, 1, 0], c: (a, b) => [[a[0], b[1], a[2]], [b[0], b[1], a[2]], [b[0], b[1], b[2]], [a[0], b[1], b[2]]], uv: (a, b) => [a[0], a[2], b[0], b[2]], slot: 0 },
  down: { n: [0, -1, 0], c: (a, b) => [[a[0], a[1], b[2]], [b[0], a[1], b[2]], [b[0], a[1], a[2]], [a[0], a[1], a[2]]], uv: (a, b) => [a[0], 16 - b[2], b[0], 16 - a[2]], slot: 1 },
};

// Collects triangles, sorted into groups (one group per material)
class GeoBuilder {
  constructor() { this.groups = new Map(); }
  quad(group, corners, normal, uv, uvRot = 0) {
    if (!this.groups.has(group)) this.groups.set(group, { pos: [], nor: [], uv: [] });
    const g = this.groups.get(group);
    const [u1, v1, u2, v2] = uv;
    let uvs = [[u1, v1], [u2, v1], [u2, v2], [u1, v2]];
    for (let r = 0; r < ((uvRot / 90) | 0) % 4; r++) uvs = [uvs[3], uvs[0], uvs[1], uvs[2]];
    const order = [0, 3, 2, 0, 2, 1];
    for (const k of order) {
      const p = corners[k];
      g.pos.push(p[0] / 16 - 0.5, p[1] / 16 - 0.5, p[2] / 16 - 0.5);
      g.nor.push(...normal);
      g.uv.push(uvs[k][0] / 16, 1 - uvs[k][1] / 16);
    }
  }
  box(from, to, opts = {}) {
    for (const [name, F] of Object.entries(FACES)) {
      if (opts.skip && opts.skip.includes(name)) continue;
      let slot = F.slot;
      if (opts.front && name === "north") slot = 3;
      this.quad(opts.group != null ? opts.group : slot, F.c(from, to), F.n, F.uv(from, to));
    }
  }
  // Two see-through planes in an X, like flowers and grass
  cross(scale = 1, group = 2) {
    const a = 8 - 7.2 * scale, b = 8 + 7.2 * scale, h = 16 * scale;
    this.quad(group, [[a, h, a], [b, h, b], [b, 0, b], [a, 0, a]], [0.7, 0, -0.7], [0, 16 - h, 16, 16]);
    this.quad(group, [[a, h, b], [b, h, a], [b, 0, a], [a, 0, b]], [0.7, 0, 0.7], [0, 16 - h, 16, 16]);
  }
  finish() {
    const geo = new THREE.BufferGeometry();
    const pos = [], nor = [], uv = [];
    let start = 0;
    const keys = [...this.groups.keys()].sort((a, b) => a - b);
    for (const k of keys) {
      const g = this.groups.get(k);
      pos.push(...g.pos); nor.push(...g.nor); uv.push(...g.uv);
      geo.addGroup(start, g.pos.length / 3, k);
      start += g.pos.length / 3;
    }
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    return geo;
  }
}

// Draws Minecraft-style model "elements": little boxes (or flat
// cards) with their own picture spots. Used for lanterns, iron bars
// and blocks from mods. Each face can say which picture it uses (t).
function addElements(B, elements, defaultGroup = 2, texScale = 1) {
  for (const el of elements) {
    const rot = el.rotation;
    let rotate = null;
    if (rot && rot.angle) {
      const ang = (rot.angle * Math.PI) / 180, o = rot.origin || [8, 8, 8];
      const ax = rot.axis;
      rotate = (p) => {
        let [x, y, z] = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
        const c = Math.cos(ang), s = Math.sin(ang);
        if (ax === "x") [y, z] = [y * c - z * s, y * s + z * c];
        else if (ax === "y") [x, z] = [x * c + z * s, -x * s + z * c];
        else [x, y] = [x * c - y * s, x * s + y * c];
        return [x + o[0], y + o[1], z + o[2]];
      };
    }
    for (const [fname, face] of Object.entries(el.faces || {})) {
      const F = FACES[fname];
      if (!F) continue;
      let corners = F.c(el.from, el.to);
      if (rotate) corners = corners.map(rotate);
      let uv = face.uv || F.uv(el.from, el.to);
      // Some mods (like Create) paint on bigger pictures, 32x32 or 64x64,
      // and count their picture spots in those bigger numbers
      const sc = (face.scale || texScale);
      if (sc !== 1) uv = uv.map((u) => u / sc);
      B.quad(face.t != null ? face.t : defaultGroup, corners, F.n, uv, face.rotation || 0);
    }
  }
}

// Minecraft's own lantern models (standing and hanging), so lanterns
// look like the real thing and line up with real lantern pictures
const LANTERN_PARTS = {
  stand: [
    { from: [5, 0, 5], to: [11, 7, 11], faces: { down: { uv: [0, 9, 6, 15] }, up: { uv: [0, 9, 6, 15] }, north: { uv: [0, 2, 6, 9] }, south: { uv: [0, 2, 6, 9] }, west: { uv: [0, 2, 6, 9] }, east: { uv: [0, 2, 6, 9] } } },
    { from: [6, 7, 6], to: [10, 9, 10], faces: { up: { uv: [1, 10, 5, 14] }, north: { uv: [1, 0, 5, 2] }, south: { uv: [1, 0, 5, 2] }, west: { uv: [1, 0, 5, 2] }, east: { uv: [1, 0, 5, 2] } } },
    { from: [6.5, 9, 8], to: [9.5, 11, 8], rotation: { origin: [8, 8, 8], axis: "y", angle: 45 }, faces: { north: { uv: [14, 1, 11, 3] }, south: { uv: [11, 1, 14, 3] } } },
    { from: [8, 9, 6.5], to: [8, 11, 9.5], rotation: { origin: [8, 8, 8], axis: "y", angle: 45 }, faces: { west: { uv: [14, 10, 11, 12] }, east: { uv: [11, 10, 14, 12] } } },
  ],
  hang: [
    { from: [5, 1, 5], to: [11, 8, 11], faces: { down: { uv: [0, 9, 6, 15] }, up: { uv: [0, 9, 6, 15] }, north: { uv: [0, 2, 6, 9] }, south: { uv: [0, 2, 6, 9] }, west: { uv: [0, 2, 6, 9] }, east: { uv: [0, 2, 6, 9] } } },
    { from: [6, 8, 6], to: [10, 10, 10], faces: { down: { uv: [1, 10, 5, 14] }, up: { uv: [1, 10, 5, 14] }, north: { uv: [1, 0, 5, 2] }, south: { uv: [1, 0, 5, 2] }, west: { uv: [1, 0, 5, 2] }, east: { uv: [1, 0, 5, 2] } } },
    { from: [6.5, 11, 8], to: [9.5, 15, 8], rotation: { origin: [8, 8, 8], axis: "y", angle: 45 }, faces: { north: { uv: [14, 1, 11, 5] }, south: { uv: [11, 1, 14, 5] } } },
    { from: [8, 10, 6.5], to: [8, 16, 9.5], rotation: { origin: [8, 8, 8], axis: "y", angle: 45 }, faces: { west: { uv: [14, 6, 11, 12] }, east: { uv: [11, 6, 14, 12] } } },
  ],
};

// Minecraft's iron bars: thin see-through cards, not a solid slab
function addBars(B, m) {
  const parts = [];
  const any = m.n || m.e || m.s || m.w;
  const straight = (m.n && m.s && !m.e && !m.w) || (m.e && m.w && !m.n && !m.s);
  if (!straight) {
    // the middle post
    parts.push({ from: [8, 0, 7], to: [8, 16, 9], faces: { west: { uv: [7, 0, 9, 16] }, east: { uv: [9, 0, 7, 16] } } });
    parts.push({ from: [7, 0, 8], to: [9, 16, 8], faces: { north: { uv: [7, 0, 9, 16] }, south: { uv: [9, 0, 7, 16] } } });
  }
  // A side that reaches out to a neighbor. Drawn for north, then turned.
  const side = { n: (p) => p, e: (p) => [16 - p[2], p[1], p[0]], s: (p) => [16 - p[0], p[1], 16 - p[2]], w: (p) => [p[2], p[1], 16 - p[0]] };
  const arm = (d) => {
    const f = side[d];
    const box = (a, b) => { const p1 = f(a), p2 = f(b); return [[Math.min(p1[0], p2[0]), Math.min(p1[1], p2[1]), Math.min(p1[2], p2[2])], [Math.max(p1[0], p2[0]), Math.max(p1[1], p2[1]), Math.max(p1[2], p2[2])]]; };
    const [a, b] = box([8, 0, 0], [8, 16, 8]);
    const ns = d === "n" || d === "s";
    parts.push({ from: a, to: b, faces: ns ? { west: { uv: [16, 0, 8, 16] }, east: { uv: [8, 0, 16, 16] } } : { north: { uv: [16, 0, 8, 16] }, south: { uv: [8, 0, 16, 16] } } });
  };
  if (!any) { arm("n"); arm("s"); arm("e"); arm("w"); }
  else for (const d of ["n", "e", "s", "w"]) if (m[d]) arm(d);
  addElements(B, parts, 2);
}

// Builds (and remembers) the geometry for one shape variation
const geoCache = new Map();
function shapeGeometry(key) {
  if (geoCache.has(key)) return geoCache.get(key);
  const B = new GeoBuilder();
  const [shape, ...args] = key.split(":");
  const mask = (s) => ({ n: s.includes("n"), e: s.includes("e"), s: s.includes("s"), w: s.includes("w") });
  switch (shape) {
    case "slab": args[0] === "t" ? B.box([0, 8, 0], [16, 16, 16]) : args[0] === "d" ? B.box([0, 0, 0], [16, 16, 16]) : B.box([0, 0, 0], [16, 8, 16]); break;
    case "stairs": {
      // Drawn facing north (the tall back is on the north side). The
      // corner shapes keep only part of the step, or add an extra bit.
      const top = args[0] === "t", sh = args[1] || "straight";
      const [y0, y1] = top ? [0, 8] : [8, 16]; // where the step sits
      top ? B.box([0, 8, 0], [16, 16, 16]) : B.box([0, 0, 0], [16, 8, 16]);
      if (sh === "outer_left") B.box([0, y0, 0], [8, y1, 8]);
      else if (sh === "outer_right") B.box([8, y0, 0], [16, y1, 8]);
      else {
        B.box([0, y0, 0], [16, y1, 8]);
        if (sh === "inner_left") B.box([0, y0, 8], [8, y1, 16]);
        if (sh === "inner_right") B.box([8, y0, 8], [16, y1, 16]);
      }
      break;
    }
    case "fence": {
      const m = mask(args[0] || "");
      B.box([6, 0, 6], [10, 16, 10]);
      const arm = (a, b) => { B.box(a, b); };
      for (const [y0, y1] of [[6, 9], [12, 15]]) {
        if (m.n) arm([7, y0, 0], [9, y1, 6]);
        if (m.s) arm([7, y0, 10], [9, y1, 16]);
        if (m.w) arm([0, y0, 7], [6, y1, 9]);
        if (m.e) arm([10, y0, 7], [16, y1, 9]);
      }
      break;
    }
    case "gate":
      if (args[0] === "o") { // swung open: just the posts and the gates folded back
        B.box([0, 5, 7], [2, 16, 9]); B.box([14, 5, 7], [16, 16, 9]);
        B.box([0, 6, 9], [2, 15, 16]); B.box([14, 6, 9], [16, 15, 16]);
        break;
      }
      B.box([0, 5, 7], [2, 16, 9]); B.box([14, 5, 7], [16, 16, 9]);
      B.box([2, 6, 7], [14, 9, 9]); B.box([2, 12, 7], [14, 15, 9]);
      B.box([6, 9, 7], [8, 12, 9]); B.box([8, 9, 7], [10, 12, 9]);
      break;
    case "wall": {
      const m = mask(args[0] || "");
      const straightNS = m.n && m.s && !m.e && !m.w, straightEW = m.e && m.w && !m.n && !m.s;
      if (straightNS) B.box([5, 0, 0], [11, 14, 16]);
      else if (straightEW) B.box([0, 0, 5], [16, 14, 11]);
      else {
        B.box([4, 0, 4], [12, 16, 12]);
        if (m.n) B.box([5, 0, 0], [11, 14, 4]);
        if (m.s) B.box([5, 0, 12], [11, 14, 16]);
        if (m.w) B.box([0, 0, 5], [4, 14, 11]);
        if (m.e) B.box([12, 0, 5], [16, 14, 11]);
      }
      break;
    }
    case "bars": addBars(B, mask(args[0] || "")); break;
    case "pane": {
      const m = mask(args[0] || "");
      B.box([7, 0, 7], [9, 16, 9]);
      if (m.n) B.box([7, 0, 0], [9, 16, 7]);
      if (m.s) B.box([7, 0, 9], [9, 16, 16]);
      if (m.w) B.box([0, 0, 7], [7, 16, 9]);
      if (m.e) B.box([9, 0, 7], [16, 16, 9]);
      if (!m.n && !m.s && !m.e && !m.w) { B.box([7, 0, 3], [9, 16, 13]); B.box([3, 0, 7], [13, 16, 9]); }
      break;
    }
    case "door": args[0] === "o" ? B.box([13, 0, 0], [16, 16, 16]) : B.box([0, 0, 13], [16, 16, 16]); break;
    case "trapdoor":
      if (args[0] === "o") B.box([0, 0, 13], [16, 16, 16]);
      else if (args[0] === "t") B.box([0, 13, 0], [16, 16, 16]);
      else B.box([0, 0, 0], [16, 3, 16]);
      break;
    case "carpet": B.box([0, 0, 0], [16, 1, 16]); break;
    case "path": B.box([0, 0, 0], [16, 15, 16]); break; // dirt path and farmland are 1 pixel short, like in the game
    case "rail": {
      // A rail is one flat picture lying just above the ground. Drawn for
      // north-south (or a south-east curve, or going up to the north)
      if (args[0] === "up") B.quad(0, [[0, 17, 0], [16, 17, 0], [16, 1, 16], [0, 1, 16]], [0, 0.7071, 0.7071], [0, 0, 16, 16]);
      else B.quad(args[0] === "curve" ? 3 : 0, [[0, 1, 0], [16, 1, 0], [16, 1, 16], [0, 1, 16]], [0, 1, 0], [0, 0, 16, 16]);
      break;
    }
    case "torch": B.box([7, 0, 7], [9, 10, 9]); break;
    case "lantern": addElements(B, LANTERN_PARTS[args[0] === "h" ? "hang" : "stand"], 2); break;
    case "campfire":
      B.box([1, 0, 0], [5, 4, 16]); B.box([11, 0, 0], [15, 4, 16]);
      B.box([0, 3, 1], [16, 7, 5]); B.box([0, 3, 11], [16, 7, 15]);
      B.box([5, 0, 0], [11, 1, 16], { group: 1 });
      break;
    case "cross": B.cross(1); break;
    case "fire": B.cross(1); break;
    case "fireplane": B.cross(0.75); break;
    case "liquid": B.box([0, 0, 0], [16, args[0] === "full" ? 16 : 14, 16]); break;
    case "ladder": B.box([0, 0, 15], [16, 16, 16]); break;
    case "chest": B.box([1, 0, 1], [15, 14, 15]); B.box([7, 7, 0], [9, 11, 1], { group: 3 }); break;
    case "rod": B.box([6, 0, 6], [10, 16, 10]); break;
    case "thinrod": B.box([7, 0, 7], [9, 16, 9]); break;
    case "pipe": B.box([4, 0, 4], [12, 16, 12]); break;
    case "cog": case "bigcog": {
      const big = shape === "bigcog";
      const a = big ? -10 : 2, b = big ? 26 : 14, t = big ? 3 : 2;
      B.box([a, 6, a], [b, 10, b]);
      B.box([6, 6, a - t], [10, 10, a]); B.box([6, 6, b], [10, 10, b + t]);
      B.box([a - t, 6, 6], [a, 10, 10]); B.box([b, 6, 6], [b + t, 10, 10]);
      B.box([6, 0, 6], [10, 16, 10]);
      break;
    }
    case "facecube": B.box([0, 0, 0], [16, 16, 16], { front: true }); break;
    default: B.box([0, 0, 0], [16, 16, 16]);
  }
  const geo = B.finish();
  geoCache.set(key, geo);
  return geo;
}

// A custom model (from a mod's .jar), drawn from its own little boxes.
// Some blocks have a different model for each direction (idx picks one).
function modelGeometry(def, idx = 0) {
  const key = "model:" + def.name + ":" + idx;
  if (geoCache.has(key)) return geoCache.get(key);
  const B = new GeoBuilder();
  const els = (def.models && def.models[idx]) || def.model.elements || [];
  addElements(B, els, 0);
  const geo = B.finish();
  geoCache.set(key, geo);
  return geo;
}

/* ============================================================
   3. MATERIALS: what each block's faces look like
   ============================================================ */

const matCache = new Map();
const texCache = new Map();

// Turns a loaded texture picture into a three.js texture
function realTexture(key) {
  if (texCache.has(key)) return texCache.get(key);
  const info = window.Textures && Textures.get(key);
  if (!info) { texCache.set(key, null); return null; }
  const t = new THREE.Texture(info.image);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  const out = { tex: t, frames: info.frames, fps: 8 };
  if (info.frames > 1) { t.repeat.set(1, 1 / info.frames); t.offset.set(0, 1 - 1 / info.frames); }
  texCache.set(key, out);
  return out;
}

const SLOTS = ["top", "bottom", "side", "front"];

// Shapes made of thin cards that you should see from both sides
const TWO_SIDED = new Set(["cross", "model", "lantern", "bars", "torch", "ladder", "thinrod", "fire", "rail"]);
const isBars = (def) => /(^|:)iron_bars$|_bars$/.test(def.id || def.name.toLowerCase().replace(/ /g, "_"));

// variant: "upper" for the top half of a door (it has its own picture)
function blockMaterials(def, variant = "") {
  const key = def.name + "|" + variant;
  if (matCache.has(key)) return matCache.get(key);
  const useTex = window.Textures && Textures.enabled;
  const isFire = def.shape === "fire";
  const soul = /soul/.test(def.id || def.name);
  const mats = [];

  const make = (slot, texKey) => {
    const color = slot === "top" ? def.top || def.color : slot === "bottom" ? def.bottom || def.color : slot === "front" ? def.front || def.color : def.color;
    let map = null, frames = 1, tint = null;
    if (isFire) { const f = fireStrip(soul); map = f.tex; frames = f.frames; animated.push(f); }
    else if (useTex && texKey) {
      if (variant === "upper" && /_bottom$/.test(texKey) && Textures.get(texKey.replace(/_bottom$/, "_top"))) texKey = texKey.replace(/_bottom$/, "_top");
      const r = realTexture(texKey);
      if (r) { map = r.tex; frames = r.frames; if (frames > 1) animated.push(r); tint = Textures.tint(def, texKey); }
    }
    let textured = !!map && !isFire;
    if (!map && def.shape === "lantern") { map = lanternPicture(soul); textured = true; }
    else if (!map && def.shape === "rail") { map = railPicture(slot === "front" ? "curve" : "straight"); textured = true; }
    else if (!map && def.shape === "pane" && isBars(def)) { map = barsPicture(); textured = true; }
    if (!map) {
      if (def.render === "lava") { const f = liquidStrip("lava"); map = f.tex; animated.push(f); }
      else if (def.render === "water") { const f = liquidStrip("water"); map = f.tex; animated.push(f); }
      else map = speckle();
    }
    const opts = { map, color: new THREE.Color(textured ? tint || "#ffffff" : color) };
    if (isFire) return new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, depthWrite: false });
    if (def.render === "water") Object.assign(opts, { transparent: true, opacity: textured ? 0.8 : 0.7, depthWrite: false, color: new THREE.Color(textured ? tint || "#3f76e4" : color) });
    else if (def.render === "glass") Object.assign(opts, textured ? { transparent: true, alphaTest: 0.02, depthWrite: false } : { transparent: true, opacity: 0.42, depthWrite: false });
    else if (def.render === "cutout" || def.shape === "cross" || def.shape === "model") { if (textured) opts.alphaTest = 0.4; }
    // Real pictures can have see-through spots: the gaps in iron bars,
    // the windows in doors and trapdoors, the rungs of a ladder.
    // alphaTest makes those spots truly see-through instead of black.
    else if (textured) opts.alphaTest = 0.1;
    if (TWO_SIDED.has(def.shape) || (def.shape === "pane" && isBars(def))) opts.side = THREE.DoubleSide;
    if (def.light > 0 || def.render === "lava") {
      opts.emissive = new THREE.Color(textured ? "#ffffff" : color);
      opts.emissiveMap = map;
      opts.emissiveIntensity = (night ? 0.95 : 0.4) * Math.max(0.3, (def.light || 15) / 15);
    }
    return new THREE.MeshLambertMaterial(opts);
  };

  if (def.shape === "model" && def.model) {
    for (const tk of def.model.textures || []) mats.push(make("side", tk));
    if (!mats.length) mats.push(make("side", null));
  } else {
    for (const slot of SLOTS) mats.push(make(slot, useTex ? Textures.keyFor(def, slot) : null));
  }
  matCache.set(key, mats);
  return mats;
}

/* ============================================================
   4. CAMERA AND MOUSE
   ============================================================ */

function placeCamera() {
  const { theta, phi, radius, target } = orbit;
  camera.position.set(
    target.x + radius * Math.sin(phi) * Math.cos(theta),
    target.y + radius * Math.cos(phi),
    target.z + radius * Math.sin(phi) * Math.sin(theta)
  );
  camera.lookAt(target);
  needsRender = true;
}

function setupMouse(el) {
  let drag = null;
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  // Right-click while walking opens/closes doors. (Plain mouse events report
  // every click, even while the mouse is locked for looking around.)
  el.addEventListener("mousedown", (e) => { if (walk.on && e.button === 2) useBlockInFront(); });
  el.addEventListener("pointerdown", (e) => {
    if (walk.on) { if (e.button !== 2 && document.pointerLockElement !== el) lockPointer(); return; }
    drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey };
    el.setPointerCapture(e.pointerId);
    el.classList.add("dragging");
  });
  el.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.pan) {
      const s = orbit.radius / 600;
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
      orbit.target.addScaledVector(right, -dx * s).addScaledVector(up, dy * s);
    } else {
      orbit.theta += dx * 0.008;
      orbit.phi = Math.min(Math.PI * 0.49, Math.max(0.08, orbit.phi - dy * 0.008));
    }
    placeCamera();
  });
  const end = () => { drag = null; el.classList.remove("dragging"); };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (walk.on) return;
    orbit.radius = Math.min(250, Math.max(3, orbit.radius * (e.deltaY > 0 ? 1.1 : 0.9)));
    placeCamera();
  }, { passive: false });
}

/* ============================================================
   5. THE ANIMATION LOOP
   ============================================================ */

function loop() {
  requestAnimationFrame(loop);
  if (!renderer || !host || !host.isConnected || host.offsetParent === null) return;
  const dt = Math.min(0.1, clock.getDelta());
  const t = clock.elapsedTime;
  const moving = animated.length || flickers.length || autoSpin || walk.on;
  if (walk.on) { const steps = Math.ceil(dt / 0.034); for (let i = 0; i < steps; i++) stepWalk(dt / steps); }
  else if (autoSpin) { orbit.theta += 0.004; placeCamera(); }
  if (moving) {
    for (const a of animated) {
      const f = Math.floor(t * a.fps) % a.frames;
      a.tex.offset.y = 1 - (f + 1) / a.frames;
    }
    for (const s of flickers) {
      const k = 0.85 + 0.12 * Math.sin(t * 11 + s.seed) + 0.06 * Math.sin(t * 23 + s.seed * 3);
      s.sprite.scale.setScalar(s.base * k);
      if (s.light) s.light.intensity = s.lightBase * (0.85 + 0.15 * Math.sin(t * 9 + s.seed));
    }
    needsRender = true;
  }
  if (needsRender) { renderer.render(scene, camera); needsRender = false; }
}

/* ============================================================
   6. SETTING UP
   ============================================================ */

function mount(container) {
  if (renderer) { container.appendChild(renderer.domElement); host = container; resize(); return; }
  host = container;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  } catch (err) {
    console.warn("3D is not available:", err);
    renderer = null;
    const note = document.createElement("div");
    note.className = "view3d-error";
    note.textContent = "🙈 Your computer's graphics couldn't start the 3D view. Updating your graphics driver usually fixes this.";
    if (!container.querySelector(".view3d-error")) container.append(note); // (keep the walk-mode bits that live in here)
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45, 1, 0.1, 800);
  hemi = new THREE.HemisphereLight("#ffffff", "#a8c7a0", 1.6);
  sun = new THREE.DirectionalLight("#fff4dc", 1.9); sun.position.set(20, 40, 12);
  fill = new THREE.DirectionalLight("#cfe4ff", 0.6); fill.position.set(-20, 10, -25);
  scene.add(hemi, sun, fill);
  applySky();

  setupMouse(renderer.domElement);
  new ResizeObserver(resize).observe(container);
  resize(); placeCamera(); loop();
}

function applySky() {
  if (!scene) return;
  if (night) {
    scene.background = new THREE.Color("#0b1330");
    scene.fog = new THREE.Fog("#0b1330", 90, 260);
    hemi.color.set("#5a6cb0"); hemi.groundColor.set("#1a2030"); hemi.intensity = 0.35;
    sun.color.set("#9fb4ff"); sun.intensity = 0.25; fill.intensity = 0.05;
    if (groundGroup) groundGroup.children[2].material.opacity = 0.18;
  } else {
    // the sky matches the color theme you picked
    const css = getComputedStyle(document.documentElement);
    const skyColor = css.getPropertyValue("--sky3d").trim() || "#dff0ff";
    scene.background = new THREE.Color(skyColor);
    scene.fog = new THREE.Fog(skyColor, 120, 320);
    hemi.color.set("#ffffff"); hemi.groundColor.set("#a8c7a0"); hemi.intensity = 1.6;
    sun.color.set("#fff4dc"); sun.intensity = 1.9; fill.intensity = 0.6;
    if (groundGroup) groundGroup.children[2].material.opacity = 0.55;
  }
  needsRender = true;
}

function resize() {
  if (!renderer || !host) return;
  const w = Math.max(50, host.clientWidth), h = Math.max(50, host.clientHeight);
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = w + "px";
  renderer.domElement.style.height = h + "px";
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  needsRender = true;
}

function clearGroup(g) {
  if (!g) return;
  scene.remove(g);
  g.traverse((o) => {
    if (o.isInstancedMesh) { o.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); }
    if (o.isSprite) o.material.dispose();
  });
}

// The green grass the build sits on. "holes" is the Ground layer's grid:
// wherever it has a block, the grass is left out, so that block shows.
function makeGround(n, holes = null) {
  if (groundGroup) { scene.remove(groundGroup); groundGroup.traverse((o) => { o.geometry && o.geometry.dispose(); o.material && o.material.dispose(); }); }
  groundGroup = new THREE.Group();
  const pad = 2;
  const grass = getComputedStyle(document.documentElement).getPropertyValue("--ground3d").trim() || "#8fd16a";
  const grassMat = new THREE.MeshLambertMaterial({ color: grass });
  let base;
  if (!holes) {
    base = new THREE.Mesh(new THREE.BoxGeometry(n + pad * 2, 0.4, n + pad * 2), grassMat);
    base.position.y = -0.2;
  } else {
    // one little grass tile per square that's still grass, plus a border
    const tiles = [];
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) if (!holes[z][x]) tiles.push([x - n / 2 + 0.5, z - n / 2 + 0.5]);
    base = new THREE.Group();
    const tileGeo = new THREE.BoxGeometry(1, 1, 1);
    const inst = new THREE.InstancedMesh(tileGeo, grassMat, Math.max(1, tiles.length));
    const m = new THREE.Matrix4();
    tiles.forEach(([x, z], i) => inst.setMatrixAt(i, m.makeTranslation(x, -0.5, z)));
    inst.count = tiles.length;
    base.add(inst);
    const w = n + pad * 2;
    for (const [sx, sz, px, pz] of [[w, pad, 0, -(n / 2 + pad / 2)], [w, pad, 0, n / 2 + pad / 2], [pad, n, -(n / 2 + pad / 2), 0], [pad, n, n / 2 + pad / 2, 0]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(sx, 1, sz), grassMat); b.position.set(px, -0.5, pz); base.add(b);
    }
  }
  const dirt = new THREE.Mesh(new THREE.BoxGeometry(n + pad * 2, 0.6, n + pad * 2), new THREE.MeshLambertMaterial({ color: "#b07a4a" }));
  dirt.position.y = holes ? -1.3 : -0.7;
  const grid = new THREE.GridHelper(n, n, "#5fae47", "#78bf5a");
  grid.position.y = 0.01; grid.material.transparent = true; grid.material.opacity = 0.55;
  groundGroup.add(base, dirt, grid);
  scene.add(groundGroup);
  applySky();
}

/* ============================================================
   7. TURNING YOUR LAYERS INTO 3D BLOCKS
   ============================================================ */

const FACING_ANGLE = { n: 0, e: -Math.PI / 2, s: Math.PI, w: Math.PI / 2 };
const FLAME = { torch: [0.62, 0.32], lantern: [0.25, 0.45], campfire: [0.35, 0.7], fire: [0.3, 0.8] };

function fallbackDef(name) {
  return { name, color: "#b8b8c8", shape: "cube", render: "solid", light: 0 };
}

/**
 * Redraws the 3D build.
 * build   - the build from app.js
 * active  - the layer you're painting (0 = Layer 1)
 * options - { upToActive: only show layers up to that one }
 */
function update(build, active, options = {}) {
  if (!renderer) return;
  const n = build.gridSize;
  const upTo = options.upToActive ? active : build.layers.length - 1;
  const texV = window.Textures ? Textures.version + (Textures.enabled ? "on" : "off") : "";
  // "rev" goes up by one every time the build changes, so we know
  // when there's something new to draw without comparing every block.
  const key = JSON.stringify([build.id, options.rev, n, active, upTo, night, texV, build.layers.length]);
  if (key === lastKey) return;
  lastKey = key;

  clearGroup(buildGroup);
  for (const L of pointLights) scene.remove(L);
  pointLights = []; flickers = []; animated = [];
  matCache.clear();
  buildGroup = new THREE.Group();

  // Which layers are showing
  const shown = build.layers.map((l, y) => l.visible && y <= upTo);
  const at = (x, y, z) => (x < 0 || z < 0 || x >= n || z >= n || y < 0 || y >= build.layers.length || !shown[y]) ? null : build.layers[y].cells[z][x];
  const defOf = (v) => { const p = parseCell(v); return p ? Blocks.get(p.name) || fallbackDef(p.name) : null; };
  const solidFull = (v) => { const d = v && defOf(v); return !!d && shapeOf(d).full && d.render === "solid"; };

  // With a 🌱 Ground layer, Layer 1 of the list is the ground itself, so
  // everything is drawn one block lower and the ground fills the grass.
  const yOff = build.ground ? -1 : 0;
  world = { n, build, shown, at, yOff };
  const groups = new Map();   // "block|shape" -> { def, geoKey, matrices[] }
  const lights = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const euler = new THREE.Euler();
  let topY = 0;

  for (let y = 0; y < build.layers.length; y++) {
    if (!shown[y]) continue;
    const cells = build.layers[y].cells;
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const v = cells[z][x];
      if (!v) continue;
      topY = Math.max(topY, y + 1 + yOff);
      const p = parseCell(v), def = Blocks.get(p.name) || fallbackDef(p.name), sh = shapeOf(def);

      // Skip blocks you can't see (buried on all 6 sides)
      if (sh.full && def.render === "solid" && !def.light && solidFull(at(x + 1, y, z)) && solidFull(at(x - 1, y, z)) &&
          solidFull(at(x, y + 1, z)) && solidFull(at(x, y - 1, z)) && solidFull(at(x, y, z + 1)) && solidFull(at(x, y, z - 1))) continue;

      let geoKey = def.shape, ry = 0, rx = 0, rz = 0, variant = "", extraTop = false;
      const conn = () => ["n", "e", "s", "w"].filter((d) => connectsTo(def,
        cellName(d === "n" ? at(x, y, z - 1) : d === "s" ? at(x, y, z + 1) : d === "e" ? at(x + 1, y, z) : at(x - 1, y, z)))).join("");
      switch (def.shape) {
        case "slab": geoKey = "slab:" + p.h; break;
        case "stairs":
          geoKey = "stairs:" + (p.h === "t" ? "t" : "b") + ":" + stairShape(p, (dx, dz) => at(x + dx, y, z + dz));
          ry = FACING_ANGLE[p.f]; break;
        case "fence": case "wall": geoKey = def.shape + ":" + conn(); break;
        case "pane": geoKey = (isBars(def) ? "bars:" : "pane:") + conn(); break;
        case "lantern": geoKey = "lantern:" + (lanternHangs(p, at(x, y - 1, z), at(x, y + 1, z)) ? "h" : "s"); break;
        case "rail": {
          const rs = railShape(p, (dx, dy, dz) => at(x + dx, y + dy, z + dz), def);
          if (rs.startsWith("ascending_")) { geoKey = "rail:up"; ry = FACING_ANGLE[rs.split("_")[1][0]]; }
          else if (rs === "north_south" || rs === "east_west") { geoKey = "rail:flat"; ry = rs === "east_west" ? FACING_ANGLE.e : 0; }
          else { geoKey = "rail:curve"; ry = { south_east: 0, south_west: -Math.PI / 2, north_west: Math.PI, north_east: Math.PI / 2 }[rs]; }
          break;
        }
        case "trapdoor": geoKey = "trapdoor:" + (p.o ? "o" : p.h); if (p.o) ry = FACING_ANGLE[p.f]; break;
        case "gate": geoKey = "gate:" + (p.o ? "o" : "c"); ry = FACING_ANGLE[p.f]; break;
        case "door": {
          // Doors are 2 blocks tall. Count the same door stacked below us to
          // know if we're the bottom half or the top half.
          geoKey = "door:" + (p.o ? "o" : "c"); ry = FACING_ANGLE[p.f];
          let k = 0; while (cellName(at(x, y - 1 - k, z)) === p.name) k++;
          if (k % 2 === 1) variant = "upper";
          // A bottom half with nothing above it: draw the top half for you,
          // just like Minecraft does when you place a door
          else if (!at(x, y + 1, z) && cellName(at(x, y + 1, z)) !== p.name) extraTop = true;
          break;
        }
        case "liquid": geoKey = "liquid:" + (cellName(at(x, y + 1, z)) === p.name ? "full" : "low"); break;
        case "model": {
          // Which way it points, with the model and turn the mod picked
          // for that direction (like Minecraft's own blockstate files)
          const o = def.orient;
          if (o) {
            const want = o.kind === "axis" ? p.a : p.f;
            const v = o.map[want] || o.map[o.kind === "axis" ? "y" : "n"] || Object.values(o.map)[0];
            geoKey = "model:" + v.m; rx = (-v.x * Math.PI) / 180; ry = (-v.y * Math.PI) / 180;
          } else { geoKey = "model:0"; ry = def.facingY ? -((def.facingY[p.f] || 0) * Math.PI) / 180 : 0; }
          break;
        }
        default:
          if (sh.facing) ry = FACING_ANGLE[p.f];
          if (sh.axis) { if (p.a === "x") rz = -Math.PI / 2; else if (p.a === "z") rx = Math.PI / 2; }
      }
      const gk = def.name + "|" + geoKey + "|" + variant;
      if (!groups.has(gk)) groups.set(gk, { def, geoKey, variant, list: [] });
      euler.set(rx, ry, rz, "YXZ");
      q.setFromEuler(euler);
      pos.set(x - n / 2 + 0.5, y + 0.5 + yOff, z - n / 2 + 0.5);
      groups.get(gk).list.push(m4.compose(pos, q, one).clone());
      if (extraTop) {
        const tk = def.name + "|" + geoKey + "|upper";
        if (!groups.has(tk)) groups.set(tk, { def, geoKey, variant: "upper", list: [] });
        pos.y += 1; topY = Math.max(topY, y + 2 + yOff);
        groups.get(tk).list.push(m4.compose(pos, q, one).clone());
        pos.y -= 1;
      }

      // A campfire also gets a little fire on top
      if (def.shape === "campfire") {
        const fk = (/soul/.test(def.id || "") ? "Soul Fire" : "Fire") + "|fireplane";
        const fd = Blocks.get(fk.split("|")[0]);
        if (fd) {
          if (!groups.has(fk)) groups.set(fk, { def: fd, geoKey: "fireplane", list: [] });
          groups.get(fk).list.push(new THREE.Matrix4().makeTranslation(pos.x, pos.y + 0.12, pos.z));
        }
      }
      if (def.light > 0) lights.push({ x: pos.x, y: pos.y, z: pos.z, def });
    }
  }

  // One InstancedMesh per block + shape: many copies, drawn in one go
  for (const g of groups.values()) {
    const geo = g.geoKey.startsWith("model:") ? modelGeometry(g.def, Number(g.geoKey.split(":")[1]) || 0) : shapeGeometry(g.geoKey);
    const mats = blockMaterials(g.def, g.variant);
    const mesh = new THREE.InstancedMesh(geo, mats.length === 1 ? mats[0] : mats, g.list.length);
    g.list.forEach((mm, i) => mesh.setMatrixAt(i, mm));
    if (g.def.render === "water" || g.def.render === "glass" || g.def.shape === "fire" || g.geoKey === "fireplane") mesh.renderOrder = 2;
    buildGroup.add(mesh);
  }

  // Glowing flames and halos. At night, the brightest ones get real light.
  const lightColor = (d) => /soul/.test(d.id || d.name) ? "#6fe8ff" : d.render === "lava" ? "#ff7a2a" : d.shape === "fire" || d.shape === "campfire" || d.shape === "torch" || d.shape === "lantern" ? "#ffb54a" : d.color;
  const step = Math.max(1, Math.ceil(lights.length / 10));
  lights.forEach((L, i) => {
    const flame = FLAME[L.def.shape];
    const isLiquid = L.def.render === "lava";
    if (!flame && !night) return;
    if (isLiquid && !night) return;
    const mat = new THREE.SpriteMaterial({ map: glow(), color: lightColor(L.def), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: night ? 0.85 : 0.9 });
    const s = new THREE.Sprite(mat);
    const [dy, size] = flame || [0, 0.9];
    s.position.set(L.x, L.y - 0.5 + dy + (flame ? 0 : 0.5), L.z);
    const base = night ? (flame ? size * 2.6 : 1.8) : size;
    s.scale.setScalar(base);
    buildGroup.add(s);
    const fl = { sprite: s, base, seed: i * 1.7 };
    if (night && i % step === 0 && pointLights.length < 10) {
      const pl = new THREE.PointLight(lightColor(L.def), 2.2 * (L.def.light / 15), 9, 1.6);
      pl.position.set(L.x, L.y + 0.3, L.z);
      scene.add(pl); pointLights.push(pl);
      fl.light = pl; fl.lightBase = pl.intensity;
    }
    if (flame) flickers.push(fl);
  });
  scene.add(buildGroup);

  // The yellow frame shows which layer you're painting on
  if (layerFrame) { scene.remove(layerFrame); layerFrame.geometry.dispose(); layerFrame.material.dispose(); }
  layerFrame = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(n + 0.06, 1.02, n + 0.06)),
    new THREE.LineBasicMaterial({ color: "#ffb800", transparent: true, opacity: 0.9 })
  );
  layerFrame.position.y = active + 0.5 + yOff;
  layerFrame.visible = !walk.on;
  scene.add(layerFrame);

  // The grass has holes where the Ground layer has blocks
  const groundKey = build.ground && shown[0] ? build.layers[0].cells.map((row) => row.map((v) => (v ? 1 : 0)).join("")).join("|") : "";
  if (n !== lastSize || groundKey !== lastGroundKey) {
    const sizeChanged = n !== lastSize;
    lastSize = n; lastGroundKey = groundKey;
    makeGround(n, build.ground && shown[0] ? build.layers[0].cells : null);
    if (!sizeChanged) { needsRender = true; return; }
    const h = Math.max(4, Math.min(topY, n));
    defaultView = { radius: Math.max(n, h) * 1.55 + 6, y: Math.min(h, 12) / 2 };
    resetView();
  }
  needsRender = true;
}

function resetView() {
  orbit.theta = Math.PI * 0.25; orbit.phi = Math.PI * 0.32;
  orbit.radius = defaultView.radius;
  orbit.target.set(0, defaultView.y, 0);
  if (camera) placeCamera();
}

function setAutoSpin(on) { autoSpin = !!on; needsRender = true; }
function setNight(on) { night = !!on; applySky(); lastKey = ""; }

// A picture of the 3D view, without the yellow "which layer" frame
function snapshot() {
  if (!renderer) return null;
  const was = layerFrame && layerFrame.visible;
  if (layerFrame) layerFrame.visible = false;
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL("image/png");
  if (layerFrame) layerFrame.visible = was;
  needsRender = true;
  return url;
}

// Forget everything we remembered, so the next draw starts fresh.
// Called when you open a different build or change textures.
function forget(resetCamera = false) {
  lastKey = "";
  if (resetCamera) lastSize = -1;
  lastGroundKey = "x";
  for (const v of texCache.values()) if (v) v.tex.dispose();
  texCache.clear();
  for (const [k, g] of geoCache) if (k.startsWith("model:")) { g.dispose(); geoCache.delete(k); }
}

// Points the camera exactly (used by tests and future "front/side/top" buttons)
function setView({ theta, phi, radius, y } = {}) {
  if (theta != null) orbit.theta = theta;
  if (phi != null) orbit.phi = phi;
  if (radius != null) orbit.radius = radius;
  if (y != null) orbit.target.set(0, y, 0);
  if (camera) placeCamera();
}


/* ============================================================
   8. WALK MODE: explore your build in first person
   You're a little 1.8-block-tall person. Solid blocks stop you,
   you can step up stairs and slabs, and doors let you through.
   ============================================================ */

const walk = { on: false, yaw: 0, pitch: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), onGround: false, fly: false, keys: {}, onExit: null, onLock: null };
const W_HALF = 0.3, W_HEIGHT = 1.8, W_EYE = 1.62, STEP = 0.6;

// Which parts of a block you bump into. Boxes are 0..1 inside the block.
function rotBox(b, f) {
  const pts = [[b[0], b[2]], [b[3], b[5]]].map(([x, z]) =>
    f === "e" ? [1 - z, x] : f === "s" ? [1 - x, 1 - z] : f === "w" ? [z, 1 - x] : [x, z]);
  return [Math.min(pts[0][0], pts[1][0]), b[1], Math.min(pts[0][1], pts[1][1]), Math.max(pts[0][0], pts[1][0]), b[4], Math.max(pts[0][1], pts[1][1])];
}
function solidBoxes(v, x, y, z) {
  const p = parseCell(v), def = Blocks.get(p.name) || { shape: "cube" };
  switch (def.shape) {
    case "door": case "cross": case "fire": case "torch": case "liquid": case "carpet": case "lantern":
    case "ladder": case "gate": case "rod": case "thinrod": case "pipe": case "cog": case "bigcog": return [];
    case "slab": return [p.h === "t" ? [0, 0.5, 0, 1, 1, 1] : p.h === "d" ? [0, 0, 0, 1, 1, 1] : [0, 0, 0, 1, 0.5, 1]];
    case "stairs": {
      const sh = world ? stairShape(p, (dx, dz) => world.at(x + dx, y, z + dz)) : "straight";
      const [y0, y1] = p.h === "t" ? [0, 0.5] : [0.5, 1];
      const out = [p.h === "t" ? [0, 0.5, 0, 1, 1, 1] : [0, 0, 0, 1, 0.5, 1]];
      if (sh === "outer_left") out.push(rotBox([0, y0, 0, 0.5, y1, 0.5], p.f));
      else if (sh === "outer_right") out.push(rotBox([0.5, y0, 0, 1, y1, 0.5], p.f));
      else {
        out.push(rotBox([0, y0, 0, 1, y1, 0.5], p.f));
        if (sh === "inner_left") out.push(rotBox([0, y0, 0.5, 0.5, y1, 1], p.f));
        if (sh === "inner_right") out.push(rotBox([0.5, y0, 0.5, 1, y1, 1], p.f));
      }
      return out;
    }
    case "rail": return [];
    case "path": return [[0, 0, 0, 1, 0.9375, 1]];
    case "trapdoor": return p.o ? [] : [p.h === "t" ? [0, 0.8125, 0, 1, 1, 1] : [0, 0, 0, 1, 0.1875, 1]];
    case "campfire": return [[0, 0, 0, 1, 0.44, 1]];
    case "fence": case "wall": return [[0.25, 0, 0.25, 0.75, 1.5, 0.75]];
    default: return [[0, 0, 0, 1, 1, 1]];
  }
}

function hits(px, py, pz) {
  if (!world) return null;
  const { n, at } = world, o = n / 2;
  const x0 = Math.floor(px - W_HALF + o), x1 = Math.floor(px + W_HALF + o);
  const z0 = Math.floor(pz - W_HALF + o), z1 = Math.floor(pz + W_HALF + o);
  const yo = world.yOff || 0;
  const y0 = Math.floor(py) - 1 - yo, y1 = Math.floor(py + W_HEIGHT) - yo;
  let top = -Infinity, bottom = Infinity, hit = false;
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const v = at(x, y, z);
    if (!v) continue;
    for (const b of solidBoxes(v, x, y, z)) {
      const bx0 = x - o + b[0], bx1 = x - o + b[3], by0 = y + yo + b[1], by1 = y + yo + b[4], bz0 = z - o + b[2], bz1 = z - o + b[5];
      if (px + W_HALF > bx0 && px - W_HALF < bx1 && pz + W_HALF > bz0 && pz - W_HALF < bz1 && py + W_HEIGHT > by0 && py < by1) {
        hit = true; top = Math.max(top, by1); bottom = Math.min(bottom, by0);
      }
    }
  }
  return hit ? { top, bottom } : null;
}

function moveAxis(axis, d) {
  if (!d) return;
  const P = walk.pos;
  P[axis] += d;
  let h = hits(P.x, P.y, P.z);
  if (!h) return;
  if (axis === "y") {
    if (d < 0) { P.y = h.top; walk.onGround = true; } else P.y = h.bottom - W_HEIGHT;
    walk.vel.y = 0;
    return;
  }
  // Bumped into something: can we step up onto it? (stairs, slabs)
  if (!walk.fly && h.top - P.y <= STEP + 0.001) {
    const oldY = P.y;
    P.y = h.top + 0.001;
    if (!hits(P.x, P.y, P.z)) return;
    P.y = oldY;
  }
  P[axis] -= d;
}

function stepWalk(dt) {
  const k = walk.keys;
  const fwd = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
  const side = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
  const run = !walk.fly && (k.ShiftLeft || k.ShiftRight);
  const speed = walk.fly ? 9 : run ? 6.5 : 4.3;
  const sy = Math.sin(walk.yaw), cy = Math.cos(walk.yaw);
  let wx = -sy * fwd + cy * side, wz = -cy * fwd - sy * side;
  const len = Math.hypot(wx, wz) || 1;
  wx = (wx / len) * speed * (fwd || side ? 1 : 0); wz = (wz / len) * speed * (fwd || side ? 1 : 0);
  const blend = Math.min(1, dt * (walk.onGround || walk.fly ? 14 : 4));
  walk.vel.x += (wx - walk.vel.x) * blend;
  walk.vel.z += (wz - walk.vel.z) * blend;
  if (walk.fly) {
    walk.vel.y = ((k.Space ? 1 : 0) - (k.ShiftLeft || k.ShiftRight || k.KeyC ? 1 : 0)) * 7;
  } else {
    walk.vel.y -= 28 * dt;
    if (k.Space && walk.onGround) walk.vel.y = 8.6;
  }
  walk.onGround = false;
  moveAxis("x", walk.vel.x * dt);
  moveAxis("z", walk.vel.z * dt);
  moveAxis("y", walk.vel.y * dt);
  // The ground, and an invisible fence around the edge of the grass
  if (walk.pos.y <= 0) { walk.pos.y = 0; walk.vel.y = Math.max(0, walk.vel.y); walk.onGround = true; }
  const lim = (world ? world.n / 2 : 8) + 12;
  walk.pos.x = Math.max(-lim, Math.min(lim, walk.pos.x));
  walk.pos.z = Math.max(-lim, Math.min(lim, walk.pos.z));
  walk.pos.y = Math.min(walk.pos.y, 200);
  camera.position.set(walk.pos.x, walk.pos.y + W_EYE, walk.pos.z);
  camera.rotation.set(walk.pitch, walk.yaw, 0, "YXZ");
  needsRender = true;
}

function onWalkMouse(e) {
  if (!walk.on) return;
  const locked = document.pointerLockElement === renderer.domElement;
  // Backup: if the mouse can't be locked, holding the left button and dragging looks around
  if (!locked && !(e.buttons & 1 && e.target === renderer.domElement)) return;
  walk.yaw -= e.movementX * 0.0024;
  walk.pitch = Math.max(-1.5, Math.min(1.5, walk.pitch - e.movementY * 0.0024));
}
function onWalkKey(e) {
  if (!walk.on) return;
  const down = e.type === "keydown";
  if (e.code === "Escape") { if (down) stopWalk(); return; }
  walk.keys[e.code] = down;
  if (down && e.code === "KeyF" && !e.repeat) { walk.fly = !walk.fly; walk.vel.y = 0; }
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD", "KeyF", "KeyE", "KeyB", "KeyR", "KeyT", "KeyI", "Digit3"].includes(e.code)) e.preventDefault();
  e.stopImmediatePropagation(); // keep the planner's own shortcuts quiet while walking
}
function lockPointer() {
  try { const r = renderer.domElement.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {}
}
function onLockChange() {
  const locked = document.pointerLockElement === renderer.domElement;
  if (walk.onLock) walk.onLock(locked);
  if (locked) walk.wasLocked = true;
  // Pressing Esc lets go of the mouse. That means "I'm done walking."
  else if (walk.wasLocked && walk.on) stopWalk();
}

function startWalk({ onExit, onLock } = {}) {
  if (!renderer || walk.on) return;
  const n = world ? world.n : 16;
  Object.assign(walk, { on: true, onExit, onLock, keys: {}, fly: false, yaw: 0, pitch: -0.08, wasLocked: false });
  // Start outside, right in front of a door if the build has one
  const spot = findStart(n);
  walk.pos.set(spot.x, 0, spot.z);
  walk.yaw = spot.yaw;
  walk.vel.set(0, 0, 0);
  let tries = 0;
  while (hits(walk.pos.x, walk.pos.y, walk.pos.z) && tries++ < 80) walk.pos.y += 1;
  camera.fov = 75; camera.updateProjectionMatrix();
  if (layerFrame) layerFrame.visible = false;
  autoSpinBefore = autoSpin; autoSpin = false;
  document.addEventListener("mousemove", onWalkMouse);
  document.addEventListener("pointerlockchange", onLockChange);
  window.addEventListener("keydown", onWalkKey, true);
  window.addEventListener("keyup", onWalkKey, true);
  lockPointer();
}
let autoSpinBefore = false;

// Right-click in walk mode: open or close the door/trapdoor/gate you're looking at
const ray = new THREE.Raycaster();
function useBlockInFront() {
  if (!world || !window.toggleOpenAt) return;
  // Walk forward along where you're looking, a little at a time, and
  // use the first door/trapdoor/gate we find (up to about 5 blocks away)
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  const pos = camera.position.clone(), n = world.n;
  let last = "";
  for (let d = 0; d < 5.5; d += 0.05) {
    const pt = pos.clone().addScaledVector(dir, d);
    const x = Math.floor(pt.x + n / 2), y = Math.floor(pt.y) - (world.yOff || 0), z = Math.floor(pt.z + n / 2);
    const key = x + "," + y + "," + z;
    if (key === last) continue;
    last = key;
    const v = world.at(x, y, z);
    if (!v) continue;
    const def = Blocks.get(parseCell(v).name);
    if (def && shapeOf(def).open) { window.toggleOpenAt(y, z, x, true); return; }
    if (def && shapeOf(def).full) return; // a wall is in the way
  }
}

// Finds a door on the lowest floor and stands you outside it, facing in.
// No door? You start in front of the south side.
function findStart(n) {
  const o = n / 2, fallback = { x: 0.5, z: o + 4, yaw: 0 };
  if (!world) return fallback;
  const { build, at } = world;
  let minX = n, maxX = -1, minZ = n, maxZ = -1, door = null;
  for (let y = 0; y < build.layers.length; y++) for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const v = at(x, y, z);
    if (!v) continue;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    if (!door && (Blocks.get(parseCell(v).name) || {}).shape === "door") door = { x, z };
  }
  if (!door) return fallback;
  // Which edge of the build is this door closest to? That way is outside.
  const options = [
    { d: maxZ - door.z, dx: 0, dz: 1, yaw: 0 },          // south: walk north to go in
    { d: door.z - minZ, dx: 0, dz: -1, yaw: Math.PI },   // north
    { d: maxX - door.x, dx: 1, dz: 0, yaw: Math.PI / 2 },  // east
    { d: door.x - minX, dx: -1, dz: 0, yaw: -Math.PI / 2 }, // west
  ].sort((a, b) => a.d - b.d)[0];
  const away = options.d + 4;
  return { x: door.x - o + 0.5 + options.dx * away, z: door.z - o + 0.5 + options.dz * away, yaw: options.yaw };
}

function stopWalk() {
  if (!walk.on) return;
  walk.on = false; walk.keys = {};
  document.removeEventListener("mousemove", onWalkMouse);
  document.removeEventListener("pointerlockchange", onLockChange);
  window.removeEventListener("keydown", onWalkKey, true);
  window.removeEventListener("keyup", onWalkKey, true);
  if (document.pointerLockElement) document.exitPointerLock();
  camera.fov = 45; camera.updateProjectionMatrix();
  if (layerFrame) layerFrame.visible = true;
  autoSpin = autoSpinBefore;
  placeCamera();
  const cb = walk.onExit; walk.onExit = null;
  if (cb) cb();
}

// The color theme changed: repaint the sky and grass
function themeChanged() {
  if (!scene) return;
  const grass = getComputedStyle(document.documentElement).getPropertyValue("--ground3d").trim() || "#8fd16a";
  if (groundGroup) groundGroup.children[0].traverse((o) => { if (o.material && o.material.color) o.material.color.set(grass); });
  applySky();
}

window.Viewer3D = { isReady: () => !!renderer, themeChanged, mount, update, resize, resetView, setAutoSpin, setNight, snapshot, forget, setView, startWalk, stopWalk, isWalking: () => walk.on, walkInfo: () => ({ x: walk.pos.x, y: walk.pos.y, z: walk.pos.z, fly: walk.fly }), walkTo: (x, z, yaw) => { walk.pos.set(x, 0, z); walk.yaw = yaw; walk.vel.set(0, 0, 0); } };
window.dispatchEvent(new Event("viewer3d-ready"));
