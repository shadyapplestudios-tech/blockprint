// ============================================================
//  Blockprint  -  blocks.js
//  Every block Blockprint knows about, and what SHAPE it is.
//
//  A block looks like this:
//    { name: "Oak Stairs", id: "minecraft:oak_stairs",
//      color: "#b89458", shape: "stairs" }
//
//  name   = what you see in the app (old saves use these, so
//           don't rename the old ones!)
//  id     = the real Minecraft ID, used when importing and
//           exporting .nbt / .schem / .litematic files
//  color  = the color used when real textures are off
//  shape  = cube, stairs, slab, fence, door... (see SHAPES)
//  render = solid (normal), glass, cutout (leaves), water, lava
//  light  = 0-15, how bright it glows (torches are 14)
// ============================================================

// ---------- The shapes, and what each one can do ----------
// facing = can turn north/east/south/west (press R)
// half   = can sit on the bottom or top of the block (press T)
// axis   = can lie sideways like a log (press R)
// connect= links up with its neighbors (fences, walls, panes)
// full   = fills the whole block space
const SHAPES = {
  cube: { label: "Block", full: true },
  facecube: { label: "Block with a front", full: true, facing: true },
  pillar: { label: "Log / pillar", full: true, axis: true },
  slab: { label: "Slab", half: true, slab: true },
  stairs: { label: "Stairs", facing: true, half: true, corner: true },
  fence: { label: "Fence", connect: "fence" },
  gate: { label: "Fence gate", facing: true, connect: "fence", open: true },
  wall: { label: "Wall", connect: "wall" },
  pane: { label: "Pane / bars", connect: "pane" },
  door: { label: "Door", facing: true, open: true },
  trapdoor: { label: "Trapdoor", facing: true, half: true, open: true },
  carpet: { label: "Carpet / flat" },
  torch: { label: "Torch" },
  lantern: { label: "Lantern", hang: true },
  rail: { label: "Rail", rail: true },
  path: { label: "Path / farmland" },
  campfire: { label: "Campfire" },
  cross: { label: "Plant" },
  fire: { label: "Fire" },
  liquid: { label: "Liquid" },
  ladder: { label: "Ladder", facing: true },
  chest: { label: "Chest", facing: true },
  rod: { label: "Shaft", axis: true },
  thinrod: { label: "Chain / rod", axis: true },
  pipe: { label: "Pipe", axis: true },
  cog: { label: "Cogwheel", axis: true },
  bigcog: { label: "Large cogwheel", axis: true },
  model: { label: "Custom model" },
};
const shapeOf = (def) => SHAPES[def && def.shape] || SHAPES.cube;
const FACINGS = ["n", "e", "s", "w"];
const FACING_WORDS = { n: "north", e: "east", s: "south", w: "west", u: "up", d: "down" };

// ---------- The registry: one big address book of blocks ----------
const Blocks = {
  defs: {},   // name -> block
  byId: {},   // "minecraft:oak_stairs" -> block
  sets: [],   // the palette tabs

  addSet(id, label, extra = {}) {
    let set = this.sets.find((s) => s.id === id);
    if (!set) { set = { id, label, names: [], ...extra }; this.sets.push(set); }
    return set;
  },

  removeSet(id) {
    const set = this.sets.find((s) => s.id === id);
    if (!set) return;
    for (const n of set.names) {
      const d = this.defs[n];
      if (d && d.set === id) { delete this.defs[n]; if (d.id && this.byId[d.id] === d) delete this.byId[d.id]; }
    }
    this.sets = this.sets.filter((s) => s.id !== id);
  },

  // Adds a block. If the name is already used by a different block,
  // we add the mod's name in brackets so they don't get mixed up.
  register(def, setId) {
    def = { shape: "cube", render: "solid", light: 0, ...def };
    if (!SHAPES[def.shape]) def.shape = "cube";
    if (def.id && !def.id.includes(":")) def.id = "minecraft:" + def.id;
    const existing = this.defs[def.name];
    if (existing && existing.id !== def.id) {
      const ns = def.id ? def.id.split(":")[0] : setId;
      def.name = `${def.name} (${ns})`;
      if (this.defs[def.name]) return this.defs[def.name];
    } else if (existing) return existing;
    def.set = setId;
    this.defs[def.name] = def;
    if (def.id && !this.byId[def.id]) this.byId[def.id] = def;
    if (setId) this.addSet(setId, setId).names.push(def.name);
    return def;
  },

  get(name) { return this.defs[name] || null; },
  fromId(id) { return this.byId[id.includes(":") ? id : "minecraft:" + id] || null; },
};

// ---------- Little helpers ----------
const titleCase = (s) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (p, s) => (p >> s) & 255;
  const m = (s) => Math.round(ch(pa, s) + (ch(pb, s) - ch(pa, s)) * t);
  return "#" + ((1 << 24) | (m(16) << 16) | (m(8) << 8) | m(0)).toString(16).slice(1);
}

