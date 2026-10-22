// ============================================================
//  Blockprint  -  storage.js
//  One place for saving and loading. Inside the real app it
//  talks to main.js (through preload.js). If you open
//  index.html in a normal web browser to test, it quietly
//  falls back to the browser's own storage instead (with fewer
//  features: Minecraft files and textures need the real app).
// ============================================================

const Storage = (() => {
  const desktop = window.blockprint; // only exists inside the real app

  const KEY = "blockprint-builds";
  const readAll = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };
  const writeAll = (all) => { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (err) { console.warn(err); } };
  const download = (href, name) => { const a = document.createElement("a"); a.href = href; a.download = name; a.click(); };
  const noDesktop = async () => ({ error: "This only works in the Blockprint desktop app." });

  return {
    isDesktop: !!desktop,

    async list() { return desktop ? desktop.listBuilds() : Object.values(readAll()); },

    async save(build) {
      if (desktop) return desktop.saveBuild(build);
      const all = readAll(); all[build.id] = build; writeAll(all); return true;
    },

    async remove(id) {
      if (desktop) return desktop.deleteBuild(id);
      const all = readAll(); delete all[id]; writeAll(all); return true;
    },

    // Returns a list of { fileName, kind: "json", data }, { fileName, kind: "structure", structure } or { fileName, error }
    async importFiles() {
      if (desktop) return desktop.importBuilds();
      return new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "file"; input.accept = ".json"; input.multiple = true;
        input.onchange = async () => {
          const out = [];
          for (const f of input.files) {
            try { out.push({ fileName: f.name, kind: "json", data: JSON.parse(await f.text()) }); }
            catch { out.push({ fileName: f.name, error: "Couldn't read this file." }); }
          }
          resolve(out);
        };
        input.click();
      });
    },

    async exportPng(dataUrl, name) { if (desktop) return desktop.exportPng(dataUrl, name); download(dataUrl, name); return true; },

    async exportJson(build, name) {
      if (desktop) return desktop.exportJson(build, name);
      download(URL.createObjectURL(new Blob([JSON.stringify(build, null, 2)], { type: "application/json" })), name);
      return true;
    },

    async exportNbt(structure, name) { return desktop ? desktop.exportNbt(structure, name) : false; },
    async showFile(file) { return desktop ? desktop.showFile(file) : false; },
    async openFolder() { return desktop ? desktop.openBuildsFolder() : false; },

    // textures and mod palettes
    async assetStatus() { return desktop ? desktop.assetStatus() : { vanilla: null, pack: null, palettes: [], versionsFound: [] }; },
    async assetsGetAll() { return desktop ? desktop.assetsGetAll() : { vanilla: null, pack: null, palettes: [] }; },
    loadVanilla: (jar) => (desktop ? desktop.loadVanilla(jar) : noDesktop()),
    loadPack: () => (desktop ? desktop.loadPack() : noDesktop()),
    addMods: () => (desktop ? desktop.addMods() : noDesktop()),
    attachExamplePlan: (buildId, file) => (desktop && desktop.attachExamplePlan ? desktop.attachExamplePlan(buildId, file) : Promise.resolve(null)),
    findMod: (pattern) => (desktop && desktop.findMod ? desktop.findMod(pattern) : Promise.resolve([])),
    addModPaths: (paths) => (desktop && desktop.addModPaths ? desktop.addModPaths(paths) : noDesktop()),
    async removeAsset(kind, id) { return desktop ? desktop.removeAsset(kind, id) : null; },
    // Minecraft worlds (desktop app only)
    async listWorlds() { return desktop ? desktop.listWorlds() : []; },
    async browseWorld() { return desktop ? desktop.browseWorld() : { canceled: true }; },
    async sendToWorld(worldPath, structure, name) { return desktop.sendToWorld(worldPath, structure, name); },
    // plans attached to a build (desktop app only)
    async attachPlan(buildId) { return desktop ? desktop.attachPlan(buildId) : []; },
    async readPlan(buildId, file) { return desktop.readPlan(buildId, file); },
    async removePlan(buildId, file) { return desktop ? desktop.removePlan(buildId, file) : false; },
    async openPlanOutside(buildId, file) { return desktop ? desktop.openPlanOutside(buildId, file) : false; },
    planUrl: (buildId, file) => `bpplan://plans/${encodeURIComponent(buildId)}/${encodeURIComponent(file)}`,
    setZoom(f) { if (desktop && desktop.setZoom) desktop.setZoom(f); else document.body.style.zoom = f; },
  };
})();
