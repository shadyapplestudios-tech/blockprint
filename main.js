// ============================================================
//  Blockprint  -  main.js
//  This is the "main process". Think of it as the app's
//  back office: it opens the window and handles anything that
//  touches files on your computer (saving, loading, importing
//  Minecraft builds, reading textures out of game files).
//  The pretty screen you click on lives in the app/ folder.
// ============================================================

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, protocol, net } = require("electron");
const { pathToFileURL } = require("url");

// Plans (your house plan PDFs, HTML pages and pictures) are shown
// through a special web address, bpplan://, so an HTML plan can run
// like a normal web page without being able to touch the app itself.
protocol.registerSchemesAsPrivileged([{ scheme: "bpplan", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
const path = require("path");
const fs = require("fs");
const Structures = require("./lib/structures");
const Assets = require("./lib/assets");

// Where your builds are kept:  Documents\Blockprint\Builds
function buildsFolder() {
  const dir = path.join(app.getPath("documents"), "Blockprint", "Builds");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Where textures and mod palettes are kept (Blockprint's private
// settings folder). These come from YOUR game files and stay here.
function dataFolder(...parts) {
  const dir = path.join(app.getPath("userData"), ...parts);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
const texturesFile = (name) => path.join(dataFolder("textures"), name + ".json");
const palettesFolder = () => dataFolder("palettes");
const settingsFile = () => path.join(dataFolder(), "settings.json");
const readJSON = (file, fallback = null) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; } };
const writeJSON = (file, data) => { const tmp = file + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(data)); fs.renameSync(tmp, file); };
const safeName = (s) => String(s).replace(/[^a-zA-Z0-9_.-]/g, "_").slice(0, 80) || "item";

// Each build's plans live in Documents\Blockprint\Plans\(build id)
const cleanId = (id) => String(id).replace(/[^a-zA-Z0-9_-]/g, "");
function plansFolder(buildId) {
  const safe = cleanId(buildId);
  if (!safe) throw new Error("Bad build id");
  const dir = path.join(app.getPath("documents"), "Blockprint", "Plans", safe);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
function planFile(buildId, file) {
  const name = path.basename(String(file));
  if (!name || name.startsWith(".")) throw new Error("Bad plan file");
  return path.join(plansFolder(buildId), name);
}
const PLAN_KINDS = { pdf: "pdf", html: "html", htm: "html", png: "image", jpg: "image", jpeg: "image", webp: "image", gif: "image", svg: "image" };

function fileForId(id) {
  const safe = String(id).replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safe) throw new Error("Bad build id");
  return path.join(buildsFolder(), safe + ".json");
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1050, minHeight: 680,
    title: "Blockprint",
    backgroundColor: "#eaf6ff",
    icon: path.join(__dirname, "build", "icon.ico"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true, // keeps the screen and the file system safely apart
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, "app", "index.html"));
}

/* ---------------- Builds ---------------- */

ipcMain.handle("library:list", async () => {
  const dir = buildsFolder();
  const builds = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    const data = readJSON(path.join(dir, name));
    if (data && data.id && Array.isArray(data.layers)) builds.push(data);
  }
  return builds;
});

// Write to a temporary file first, then swap it in, so a crash in
// the middle of saving can never leave a half-written build.
ipcMain.handle("build:save", async (_e, build) => {
  const file = fileForId(build.id);
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(build), "utf8");
  fs.renameSync(tmp, file);
  return true;
});

// Deleted builds go to the Recycle Bin, so they can be rescued
ipcMain.handle("build:delete", async (_e, id) => {
  const file = fileForId(id);
  if (fs.existsSync(file)) await shell.trashItem(file);
  return true;
});