// Guess a block's shape from its Minecraft ID. This is how modded
// blocks and imported blocks get stairs/slabs/etc. automatically.
const PLANT_WORDS = ["sapling", "dandelion", "poppy", "orchid", "allium", "bluet", "tulip", "daisy", "cornflower",
  "lily_of_the_valley", "wither_rose", "torchflower", "dead_bush", "fern", "mushroom", "cobweb", "sweet_berry_bush",
  "wheat", "carrots", "potatoes", "beetroots", "sugar_cane", "seagrass", "kelp", "flower", "rose", "berry_bush", "crop"];
function guessShape(id) {
  const n = id.split(":").pop();
  if (/_stairs$/.test(n)) return "stairs";
  if (/_slab$/.test(n)) return "slab";
  if (/_fence_gate$/.test(n)) return "gate";
  if (/_fence$/.test(n)) return "fence";
  if (/_wall$/.test(n) && !/(torch|sign|banner|head|skull|fan)_wall$/.test(n)) return "wall";
  if (/_pane$/.test(n) || n === "iron_bars") return "pane";
  if (/_trapdoor$/.test(n)) return "trapdoor";
  if (/_door$/.test(n)) return "door";
  if (/(_carpet|_pressure_plate|_button|pink_petals|lily_pad|^snow)$/.test(n)) return "carpet";
  if (/campfire$/.test(n)) return "campfire";
  if (/torch$/.test(n)) return "torch";
  if (/lantern$/.test(n) && !/sea_lantern|jack_o_lantern/.test(n)) return "lantern";
  if (/^(soul_)?fire$/.test(n)) return "fire";
  if (/(^|_)rail$/.test(n)) return "rail";
  if (/^(dirt_path|grass_path|farmland)$/.test(n)) return "path";
  if (n === "water" || n === "lava") return "liquid";
  if (n === "ladder") return "ladder";
  if (/(^|_)chest$|^barrel$/.test(n) && n !== "barrel") return "chest";
  if (/chain$|end_rod|lightning_rod/.test(n)) return "thinrod";
  if (/(_log|_stem|_wood|_hyphae|_pillar|basalt|hay_block|bone_block|_froglight|deepslate)$/.test(n) && !/polished_deepslate|cobbled_deepslate|deepslate_(bricks|tiles)/.test(n)) return "pillar";
  if (/^(grass|short_grass|tall_grass)$/.test(n)) return "cross";
  if (PLANT_WORDS.some((w) => n.includes(w)) && !/_block$|planks|log|_stem/.test(n)) return "cross";
  if (/^(furnace|blast_furnace|smoker|dispenser|dropper|carved_pumpkin|jack_o_lantern|loom|beehive|bee_nest|observer)$/.test(n)) return "facecube";
  return "cube";
}

function guessRender(id) {
  const n = id.split(":").pop();
  if (n === "water") return "water";
  if (n === "lava") return "lava";
  if (/glass|^ice$|^frosted_ice$|slime_block|honey_block/.test(n)) return "glass";
  if (/leaves|azalea$|_roots$/.test(n)) return "cutout";
  return "solid";
}

const LIGHTS = {
  torch: 14, wall_torch: 14, soul_torch: 10, soul_wall_torch: 10, lantern: 15, soul_lantern: 10, campfire: 15, soul_campfire: 10,
  fire: 15, soul_fire: 10, glowstone: 15, sea_lantern: 15, shroomlight: 15, jack_o_lantern: 15, redstone_lamp: 15, end_rod: 14,
  lava: 15, magma_block: 3, crying_obsidian: 10, glow_lichen: 7, beacon: 15, ochre_froglight: 15, verdant_froglight: 15,
  pearlescent_froglight: 15, respawn_anchor: 15, conduit: 15, candle: 3, amethyst_cluster: 5, blaze_burner: 12,
};
function guessLight(id) {
  const n = id.split(":").pop();
  if (LIGHTS[n] != null) return LIGHTS[n];
  if (id.startsWith("minecraft:")) return 0;
  return /lamp|lantern|torch|glow|light(?!_gray|_blue|_weighted)/.test(n) ? 12 : 0;
}

// A friendly made-up color for a block we've never seen before
function colorFromText(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const hue = h % 360, sat = 30 + (h >> 9) % 30, lit = 45 + (h >> 15) % 20;
  const f = (n) => {
    const k = (n + hue / 30) % 12, a = (sat / 100) * Math.min(lit / 100, 1 - lit / 100);
    const v = lit / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255).toString(16).padStart(2, "0");
  };
  return "#" + f(0) + f(8) + f(4);
}

// Makes a block definition for any Minecraft ID, even unknown ones.
function makeDefFromId(id, extra = {}) {
  if (!id.includes(":")) id = "minecraft:" + id;
  const [ns, path] = id.split(":");
  let name = titleCase(path);
  if (ns !== "minecraft") name += ` (${ns})`;
  return { name, id, color: colorFromText(path), shape: guessShape(id), render: guessRender(id), light: guessLight(id), ...extra };
}

