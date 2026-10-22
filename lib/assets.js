// ============================================================
//  Blockprint  -  lib/assets.js
//  Reads block pictures (textures) and block shapes (models)
//  out of Minecraft's game file, texture packs and mod .jars.
//
//  How Minecraft finds a block's look:
//    blockstates/oak_stairs.json  says which MODEL to use
//    models/block/oak_stairs.json says which TEXTURES go where
//                                 (and may borrow from a
//                                 "parent" model, like a family tree)
//    textures/block/oak_planks.png is the actual picture
//
//  Nothing here ever leaves your computer. The pictures are
//  saved in Blockprint's own settings folder, just for you.
// ============================================================

const path = require("path");
const fs = require("fs");
const { openZip } = require("./zip");

const withNs = (ref) => (ref.includes(":") ? ref : "minecraft:" + ref);
const toPath = (ref, folder, ext) => { const [ns, p] = withNs(ref).split(":"); return `assets/${ns}/${folder}/${p}${ext}`; };

// Known Minecraft parent models tell us the block's shape
const PARENT_SHAPES = [
  [/block\/(inner_|outer_)?stairs$/, "stairs"], [/block\/slab(_top)?$/, "slab"],
  [/block\/(tinted_)?cross$|flower_pot_cross|crop$/, "cross"], [/fence_post$/, "fence"],
  [/template_wall_post$/, "wall"], [/template_glass_pane_post$|pane_post/, "pane"],
  [/door_bottom/, "door"], [/trapdoor_bottom|trapdoor_top/, "trapdoor"], [/block\/carpet$/, "carpet"],
  [/cube_column(_horizontal)?$/, "pillar"], [/template_torch$|torch$/, "torch"], [/lantern/, "lantern"],
  [/orientable(_with_bottom)?$/, "facecube"], [/template_fence_gate/, "gate"], [/template_campfire/, "campfire"],
  [/block\/leaves$/, "cube"], [/block\/(cube|cube_all|cube_bottom_top|cube_mirrored_all|cube_directional|block)$/, "cube"],
];