// Import: Blockprint files, plus Minecraft .nbt, .schem and .litematic
ipcMain.handle("build:import", async () => {
  const result = await dialog.showOpenDialog({
    title: "Import builds",
    filters: [
      { name: "All builds", extensions: ["json", "nbt", "schem", "schematic", "litematic", "html", "htm"] },
      { name: "Blockprint build", extensions: ["json"] },
      { name: "Blockprint house sheet (web page)", extensions: ["html", "htm"] },
      { name: "Minecraft structure / schematic", extensions: ["nbt", "schem", "schematic", "litematic"] },
    ],
    properties: ["openFile", "multiSelections"],
  });
  if (result.canceled) return [];
  const out = [];
  for (const file of result.filePaths) {
    const fileName = path.basename(file);
    try {
      if (file.toLowerCase().endsWith(".json")) out.push({ fileName, kind: "json", data: JSON.parse(fs.readFileSync(file, "utf8")) });
      else if (/\.html?$/i.test(file)) {
        // A house sheet made by Blockprint keeps the whole build inside it
        const text = fs.readFileSync(file, "utf8");
        const m = /<script[^>]*id=["']blockprint-build["'][^>]*>([\s\S]*?)<\/script>/i.exec(text);
        if (!m) throw new Error("This web page doesn't have a Blockprint build inside it. You can still attach it as a plan (📐 Plan → ＋ Attach).");
        const data = JSON.parse(m[1].replace(/<\\\//g, "</"));
        out.push({ fileName, kind: "json", data: data.build || data });
      }
      else out.push({ fileName, kind: "structure", structure: Structures.readStructure(fs.readFileSync(file), fileName) });
    } catch (err) {
      out.push({ fileName, error: err.message || "Couldn't read this file." });
    }
  }
  return out;
});

/* ---------------- Exports ---------------- */

ipcMain.handle("export:png", async (_e, { dataUrl, suggestedName }) => {
  const result = await dialog.showSaveDialog({
    title: "Save picture",
    defaultPath: path.join(app.getPath("pictures"), suggestedName || "build.png"),
    filters: [{ name: "PNG picture", extensions: ["png"] }],
  });
  if (result.canceled || !result.filePath) return false;
  fs.writeFileSync(result.filePath, Buffer.from(String(dataUrl).split(",")[1], "base64"));
  return true;
});

ipcMain.handle("export:json", async (_e, { build, suggestedName }) => {
  const result = await dialog.showSaveDialog({
    title: "Export build file",
    defaultPath: path.join(app.getPath("documents"), suggestedName || "build.json"),
    filters: [{ name: "Blockprint build", extensions: ["json"] }],
  });
  if (result.canceled || !result.filePath) return false;
  fs.writeFileSync(result.filePath, JSON.stringify(build, null, 2), "utf8");
  return true;
});

// Saves a structure-block .nbt file you can load in Minecraft
ipcMain.handle("export:nbt", async (_e, { structure, suggestedName }) => {
  const result = await dialog.showSaveDialog({
    title: "Save Minecraft structure",
    defaultPath: path.join(app.getPath("documents"), suggestedName || "build.nbt"),
    filters: [{ name: "Minecraft structure", extensions: ["nbt"] }],
  });
  if (result.canceled || !result.filePath) return false;
  fs.writeFileSync(result.filePath, Structures.writeStructure(structure));
  return result.filePath;
});

/* ---------------- Plans ---------------- */

ipcMain.handle("plan:attach", async (_e, buildId) => {
  const r = await dialog.showOpenDialog({
    title: "Attach plans to this build",
    filters: [{ name: "Plans (PDF, web page, picture)", extensions: Object.keys(PLAN_KINDS) }],
    properties: ["openFile", "multiSelections"],
  });
  if (r.canceled) return [];
  const added = [];
  for (const src of r.filePaths) {
    const ext = path.extname(src).slice(1).toLowerCase();
    if (!PLAN_KINDS[ext]) continue;
    // Keep a copy with the build, so the plan can't get lost
    const base = path.basename(src, path.extname(src)).replace(/[^a-zA-Z0-9 _().-]/g, "_").slice(0, 60) || "plan";
    let name = `${base}.${ext}`, n = 2;
    while (fs.existsSync(path.join(plansFolder(buildId), name))) name = `${base} (${n++}).${ext}`;
    fs.copyFileSync(src, planFile(buildId, name));
    added.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: path.basename(src), file: name, kind: PLAN_KINDS[ext] });
  }
  return added;
});
// Copies one of the example plans that come with Blockprint (app\examples)
// into a build's plans folder. Only files in that folder can be copied.
ipcMain.handle("plan:attachExample", async (_e, { buildId, file }) => {
  const name = path.basename(String(file));
  const src = path.join(__dirname, "app", "examples", name);
  if (!/\.html$/i.test(name) || !fs.existsSync(src)) throw new Error("That example plan isn't here.");
  fs.copyFileSync(src, planFile(buildId, name));
  return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, file: name, kind: "html" };
});
ipcMain.handle("plan:read", async (_e, { buildId, file }) => fs.readFileSync(planFile(buildId, file)));
ipcMain.handle("plan:remove", async (_e, { buildId, file }) => { const f = planFile(buildId, file); if (fs.existsSync(f)) await shell.trashItem(f); return true; });
ipcMain.handle("plan:openOutside", async (_e, { buildId, file }) => { await shell.openPath(planFile(buildId, file)); return true; });

