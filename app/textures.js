// ============================================================
//  Blockprint  -  textures.js
//  Keeps track of real block pictures (textures) and mod
//  palettes. The back office (main.js) reads them out of your
//  Minecraft game file, texture packs and mod .jars; this file
//  turns them into pictures the grid and 3D view can use.
//
//  A texture "key" is a name like "minecraft:block/oak_planks".
// ============================================================

// What a mod palette may change on a built-in block (and puts back later)
const BUILTIN_KEYS = ["tex", "shape", "render", "model", "models", "orient", "facingY", "color", "light"];

const Textures = {
  available: false,   // do we have any textures at all?
  wanted: true,       // does the person want to see them? (the toggle)
  get enabled() { return this.available && this.wanted; },
  version: 0,         // goes up whenever textures change, so the 3D view knows to redraw
  status: null,       // what's loaded, for the Blocks & Textures window
  vanillaBlocks: {},  // "minecraft:oak_stairs" -> { top, bottom, side, front }
  _img: {}, _url: {}, _frames: {}, _avg: {},

  // Turns a data: URL into a short blob: URL (much lighter for 4,000 grid squares)
  _blobUrl(dataUrl) {
    const bin = atob(dataUrl.split(",")[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
  },

  // Loads everything main.js has saved. Called at start-up and
  // whenever something is added or removed.
  async load(all) {
    // Put back any built-in blocks (like the ⚙ Create tab) that a mod
    // palette upgraded last time, so we start clean
    for (const d of Object.values(Blocks.defs)) if (d._builtin) { for (const k of BUILTIN_KEYS) delete d[k]; Object.assign(d, d._builtin); delete d._builtin; }
    for (const u of Object.values(this._url)) URL.revokeObjectURL(u);
    this._img = {}; this._url = {}; this._frames = {}; this._avg = {};
    this.vanillaBlocks = {};
    // Take away old mod palettes and the "All Minecraft" tab before re-adding
    for (const s of [...Blocks.sets]) if (s.id.startsWith("mod:") || s.id === "allmc") Blocks.removeSet(s.id);

    const merged = {};
    if (all.vanilla) { Object.assign(merged, all.vanilla.textures); this.vanillaBlocks = { ...(all.vanilla.blocks || {}) }; }
    // Blockprint's own pictures: used when Minecraft's aren't loaded, or
    // when you pick them in the Blocks & Textures window
    const look = this.pictures === "auto" ? (all.vanilla ? null : "cozy") : this.pictures === "minecraft" ? null : this.pictures;
    this.starter = null;
    if (look && window.StarterTextures) {
      const st = StarterTextures.build(look);
      if (st) { Object.assign(merged, st.textures); Object.assign(this.vanillaBlocks, st.blocks); this.starter = { style: look, name: st.name, count: Object.keys(st.textures).length }; }
    }
    for (const p of all.palettes || []) Object.assign(merged, p.textures || {});
    if (all.pack) Object.assign(merged, all.pack.textures); // texture packs win
    const keys = Object.keys(merged);

    await Promise.all(keys.map((k) => new Promise((resolve) => {
      const url = this._blobUrl(merged[k]);
      const img = new Image();
      img.onload = () => { this._img[k] = img; this._url[k] = url; this._frames[k] = Math.max(1, Math.round(img.height / img.width)); resolve(); };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(); };
      img.src = url;
    })));

    // Every Minecraft block we don't already have gets its own tab
    if (all.vanilla) {
      Blocks.addSet("allmc", `📦 All Minecraft (${all.vanilla.version})`);
      const skip = /^(air|cave_air|void_air|structure_void|moving_piston|piston_head|light|bubble_column|end_gateway|end_portal|nether_portal|frosted_ice|barrier|jigsaw|structure_block)$|wall_(torch|sign|banner|head|skull|fan)$|^potted_|_wall_hanging_sign$|^(.*_)?(candle_cake)$/;
      for (const [id, t] of Object.entries(all.vanilla.blocks || {})) {
        if (Blocks.byId[id] || skip.test(id.split(":")[1])) continue;
        const def = makeDefFromId(id);
        if (t.render) def.render = t.render;
        def.color = this.avgColor(t.side || t.top, def) || def.color;
        Blocks.register(def, "allmc");
      }
    }

    // Mod palettes, one tab per mod
    for (const p of all.palettes || []) {
      const setId = "mod:" + p.id;
      Blocks.addSet(setId, "🧩 " + p.name, { mod: true });
      const set = Blocks.sets.find((s) => s.id === setId);
      for (const b of p.blocks) {
        const def = makeDefFromId(b.id, { tex: b.tex });
        if (b.name) def.name = b.name;
        if (b.shape) def.shape = b.shape;
        if (b.render) def.render = b.render;
        if (b.model) def.model = b.model;
        if (b.facingY) def.facingY = b.facingY;
        if (b.orient) { def.orient = b.orient; def.models = b.models; }
        def.color = this.avgColor((b.tex && (b.tex.side || b.tex.top)) || (b.model && b.model.textures[0]), def) || def.color;
        // Blockprint already has a simple stand-in for this block (like the
        // ⚙ Create tab's machines)? Then the real mod version upgrades it,
        // so the blocks already in your builds get the real look too.
        const builtIn = Blocks.byId[def.id];
        if (builtIn && !builtIn.set.startsWith("mod:") && builtIn.set !== "allmc") {
          if (!builtIn._builtin) builtIn._builtin = Object.fromEntries(BUILTIN_KEYS.filter((k) => k in builtIn).map((k) => [k, builtIn[k]]));
          for (const k of BUILTIN_KEYS) if (k !== "light" && def[k] !== undefined) builtIn[k] = def[k];
          if (!set.names.includes(builtIn.name)) set.names.push(builtIn.name);
          continue;
        }
        Blocks.register(def, setId);
      }
    }
    this.available = keys.length > 0;
    this.version++;
  },

  keyFor(def, slot) {
    if (!def) return null;
    const t = def.tex || this.vanillaBlocks[def.id];
    if (!t) return null;
    const k = t[slot] || t.side || t.top;
    return k && this._img[k] ? k : null;
  },

  get(key) { return key && this._img[key] ? { image: this._img[key], frames: this._frames[key], url: this._url[key] } : null; },
  url(key) { return this._url[key] || null; },
  frames(key) { return this._frames[key] || 1; },

  // Some Minecraft pictures are gray and get colored by the game
  // (grass tops, leaves, water). We color them the same way.
  tint(def, key) {
    if (!key) return null;
    const k = key.split(":").pop();
    if (/water_(still|flow)/.test(k)) return "#3f76e4";
    if (/birch_leaves/.test(k)) return "#80a755";
    if (/spruce_leaves/.test(k)) return "#619961";
    if (/(oak|jungle|acacia|dark_oak|mangrove)_leaves|vine$/.test(k)) return "#59ae30";
    if (/grass_block_top|\/(short_)?grass$|tall_grass|\/fern$|large_fern|sugar_cane|lily_pad|grass_block_side_overlay/.test(k)) return "#7fb238";
    return null;
  },

  // The average color of a picture, for swatches and the faded
  // "other layers" view
  avgColor(key, def) {
    if (!key) return null;
    if (this._avg[key]) return this._avg[key];
    const img = this._img[key];
    if (!img) return null;
    const c = document.createElement("canvas"); c.width = c.height = 8;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0, img.width, img.width, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data;
    let r = 0, gr = 0, b = 0, a = 0;
    for (let i = 0; i < d.length; i += 4) { const w = d[i + 3] / 255; r += d[i] * w; gr += d[i + 1] * w; b += d[i + 2] * w; a += w; }
    if (!a) return null;
    let hex = "#" + [r, gr, b].map((v) => Math.round(v / a).toString(16).padStart(2, "0")).join("");
    const tint = this.tint(def, key);
    if (tint) {
      const m = (x, y) => Math.round((parseInt(x, 16) * parseInt(y, 16)) / 255).toString(16).padStart(2, "0");
      hex = "#" + m(hex.slice(1, 3), tint.slice(1, 3)) + m(hex.slice(3, 5), tint.slice(3, 5)) + m(hex.slice(5, 7), tint.slice(5, 7));
    }
    return (this._avg[key] = hex);
  },
};
Textures.pictures = "auto"; // "auto" | "minecraft" | "cozy" | "toy"
try { Textures.wanted = localStorage.getItem("blockprint-textures") !== "off"; } catch {}
try { Textures.pictures = localStorage.getItem("blockprint-pictures") || "auto"; } catch {}
window.Textures = Textures; // so the 3D view (a "module" file) can find it
