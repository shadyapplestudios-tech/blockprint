// ============================================================
//  Blockprint  -  preload.js
//  The "front desk" between the screen (app/app.js) and the
//  back office (main.js). It hands the screen a short, safe
//  list of things it's allowed to ask for, as window.blockprint.
// ============================================================

const { contextBridge, ipcRenderer, webFrame } = require("electron");

contextBridge.exposeInMainWorld("blockprint", {
  // builds
  listBuilds: () => ipcRenderer.invoke("library:list"),
  saveBuild: (build) => ipcRenderer.invoke("build:save", build),
  deleteBuild: (id) => ipcRenderer.invoke("build:delete", id),
  importBuilds: () => ipcRenderer.invoke("build:import"),
  openBuildsFolder: () => ipcRenderer.invoke("library:openFolder"),
  showFile: (file) => ipcRenderer.invoke("file:show", file),
  // exports
  exportPng: (dataUrl, suggestedName) => ipcRenderer.invoke("export:png", { dataUrl, suggestedName }),
  exportJson: (build, suggestedName) => ipcRenderer.invoke("export:json", { build, suggestedName }),
  exportNbt: (structure, suggestedName) => ipcRenderer.invoke("export:nbt", { structure, suggestedName }),
  // textures and mod palettes
  assetStatus: () => ipcRenderer.invoke("assets:status"),
  assetsGetAll: () => ipcRenderer.invoke("assets:getAll"),
  loadVanilla: (jarPath) => ipcRenderer.invoke("assets:loadVanilla", jarPath),
  loadPack: () => ipcRenderer.invoke("assets:loadPack"),
  addMods: () => ipcRenderer.invoke("assets:addMods"),
  findMod: (pattern) => ipcRenderer.invoke("assets:findMod", pattern),
  addModPaths: (paths) => ipcRenderer.invoke("assets:addModPaths", paths),
  removeAsset: (kind, id) => ipcRenderer.invoke("assets:remove", { kind, id }),
  // send a build straight into a Minecraft world
  listWorlds: () => ipcRenderer.invoke("worlds:list"),
  browseWorld: () => ipcRenderer.invoke("worlds:browse"),
  sendToWorld: (worldPath, structure, name) => ipcRenderer.invoke("worlds:send", { worldPath, structure, name }),
  // plans attached to a build
  attachPlan: (buildId) => ipcRenderer.invoke("plan:attach", buildId),
  attachExamplePlan: (buildId, file) => ipcRenderer.invoke("plan:attachExample", { buildId, file }),
  readPlan: (buildId, file) => ipcRenderer.invoke("plan:read", { buildId, file }),
  removePlan: (buildId, file) => ipcRenderer.invoke("plan:remove", { buildId, file }),
  openPlanOutside: (buildId, file) => ipcRenderer.invoke("plan:openOutside", { buildId, file }),
  // screen size (zoom), handy on big TVs and small laptops
  setZoom: (f) => webFrame.setZoomFactor(f),
});