/* ---------------- Send to a world ---------------- */

// Looks in the usual places launchers keep worlds. A world is a folder
// with a level.dat file in it, inside a "saves" folder.
function savesFolders() {
  const roots = [];
  const A = process.env.APPDATA, U = process.env.USERPROFILE || app.getPath("home");
  const subs = (dir, ...tail) => { try { return fs.readdirSync(dir).map((d) => path.join(dir, d, ...tail)); } catch { return []; } };
  if (A) {
    roots.push({ dir: path.join(A, ".minecraft", "saves"), from: "Minecraft Launcher" });
    subs(path.join(A, "ModrinthApp", "profiles"), "saves").forEach((d) => roots.push({ dir: d, from: "Modrinth" }));
    subs(path.join(A, "PrismLauncher", "instances"), "minecraft", "saves").forEach((d) => roots.push({ dir: d, from: "Prism" }));
    subs(path.join(A, "PrismLauncher", "instances"), ".minecraft", "saves").forEach((d) => roots.push({ dir: d, from: "Prism" }));
    subs(path.join(A, "gdlauncher_carbon", "data", "instances"), "instance", "saves").forEach((d) => roots.push({ dir: d, from: "GDLauncher" }));
  }
  subs(path.join(U, "curseforge", "minecraft", "Instances"), "saves").forEach((d) => roots.push({ dir: d, from: "CurseForge" }));
  const settings = readJSON(settingsFile(), {});
  (settings.extraSaves || []).forEach((d) => roots.push({ dir: d, from: "Picked by you" }));
  return roots.filter((r) => { try { return fs.statSync(r.dir).isDirectory(); } catch { return false; } });
}

function listWorlds() {
  const worlds = [], seen = new Set();
  for (const { dir, from } of savesFolders()) {
    // the folder above "saves" is usually the modpack/instance name
    let instance = path.basename(path.dirname(dir));
    if (/^\.?minecraft$/i.test(instance)) instance = path.basename(path.dirname(path.dirname(dir)));
    for (const name of fs.readdirSync(dir)) {
      const w = path.join(dir, name), dat = path.join(w, "level.dat");
      if (seen.has(w) || !fs.existsSync(dat)) continue;
      seen.add(w);
      worlds.push({ name, path: w, instance: from === "Minecraft Launcher" ? "Minecraft Launcher" : `${instance} (${from})`, played: fs.statSync(dat).mtimeMs });
    }
  }
  return worlds.sort((a, b) => b.played - a.played);
}

ipcMain.handle("worlds:list", async () => listWorlds());

// Pick a world folder by hand. We remember its "saves" folder for next time.
ipcMain.handle("worlds:browse", async () => {
  const r = await dialog.showOpenDialog({ title: "Pick your world's folder (the one inside \"saves\")", properties: ["openDirectory"] });
  if (r.canceled) return { canceled: true };
  let w = r.filePaths[0];
  // If they picked the "saves" folder itself, that's fine too
  if (!fs.existsSync(path.join(w, "level.dat"))) {
    const inside = fs.readdirSync(w).filter((d) => fs.existsSync(path.join(w, d, "level.dat")));
    if (!inside.length) return { error: "That folder isn't a Minecraft world. Pick the world's own folder, inside the \"saves\" folder. (It has a file called level.dat in it.)" };
    w = path.join(w, inside[0]);
  }
  const settings = readJSON(settingsFile(), {});
  const saves = path.dirname(w);
  settings.extraSaves = [...new Set([...(settings.extraSaves || []), saves])].slice(-20);
  writeJSON(settingsFile(), settings);
  return { worlds: listWorlds(), picked: w };
});

// Puts the .nbt right where Minecraft looks: (world)\generated\minecraft\structures
ipcMain.handle("worlds:send", async (_e, { worldPath, structure, name }) => {
  if (!fs.existsSync(path.join(worldPath, "level.dat"))) return { error: "Blockprint couldn't find that world anymore." };
  const safe = String(name).toLowerCase().replace(/[^a-z0-9_.-]+/g, "_").replace(/^_+|_+$/g, "") || "build";
  const dir = path.join(worldPath, "generated", "minecraft", "structures");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, safe + ".nbt");
  const replaced = fs.existsSync(file);
  fs.writeFileSync(file, Structures.writeStructure(structure));
  return { ok: true, file, name: safe, replaced };
});

