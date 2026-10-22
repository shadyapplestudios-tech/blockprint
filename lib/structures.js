// ============================================================
//  Blockprint  -  lib/structures.js
//  Turns Minecraft build files into one simple shape that the
//  app understands, and turns Blockprint builds back into a
//  structure-block .nbt file.
//
//  Files we can read:
//    .nbt        saved by a Structure Block
//    .schem      saved by WorldEdit (Sponge format v2 and v3)
//    .litematic  saved by the Litematica mod
//
//  The simple shape looks like:
//    { sx, sy, sz,               size east-west, up, north-south
//      palette: [{ name, props }],  every kind of block used
//      data: Int32Array }        palette number for each spot,
//                                -1 means empty. Spot number is
//                                (y * sz + z) * sx + x
// ============================================================

const NBT = require("./nbt");

const AIR = new Set(["minecraft:air", "minecraft:cave_air", "minecraft:void_air", "minecraft:structure_void"]);
const num = (v) => (typeof v === "bigint" ? Number(v) : Number(v || 0));

// "minecraft:oak_stairs[facing=east,half=bottom]" -> { name, props }
function parseStateString(s) {
  const i = s.indexOf("[");
  if (i < 0) return { name: s.includes(":") ? s : "minecraft:" + s, props: {} };
  const props = {};
  s.slice(i + 1, -1).split(",").forEach((kv) => { const [k, v] = kv.split("="); if (k) props[k.trim()] = (v || "").trim(); });
  const name = s.slice(0, i);
  return { name: name.includes(":") ? name : "minecraft:" + name, props };
}

function cleanPalette(list) {
  return list.map((e) => ({ name: e.Name || e.name || "minecraft:air", props: e.Properties || {} }));
}

// ---------- Structure block .nbt ----------
function fromStructure(root) {
  const [sx, sy, sz] = (root.size || [0, 0, 0]).map(num);
  const palette = cleanPalette(root.palette || (root.palettes && root.palettes[0]) || []);
  const data = new Int32Array(sx * sy * sz).fill(-1);
  for (const b of root.blocks || []) {
    const [x, y, z] = b.pos.map(num);
    if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) continue;
    data[(y * sz + z) * sx + x] = num(b.state);
  }
  return { sx, sy, sz, palette, data };
}

// ---------- WorldEdit .schem (Sponge) ----------
function fromSponge(root) {
  const s = root.Schematic && root.Schematic.Width != null ? root.Schematic : root; // v3 keeps everything inside "Schematic"
  const sx = num(s.Width), sy = num(s.Height), sz = num(s.Length);
  const pal = (s.Blocks && s.Blocks.Palette) || s.Palette;
  const bytes = (s.Blocks && s.Blocks.Data) || s.BlockData;
  if (!pal || !bytes) throw new Error("This schematic is in the old (before 1.13) format. Blockprint can only read newer ones.");
  const palette = [];
  for (const [state, index] of Object.entries(pal)) palette[num(index)] = parseStateString(state);
  for (let i = 0; i < palette.length; i++) if (!palette[i]) palette[i] = { name: "minecraft:air", props: {} };
  // Block numbers are packed as "varints": small numbers use 1 byte, bigger ones use more
  const data = new Int32Array(sx * sy * sz).fill(-1);
  let p = 0, i = 0;
  while (p < bytes.length && i < data.length) {
    let value = 0, shift = 0, b;
    do { b = bytes[p++] & 255; value |= (b & 127) << shift; shift += 7; } while (b & 128);
    data[i++] = value; // Sponge order is x + z*Width + y*Width*Length, the same as ours
  }
  return { sx, sy, sz, palette, data };
}