function makeResolver(zips) {
  const cache = new Map();
  const readJSON = (p) => { for (const z of zips) { const j = z.readJSON(p); if (j) return j; } return null; };
  const readFile = (p) => { for (const z of zips) { const b = z.read(p); if (b) return b; } return null; };

  // Follows a model up its family tree, gathering textures and shape
  function model(ref, depth = 0) {
    ref = withNs(ref);
    if (cache.has(ref)) return cache.get(ref);
    const out = { textures: {}, elements: null, chain: [ref], ownElements: false, elementsFrom: null };
    if (depth > 12) return out;
    const j = readJSON(toPath(ref, "models", ".json"));
    if (j) {
      if (j.parent) {
        const parent = model(j.parent, depth + 1);
        Object.assign(out.textures, parent.textures);
        out.elements = parent.elements;
        out.elementsFrom = parent.elementsFrom;
        out.chain = [ref, ...parent.chain];
      }
      Object.assign(out.textures, j.textures || {});
      if (j.elements) { out.elements = j.elements; out.ownElements = true; out.elementsFrom = ref; }
    }
    cache.set(ref, out);
    return out;
  }

  // "#side" means "use whatever 'side' is set to"
  function resolveTex(textures, v, n = 0) {
    if (!v || n > 10) return null;
    if (v.startsWith("#")) return resolveTex(textures, textures[v.slice(1)], n + 1);
    return withNs(v);
  }

  // Reads a blockstate file. Besides the plain (north-facing) model, it
  // finds the model for EVERY direction the block can point: north,
  // east, south, west, up and down (or, for things like shafts and
  // cogwheels, which way they lie: x, y or z). Many Create blocks use a
  // different model on a wall than on the floor (funnels do), so each
  // direction keeps its own model and turn.
  const FACE_WORD = { north: "n", east: "e", south: "s", west: "w", up: "u", down: "d" };
  // How "unusual" a variant is. We want the everyday version of each
  // direction: not powered, not open, not lit, not the top half...
  const oddness = (props) => Object.entries(props).reduce((n, [k, v]) =>
    n + (v === "true" ? (k === "waterlogged" ? 1 : 2) : 0) + (/^(top|upper|head|on|double|tip)$/.test(v) ? 3 : 0), 0);
  function blockstateModel(ns, name) {
    const bs = readJSON(`assets/${ns}/blockstates/${name}.json`);
    if (!bs) return null;
    const first = (v) => (Array.isArray(v) ? v[0] : v);
    let chosen = null, facingY = null, orient = null;
    if (bs.variants) {
      const entries = Object.keys(bs.variants).map((k) => ({
        key: k, v: first(bs.variants[k]),
        props: Object.fromEntries(k.split(",").filter(Boolean).map((kv) => kv.split("="))),
      }));
      entries.forEach((e) => (e.odd = oddness(e.props)));
      const best = (list) => list.slice().sort((a, b) => a.odd - b.odd)[0];
      // Which property turns the block? facing, horizontal_facing or axis
      const turnProp = ["facing", "horizontal_facing"].find((p) => entries.some((e) => FACE_WORD[e.props[p]])) ||
        (entries.some((e) => /^[xyz]$/.test(e.props.axis || "")) ? "axis" : null);
      if (turnProp) {
        orient = { kind: turnProp === "axis" ? "axis" : "facing", map: {} };
        for (const e of entries) {
          const val = turnProp === "axis" ? e.props.axis : FACE_WORD[e.props[turnProp]];
          if (!val) continue;
          const cur = orient.map[val];
          if (!cur || e.odd < cur.odd) orient.map[val] = { ref: e.v.model, x: e.v.x || 0, y: e.v.y || 0, odd: e.odd };
        }
        const home = orient.kind === "axis" ? orient.map.y || Object.values(orient.map)[0] : orient.map.n || orient.map.u || Object.values(orient.map)[0];
        chosen = home ? { model: home.ref } : null;
        for (const [k, o] of Object.entries(orient.map)) if ("nesw".includes(k) && k.length === 1) { facingY = facingY || {}; facingY[k] = o.y; }
      }
      if (!chosen) chosen = (entries.find((e) => e.key === "") || best(entries) || {}).v;
    } else if (Array.isArray(bs.multipart)) {
      const part = bs.multipart.find((p) => !p.when) || bs.multipart[0];
      chosen = part && first(part.apply);
    }
    if (!chosen || !chosen.model) return null;
    return { ref: chosen.model, facingY, orient };
  }

  // Create draws some moving parts by code, not in the block's own model
  // (the press's head, the mixer's whisk, the fan's blades). We add the
  // resting version of those parts so the machine looks complete.
  const EXTRA_PARTS = {
    "create:mechanical_press": ["create:block/mechanical_press/head"],
    "create:mechanical_mixer": ["create:block/mechanical_mixer/head", "create:block/mechanical_mixer/pole"],
    "create:millstone": ["create:block/millstone/inner"],
    "create:encased_fan": ["create:block/encased_fan/propeller"],
    "create:mechanical_bearing": ["create:block/bearing/top"],
    "create:windmill_bearing": ["create:block/bearing/top_wooden"],
  };
  // Keeps a moving part inside its own block (a press head's pole would
  // otherwise poke out of the top)
  function clampToBlock(e) {
    if (e.to[1] <= 16.01 && e.from[1] >= -0.01) return e;
    if (e.from[1] >= 16 || e.to[1] <= 0) return null;
    const lo = Math.max(0, e.from[1]), hi = Math.min(16, e.to[1]), h = e.to[1] - e.from[1];
    const faces = {};
    for (const [d, f] of Object.entries(e.faces || {})) {
      if (!f.uv || d === "up" || d === "down") { faces[d] = f; continue; }
      const [u1, v1, u2, v2] = f.uv, span = v2 - v1;
      faces[d] = { ...f, uv: [u1, v1 + span * ((e.to[1] - hi) / h), u2, v2 - span * ((lo - e.from[1]) / h)] };
    }
    return { ...e, from: [e.from[0], lo, e.from[2]], to: [e.to[0], hi, e.to[2]], faces };
  }

  // Turns a model's boxes into Blockprint's simple format. All the
  // models of one block share one list of pictures (texList).
  function packElements(m, texList, texIndex, fallback) {
    const t = m.textures;
    const idx = (ref) => {
      const k = resolveTex(t, ref) || fallback;
      if (!k) return 0;
      if (!texIndex.has(k)) { texIndex.set(k, texList.length); texList.push(k); }
      return texIndex.get(k);
    };
    return (m.elements || []).slice(0, 160).map((e) => ({
      from: e.from, to: e.to,
      rotation: e.rotation && e.rotation.angle ? { origin: e.rotation.origin, axis: e.rotation.axis, angle: e.rotation.angle } : null,
      faces: Object.fromEntries(Object.entries(e.faces || {}).map(([dir, f]) => [dir, { t: idx(f.texture), uv: f.uv || null, rotation: f.rotation || 0 }])),
    }));
  }
  // A model has its own shape if its boxes come from the mod itself (not
  // from one of Minecraft's ready-made shapes like "cube" or "stairs")
  const customShape = (m) => !!(m.elements && m.elements.length && m.elementsFrom && !m.elementsFrom.startsWith("minecraft:"));

  // Everything we need to know to draw one block
  function describeBlock(ns, name) {
    const bm = blockstateModel(ns, name);
    if (!bm) return null;
    const m = model(bm.ref);
    const t = m.textures, R = (k) => resolveTex(t, t[k]);
    const isDoor = m.chain.some((c) => /door_bottom/.test(c));
    const side = (isDoor && R("bottom")) || R("side") || R("all") || R("texture") || R("wall") || R("pane") || R("cross") || R("plant") ||
      R("torch") || R("lantern") || R("lit_log") || R("log") || R("fire") || R("north") || R("front") || R("particle");
    const top = (isDoor ? side : null) || R("top") || R("end") || R("up") || R("all") || R("texture") || R("cross") || R("plant") || R("particle") || side;
    const bottom = (isDoor ? side : null) || R("bottom") || R("end") || R("down") || top;
    const front = R("front") || side;
    let shape = null;
    // Minecraft's own shapes (stairs, slabs, fences...) are drawn by
    // Blockprint. A mod's own one-of-a-kind shape keeps its little boxes.
    // (A plain "cube" guess is ignored for those: Create's machines all
    // borrow a blank parent called block/block, which isn't really a cube.)
    for (const c of m.chain) { const hit = PARENT_SHAPES.find(([re]) => re.test(c)); if (hit) { shape = hit[1]; break; } }
    if (customShape(m) && ["cube", "facecube", "pillar", "torch", "lantern"].includes(shape)) shape = null;
    const info = { top, bottom, side, front, shape, facingY: bm.facingY };
    if (m.chain.some((c) => /leaves$/.test(c))) info.render = "cutout";
    const extras = EXTRA_PARTS[`${ns}:${name}`] || [];
    if (!shape && ((m.elements && m.elements.length) || extras.length)) {
      const texList = [], texIndex = new Map();
      const build = (ref) => {
        const mm = model(ref);
        let els = packElements(mm, texList, texIndex, side);
        for (const x of extras) els = els.concat(packElements(model(x), texList, texIndex, side).map(clampToBlock).filter(Boolean));
        return els;
      };
      info.shape = "model";
      info.model = { elements: build(bm.ref), textures: texList };
      // every direction, with its own model when it's different
      if (bm.orient && Object.keys(bm.orient.map).length > 1) {
        const models = [info.model.elements], refIdx = new Map([[withNs(bm.ref), 0]]);
        const map = {};
        for (const [k, o] of Object.entries(bm.orient.map)) {
          const r = withNs(o.ref);
          if (!refIdx.has(r)) { refIdx.set(r, models.length); models.push(build(r)); }
          map[k] = { m: refIdx.get(r), x: o.x, y: o.y };
        }
        info.orient = { kind: bm.orient.kind, map };
        info.models = models;
      }
    }
    return info;
  }

  function texturePNG(key) { return key ? readFile(toPath(key, "textures", ".png")) : null; }
  return { describeBlock, texturePNG, readJSON };
}