// ---------- The built-in catalog ----------
function add(set, id, color, opts = {}) {
  const fullId = id.includes(":") ? id : "minecraft:" + id;
  return Blocks.register({
    name: opts.name || titleCase(fullId.split(":")[1]),
    id: fullId, color,
    shape: opts.shape || guessShape(fullId),
    render: opts.render || guessRender(fullId),
    light: opts.light != null ? opts.light : guessLight(fullId),
    ...opts,
  }, set);
}

// A family is a block plus its stairs (S), slab (s), wall (w), fence (f)
function family(set, fullId, prefix, color, kinds) {
  add(set, fullId, color);
  if (kinds.includes("S")) add(set, prefix + "_stairs", color);
  if (kinds.includes("s")) add(set, prefix + "_slab", color);
  if (kinds.includes("w")) add(set, prefix + "_wall", color);
  if (kinds.includes("f")) add(set, prefix + "_fence", color);
}

(function buildCatalog() {
  // ⭐ Basics is a shortcut tab. It just points at blocks from other tabs.
  Blocks.addSet("basics", "⭐ Basics");
  Blocks.addSet("stone", "🪨 Stone & Brick");
  Blocks.addSet("wood", "🪵 Wood");
  Blocks.addSet("nature", "🌿 Nature");
  Blocks.addSet("colors", "🌈 Colors");
  Blocks.addSet("lights", "🔥 Lights & Fire");
  Blocks.addSet("home", "🏠 Home & Utility");
  Blocks.addSet("metal", "💎 Metals & Ores");
  Blocks.addSet("create", "⚙ Create");

  // --- Stone & brick ---
  const S = "stone";
  [
    ["stone", "stone", "#898989", "Ss"], ["cobblestone", "cobblestone", "#787868", "Ssw"],
    ["mossy_cobblestone", "mossy_cobblestone", "#6e7a5e", "Ssw"], ["stone_bricks", "stone_brick", "#7a7a7a", "Ssw"],
    ["mossy_stone_bricks", "mossy_stone_brick", "#737d63", "Ssw"], ["smooth_stone", "smooth_stone", "#9e9e9e", "s"],
    ["granite", "granite", "#956756", "Ssw"], ["polished_granite", "polished_granite", "#9a6a59", "Ss"],
    ["diorite", "diorite", "#bcbcbc", "Ssw"], ["polished_diorite", "polished_diorite", "#c0c0c2", "Ss"],
    ["andesite", "andesite", "#888889", "Ssw"], ["polished_andesite", "polished_andesite", "#848786", "Ss"],
    ["cobbled_deepslate", "cobbled_deepslate", "#4d4d50", "Ssw"], ["polished_deepslate", "polished_deepslate", "#484849", "Ssw"],
    ["deepslate_bricks", "deepslate_brick", "#464648", "Ssw"], ["deepslate_tiles", "deepslate_tile", "#363637", "Ssw"],
    ["bricks", "brick", "#9a4a38", "Ssw"], ["mud_bricks", "mud_brick", "#8a6a4f", "Ssw"],
    ["sandstone", "sandstone", "#d8cb9b", "Ssw"], ["smooth_sandstone", "smooth_sandstone", "#dfd4a4", "Ss"],
    ["red_sandstone", "red_sandstone", "#b5622c", "Ssw"], ["smooth_red_sandstone", "smooth_red_sandstone", "#b86330", "Ss"],
    ["quartz_block", "quartz", "#ece6df", "Ss"], ["smooth_quartz", "smooth_quartz", "#ece7e0", "Ss"],
    ["prismarine", "prismarine", "#63a698", "Ssw"], ["prismarine_bricks", "prismarine_brick", "#63ab9e", "Ss"],
    ["dark_prismarine", "dark_prismarine", "#345c4c", "Ss"], ["nether_bricks", "nether_brick", "#2c161a", "Sswf"],
    ["red_nether_bricks", "red_nether_brick", "#451d20", "Ssw"], ["blackstone", "blackstone", "#2a2329", "Ssw"],
    ["polished_blackstone", "polished_blackstone", "#35303a", "Ssw"],
    ["polished_blackstone_bricks", "polished_blackstone_brick", "#302a32", "Ssw"],
    ["end_stone_bricks", "end_stone_brick", "#dbe0a2", "Ssw"], ["purpur_block", "purpur", "#a77ba7", "Ss"],
  ].forEach(([id, p, c, k]) => family(S, id, p, c, k));
  add(S, "deepslate", "#484858", { shape: "pillar" });
  add(S, "cracked_stone_bricks", "#767676"); add(S, "chiseled_stone_bricks", "#777777");
  add(S, "cut_sandstone", "#d9cd9d"); add(S, "chiseled_sandstone", "#d6c993");
  add(S, "quartz_pillar", "#ebe5dd", { top: "#e8e2da" }); add(S, "quartz_bricks", "#eae4dc");
  add(S, "purpur_pillar", "#ab80ab"); add(S, "terracotta", "#985e43"); add(S, "calcite", "#dfe0dc");
  add(S, "tuff", "#6c6d66"); add(S, "basalt", "#4b4b50"); add(S, "polished_basalt", "#5d5d60");
  add(S, "smooth_basalt", "#48484e"); add(S, "obsidian", "#14121d"); add(S, "crying_obsidian", "#2a0f4a");
  add(S, "end_stone", "#dbde9e"); add(S, "netherrack", "#7c2c2c");

  // --- Wood: every wood type gets the whole set ---
  const W = "wood";
  [
    ["oak", "#b89458", "#6b4c2a", "#4f8a2a", "#b29157"], ["spruce", "#735733", "#3b2a1a", "#3d5e3d", "#74593a"],
    ["birch", "#d7c185", "#d8d6cc", "#6a8a40", "#c4b07b"], ["jungle", "#b0805a", "#554a20", "#3d8a1e", "#ab8454"],
    ["acacia", "#b4612f", "#686056", "#5d8a24", "#ae5d3b"], ["dark_oak", "#4c3219", "#3c2e1a", "#3f6b1f", "#60492f"],
    ["mangrove", "#773631", "#544032", "#6a8f2c", "#783a2e"], ["cherry", "#e3b3ad", "#3a2229", "#e8a8c8", "#dca0b6"],
    ["crimson", "#6b344a", "#5a1f2c", null, "#8a3a5a"], ["warped", "#2b6963", "#3a3a4c", null, "#3a8a80"],
    ["bamboo", "#c4ae55", "#7c8e2a", null, "#c2ad52"],
  ].forEach(([t, planks, log, leaves, stripped]) => {
    const nether = t === "crimson" || t === "warped";
    add(W, `${t}_planks`, planks);
    if (t === "bamboo") {
      add(W, "bamboo_block", log, { shape: "pillar", top: "#a6b34a" });
      add(W, "stripped_bamboo_block", stripped, { shape: "pillar" });
      add(W, "bamboo_mosaic", "#c6ad57");
    } else {
      const logId = nether ? `${t}_stem` : `${t}_log`, woodId = nether ? `${t}_hyphae` : `${t}_wood`;
      add(W, logId, log, { shape: "pillar", top: planks });
      add(W, `stripped_${logId}`, stripped, { shape: "pillar" });
      add(W, woodId, log, { shape: "pillar" });
    }
    ["stairs", "slab", "fence", "fence_gate", "door", "trapdoor"].forEach((k) => add(W, `${t}_${k}`, planks));
    if (leaves) add(W, `${t}_leaves`, leaves, { render: "cutout" });
  });
  add(W, "bookshelf", "#8a5d3b", { top: "#b89458" });

  // --- Nature ---
  const N = "nature";
  add(N, "grass_block", "#8b6a45", { top: "#7cbd4f" });
  add(N, "dirt", "#8b5e3c"); add(N, "coarse_dirt", "#77553b"); add(N, "rooted_dirt", "#90674c");
  add(N, "podzol", "#8b5e3c", { top: "#5b3d1a" }); add(N, "mycelium", "#8b5e3c", { top: "#6f6265" });
  add(N, "dirt_path", "#8b5e3c", { top: "#94793f" }); add(N, "farmland", "#8b5e3c", { top: "#52321a" });
  add(N, "mud", "#3c393d"); add(N, "clay", "#a0a6b3"); add(N, "sand", "#d4c47c"); add(N, "red_sand", "#be6621");
  add(N, "gravel", "#888078"); add(N, "snow_block", "#f3f8f8"); add(N, "snow", "#f3f8f8", { name: "Snow Layer", shape: "carpet" });
  add(N, "ice", "#91b7fd"); add(N, "packed_ice", "#8db4fa", { render: "solid" }); add(N, "blue_ice", "#74a8fd", { render: "solid" });
  add(N, "moss_block", "#596e2d"); add(N, "moss_carpet", "#596e2d");
  add(N, "hay_block", "#c4a51f", { name: "Hay Bale", shape: "pillar", top: "#b29530" });
  add(N, "pumpkin", "#e38a1d", { top: "#c8781b" }); add(N, "carved_pumpkin", "#e38a1d", { front: "#7a3b0c" });
  add(N, "melon", "#6f9a2c", { top: "#a4a52a" }); add(N, "cactus", "#5b8d2f");
  add(N, "grass", "#7cbd4f", { shape: "cross" }); add(N, "fern", "#6a9a3e"); add(N, "dead_bush", "#8f6a32");
  add(N, "sugar_cane", "#95c165");
  [["dandelion", "#f5e43b"], ["poppy", "#d52a2a"], ["blue_orchid", "#2ab0d6"], ["allium", "#b67ddb"],
   ["azure_bluet", "#e5ebe0"], ["red_tulip", "#d4382d"], ["orange_tulip", "#e9771f"], ["white_tulip", "#e5ebe5"],
   ["pink_tulip", "#eda7c6"], ["oxeye_daisy", "#eeeedc"], ["cornflower", "#4d6ed7"], ["lily_of_the_valley", "#f4f4f4"],
   ["oak_sapling", "#4f8a2a"], ["brown_mushroom", "#9a7255"], ["red_mushroom", "#c02c2a"],
   ["sweet_berry_bush", "#3b6b33"], ["wheat", "#b9a43f"], ["cobweb", "#e5e8ea"]].forEach(([id, c]) => add(N, id, c));
  add(N, "lily_pad", "#2f7a2f"); add(N, "bone_block", "#e2ddc6", { shape: "pillar" });
  add(N, "soul_sand", "#51402f"); add(N, "soul_soil", "#4b3a2f"); add(N, "nether_wart_block", "#730303");
  add(N, "warped_wart_block", "#167e86"); add(N, "magma_block", "#8e3a12"); add(N, "amethyst_block", "#8562bf");
  add(N, "water", "#3f76e4"); add(N, "lava", "#e05820");

  // --- Colors: 16 dyes x 7 kinds ---
  const COLORS = [["white", "#e9ecec"], ["orange", "#f07613"], ["magenta", "#bd44b3"], ["light_blue", "#3aafd9"],
    ["yellow", "#f8c527"], ["lime", "#70b919"], ["pink", "#ed8dac"], ["gray", "#3e4447"], ["light_gray", "#8e8e86"],
    ["cyan", "#158991"], ["purple", "#792aac"], ["blue", "#35399d"], ["brown", "#724728"], ["green", "#546d1b"],
    ["red", "#a12722"], ["black", "#141519"]];
  COLORS.forEach(([c, hex]) => {
    add("colors", `${c}_wool`, mixHex(hex, "#ffffff", 0.08));
    add("colors", `${c}_carpet`, mixHex(hex, "#ffffff", 0.08));
    add("colors", `${c}_concrete`, hex);
    add("colors", `${c}_concrete_powder`, mixHex(hex, "#ffffff", 0.18));
    add("colors", `${c}_terracotta`, mixHex(mixHex(hex, "#985e43", 0.55), "#000000", 0.12));
    add("colors", `${c}_stained_glass`, hex);
    add("colors", `${c}_stained_glass_pane`, hex);
  });

  // --- Lights & fire ---
  const L = "lights";
  add(L, "torch", "#f2c443"); add(L, "soul_torch", "#5fd8e6"); add(L, "lantern", "#e8a83a"); add(L, "soul_lantern", "#59c9d6");
  add(L, "campfire", "#7a5a36"); add(L, "soul_campfire", "#4a5a66"); add(L, "fire", "#f08a1b"); add(L, "soul_fire", "#3ad9e0");
  add(L, "glowstone", "#f7d27a"); add(L, "sea_lantern", "#d4e8e2"); add(L, "shroomlight", "#f19a4a");
  add(L, "jack_o_lantern", "#e38a1d", { top: "#c8781b", front: "#f7d84a" });
  add(L, "redstone_lamp", "#c48a4a", { name: "Redstone Lamp (on)" });
  add(L, "end_rod", "#f0ecda");

  // --- Home & utility ---
  const H = "home";
  add(H, "glass", "#b8dce8"); add(H, "glass_pane", "#b8dce8"); add(H, "tinted_glass", "#2b2630");
  add(H, "crafting_table", "#8d6a3e", { top: "#a87a4a" });
  add(H, "furnace", "#7a7a7a", { front: "#4a4a4a" }); add(H, "blast_furnace", "#6a6a6e", { front: "#3a3a3e" });
  add(H, "smoker", "#6a5a4a", { front: "#3a2e24" });
  add(H, "chest", "#a2722e"); add(H, "barrel", "#8a6533", { top: "#6e5029" }); add(H, "ladder", "#a47d43");
  add(H, "iron_bars", "#6d6e6e"); add(H, "iron_door", "#c4c4c4"); add(H, "iron_trapdoor", "#c4c4c4");
  add(H, "rail", "#8a7a66"); add(H, "powered_rail", "#b8963a"); add(H, "detector_rail", "#7a7070"); add(H, "activator_rail", "#8a5a50");
  add(H, "chain", "#3b404a"); add(H, "note_block", "#6a4936"); add(H, "jukebox", "#6b4836");
  add(H, "tnt", "#c13a2a", { name: "TNT", top: "#d8d8d8" }); add(H, "sponge", "#c8c44e");
  add(H, "white_bed", "#e9ecec", { name: "Bed (white)", shape: "slab" });

  // --- Metals & ores ---
  const M = "metal";
  [["iron_block", "#dcdcdc"], ["gold_block", "#f6d03d"], ["diamond_block", "#62ede4"], ["emerald_block", "#2bc65a"],
   ["lapis_block", "#1f438c"], ["redstone_block", "#a51c09"], ["coal_block", "#101010"], ["netherite_block", "#423d3f"],
   ["copper_block", "#c06c50"], ["exposed_copper", "#a17e68"], ["weathered_copper", "#6c9b70"], ["oxidized_copper", "#52a385"],
   ["raw_iron_block", "#a6876b"], ["coal_ore", "#6e6e6e"], ["iron_ore", "#8a7f74"], ["gold_ore", "#908a6a"],
   ["diamond_ore", "#7a9592"], ["redstone_ore", "#8a6f6f"]].forEach(([id, c]) => add(M, id, c));
  family(M, "cut_copper", "cut_copper", "#bf6b51", "Ss");

  // --- Create mod ---
  const C = "create";
  const cr = (id, color, opts = {}) => add(C, "create:" + id, color, { shape: "cube", render: "solid", light: 0, ...opts });
  cr("shaft", "#7a6850", { name: "Shaft", shape: "rod" });
  cr("cogwheel", "#b09050", { name: "Cogwheel", shape: "cog" });
  cr("large_cogwheel", "#c0a060", { name: "Large Cogwheel", shape: "bigcog" });
  cr("mechanical_bearing", "#a08060", { name: "Mechanical Bearing" });
  cr("gearbox", "#8a7050", { name: "Gearbox" });
  cr("encased_chain_drive", "#706050", { name: "Encased Chain Drive" });
  cr("rope_pulley", "#c0b080", { name: "Rope Pulley" });
  cr("mechanical_piston", "#909080", { name: "Mechanical Piston" });
  cr("mechanical_arm", "#b08060", { name: "Mechanical Arm", shape: "lantern" });
  cr("basin", "#8a7860", { name: "Basin" });
  cr("depot", "#9a8870", { name: "Depot", shape: "slab" });
  cr("chute", "#8a7860", { name: "Chute", shape: "pipe" });
  cr("andesite_funnel", "#a09070", { name: "Funnel", shape: "slab" });
  cr("brass_funnel", "#c8a840", { name: "Brass Funnel", shape: "slab" });
  cr("andesite_casing", "#8a8880", { name: "Andesite Casing" });
  cr("brass_casing", "#d4a840", { name: "Brass Casing" });
  cr("copper_casing", "#c86a30", { name: "Copper Casing" });
  cr("fluid_pipe", "#7090a0", { name: "Fluid Pipe", shape: "pipe" });
  cr("mechanical_pump", "#806090", { name: "Mechanical Pump", shape: "pipe" });
  cr("creative_motor", "#4060d0", { name: "Creative Motor" });
  cr("rotation_speed_controller", "#c0a040", { name: "Rotation Speed Controller" });
  cr("stressometer", "#a06040", { name: "Stress Meter" });
  cr("flywheel", "#b09060", { name: "Flywheel", shape: "bigcog" });
  cr("millstone", "#807870", { name: "Millstone" });
  cr("crushing_wheel", "#706860", { name: "Crushing Wheels", shape: "bigcog" });
  cr("mechanical_mixer", "#908070", { name: "Mixer" });
  cr("mechanical_press", "#8a8478", { name: "Mechanical Press" });
  cr("encased_fan", "#7a7870", { name: "Encased Fan", shape: "facecube" });
  cr("water_wheel", "#8a6a40", { name: "Water Wheel", shape: "bigcog" });
  cr("windmill_bearing", "#8a7a60", { name: "Windmill Bearing" });
  cr("white_sail", "#e8e4d8", { name: "Sail", shape: "trapdoor" });
  cr("blaze_burner", "#e04820", { name: "Blaze Burner", shape: "lantern", light: 12 });

  // ⭐ Basics: the everyday blocks, all in one place
  Blocks.addSet("basics").names = ["Stone", "Cobblestone", "Stone Bricks", "Oak Planks", "Oak Log", "Oak Stairs",
    "Oak Slab", "Oak Fence", "Oak Door", "Oak Trapdoor", "Glass", "Glass Pane", "Dirt", "Grass Block", "Sand", "Gravel",
    "Bricks", "Deepslate", "Netherrack", "Torch", "Lantern", "Water", "Lava", "Chest", "Crafting Table", "Furnace",
    "Ladder", "Oak Leaves", "Poppy"].filter((n) => Blocks.defs[n]);

  // Ids that changed between Minecraft versions point to the same block
  Blocks.byId["minecraft:short_grass"] = Blocks.defs["Grass"];
  Blocks.byId["minecraft:wall_torch"] = Blocks.defs["Torch"];
  Blocks.byId["minecraft:soul_wall_torch"] = Blocks.defs["Soul Torch"];
  Blocks.byId["minecraft:red_bed"] = Blocks.byId["minecraft:white_bed"];
})();