// ---------- Litematica .litematic ----------
function fromLitematic(root) {
  const regions = Object.values(root.Regions || {});
  if (!regions.length) throw new Error("This litematic file is empty.");
  // Each region can be anywhere, so first find the box around all of them
  const boxes = regions.map((r) => {
    const P = r.Position, S = r.Size;
    const size = [num(S.x), num(S.y), num(S.z)];
    const min = [num(P.x), num(P.y), num(P.z)].map((v, k) => v + (size[k] < 0 ? size[k] + 1 : 0));
    return { r, min, abs: size.map(Math.abs) };
  });
  const lo = [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b.min[k])));
  const hi = [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b.min[k] + b.abs[k])));
  const [sx, sy, sz] = [0, 1, 2].map((k) => hi[k] - lo[k]);
  const palette = [], palIndex = new Map();
  const data = new Int32Array(sx * sy * sz).fill(-1);

  for (const { r, min, abs } of boxes) {
    const pal = cleanPalette(r.BlockStatePalette || []);
    const map = pal.map((e) => {
      const k = e.name + JSON.stringify(e.props);
      if (!palIndex.has(k)) { palIndex.set(k, palette.length); palette.push(e); }
      return palIndex.get(k);
    });
    const longs = r.BlockStates;
    const bits = Math.max(2, Math.ceil(Math.log2(Math.max(1, pal.length))));
    const mask = (1n << BigInt(bits)) - 1n;
    const [ax, ay, az] = abs;
    const vol = ax * ay * az;
    for (let i = 0; i < vol; i++) {
      const start = i * bits, li = start >> 6, off = start & 63;
      let v = BigInt.asUintN(64, longs[li]) >> BigInt(off);
      if (off + bits > 64) v |= BigInt.asUintN(64, longs[li + 1]) << BigInt(64 - off);
      const idx = Number(v & mask);
      const x = i % ax, z = Math.floor(i / ax) % az, y = Math.floor(i / (ax * az));
      const gx = x + min[0] - lo[0], gy = y + min[1] - lo[1], gz = z + min[2] - lo[2];
      data[(gy * sz + gz) * sx + gx] = map[idx] != null ? map[idx] : -1;
    }
  }
  return { sx, sy, sz, palette, data };
}

// Figures out which kind of file it is, reads it, and drops air.
function readStructure(buffer, fileName = "") {
  const { value: root } = NBT.read(buffer);
  let s;
  if (root.Regions) s = fromLitematic(root);
  else if (root.size && (root.palette || root.palettes)) s = fromStructure(root);
  else if (root.Width != null || (root.Schematic && root.Schematic.Width != null)) s = fromSponge(root);
  else if (root.Blocks && root.Width == null) throw new Error("This is an old (before 1.13) schematic. Blockprint can only read newer ones.");
  else throw new Error("Blockprint couldn't find a build inside " + fileName + ".");

  const airIds = new Set(s.palette.map((e, i) => (AIR.has(e.name) ? i : -2)).filter((i) => i >= 0));
  for (let i = 0; i < s.data.length; i++) if (airIds.has(s.data[i])) s.data[i] = -1;
  // Turn numbers like 1n into plain text so they can travel to the screen safely
  s.palette = s.palette.map((e) => ({ name: e.name, props: Object.fromEntries(Object.entries(e.props || {}).map(([k, v]) => [k, String(v)])) }));
  return s;
}

// ---------- Writing a structure-block .nbt ----------
// blocks: [{ x, y, z, name, props }]   size: [sx, sy, sz]
function writeStructure({ size, blocks, dataVersion = 3465 }) {
  const { tag, T } = NBT;
  const palette = [], palIndex = new Map();
  const list = blocks.map((b) => {
    const key = b.name + JSON.stringify(b.props || {});
    if (!palIndex.has(key)) {
      palIndex.set(key, palette.length);
      const entry = { Name: tag.string(b.name) };
      const props = Object.entries(b.props || {});
      if (props.length) entry.Properties = tag.compound(Object.fromEntries(props.map(([k, v]) => [k, tag.string(String(v))])));
      palette.push(tag.compound(entry));
    }
    return tag.compound({
      pos: tag.list(T.INT, [tag.int(b.x), tag.int(b.y), tag.int(b.z)]),
      state: tag.int(palIndex.get(key)),
    });
  });
  return NBT.write("", tag.compound({
    DataVersion: tag.int(dataVersion),
    size: tag.list(T.INT, size.map((v) => tag.int(v))),
    palette: tag.list(T.COMPOUND, palette),
    blocks: tag.list(T.COMPOUND, list),
    entities: tag.list(T.COMPOUND, []),
  }));
}

module.exports = { readStructure, writeStructure, parseStateString };