const dataURL = (buf) => "data:image/png;base64," + buf.toString("base64");

function collectTextures(resolver, keys) {
  const textures = {};
  for (const k of keys) {
    if (!k || textures[k]) continue;
    const png = resolver.texturePNG(k);
    if (png && png.length < 400000) textures[k] = dataURL(png);
  }
  return textures;
}

// ---------- Minecraft's own game file ----------
// Goes up by one when Blockprint starts saving more pictures from the game
// file. Older saves get read again by themselves (see main.js).
const VANILLA_FORMAT = 2;
function loadVanilla(jarPath) {
  const zip = openZip(jarPath);
  const R = makeResolver([zip]);
  const blocks = {}, keys = new Set();
  for (const n of zip.names()) {
    const m = /^assets\/minecraft\/blockstates\/([a-z0-9_]+)\.json$/.exec(n);
    if (!m) continue;
    const info = R.describeBlock("minecraft", m[1]);
    if (!info) continue;
    const entry = { top: info.top, bottom: info.bottom, side: info.side, front: info.front };
    if (info.render) entry.render = info.render;
    blocks["minecraft:" + m[1]] = entry;
    [info.top, info.bottom, info.side, info.front].forEach((k) => k && keys.add(k));
  }
  // A few blocks don't have normal models; give them their pictures by hand
  const extra = { "minecraft:chest": "minecraft:block/oak_planks", "minecraft:water": "minecraft:block/water_still", "minecraft:lava": "minecraft:block/lava_still" };
  for (const [id, k] of Object.entries(extra)) {
    if (!blocks[id] || !blocks[id].side || /particle/.test(blocks[id].side)) blocks[id] = { top: k, bottom: k, side: k, front: k };
    keys.add(k);
  }
  // Rails: the curved piece has its own picture. It rides along in the
  // "front" spot, and the 3D view uses it for curves.
  if (blocks["minecraft:rail"]) { blocks["minecraft:rail"].front = "minecraft:block/rail_corner"; keys.add("minecraft:block/rail_corner"); }
  // Powered and activator rails glow when they're on. We keep that picture too.
  for (const r of ["powered_rail", "activator_rail", "detector_rail"]) if (blocks["minecraft:" + r]) { blocks["minecraft:" + r].front = `minecraft:block/${r}_on`; keys.add(`minecraft:block/${r}_on`); }
  const version = path.basename(jarPath, ".jar");
  return { version, format: VANILLA_FORMAT, blocks, textures: collectTextures(R, keys) };
}

