// ============================================================
//  Blockprint  -  starter-textures.js
//  Blockprint's OWN block pictures, drawn by code, pixel by pixel.
//  They're made by Shady Apple Studio, so they can ship with the
//  app (Minecraft's pictures can't), and anyone can try every
//  block shape right away, without hunting for a texture pack.
//
//  Two looks:
//    "cozy" = Cozy Pixels: wood grain, stone chips, little details
//    "toy"  = Toy Blocks: bold, smooth and bright, like plastic bricks
//
//  How it works: every block gets a "kind" (planks, bricks, glass,
//  door...) from its Minecraft ID. Each kind has a little drawing
//  recipe below, and the block's own color goes into the recipe.
// ============================================================

const StarterTextures = (() => {
  const S = 16; // pictures are 16 x 16 pixels, like Minecraft's

  // ---------- color helpers ----------
  const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  // shade(color, 0.2) = 20% lighter, shade(color, -0.2) = 20% darker
  const shade = (h, t) => { const [r, g, b] = hexToRgb(h); const f = t >= 0 ? (v) => v + (255 - v) * t : (v) => v * (1 + t); return [clamp(f(r)), clamp(f(g)), clamp(f(b))]; };
  const mix = (a, b, t) => { const A = hexToRgb(a), B = hexToRgb(b); return A.map((v, i) => clamp(v + (B[i] - v) * t)); };
  const toHex = (rgb) => "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("");

  // A "random" number maker that always gives the same numbers for the
  // same block, so pictures don't change every time you open the app
  function rng(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
  }

  // A tiny painting surface: 16 x 16 pixels we can set one by one
  function surface() {
    const data = new Uint8ClampedArray(S * S * 4);
    const set = (x, y, rgb, a = 255) => { if (x < 0 || y < 0 || x >= S || y >= S) return; const i = (y * S + x) * 4; data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = a; };
    const get = (x, y) => { const i = (y * S + x) * 4; return [data[i], data[i + 1], data[i + 2], data[i + 3]]; };
    const rect = (x0, y0, w, h, rgb, a) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) set(x, y, rgb, a); };
    return { data, set, get, rect };
  }

  // ---------- the drawing recipes ----------
  // Each one gets: p (the surface), c (the block color), R (random), o (options)
  // "o.calm" is how much speckle to use: 1 for Cozy, about 0.3 for Toy
  const speckle = (p, c, R, amt, x0 = 0, y0 = 0, w = S, h = S) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) p.set(x, y, shade(c, (R() - 0.5) * amt));
  };

  const RECIPES = {
    noise: (p, c, R, o) => speckle(p, c, R, 0.22 * o.calm),
    concrete: (p, c, R, o) => speckle(p, c, R, 0.06 * o.calm),
    grainy: (p, c, R, o) => { speckle(p, c, R, 0.3 * o.calm); for (let i = 0; i < 10 * o.calm; i++) p.set((R() * S) | 0, (R() * S) | 0, shade(c, R() < 0.5 ? 0.25 : -0.25)); },
    stone: (p, c, R, o) => {
      speckle(p, c, R, 0.16 * o.calm);
      for (let i = 0; i < 6 * o.calm; i++) { const x = (R() * 14) | 0, y = (R() * 15) | 0; p.set(x, y, shade(c, -0.18)); p.set(x + 1, y, shade(c, -0.12)); }
    },
    polished: (p, c, R, o) => {
      speckle(p, c, R, 0.08 * o.calm);
      for (let i = 0; i < S; i++) { p.set(i, 0, shade(c, 0.18)); p.set(0, i, shade(c, 0.18)); p.set(i, 15, shade(c, -0.25)); p.set(15, i, shade(c, -0.25)); }
      for (let i = 2; i < 14; i++) { p.set(i, 2, shade(c, -0.08)); p.set(2, i, shade(c, -0.08)); }
    },
    planks: (p, c, R, o) => {
      for (let b = 0; b < 4; b++) {
        const tone = shade(c, (R() - 0.5) * 0.12);
        const seam = ((b % 2) * 8 + ((R() * 4) | 0)) % 16;
        for (let y = b * 4; y < b * 4 + 4; y++) for (let x = 0; x < S; x++) {
          let col = shade(toHex(tone), (R() - 0.5) * 0.08 * o.calm);
          if (y === b * 4 + 3) col = shade(c, -0.32);           // the dark gap under each board
          else if (x === seam) col = shade(c, -0.22);           // where two boards meet
          else if (o.calm > 0.5 && R() < 0.06) col = shade(c, -0.14); // wood grain
          p.set(x, y, col);
        }
      }
    },
    log_side: (p, c, R, o) => {
      for (let x = 0; x < S; x++) {
        const col = shade(c, (x % 3 === 0 ? -0.18 : 0.02) + (R() - 0.5) * 0.08);
        for (let y = 0; y < S; y++) p.set(x, y, R() < 0.08 * o.calm ? shade(c, -0.3) : col);
      }
    },
    stripped_side: (p, c, R, o) => {
      for (let x = 0; x < S; x++) { const col = shade(c, (x % 4 === 1 ? -0.1 : 0.04) + (R() - 0.5) * 0.05); for (let y = 0; y < S; y++) p.set(x, y, col); }
      for (let i = 0; i < 5 * o.calm; i++) { const x = (R() * S) | 0, y = (R() * 13) | 0; p.set(x, y, shade(c, -0.15)); p.set(x, y + 1, shade(c, -0.15)); }
    },
    log_top: (p, c, R, o, def) => {
      const inner = def.top || c;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        let col = d >= 7 ? shade(c, -0.05) : shade(inner, (Math.floor(d) % 2 ? -0.12 : 0.04) + (R() - 0.5) * 0.05 * o.calm);
        p.set(x, y, col);
      }
    },
    farmland: (p, c, R, o) => { speckle(p, "#5a3a22", R, 0.2 * o.calm); for (const y of [1, 5, 9, 13]) for (let x = 0; x < S; x++) p.set(x, y, shade("#3e2716", (R() - 0.5) * 0.15)); },
    path_top: (p, c, R, o) => { speckle(p, "#9a7b45", R, 0.25 * o.calm); for (let i = 0; i < 6; i++) p.set((R() * S) | 0, (R() * S) | 0, shade("#9a7b45", -0.25)); },
    leaves: (p, c, R, o) => {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        if (R() < 0.22) continue; // little gaps you can see through
        p.set(x, y, shade(c, (R() - 0.5) * 0.4));
      }
    },
    cobble: (p, c, R, o) => {
      // a handful of stones, each pixel belongs to the nearest one
      const pts = Array.from({ length: 9 }, () => [R() * S, R() * S, (R() - 0.5) * 0.3]);
      const near = (x, y) => { let best = 0, bd = 1e9; pts.forEach((q, i) => { const dx = Math.min(Math.abs(q[0] - x), S - Math.abs(q[0] - x)), dy = Math.min(Math.abs(q[1] - y), S - Math.abs(q[1] - y)); const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }); return best; };
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const k = near(x, y), edge = near((x + 1) % S, y) !== k || near(x, (y + 1) % S) !== k;
        p.set(x, y, edge ? shade(c, -0.38) : shade(c, pts[k][2] + (R() - 0.5) * 0.1 * o.calm));
      }
    },
    bricks: (p, c, R, o) => {
      const mortar = mix(c, "#d9d2c9", 0.65);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const row = y >> 2, off = row % 2 ? 4 : 0;
        const isMortar = y % 4 === 3 || (x + off) % 8 === 7;
        p.set(x, y, isMortar ? mortar : shade(c, (R() - 0.5) * 0.18 * o.calm + (((x + off) >> 3) % 2 ? 0.04 : -0.04)));
      }
    },
    stonebricks: (p, c, R, o) => {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const row = y >> 3, off = row % 2 ? 4 : 0;
        const gap = y % 8 === 7 || (x + off) % 8 === 7;
        const top = y % 8 === 0 || (x + off) % 8 === 0;
        p.set(x, y, gap ? shade(c, -0.35) : top ? shade(c, 0.12) : shade(c, (R() - 0.5) * 0.14 * o.calm));
      }
    },
    tiles: (p, c, R, o) => {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const gap = x % 4 === 3 || y % 4 === 3;
        p.set(x, y, gap ? shade(c, -0.3) : shade(c, (R() - 0.5) * 0.12 * o.calm + (((x >> 2) + (y >> 2)) % 2 ? 0.05 : -0.03)));
      }
    },
    sandstone: (p, c, R, o) => {
      speckle(p, c, R, 0.1 * o.calm);
      for (let x = 0; x < S; x++) { p.set(x, 0, shade(c, 0.15)); p.set(x, 1, shade(c, 0.08)); p.set(x, 12, shade(c, -0.12)); p.set(x, 15, shade(c, -0.18)); }
    },
    grass_top: (p, c, R, o) => { speckle(p, c, R, 0.28 * o.calm); },
    grass_side: (p, c, R, o, def) => {
      const dirt = def.color, green = def.top || c;
      speckle(p, dirt, R, 0.25 * o.calm);
      for (let x = 0; x < S; x++) { const drip = 3 + ((R() * 3) | 0); for (let y = 0; y < drip; y++) p.set(x, y, shade(green, (R() - 0.5) * 0.2)); }
    },
    wool: (p, c, R, o) => {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) p.set(x, y, shade(c, ((x + y) % 4 === 0 ? -0.06 : 0) + (R() - 0.5) * 0.1 * o.calm));
    },
    terracotta: (p, c, R, o) => { speckle(p, c, R, 0.06 * o.calm); for (let i = 0; i < 8 * o.calm; i++) p.set((R() * S) | 0, (R() * S) | 0, shade(c, -0.12)); },
    glass: (p, c, R, o) => {
      const edge = shade(c, 0.35);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const rim = x === 0 || y === 0 || x === 15 || y === 15;
        if (rim) p.set(x, y, edge, 255);
        else p.set(x, y, shade(c, 0.5), 38);
      }
      // a little shine
      for (let i = 0; i < 4; i++) { p.set(3 + i, 2 + i, [255, 255, 255], 170); p.set(4 + i, 2 + i, [255, 255, 255], 110); }
      p.set(11, 10, [255, 255, 255], 140); p.set(12, 11, [255, 255, 255], 140);
    },
    ore: (p, c, R, o, def) => {
      RECIPES.stone(p, "#8a8a8a", R, o);
      const n = (def.id || "").split(":").pop();
      const ORE = { coal: "#2b2b2b", iron: "#d8af93", gold: "#fcee4b", diamond: "#5decf5", redstone: "#e01414", emerald: "#17dd62", lapis: "#2050c8", copper: "#e07a4f" };
      const k = Object.keys(ORE).find((w) => n.includes(w));
      const oc = ORE[k] || c;
      for (let i = 0; i < 5; i++) {
        const x = 2 + ((R() * 11) | 0), y = 2 + ((R() * 11) | 0);
        p.set(x, y, shade(oc, 0.15)); p.set(x + 1, y, hexToRgb(oc)); p.set(x, y + 1, shade(oc, -0.2)); if (R() < 0.6) p.set(x + 1, y + 1, shade(oc, -0.1));
      }
    },
    metal: (p, c, R, o) => {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) p.set(x, y, shade(c, (y % 5 === 0 ? 0.12 : 0) + (R() - 0.5) * 0.06 * o.calm));
      for (let i = 0; i < S; i++) { p.set(i, 0, shade(c, 0.3)); p.set(0, i, shade(c, 0.3)); p.set(i, 15, shade(c, -0.3)); p.set(15, i, shade(c, -0.3)); }
    },
    glow: (p, c, R, o) => {
      speckle(p, c, R, 0.2 * o.calm);
      for (let i = 0; i < 7; i++) { const x = (R() * 14) | 0, y = (R() * 14) | 0; p.rect(x, y, 2, 2, shade(c, 0.45)); }
    },
    ribbed: (p, c, R, o) => {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) p.set(x, y, shade(c, (x % 4 === 0 ? -0.22 : x % 4 === 2 ? 0.08 : 0) + (R() - 0.5) * 0.06 * o.calm));
    },
    bookshelf: (p, c, R, o, def) => {
      const wood = def.top || "#b89458";
      RECIPES.planks(p, wood, R, o);
      const books = ["#a63c32", "#3a6aa6", "#4f8a3a", "#c8a03c", "#6a3a8a", "#2e7a7a", "#8a5a3a"];
      for (const y0 of [1, 9]) {
        p.rect(0, y0 - 1, 16, 1, shade(wood, -0.35));
        for (let x = 1; x < 15; x++) {
          if (R() < 0.12) continue;
          const b = books[(R() * books.length) | 0], h = 5 + ((R() * 2) | 0);
          for (let y = y0 + 6 - h; y < y0 + 6; y++) p.set(x, y, shade(b, y === y0 + 6 - h ? 0.2 : (R() - 0.5) * 0.1));
        }
      }
    },
    craft_top: (p, c, R, o, def) => {
      RECIPES.planks(p, def.top || c, R, o);
      const line = shade(def.top || c, -0.4);
      for (let i = 1; i < 15; i++) { p.set(i, 5, line); p.set(i, 10, line); p.set(5, i, line); p.set(10, i, line); }
    },
    front: (p, c, R, o, def) => {
      // a block with a face: a dark opening in the middle (furnaces, smokers...)
      RECIPES.polished(p, c, R, o);
      const hole = def.front || shade(c, -0.5);
      p.rect(4, 7, 8, 6, typeof hole === "string" ? hexToRgb(hole) : hole);
      p.rect(4, 7, 8, 1, shade(c, -0.55));
      p.rect(3, 3, 10, 2, shade(c, -0.2));
    },
    chest: (p, c, R, o) => {
      RECIPES.planks(p, c, R, o);
      p.rect(0, 5, 16, 1, shade(c, -0.45));
      p.rect(7, 4, 2, 4, [210, 210, 210]); p.rect(7, 4, 2, 1, [250, 250, 250]);
    },
    door_bottom: (p, c, R, o, def) => {
      const metal = /iron/.test(def.id || "");
      RECIPES[metal ? "metal" : "planks"](p, c, R, o);
      const frame = shade(c, -0.3);
      for (let i = 0; i < S; i++) { p.set(0, i, frame); p.set(15, i, frame); p.set(i, 15, frame); }
      p.rect(3, 3, 10, 9, shade(c, -0.12)); p.rect(4, 4, 8, 7, shade(c, 0.05));
      p.rect(12, 2, 2, 2, metal ? [80, 80, 80] : [60, 50, 40]); // the handle
    },
    door_top: (p, c, R, o, def) => {
      const metal = /iron/.test(def.id || "");
      RECIPES[metal ? "metal" : "planks"](p, c, R, o);
      const frame = shade(c, -0.3);
      for (let i = 0; i < S; i++) { p.set(0, i, frame); p.set(15, i, frame); p.set(i, 0, frame); }
      // a window you can see through, with a cross in the middle
      for (let y = 3; y < 12; y++) for (let x = 3; x < 13; x++) if (x !== 7 && x !== 8 && y !== 7) p.set(x, y, [0, 0, 0], 0);
    },
    trapdoor: (p, c, R, o, def) => {
      const metal = /iron/.test(def.id || "");
      RECIPES[metal ? "metal" : "planks"](p, c, R, o);
      // four little holes
      for (const [x0, y0] of [[3, 3], [9, 3], [3, 9], [9, 9]]) p.rect(x0, y0, 4, 4, [0, 0, 0], 0);
      for (let i = 0; i < S; i++) { p.set(i, 0, shade(c, -0.3)); p.set(i, 15, shade(c, -0.3)); p.set(0, i, shade(c, -0.3)); p.set(15, i, shade(c, -0.3)); }
    },
    bars: (p, c, R, o) => {
      for (const x of [0, 4, 8, 12]) for (let y = 0; y < S; y++) { p.set(x + 1, y, shade(c, 0.35)); p.set(x + 2, y, shade(c, -0.1)); }
      for (let x = 0; x < S; x++) { p.set(x, 0, shade(c, 0.1)); p.set(x, 15, shade(c, -0.15)); }
    },
    ladder: (p, c, R, o) => {
      for (let y = 0; y < S; y++) { p.set(1, y, shade(c, 0.05)); p.set(2, y, shade(c, -0.2)); p.set(13, y, shade(c, 0.05)); p.set(14, y, shade(c, -0.2)); }
      for (const y of [1, 5, 9, 13]) for (let x = 3; x < 13; x++) { p.set(x, y, shade(c, 0.1)); p.set(x, y + 1, shade(c, -0.25)); }
    },
    chain: (p, c, R, o) => {
      for (let y = 0; y < S; y++) { const link = y % 4; if (link === 0 || link === 3) { p.set(7, y, shade(c, 0.25)); p.set(8, y, shade(c, -0.1)); } else { p.set(6, y, shade(c, 0.15)); p.set(9, y, shade(c, -0.2)); } }
    },
    lantern: (p, c, R, o, def) => {
      // laid out like Minecraft's lantern picture, so lanterns line up
      const soul = /soul/.test(def.id || "");
      const lit = soul ? [127, 240, 255] : [255, 210, 90], deep = soul ? [47, 184, 208] : [255, 154, 42];
      p.rect(0, 0, 16, 16, [0, 0, 0], 0);
      p.rect(0, 2, 6, 7, [59, 58, 66]); p.rect(1, 3, 4, 5, lit); p.rect(2, 5, 2, 3, deep);
      p.rect(1, 0, 4, 2, [86, 85, 94]);
      p.rect(0, 9, 6, 6, [42, 42, 48]); p.rect(2, 11, 2, 2, lit);
      p.rect(1, 10, 4, 4, [70, 70, 78]); p.rect(2, 11, 2, 2, lit);
      p.rect(11, 1, 3, 11, [106, 106, 114]); for (let y = 2; y < 12; y += 2) p.set(12, y, [59, 58, 66]);
    },
    torch: (p, c, R, o, def) => {
      const soul = /soul/.test(def.id || "");
      for (let y = 8; y < 16; y++) { p.set(7, y, [138, 96, 52]); p.set(8, y, [104, 70, 38]); }
      p.set(7, 6, soul ? [127, 240, 255] : [255, 236, 140]); p.set(8, 6, soul ? [80, 220, 240] : [255, 200, 70]);
      p.set(7, 7, soul ? [60, 200, 230] : [255, 170, 40]); p.set(8, 7, soul ? [40, 170, 210] : [240, 120, 20]);
    },
    rail: (p, c, R, o, def) => {
      const powered = /powered/.test(def.id || ""), act = /activator/.test(def.id || ""), det = /detector/.test(def.id || "");
      const tie = powered ? [196, 152, 46] : act ? [150, 40, 40] : det ? [90, 90, 96] : [122, 86, 52];
      for (let y = 1; y < 16; y += 4) { p.rect(1, y, 14, 2, tie); p.rect(1, y + 1, 14, 1, shade(toHex(tie), -0.25)); }
      for (const x of [3, 11]) { p.rect(x, 0, 2, 16, [178, 182, 188]); p.rect(x + 1, 0, 1, 16, [110, 114, 120]); }
      if (powered || act) for (let y = 2; y < 16; y += 4) { p.set(7, y, powered ? [255, 70, 50] : [255, 120, 120]); p.set(8, y, powered ? [255, 70, 50] : [255, 120, 120]); }
    },
    rail_curve: (p) => {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const d = Math.hypot(16 - x - 0.5, 16 - y - 0.5);
        const ang = Math.atan2(16 - y, 16 - x);
        const tieHere = Math.floor(ang / (Math.PI / 2) * 5 * 2) % 2 === 0;
        if (Math.abs(d - 5) < 0.9 || Math.abs(d - 11) < 0.9) p.set(x, y, d % 1 > 0.5 ? [110, 114, 120] : [178, 182, 188]);
        else if (d > 3 && d < 13.5 && tieHere) p.set(x, y, [122, 86, 52]);
      }
    },
    plant: (p, c, R, o, def) => {
      const n = (def.id || "").split(":").pop();
      const grassy = /grass|fern|bush|cane|seagrass|kelp|wheat|sapling/.test(n);
      if (grassy) {
        for (let b = 0; b < 7; b++) { let x = 1 + ((R() * 14) | 0); const h = 6 + ((R() * 9) | 0); for (let y = 15; y > 15 - h; y--) { p.set(x, y, shade(c, (R() - 0.5) * 0.3)); if (R() < 0.25) x += R() < 0.5 ? -1 : 1; } }
      } else {
        const stem = [74, 130, 52];
        for (let y = 8; y < 16; y++) p.set(8, y, stem);
        p.set(7, 11, stem); p.set(6, 10, stem); p.set(9, 13, stem); p.set(10, 12, stem);
        for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -2], [-2, 0], [2, 0]]) p.set(8 + dx, 5 + dy, shade(c, (R() - 0.5) * 0.25));
        p.set(8, 5, [255, 230, 120]);
      }
    },
  };

  // Which recipe does a block use? We look at its Minecraft ID and shape.
  function kindsFor(def) {
    const n = (def.id || def.name.toLowerCase().replace(/ /g, "_")).split(":").pop();
    const sh = def.shape;
    if (def.render === "water" || def.render === "lava" || sh === "fire" || sh === "liquid") return null; // these have their own moving pictures
    if (sh === "door") return { all: "door_bottom" };
    if (sh === "trapdoor") return { all: "trapdoor" };
    if (sh === "pane" && /bars/.test(n)) return { all: "bars" };
    if (sh === "pane" || /glass|^ice$/.test(n)) return { all: "glass" };
    if (sh === "ladder") return { all: "ladder" };
    if (sh === "lantern") return { all: "lantern" };
    if (sh === "torch") return { all: "torch" };
    if (sh === "rail") return { all: "rail", front: /(powered|detector|activator)/.test(n) ? "rail" : "rail_curve" };
    if (sh === "path") return /farmland/.test(n) ? { top: "farmland", side: "grainy", bottom: "grainy" } : { top: "path_top", side: "grass_side", bottom: "grainy" };
    if (sh === "thinrod" || /chain$/.test(n)) return { all: "chain" };
    if (sh === "cross") return { all: "plant" };
    if (/leaves|azalea$/.test(n)) return { all: "leaves" };
    if (sh === "pillar" && /stripped/.test(n)) return { side: "stripped_side", top: "log_top" };
    if (sh === "pillar" && /(log|stem|wood|hyphae|bamboo_block)$/.test(n)) return /wood$|hyphae$/.test(n) ? { all: "log_side" } : { side: "log_side", top: "log_top" };
    if (/planks|bamboo_mosaic|^(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|crimson|warped|bamboo)_(stairs|slab|fence|fence_gate)$/.test(n)) return { all: "planks" };
    if (/^grass_block$|podzol|mycelium|dirt_path/.test(n)) return { top: "grass_top", side: "grass_side", bottom: "grainy" };
    if (/bookshelf/.test(n)) return { side: "bookshelf", top: "planks" };
    if (/crafting_table/.test(n)) return { top: "craft_top", side: "planks" };
    if (sh === "facecube") return { front: "front", side: "polished", top: "polished" };
    if (sh === "chest") return { all: "chest" };
    if (/_ore$/.test(n)) return { all: "ore" };
    if (/cobble/.test(n)) return { all: "cobble" };
    if (/deepslate_tile|_tiles?$|prismarine_brick/.test(n)) return { all: "tiles" };
    if (/stone_brick|deepslate_brick|blackstone_brick|end_stone_brick|quartz_brick/.test(n)) return { all: "stonebricks" };
    if (/brick/.test(n)) return { all: "bricks" };
    if (/sandstone/.test(n) && !/smooth|cut/.test(n)) return { side: "sandstone", top: "grainy" };
    if (/wool|carpet/.test(n)) return { all: "wool" };
    if (/concrete_powder|^sand$|red_sand|gravel|dirt|clay|^mud$|soul_s|snow|farmland/.test(n)) return { all: "grainy" };
    if (/concrete/.test(n)) return { all: "concrete" };
    if (/terracotta/.test(n)) return { all: "terracotta" };
    if (/glowstone|sea_lantern|shroomlight|froglight|redstone_lamp|jack_o_lantern/.test(n)) return /jack_o/.test(n) ? { side: "ribbed", front: "front" } : { all: "glow" };
    if (/pumpkin|melon/.test(n)) return { side: "ribbed", top: "noise" };
    if (/_block$|copper|netherite/.test(n) && !/hay|bone|slime|honey|moss|wart|magma|amethyst/.test(n)) return { all: "metal" };
    if (/polished|smooth|quartz|purpur|calcite|cut_/.test(n)) return { all: "polished" };
    if (/stone|andesite|granite|diorite|deepslate|tuff|basalt|blackstone|netherrack|end_stone|obsidian/.test(n)) return { all: "stone" };
    if (sh === "carpet") return { all: "wool" };
    return { all: "noise" };
  }

  const STYLES = {
    cozy: { name: "Cozy Pixels", calm: 1 },
    toy: { name: "Toy Blocks", calm: 0.25 },
  };

  // Toy Blocks get a shiny plastic edge on solid pictures
  function toyFinish(p) {
    for (let i = 0; i < S; i++) {
      for (const [x, y, t] of [[i, 0, 0.35], [0, i, 0.35], [i, 15, -0.35], [15, i, -0.35], [i, 1, 0.15], [1, i, 0.15]]) {
        const px = p.get(x, y);
        if (px[3] < 250) continue;
        p.set(x, y, shade(toHex(px.slice(0, 3)), t));
      }
    }
  }

  // Makes one picture and returns it as a data: URL (a picture written as text)
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext("2d");
  function draw(kind, def, style, color, slot) {
    const p = surface(), R = rng(style + "|" + kind + "|" + color + "|" + (def.id || def.name) + "|" + slot);
    (RECIPES[kind] || RECIPES.noise)(p, color, R, STYLES[style], def);
    if (style === "toy" && !["glass", "leaves", "bars", "ladder", "chain", "lantern", "torch", "plant", "door_top", "trapdoor", "rail", "rail_curve"].includes(kind)) toyFinish(p);
    ctx.putImageData(new ImageData(p.data, S, S), 0, 0);
    return canvas.toDataURL("image/png");
  }

  // Builds the pictures for every block Blockprint knows (not mod blocks).
  // Returns { textures: { key: dataURL }, blocks: { id: { top, bottom, side, front } } }
  function build(style) {
    if (!STYLES[style]) return null;
    const textures = {}, blocks = {};
    for (const def of Object.values(Blocks.defs)) {
      if (!def.id || (def.set && (def.set.startsWith("mod:") || def.set === "create"))) continue;
      const kinds = kindsFor(def);
      if (!kinds) continue;
      const slotColor = { top: def.top || def.color, bottom: def.bottom || def.color, side: def.color, front: def.color };
      const entry = {};
      for (const slot of ["top", "bottom", "side", "front"]) {
        const kind = kinds[slot] || (slot === "bottom" ? kinds.top : null) || kinds.all || kinds.side || "noise";
        const color = kind === "log_top" || kind === "grass_side" || kind === "front" ? def.color : slotColor[slot];
        // the same picture for the same kind + color is only made once
        const key = `blockprint:${style}/${kind}/${color.replace("#", "")}${/door|front|ore|lantern|torch|plant|grass_side|log_top|bookshelf|craft|rail/.test(kind) ? "/" + def.id.split(":").pop() : ""}` + (kind === "door_bottom" ? "_bottom" : "");
        if (!textures[key]) textures[key] = draw(kind, def, style, color, slot);
        entry[slot] = key;
        // doors also need their top half (with the window)
        if (kind === "door_bottom") { const tk = key.replace(/_bottom$/, "_top"); if (!textures[tk]) textures[tk] = draw("door_top", def, style, color, slot); }
      }
      blocks[def.id] = entry;
    }
    return { textures, blocks, name: STYLES[style].name };
  }

  return { build, STYLES, kindsFor };
})();
window.StarterTextures = StarterTextures;