// The kinds of builds you can pick from.
const BUILD_TYPES = [
  { name: "House", emoji: "🏠", color: "#ff8a5c" },
  { name: "Farm", emoji: "🌾", color: "#7cc95a" },
  { name: "Create Machine", emoji: "⚙️", color: "#e0a830" },
  { name: "Decoration", emoji: "🌸", color: "#f07ab8" },
  { name: "Survival Build", emoji: "⛏️", color: "#4aa3e8" },
  { name: "Mixed", emoji: "🎨", color: "#9b7cf0" },
];
function typeInfo(name) {
  return BUILD_TYPES.find((t) => t.name === name) || BUILD_TYPES[BUILD_TYPES.length - 1];
}

// ---------- Cells: what's stored in each square of the grid ----------
// A cell is a short piece of text: just the block name, or the name
// plus how it's placed after a #. Examples:
//   "Oak Planks"        a plain block
//   "Oak Stairs#e,t"    stairs facing east, upside-down (top half)
//   "Oak Log#x"         a log lying east-west
// Letters: n/e/s/w = facing, t/d = top half / double slab,
//          x/z = sideways axis, o = open (trapdoors)
// Stair corners you pick by hand (instead of letting Blockprint decide)
const CORNER_CODES = { st: "straight", ol: "outer_left", or: "outer_right", il: "inner_left", ir: "inner_right" };
const CORNER_TOKEN = Object.fromEntries(Object.entries(CORNER_CODES).map(([k, v]) => [v, k]));
// Rail shapes, using Minecraft's own names
const RAIL_CODES = { rns: "north_south", rew: "east_west", rne: "north_east", rnw: "north_west", rse: "south_east", rsw: "south_west",
  ran: "ascending_north", rae: "ascending_east", ras: "ascending_south", raw: "ascending_west" };