ipcMain.handle("library:openFolder", async () => { await shell.openPath(buildsFolder()); return true; });
ipcMain.handle("file:show", async (_e, file) => { if (file && fs.existsSync(file)) shell.showItemInFolder(file); return true; });

/* ---------------- Textures and mod palettes ---------------- */

function assetStatus() {
  const vanilla = readJSON(texturesFile("vanilla"));
  const pack = readJSON(texturesFile("pack"));
  const palettes = fs.readdirSync(palettesFolder()).filter((f) => f.endsWith(".json")).map((f) => {
    const p = readJSON(path.join(palettesFolder(), f));
    return p ? { id: p.id, name: p.name, file: p.file, count: p.blocks.length } : null;
  }).filter(Boolean);
  let versionsFound = [];
  try { versionsFound = Assets.findMinecraftVersions(); } catch {}
  return {
    vanilla: vanilla ? { version: vanilla.version, count: Object.keys(vanilla.blocks).length } : null,
    pack: pack ? { name: pack.name, count: Object.keys(pack.textures).length } : null,
    palettes, versionsFound,
  };
}

ipcMain.handle("assets:status", async () => assetStatus());

// Everything the screen needs to draw textures and mod blocks
ipcMain.handle("assets:getAll", async () => ({
  vanilla: freshVanilla(),
  pack: readJSON(texturesFile("pack")),
  palettes: fs.readdirSync(palettesFolder()).filter((f) => f.endsWith(".json")).map((f) => readJSON(path.join(palettesFolder(), f))).filter(Boolean),
}));

// The saved Minecraft pictures. If they were saved by an older Blockprint
// (one that kept fewer pictures, like the curved rail), we quietly read
// the same game file again, so you don't have to do anything.
function freshVanilla() {
  const v = readJSON(texturesFile("vanilla"));
  if (!v || (v.format || 1) >= Assets.VANILLA_FORMAT) return v;
  const jar = (readJSON(settingsFile(), {}) || {}).vanillaJar;
  if (!jar || !fs.existsSync(jar)) return v;
  try {
    const data = Assets.loadVanilla(jar);
    // only swap if the new read is at least as good as what we had
    if (Object.keys(data.textures).length < Object.keys(v.textures || {}).length) return v;
    writeJSON(texturesFile("vanilla"), data);
    return data;
  } catch { return v; }
}