// ---------- A texture pack (.zip) ----------
function loadResourcePack(zipPath) {
  const zip = openZip(zipPath);
  const textures = {};
  for (const n of zip.names()) {
    const m = /^assets\/([a-z0-9_.-]+)\/textures\/(block\/.+)\.png$/.exec(n);
    if (!m) continue;
    const b = zip.read(n);
    if (b && b.length < 400000) textures[`${m[1]}:${m[2]}`] = dataURL(b);
  }
  if (!Object.keys(textures).length) throw new Error("This doesn't look like a texture pack (no block textures inside).");
  let name = path.basename(zipPath, ".zip");
  const meta = zip.readJSON("pack.mcmeta");
  if (meta && meta.pack && typeof meta.pack.description === "string" && meta.pack.description.length < 80) name += " · " + meta.pack.description.replace(/§./g, "");
  return { name, textures };
}

// ---------- A mod's .jar ----------
function loadModJar(jarPath, vanillaJarPath) {
  const zip = openZip(jarPath);
  const zips = [zip];
  if (vanillaJarPath && fs.existsSync(vanillaJarPath)) { try { zips.push(openZip(vanillaJarPath)); } catch {} }
  const R = makeResolver(zips);

  // The mod's friendly name
  let modName = null, modId = null;
  const toml = zip.readText("META-INF/mods.toml") || zip.readText("META-INF/neoforge.mods.toml");
  if (toml) {
    const dn = /displayName\s*=\s*"([^"]+)"/.exec(toml); if (dn) modName = dn[1];
    const mi = /modId\s*=\s*"([^"]+)"/.exec(toml); if (mi) modId = mi[1];
  }
  const fab = zip.readJSON("fabric.mod.json");
  if (fab) { modName = modName || fab.name; modId = modId || fab.id; }

  const namespaces = new Set();
  for (const n of zip.names()) { const m = /^assets\/([a-z0-9_.-]+)\/blockstates\/[^/]+\.json$/.exec(n); if (m && m[1] !== "minecraft") namespaces.add(m[1]); }
  if (!namespaces.size) throw new Error("This mod doesn't seem to add any blocks.");

  const blocks = [], keys = new Set();
  for (const ns of namespaces) {
    const lang = zip.readJSON(`assets/${ns}/lang/en_us.json`) || {};
    for (const n of zip.names()) {
      const m = new RegExp(`^assets/${ns.replace(/[.]/g, "\\.")}/blockstates/([a-z0-9_./-]+)\\.json$`).exec(n);
      if (!m) continue;
      const info = R.describeBlock(ns, m[1]);
      if (!info) continue;
      const id = `${ns}:${m[1]}`;
      const def = { id, name: lang[`block.${ns}.${m[1]}`] || null, tex: { top: info.top, bottom: info.bottom, side: info.side, front: info.front } };
      if (info.shape) def.shape = info.shape;
      if (info.render) def.render = info.render;
      if (info.model) { def.model = info.model; info.model.textures.forEach((k) => keys.add(k)); }
      if (info.orient) { def.orient = info.orient; def.models = info.models; }
      if (info.facingY && Object.keys(info.facingY).length > 1) def.facingY = info.facingY;
      [info.top, info.bottom, info.side, info.front].forEach((k) => k && keys.add(k));
      blocks.push(def);
    }
  }
  const id = modId || [...namespaces][0];
  return { id, name: modName || id, file: path.basename(jarPath), blocks, textures: collectTextures(R, keys) };
}