const RAIL_TOKEN = Object.fromEntries(Object.entries(RAIL_CODES).map(([k, v]) => [v, k]));
const RAIL_WORDS = { north_south: "north–south", east_west: "east–west", north_east: "curve north–east", north_west: "curve north–west",
  south_east: "curve south–east", south_west: "curve south–west", ascending_north: "going up to the north", ascending_east: "going up to the east",
  ascending_south: "going up to the south", ascending_west: "going up to the west" };
const _cellCache = new Map();
function parseCell(v) {
  if (!v) return null;
  let p = _cellCache.get(v);
  if (p) return p;
  const i = v.indexOf("#");
  p = { name: i < 0 ? v : v.slice(0, i), f: "n", h: "b", a: "y", o: false, k: null, l: null, rs: null };
  if (i >= 0) {
    for (const t of v.slice(i + 1).split(",")) {
      if (FACINGS.includes(t) || t === "u" || t === "d") p.f = t; // u/d = pointing up/down (some mod blocks)
      else if (t === "t" || t === "d" || t === "b") p.h = t;
      else if (t === "x" || t === "z") p.a = t;
      else if (t === "o") p.o = true;
      else if (CORNER_CODES[t]) p.k = CORNER_CODES[t]; // a stair corner picked by hand
      else if (RAIL_CODES[t]) p.rs = RAIL_CODES[t]; // a rail shape picked by hand
      else if (t === "hg") p.l = "hang";   // a lantern you said should hang
      else if (t === "sd") p.l = "stand";  // a lantern you said should stand
    }
  }
  if (_cellCache.size > 20000) _cellCache.clear();
  _cellCache.set(v, p);
  return p;
}