// Reads textures from Minecraft's game file (versions\1.20.1\1.20.1.jar)
ipcMain.handle("assets:loadVanilla", async (_e, jarPath) => {
  if (!jarPath) {
    const cf = process.env.USERPROFILE ? path.join(process.env.USERPROFILE, "curseforge", "minecraft", "Install", "versions") : "";
    const guess = process.env.APPDATA && fs.existsSync(path.join(process.env.APPDATA, ".minecraft", "versions")) ? path.join(process.env.APPDATA, ".minecraft", "versions") : cf && fs.existsSync(cf) ? cf : app.getPath("home");
    const r = await dialog.showOpenDialog({
      title: "Pick Minecraft's game file (for example versions\\1.20.1\\1.20.1.jar)",
      defaultPath: fs.existsSync(guess) ? guess : app.getPath("home"),
      filters: [{ name: "Minecraft game file", extensions: ["jar"] }], properties: ["openFile"],
    });
    if (r.canceled) return { canceled: true };
    jarPath = r.filePaths[0];
  }
  try {
    const data = Assets.loadVanilla(jarPath);
    if (Object.keys(data.textures).length < 50) throw new Error("That .jar doesn't have Minecraft's block textures in it. Pick the game file from your .minecraft\\versions folder.");
    writeJSON(texturesFile("vanilla"), data);
    const settings = readJSON(settingsFile(), {}); settings.vanillaJar = jarPath; writeJSON(settingsFile(), settings);
    return { ok: true, status: assetStatus() };
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle("assets:loadPack", async () => {
  const r = await dialog.showOpenDialog({
    title: "Pick a texture pack (.zip)",
    defaultPath: process.env.APPDATA && fs.existsSync(path.join(process.env.APPDATA, ".minecraft", "resourcepacks")) ? path.join(process.env.APPDATA, ".minecraft", "resourcepacks") : app.getPath("downloads"),
    filters: [{ name: "Texture pack", extensions: ["zip"] }], properties: ["openFile"],
  });
  if (r.canceled) return { canceled: true };
  try {
    writeJSON(texturesFile("pack"), Assets.loadResourcePack(r.filePaths[0]));
    return { ok: true, status: assetStatus() };
  } catch (err) { return { error: err.message }; }
});

// Turns mod .jar files into block palettes
ipcMain.handle("assets:addMods", async () => {
  const cf = path.join(app.getPath("home"), "curseforge", "minecraft", "Instances");
  const r = await dialog.showOpenDialog({
    title: "Pick mod .jar files (you can pick more than one)",
    defaultPath: fs.existsSync(cf) ? cf : app.getPath("downloads"),
    filters: [{ name: "Mod file", extensions: ["jar"] }], properties: ["openFile", "multiSelections"],
  });
  if (r.canceled) return { canceled: true };
  return loadModJars(r.filePaths);
});

function loadModJars(paths) {
  const settings = readJSON(settingsFile(), {});
  const results = [];
  for (const jar of paths) {
    try {
      const pack = Assets.loadModJar(jar, settings.vanillaJar);
      writeJSON(path.join(palettesFolder(), safeName(pack.id) + ".json"), pack);
      results.push({ file: path.basename(jar), name: pack.name, count: pack.blocks.length });
    } catch (err) {
      results.push({ file: path.basename(jar), error: err.message });
    }
  }
  return { results, status: assetStatus() };
}

// Looks through your modpacks' "mods" folders for a mod, by its file
// name (like create-1.20.1-6.0.6.jar), so you don't have to dig for it.
function modsFolders() {
  const A = process.env.APPDATA, U = process.env.USERPROFILE || app.getPath("home");
  const subs = (dir, ...tail) => { try { return fs.readdirSync(dir).map((d) => path.join(dir, d, ...tail)); } catch { return []; } };
  const out = [];
  if (A) {
    out.push(path.join(A, ".minecraft", "mods"));
    out.push(...subs(path.join(A, "ModrinthApp", "profiles"), "mods"));
    out.push(...subs(path.join(A, "PrismLauncher", "instances"), "minecraft", "mods"), ...subs(path.join(A, "PrismLauncher", "instances"), ".minecraft", "mods"));
    out.push(...subs(path.join(A, "gdlauncher_carbon", "data", "instances"), "instance", "mods"));
  }
  out.push(...subs(path.join(U, "curseforge", "minecraft", "Instances"), "mods"));
  return out.filter((d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } });
}
ipcMain.handle("assets:findMod", async (_e, pattern) => {
  const re = new RegExp(String(pattern).slice(0, 80), "i"), found = [];
  for (const dir of modsFolders()) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const f of names) {
      if (!/\.jar$/i.test(f) || !re.test(f)) continue;
      const full = path.join(dir, f);
      let pack = path.basename(path.dirname(dir));
      if (/^\.?minecraft$/i.test(pack)) pack = path.basename(path.dirname(path.dirname(dir)));
      try { found.push({ file: f, path: full, pack, time: fs.statSync(full).mtimeMs }); } catch {}
    }
  }
  return found.sort((a, b) => b.time - a.time);
});
// Only .jar files that the search above found can be loaded this way
ipcMain.handle("assets:addModPaths", async (_e, paths) => {
  const ok = new Set();
  for (const dir of modsFolders()) { try { fs.readdirSync(dir).forEach((f) => ok.add(path.join(dir, f))); } catch {} }
  return loadModJars([].concat(paths).filter((p) => typeof p === "string" && ok.has(p)));
});

ipcMain.handle("assets:remove", async (_e, { kind, id }) => {
  if (kind === "vanilla" || kind === "pack") { const f = texturesFile(kind); if (fs.existsSync(f)) fs.unlinkSync(f); }
  if (kind === "palette") { const f = path.join(palettesFolder(), safeName(id) + ".json"); if (fs.existsSync(f)) fs.unlinkSync(f); }
  return assetStatus();
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null); // Blockprint has its own buttons and shortcuts
  protocol.handle("bpplan", (req) => {
    // bpplan://plans/(build id)/(file name)
    const u = new URL(req.url);
    const [buildId, file] = u.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    try { return net.fetch(pathToFileURL(planFile(buildId, file)).toString()); }
    catch { return new Response("Plan not found", { status: 404 }); }
  });
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
