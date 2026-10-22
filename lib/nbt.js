// ============================================================
//  Blockprint  -  lib/nbt.js
//  Reads and writes NBT, the format Minecraft uses for saved
//  structures, schematics and worlds. NBT is a tree of named
//  "tags": numbers, text, lists and boxes of more tags.
//  Files are usually squished with gzip, so we unsquish first.
// ============================================================

const zlib = require("zlib");

const T = { END: 0, BYTE: 1, SHORT: 2, INT: 3, LONG: 4, FLOAT: 5, DOUBLE: 6, BYTE_ARRAY: 7, STRING: 8, LIST: 9, COMPOUND: 10, INT_ARRAY: 11, LONG_ARRAY: 12 };

// ---------- Reading ----------
function unpack(buf) {
  if (buf[0] === 0x1f && buf[1] === 0x8b) return zlib.gunzipSync(buf);
  if (buf[0] === 0x78) { try { return zlib.inflateSync(buf); } catch {} }
  return buf;
}

function read(input) {
  const buf = unpack(input);
  let p = 0;
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const u8 = () => buf[p++];
  const i8 = () => { const v = dv.getInt8(p); p += 1; return v; };
  const i16 = () => { const v = dv.getInt16(p); p += 2; return v; };
  const u16 = () => { const v = dv.getUint16(p); p += 2; return v; };
  const i32 = () => { const v = dv.getInt32(p); p += 4; return v; };
  const i64 = () => { const v = dv.getBigInt64(p); p += 8; return v; };
  const str = () => { const n = u16(); const s = buf.toString("utf8", p, p + n); p += n; return s; };

  function payload(type) {
    switch (type) {
      case T.BYTE: return i8();
      case T.SHORT: return i16();
      case T.INT: return i32();
      case T.LONG: return i64();
      case T.FLOAT: { const v = dv.getFloat32(p); p += 4; return v; }
      case T.DOUBLE: { const v = dv.getFloat64(p); p += 8; return v; }
      case T.BYTE_ARRAY: { const n = i32(); const v = new Int8Array(buf.buffer.slice(buf.byteOffset + p, buf.byteOffset + p + n)); p += n; return v; }
      case T.STRING: return str();
      case T.LIST: { const t = u8(), n = i32(), out = new Array(Math.max(0, n)); for (let i = 0; i < n; i++) out[i] = payload(t); return out; }
      case T.COMPOUND: {
        const out = {};
        for (;;) { const t = u8(); if (t === T.END) break; const name = str(); out[name] = payload(t); }
        return out;
      }
      case T.INT_ARRAY: { const n = i32(), out = new Int32Array(n); for (let i = 0; i < n; i++) out[i] = i32(); return out; }
      case T.LONG_ARRAY: { const n = i32(), out = new BigInt64Array(n); for (let i = 0; i < n; i++) out[i] = i64(); return out; }
      default: throw new Error("This file has an NBT tag Blockprint doesn't know (" + type + ").");
    }
  }

  const rootType = u8();
  if (rootType !== T.COMPOUND) throw new Error("This doesn't look like a Minecraft NBT file.");
  const rootName = str();
  return { name: rootName, value: payload(T.COMPOUND) };
}

// ---------- Writing ----------
// When writing, every value has to say what kind of tag it is.
// These little helpers wrap a value with its kind.
const tag = {
  byte: (v) => ({ t: T.BYTE, v }), short: (v) => ({ t: T.SHORT, v }), int: (v) => ({ t: T.INT, v }),
  string: (v) => ({ t: T.STRING, v }), list: (type, v) => ({ t: T.LIST, lt: type, v }),
  compound: (v) => ({ t: T.COMPOUND, v }),
  byteArray: (v) => ({ t: T.BYTE_ARRAY, v }), longArray: (v) => ({ t: T.LONG_ARRAY, v }),
};

function write(rootName, rootCompound) {
  const parts = [];
  const push = (b) => parts.push(b);
  const u8 = (v) => push(Buffer.from([v & 255]));
  const i16 = (v) => { const b = Buffer.alloc(2); b.writeInt16BE(v); push(b); };
  const i32 = (v) => { const b = Buffer.alloc(4); b.writeInt32BE(v); push(b); };
  const str = (s) => { const b = Buffer.from(s, "utf8"); const l = Buffer.alloc(2); l.writeUInt16BE(b.length); push(l); push(b); };

  function payload(x) {
    switch (x.t) {
      case T.BYTE: u8(x.v); break;
      case T.SHORT: i16(x.v); break;
      case T.INT: i32(x.v); break;
      case T.STRING: str(x.v); break;
      case T.BYTE_ARRAY: i32(x.v.length); push(Buffer.from(Uint8Array.from(x.v, (n) => n & 255))); break;
      case T.LONG_ARRAY: { i32(x.v.length); const b = Buffer.alloc(8 * x.v.length); x.v.forEach((n, i) => b.writeBigInt64BE(BigInt.asIntN(64, BigInt(n)), i * 8)); push(b); break; }
      case T.LIST: u8(x.v.length ? x.lt : T.END); i32(x.v.length); for (const item of x.v) payload(item); break;
      case T.COMPOUND:
        for (const [k, val] of Object.entries(x.v)) { u8(val.t); str(k); payload(val); }
        u8(T.END);
        break;
      default: throw new Error("Can't write tag type " + x.t);
    }
  }
  u8(T.COMPOUND); str(rootName); payload(rootCompound);
  return zlib.gzipSync(Buffer.concat(parts));
}

module.exports = { read, write, tag, T };