// Builds the shortest cell text, leaving out anything that's the default.
function makeCell(name, st = {}) {
  const def = Blocks.get(name), sh = shapeOf(def);
  const t = [];
  // (mod blocks with their own model can turn too: "facingY" and "orient")
  const ori = def && def.orient;
  const upDownOk = (f) => !(f === "u" || f === "d") || (ori && ori.map[f]); // only some mod blocks point up/down
  if ((sh.facing || (def && def.facingY) || (ori && ori.kind === "facing")) && st.f && st.f !== "n" && upDownOk(st.f)) t.push(st.f);
  if ((sh.half || sh.slab) && st.h && st.h !== "b") t.push(sh.slab ? st.h : (st.h === "d" ? "t" : st.h));
  if ((sh.axis || (ori && ori.kind === "axis")) && st.a && st.a !== "y") t.push(st.a);
  if (sh.open && st.o) t.push("o");
  if (sh.corner && st.k && CORNER_TOKEN[st.k]) t.push(CORNER_TOKEN[st.k]);
  if (sh.hang && st.l) t.push(st.l === "hang" ? "hg" : "sd");
  if (sh.rail && st.rs && RAIL_TOKEN[st.rs]) t.push(RAIL_TOKEN[st.rs]);
  return t.length ? `${name}#${t.join(",")}` : name;
}
const cellName = (v) => (v ? parseCell(v).name : null);