// ---------- Finding Minecraft on this computer ----------
function findMinecraftVersions() {
  const roots = [];
  if (process.env.APPDATA) roots.push(
    path.join(process.env.APPDATA, ".minecraft", "versions"),          // the normal Minecraft Launcher
    path.join(process.env.APPDATA, "ModrinthApp", "meta", "versions"),  // Modrinth
  );
  if (process.env.USERPROFILE) roots.push(path.join(process.env.USERPROFILE, "curseforge", "minecraft", "Install", "versions")); // CurseForge
  if (process.env.HOME) roots.push(path.join(process.env.HOME, ".minecraft", "versions"), path.join(process.env.HOME, "Library", "Application Support", "minecraft", "versions"));
  const found = [];
  for (const r of roots) {
    if (!fs.existsSync(r)) continue;
    for (const v of fs.readdirSync(r)) {
      const jar = path.join(r, v, v + ".jar");
      if (fs.existsSync(jar) && fs.statSync(jar).size > 5e6 && !found.some((f) => f.version === v)) found.push({ version: v, jar, from: r.includes("curseforge") ? "CurseForge" : r.includes("Modrinth") ? "Modrinth" : "Minecraft Launcher" });
    }
  }
  return found.sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
}

module.exports = { VANILLA_FORMAT, loadVanilla, loadResourcePack, loadModJar, findMinecraftVersions };
