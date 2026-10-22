// ============================================================
//  Blockprint  -  lib/zip.js
//  A tiny .zip reader. Minecraft's own game file, mod .jar
//  files and texture packs are all really just .zip files!
//  This reads the zip's table of contents, then unsquishes
//  only the files we actually ask for.
// ============================================================

const fs = require("fs");
const zlib = require("zlib");

function openZip(filePath) {
  const buf = fs.readFileSync(filePath);
  // The table of contents is at the very end of the file
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("This isn't a .zip or .jar file Blockprint can open.");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let i = 0; i < count && p + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    entries.set(name, { method, compSize, local });
    p += 46 + nameLen + extraLen + commentLen;
  }

  function read(name) {
    const e = entries.get(name);
    if (!e) return null;
    const nl = buf.readUInt16LE(e.local + 26), xl = buf.readUInt16LE(e.local + 28);
    const start = e.local + 30 + nl + xl;
    const raw = buf.subarray(start, start + e.compSize);
    if (e.method === 0) return Buffer.from(raw);
    if (e.method === 8) return zlib.inflateRawSync(raw);
    return null;
  }

  return {
    names: () => [...entries.keys()],
    has: (name) => entries.has(name),
    read,
    readText: (name) => { const b = read(name); return b ? b.toString("utf8") : null; },
    readJSON: (name) => {
      const b = read(name);
      if (!b) return null;
      try { return JSON.parse(b.toString("utf8").replace(/^﻿/, "")); } catch { return null; }
    },
  };
}

module.exports = { openZip };