// Do two neighbors link up? (fences to fences, walls to walls, etc.)
function connectsTo(selfDef, otherName) {
  if (!otherName) return false;
  const od = Blocks.get(otherName);
  if (!od) return true;
  const me = shapeOf(selfDef), them = shapeOf(od);
  if (them.full && od.render !== "cutout") return true;
  if (me.connect === "fence" && them.connect === "fence") return true;
  if (me.connect === "wall" && (them.connect === "wall" || od.shape === "gate")) return true;
  if (me.connect === "pane" && them.connect === "pane") return true;
  return false;
}

// Describes how a cell is placed, in words, for tooltips.
function describeCell(v) {
  const p = parseCell(v);
  if (!p) return "";
  const def = Blocks.get(p.name), sh = shapeOf(def), bits = [];
  const ori = def && def.orient;
  if (sh.facing || (ori && ori.kind === "facing") || (def && def.facingY)) bits.push("facing " + FACING_WORDS[p.f]);
  if (ori && ori.kind === "axis" && p.a !== "y") bits.push(p.a === "x" ? "lying east–west" : "lying north–south");
  if (sh.slab) bits.push(p.h === "t" ? "top half" : p.h === "d" ? "double" : "bottom half");
  else if (sh.half) bits.push(p.h === "t" ? "upside-down" : "right-side up");
  if (sh.axis && p.a !== "y") bits.push(p.a === "x" ? "lying east–west" : "lying north–south");
  if (sh.open && p.o) bits.push("open");
  if (sh.corner && p.k) bits.push(p.k.replace("_", " ") + " corner (picked by hand)");
  if (sh.hang && p.l) bits.push(p.l === "hang" ? "hanging (picked by hand)" : "standing (picked by hand)");
  if (sh.rail && p.rs) bits.push(RAIL_WORDS[p.rs] + " (picked by hand)");
  return p.name + (bits.length ? ` (${bits.join(", ")})` : "");
}

// ---------- Lanterns: hanging or standing? ----------
// Minecraft lets a lantern sit on top of something (a block, a fence
// post, a wall) or hang from the bottom of something (a beam, a
// fence, a chain). Blockprint guesses the same way you'd place it:
// nothing underneath but something above = it hangs.
//   below / above = the cells under and over the lantern (or null)
function lanternHangs(p, below, above) {
  if (p.l) return p.l === "hang";
  return !below && !!above;
}

// ---------- Rails ----------
// Rails link up with the rails next to them, like in Minecraft:
//   one rail next to it        -> a straight line toward it
//   two rails on opposite sides -> straight
//   two rails around a corner   -> a curve
//   a rail one layer UP next to it -> this rail slopes up toward it
// Powered, detector and activator rails can't curve, just like in the game.
//   get(dx, dy, dz) gives the cell next to this one (dy = layer above/below)
const isRail = (v) => { if (!v) return false; const d = Blocks.get(parseCell(v).name); return !!d && d.shape === "rail"; };
const RAIL_PAIRS = { "s,e": "south_east", "s,w": "south_west", "n,w": "north_west", "n,e": "north_east" };
function railShape(p, get, def) {
  if (p.rs) return p.rs; // you picked this one yourself
  const straightOnly = /(powered|detector|activator)_rail$/.test((def && def.id) || "");
  const near = {}, up = {};
  for (const d of ["n", "e", "s", "w"]) {
    const [dx, dz] = DIR[d];
    if (isRail(get(dx, 1, dz))) { near[d] = true; up[d] = true; }        // going up a hill
    else if (isRail(get(dx, 0, dz)) || isRail(get(dx, -1, dz))) near[d] = true; // flat, or the bottom of a hill
  }
  const has = (d) => !!near[d];
  const straight = (axis) => {
    if (axis === "z") return up.n ? "ascending_north" : up.s ? "ascending_south" : "north_south";
    return up.e ? "ascending_east" : up.w ? "ascending_west" : "east_west";
  };
  if (!straightOnly) {
    // two rails around a corner make a curve (Minecraft checks south-east first)
    const count = ["n", "e", "s", "w"].filter(has).length;
    if (count >= 2 && !(count === 2 && ((has("n") && has("s")) || (has("e") && has("w"))))) {
      for (const [pair, shape] of Object.entries(RAIL_PAIRS)) { const [a, b] = pair.split(","); if (has(a) && has(b)) return shape; }
    }
  }
  const z = has("n") || has("s"), x = has("e") || has("w");
  if (z && x) return has("e") && has("w") && !(has("n") && has("s")) ? straight("x") : straight("z");
  if (x) return straight("x");
  if (z) return straight("z");
  return p.f === "e" || p.f === "w" ? "east_west" : "north_south";
}

// ---------- Stair corners ----------
// Minecraft bends stairs into corner shapes when they meet. This is the
// same rule the game uses, so Blockprint matches what you'll see in-game.
//   get(dx, dz) gives the cell next to this one, on the same layer
//   Returns "straight", "inner_left", "inner_right", "outer_left" or "outer_right"
const DIR = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const CCW = { n: "w", w: "s", s: "e", e: "n" };       // turn left
const OPP = { n: "s", s: "n", e: "w", w: "e" };
const AXIS = { n: "z", s: "z", e: "x", w: "x" };
function stairAt(get, d) {
  const v = get(DIR[d][0], DIR[d][1]);
  if (!v) return null;
  const p = parseCell(v), def = Blocks.get(p.name);
  return def && def.shape === "stairs" ? p : null;
}
function stairShape(p, get) {
  if (p.k) return p.k; // you picked this corner yourself
  const half = p.h === "t" ? "t" : "b";
  const same = (q) => q && (q.h === "t" ? "t" : "b") === half;
  // "can take shape": the stair on that side isn't lined up with us
  const canTake = (d) => { const q = stairAt(get, d); return !same(q) || q.f !== p.f; };
  const behind = stairAt(get, p.f);
  if (same(behind) && AXIS[behind.f] !== AXIS[p.f] && canTake(OPP[behind.f])) {
    return behind.f === CCW[p.f] ? "outer_left" : "outer_right";
  }
  const front = stairAt(get, OPP[p.f]);
  if (same(front) && AXIS[front.f] !== AXIS[p.f] && canTake(front.f)) {
    return front.f === CCW[p.f] ? "inner_left" : "inner_right";
  }
  return "straight";
}
