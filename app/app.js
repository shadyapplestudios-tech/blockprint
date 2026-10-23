// ============================================================
//  Blockprint  -  app.js
//  Everything you see and click on. It's split into sections:
//    1. Little helpers
//    2. Making and fixing builds (including old saves)
//    3. Drawing builds as pictures
//    4. The Library screen
//    5. The Planner screen (grid, tools, placement, palette)
//    6. The 3D preview
//    7. Minecraft files: import and export
//    8. Blocks & Textures window
//    9. Undo / Redo and Auto-save
//   10. Pop-up windows and messages
//   11. Keyboard shortcuts and start-up
// ============================================================

/* ---------------- 1. LITTLE HELPERS ---------------- */

const $ = (id) => document.getElementById(id);

// el("button", { class: "btn", text: "Hi", onclick: fn }) makes a button.
// We always use textContent (never innerHTML) for names and notes,
// so nothing typed into a build can ever turn into code.
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k === "style") Object.assign(e.style, v);
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid);
  return e;
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const mkGrid = (n) => Array.from({ length: n }, () => Array(n).fill(null));
const clone = (x) => JSON.parse(JSON.stringify(x));
const MAX_LAYERS = 64;
const GRID_SIZES = [8, 16, 32, 48, 64];
const UNKNOWN_COLOR = "#b8b8c8";

function hexToRgba(hex, a) {
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${a})`;
}
const safeFileName = (s) => (s || "build").replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "_").slice(0, 60) || "build";

// The color for a block: its texture's average color when real
// textures are on, otherwise the color from blocks.js
function blockColor(name) {
  const def = Blocks.get(name);
  if (!def) return name ? colorFromText(name) : UNKNOWN_COLOR;
  if (Textures.enabled) {
    const k = Textures.keyFor(def, def.shape === "pillar" ? "side" : "top");
    const c = k && Textures.avgColor(k, def);
    if (c) return c;
  }
  // Ground blocks (grass, podzol...) show their top color from above. Logs and
  // pillars keep their bark color, so they don't look like planks.
  return (def.shape !== "pillar" && def.top) || def.color || UNKNOWN_COLOR;
}

function friendlyDate(ms) {
  const d = new Date(ms), now = new Date();
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return `today, ${time}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `yesterday, ${time}`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}

// 130 -> "2 stacks + 2"
function stacks(n) {
  if (n < 64) return "";
  const s = Math.floor(n / 64), r = n % 64;
  return `${s} stack${s > 1 ? "s" : ""}${r ? " + " + r : ""}`;
}

/* ---------------- 2. MAKING AND FIXING BUILDS ---------------- */

function newLayer(size, number) {
  return { id: uid(), name: `Layer ${number}`, notes: "", visible: true, cells: mkGrid(size) };
}

function newBuild({ name, type, gridSize }) {
  const now = Date.now();
  return {
    app: "Blockprint", version: 2, id: uid(),
    name: name || "My Build", type: type || "House", gridSize,
    tags: [], favorite: false, createdAt: now, updatedAt: now,
    customBlocks: {}, plans: [], drawer: [],
    layers: [newLayer(gridSize, 1)],
  };
}

// Makes sure a layer's grid is exactly size x size, keeping what fits.
function fitCells(cells, size) {
  const out = mkGrid(size);
  if (!Array.isArray(cells)) return out;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const v = cells[r] && cells[r][c];
      out[r][c] = typeof v === "string" && v !== "Air/Erase" ? v : null;
    }
  }
  return out;
}

// Takes anything loaded from a file and turns it into a proper Blockprint
// build. This is what lets your old MC Build Planner saves come right in.
function normalizeBuild(data) {
  if (!data || typeof data !== "object" || !Array.isArray(data.layers)) return null;
  const isOld = data.app !== "Blockprint"; // old saves used pName / pType / gSize
  const raw = isOld ? data.gSize : data.gridSize;
  const size = GRID_SIZES.includes(raw) ? raw : 16;
  const now = Date.now();
  const layers = data.layers.slice(0, MAX_LAYERS).map((l, i) => ({
    id: String(l && l.id != null ? l.id : uid()) + (isOld ? "-" + uid() : ""),
    name: (l && typeof l.name === "string" && l.name) || `Layer ${i + 1}`,
    notes: (l && typeof l.notes === "string" && l.notes) || "",
    visible: !(l && l.visible === false),
    cells: fitCells(l && l.cells, size),
  }));
  if (!layers.length) layers.push(newLayer(size, 1));
  const customBlocks = {};
  if (data.customBlocks && typeof data.customBlocks === "object") {
    for (const [k, d] of Object.entries(data.customBlocks)) {
      if (d && typeof d.name === "string") customBlocks[k] = {
        name: d.name, id: typeof d.id === "string" ? d.id : undefined,
        color: /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : colorFromText(d.name),
        shape: SHAPES[d.shape] ? d.shape : "cube", render: d.render || "solid", light: Number(d.light) || 0,
      };
    }
  }
  return {
    app: "Blockprint", version: 2,
    id: !isOld && typeof data.id === "string" ? data.id : uid(),
    name: (isOld ? data.pName : data.name) || "My Build",
    type: (isOld ? data.pType : data.type) || "Mixed",
    gridSize: size,
    tags: Array.isArray(data.tags) ? data.tags.filter((t) => typeof t === "string") : [],
    favorite: !!data.favorite,
    createdAt: Number(data.createdAt) || now,
    updatedAt: Number(data.updatedAt) || now,
    customBlocks, layers,
    // true when Layer 1 is the 🌱 Ground layer (paths, farmland and ponds
    // that sit IN the grass instead of on top of it)
    ground: !!data.ground && layers.length > 1,
    // where the mirror line sits (counted in half-squares; missing = the middle of the grid)
    mirrorAt: data.mirrorAt && Number.isInteger(data.mirrorAt.c2) && Number.isInteger(data.mirrorAt.r2) ? { c2: data.mirrorAt.c2, r2: data.mirrorAt.r2 } : null,
    // house plans attached to this build (the files live in Documents\Blockprint\Plans)
    drawer: Array.isArray(data.drawer) ? data.drawer.filter((n) => typeof n === "string").slice(0, 60) : [],
    plans: Array.isArray(data.plans) ? data.plans.filter((p) => p && typeof p.file === "string" && ["pdf", "html", "image"].includes(p.kind))
      .map((p) => ({ id: String(p.id || uid()), name: String(p.name || p.file), file: p.file, kind: p.kind })) : [],
  };
}

// Blocks that came in with an imported file and aren't in Blockprint's
// own list are kept with the build, so the build always knows them.
function registerCustomBlocks(b) {
  if (!b.customBlocks) return;
  const names = Object.values(b.customBlocks);
  if (names.length) Blocks.addSet("extras", "📌 Imported extras");
  for (const d of names) if (!Blocks.get(d.name)) Blocks.register({ ...d }, "extras");
}

/* ---------------- 3. DRAWING BUILDS AS PICTURES ---------------- */

// Paints one block with a little light edge and dark edge, so it looks 3D.
function paintBlock(ctx, x, y, s, color, alpha = 1, img = null, inset = 0) {
  ctx.globalAlpha = alpha;
  const i = inset * s;
  if (img) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, img.width, img.width, x + i, y + i, s - 2 * i, s - 2 * i);
    if (img.tint) { ctx.globalCompositeOperation = "multiply"; ctx.fillStyle = img.tint; ctx.fillRect(x + i, y + i, s - 2 * i, s - 2 * i); ctx.globalCompositeOperation = "source-over"; }
  }
  else { ctx.fillStyle = color; ctx.fillRect(x + i, y + i, s - 2 * i, s - 2 * i); }
  if (s >= 6 && !inset) {
    const e = Math.max(1, Math.round(s / 9));
    ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.fillRect(x, y, s, e); ctx.fillRect(x, y, e, s);
    ctx.fillStyle = "rgba(0,0,0,0.2)"; ctx.fillRect(x, y + s - e, s, e); ctx.fillRect(x + s - e, y, e, s);
  }
  ctx.globalAlpha = 1;
}

const COVERS = new Set(["cube", "facecube", "pillar", "slab", "stairs", "carpet", "liquid", "trapdoor", "chest", "model"]);
function paintCell(ctx, v, x, y, px, alpha) {
  const p = parseCell(v), def = Blocks.get(p.name);
  const full = !def || COVERS.has(def.shape);
  const k = def && Textures.enabled ? Textures.keyFor(def, def.shape === "pillar" ? "side" : "top") : null;
  const tex = k && Textures.get(k);
  const img = full && tex ? Object.assign(tex.image, { tint: Textures.tint(def, k) }) : null;
  paintBlock(ctx, x, y, px, blockColor(p.name), alpha, img, full ? 0 : 0.25);
}

// Draws a build (all visible layers stacked, or one layer with the
// others faded behind it) onto a canvas at position (ox, oy).
function drawBuild(ctx, b, px, ox, oy, onlyLayer = null) {
  const n = b.gridSize;
  ctx.fillStyle = cssVar("--cell-empty") || "#f5faff"; ctx.fillRect(ox, oy, n * px, n * px);
  b.layers.forEach((l, i) => {
    if (onlyLayer === null && !l.visible) return;
    if (onlyLayer !== null && i === onlyLayer) return;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const v = l.cells[r][c];
      if (v) paintCell(ctx, v, ox + c * px, oy + r * px, px, onlyLayer !== null ? 0.18 : 1);
    }
  });
  if (onlyLayer !== null) { // the chosen layer goes on top
    const l = b.layers[onlyLayer];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const v = l.cells[r][c];
      if (v) paintCell(ctx, v, ox + c * px, oy + r * px, px, 1);
    }
  }
  if (px >= 6) {
    ctx.strokeStyle = "rgba(46,134,222,0.12)"; ctx.lineWidth = 1;
    for (let i = 0; i <= n; i++) {
      ctx.beginPath(); ctx.moveTo(ox + i * px + 0.5, oy); ctx.lineTo(ox + i * px + 0.5, oy + n * px); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ox, oy + i * px + 0.5); ctx.lineTo(ox + n * px, oy + i * px + 0.5); ctx.stroke();
    }
  }
}

function makeThumb(b, onlyLayer = null, canvas = null) {
  const px = Math.max(4, Math.floor(240 / b.gridSize));
  const cv = canvas || el("canvas", { class: "thumb" });
  cv.width = cv.height = b.gridSize * px;
  drawBuild(cv.getContext("2d"), b, px, 0, 0, onlyLayer);
  return cv;
}

/* ---------------- 4. THE LIBRARY SCREEN ---------------- */

let library = [];
const libState = { search: "", type: "All", favOnly: false, tag: null, sort: "updated" };
let flipTimers = [];

function allTags() {
  const set = new Set();
  library.forEach((b) => b.tags.forEach((t) => set.add(t)));
  return [...set].sort((a, b) => a.localeCompare(b));
}

function filteredBuilds() {
  const q = libState.search.trim().toLowerCase();
  let list = library.filter((b) => {
    if (libState.type !== "All" && b.type !== libState.type) return false;
    if (libState.favOnly && !b.favorite) return false;
    if (libState.tag && !b.tags.includes(libState.tag)) return false;
    if (!q) return true;
    const hay = [b.name, b.type, ...b.tags, ...b.layers.map((l) => l.name + " " + l.notes)].join(" ").toLowerCase();
    return hay.includes(q);
  });
  const sorters = {
    updated: (a, b) => b.updatedAt - a.updatedAt,
    created: (a, b) => b.createdAt - a.createdAt,
    name: (a, b) => a.name.localeCompare(b.name),
  };
  return list.sort(sorters[libState.sort]);
}

function renderFilters() {
  $("type-filters").replaceChildren(
    ...["All", ...BUILD_TYPES.map((t) => t.name)].map((name) => {
      const t = BUILD_TYPES.find((x) => x.name === name);
      return el("button", {
        class: "chip" + (libState.type === name ? " on" : ""),
        text: t ? `${t.emoji} ${name}` : "All",
        onclick: () => { libState.type = name; renderLibrary(); },
      });
    })
  );
  $("fav-filter").classList.toggle("on", libState.favOnly);
  const tags = allTags();
  if (libState.tag && !tags.includes(libState.tag)) libState.tag = null;
  $("tag-filters").replaceChildren(
    ...(tags.length ? [el("span", { class: "label", text: "Tags:", style: { margin: "0 4px 0 0" } })] : []),
    ...tags.map((t) =>
      el("button", {
        class: "chip tag" + (libState.tag === t ? " on" : ""), text: "#" + t,
        onclick: () => { libState.tag = libState.tag === t ? null : t; renderLibrary(); },
      })
    )
  );
}

function buildCard(b) {
  const t = typeInfo(b.type);
  const thumb = makeThumb(b);
  const badge = el("span", { class: "thumb-badge", text: `${b.layers.length} layer${b.layers.length > 1 ? "s" : ""}` });
  const star = el("button", {
    class: "card-star" + (b.favorite ? " on" : ""), text: b.favorite ? "⭐" : "☆",
    title: b.favorite ? "Remove from favorites" : "Add to favorites",
    onclick: async (e) => { e.stopPropagation(); b.favorite = !b.favorite; await Storage.save(b); renderLibrary(); },
  });
  const card = el("article", { class: "card", title: "Click to open" },
    el("div", { class: "thumb-wrap" }, thumb, badge, star,
      b.plans && b.plans.length ? el("span", { class: "plan-badge", title: "Plans attached", text: `📐 ${b.plans.length}` }) : null),
    el("div", { class: "card-body" },
      el("div", { class: "card-title", text: b.name }),
      el("span", { class: "type-pill", text: `${t.emoji} ${t.name}`, style: { background: t.color } }),
      el("div", { class: "card-meta", text: `${b.gridSize}×${b.gridSize} · Edited ${friendlyDate(b.updatedAt)}` }),
      b.tags.length ? el("div", { class: "card-tags" }, ...b.tags.slice(0, 4).map((x) => el("span", { text: "#" + x }))) : null
    ),
    el("div", { class: "card-foot" },
      el("button", { text: "📄 Duplicate", onclick: (e) => { e.stopPropagation(); duplicateBuild(b); } }),
      el("button", { class: "danger", text: "🗑 Delete", onclick: (e) => { e.stopPropagation(); confirmDelete(b); } })
    )
  );
  card.addEventListener("click", () => openBuild(b));

  // Hover flip-through: shows each layer one at a time.
  let timer = null, step = 0;
  card.addEventListener("mouseenter", () => {
    if (b.layers.length < 2) return;
    step = 0;
    const show = () => {
      makeThumb(b, step, thumb);
      badge.textContent = `Layer ${step + 1} of ${b.layers.length} · ${b.layers[step].name}`;
      step = (step + 1) % b.layers.length;
    };
    show();
    timer = setInterval(show, b.layers.length > 16 ? 400 : 900);
    flipTimers.push(timer);
  });
  card.addEventListener("mouseleave", () => {
    if (!timer) return;
    clearInterval(timer); timer = null;
    makeThumb(b, null, thumb);
    badge.textContent = `${b.layers.length} layer${b.layers.length > 1 ? "s" : ""}`;
  });
  return card;
}

function renderLibrary() {
  flipTimers.forEach(clearInterval); flipTimers = [];
  renderFilters();
  const list = filteredBuilds();
  const newCard = el("article", { class: "card new-card", onclick: showNewBuildDialog },
    el("span", { class: "plus", text: "＋" }), el("span", { text: "New Build" }));
  $("lib-grid").replaceChildren(newCard, ...list.map(buildCard));
  const empty = $("lib-empty");
  if (!library.length) {
    empty.replaceChildren(el("div", { class: "big-emoji", text: "🧱" }),
      el("div", { text: "No builds yet! Click New Build to plan your first one." }),
      el("div", { class: "small", text: "Got a Minecraft .nbt, .schem or .litematic, or old MC Build Planner saves? Use Import." }));
    empty.classList.remove("hidden");
  } else if (!list.length) {
    empty.replaceChildren(el("div", { class: "big-emoji", text: "🔎" }), el("div", { text: "Nothing matches those filters." }));
    empty.classList.remove("hidden");
  } else empty.classList.add("hidden");
}

/* ----- example plans ----- */

// Three small houses that come with Blockprint, each with its own house
// sheet. "Build it myself" gives you empty layers with the sheet attached
// (and the blocks you'll need already in the drawer). "See it finished"
// gives you the whole build.
async function addExample(ex, finished) {
  const src = normalizeBuild(JSON.parse(JSON.stringify(ex.build)));
  const b = { ...src, id: uid(), createdAt: Date.now(), updatedAt: Date.now(), plans: [] };
  b.name = finished ? ex.title + " (finished)" : ex.title;
  b.tags = ["example", finished ? "finished" : "follow the plan"];
  if (!finished) b.layers = b.layers.map((l) => ({ ...l, id: uid(), cells: mkGrid(b.gridSize) }));
  try { const plan = await Storage.attachExamplePlan(b.id, ex.file); if (plan) b.plans.push(plan); } catch (err) { console.warn(err); }
  await Storage.save(b);
  library.push(b);
  return b;
}
function showExamples() {
  const list = window.BLOCKPRINT_EXAMPLES || [];
  const cards = list.map((ex) => {
    const pic = ex.pic ? el("img", { class: "example-thumb", src: ex.pic, alt: "" }) : makeThumb(normalizeBuild(JSON.parse(JSON.stringify(ex.build))));
    pic.classList.add("example-thumb");
    const go = async (finished, btn) => {
      btn.disabled = true;
      const b = await addExample(ex, finished);
      closeModal(); renderLibrary();
      openBuild(b);
      if (!finished && b.plans.length && !planState.open) togglePlan();
      toast(finished ? `Here's the finished ${ex.title} 🏡` : `${ex.title} is ready! Follow the plan on the right, one layer at a time 📐`);
    };
    return el("div", { class: "example-card" }, pic,
      el("div", { class: "example-words" },
        el("b", { class: "example-title", text: ex.title }),
        el("span", { class: "example-tag", text: ex.tagline }),
        el("span", { class: "example-stats", text: ex.stats.map(([a, b]) => `${a} ${b}`).join(" · ") }),
        el("div", { class: "example-btns" },
          el("button", { class: "btn btn-small btn-green", text: "📐 Build it myself", title: "Empty layers, with the house sheet attached and the blocks in your drawer", onclick: (e) => go(false, e.target) }),
          el("button", { class: "btn btn-small btn-ghost", text: "👀 See it finished", onclick: (e) => go(true, e.target) }))));
  });
  openModal({
    title: "🎁 Example plans",
    wide: true,
    body: [
      el("div", { class: "hint", text: "Three little houses to practice with, made by Shady Apple Studio. Each one comes with a house sheet: a layer map, step-by-step directions and a shopping list." }),
      ...cards,
      el("div", { class: "hint", text: "Tip: house sheets made by Blockprint have the whole build inside. 📥 Import one to get the finished house." }),
    ],
    actions: [{ label: "Close", cls: "btn-ghost" }],
  });
}

async function duplicateBuild(b) {
  const copy = clone(b);
  copy.id = uid(); copy.name = b.name + " (copy)"; copy.favorite = false;
  copy.plans = []; // plan files stay with the original build
  copy.createdAt = copy.updatedAt = Date.now();
  await Storage.save(copy);
  library.push(copy);
  renderLibrary();
  toast(`Made a copy of “${b.name}” 📄`);
}

function confirmDelete(b) {
  openModal({
    title: "Delete this build?",
    body: [el("div", { text: `“${b.name}” will go to the Recycle Bin, so you can still get it back from there if you change your mind.` })],
    actions: [
      { label: "Keep it", cls: "btn-ghost" },
      { label: "🗑 Delete", cls: "btn-red", onClick: async () => {
        await Storage.remove(b.id);
        library = library.filter((x) => x.id !== b.id);
        renderLibrary();
        toast("Moved to the Recycle Bin");
      } },
    ],
  });
}

function showNewBuildDialog() {
  let size = 16, type = "House";
  const name = el("input", { class: "input", placeholder: "Cozy oak cabin…", maxlength: 60 });
  const typeSel = el("select", { class: "input select", onchange: (e) => (type = e.target.value) },
    ...BUILD_TYPES.map((t) => el("option", { value: t.name, text: `${t.emoji} ${t.name}` })));
  const sizeRow = el("div", { class: "seg size-pick" });
  const drawSizes = () => sizeRow.replaceChildren(...GRID_SIZES.map((n) =>
    el("button", { class: n === size ? "on" : "", text: `${n}×${n}`, onclick: () => { size = n; drawSizes(); } })));
  drawSizes();
  const create = async () => {
    const b = newBuild({ name: name.value.trim() || "My Build", type, gridSize: size });
    await Storage.save(b);
    library.push(b);
    openBuild(b);
  };
  openModal({
    title: "🧱 New Build",
    body: [
      el("label", { class: "label", text: "Name" }), name,
      el("label", { class: "label", text: "Kind of build" }), typeSel,
      el("label", { class: "label", text: "Grid size" }), sizeRow,
    ],
    actions: [{ label: "Cancel", cls: "btn-ghost" }, { label: "Let's build!", cls: "btn-green", onClick: create }],
    onEnter: create,
  });
  setTimeout(() => name.focus(), 50);
}

/* ---------------- 5. THE PLANNER SCREEN ---------------- */

let build = null;          // the build that's open right now
let active = 0;            // which layer you're painting on
let tool = "paint";        // paint | fill | erase | pick
let selBlock = "Stone";
const place = { f: "n", h: "b", a: "y", o: false, k: null, l: null, rs: null }; // how the next block is placed
// The block(s) you just placed (or picked up with the dropper). Turning,
// flipping or opening in the Placement box changes these too, so you
// don't have to paint them again.
let lastPlaced = null;     // { y, name, cells: ["r,c", ...] }
let paletteSet = "basics";
let paletteSearch = "";
let clipboard = null;
let cellEls = [];          // the little squares on screen
let ghost = [];            // faded blocks from your other layers
let stroke = null;         // info about the brush stroke happening right now

const layer = () => build.layers[active];
const selDef = () => Blocks.get(selBlock);
const placedValue = () => makeCell(selBlock, place);

function openBuild(b) {
  build = b;
  registerCustomBlocks(b);
  active = 0; tool = "paint"; clipboard = null; lastPlaced = null;
  undoStack = []; redoStack = [];
  $("library-view").classList.add("hidden");
  $("editor-view").classList.remove("hidden");
  if (window.Viewer3D) Viewer3D.forget(true);
  renderEditor();
  setSaveStatus("saved");
  render3DPanel();
  planState.index = 0;
  renderPlanPanel();
}

async function closeEditor() {
  await flushSave();
  build = null;
  $("editor-view").classList.add("hidden");
  $("library-view").classList.remove("hidden");
  renderLibrary();
}

function renderEditor() {
  $("ed-name").value = build.name;
  $("ed-type").replaceChildren(...BUILD_TYPES.map((t) =>
    el("option", { value: t.name, text: `${t.emoji} ${t.name}`, selected: t.name === build.type })));
  if (!BUILD_TYPES.some((t) => t.name === build.type)) $("ed-type").append(el("option", { value: build.type, text: build.type, selected: true }));
  $("ed-tags").value = build.tags.join(", ");
  renderFav();
  renderSizes(); renderTools(); renderPaletteSets(); renderPalette(); renderDrawer(); renderLayers();
  buildGridDom(); renderNotes(); renderMaterials(); renderUndoButtons();
}

function renderFav() {
  const b = $("ed-fav");
  b.classList.toggle("on", build.favorite);
  b.textContent = build.favorite ? "⭐" : "☆";
}

function renderSizes() {
  $("size-buttons").replaceChildren(...GRID_SIZES.map((n) =>
    el("button", { class: n === build.gridSize ? "on" : "", text: String(n), title: `${n}×${n}`, onclick: () => changeGridSize(n) })));
}

/* ----- tools and placement ----- */

function swatchStyle(name, el2) {
  const def = Blocks.get(name);
  const k = def && Textures.enabled ? Textures.keyFor(def, ["cross", "torch", "pillar"].includes(def.shape) ? "side" : "top") : null;
  const url = k && Textures.url(k);
  const tint = url && Textures.tint(def, k);
  el2.style.backgroundColor = tint || blockColor(name);
  el2.style.backgroundImage = url ? `url("${url}")` : "";
  el2.style.backgroundSize = url ? `100% ${Textures.frames(k) * 100}%` : "";
  el2.style.backgroundBlendMode = tint ? "multiply" : ""; // colors in gray grass and leaves
}

function renderTools() {
  const tools = [["paint", "🖌 Paint", "B"], ["fill", "🪣 Fill", "F"], ["erase", "🧽 Erase", "E"], ["pick", "💧 Pick", "I"]];
  $("tool-buttons").replaceChildren(...tools.map(([id, label, key]) =>
    el("button", { class: tool === id ? "on" : "", text: label, title: `${label.slice(3)} (${key})`, onclick: () => setTool(id) })));
  const sw = $("current-swatch");
  if (tool === "erase") { sw.className = "swatch big eraser"; sw.style.background = ""; $("current-name").textContent = "Eraser"; }
  else { sw.className = "swatch big"; swatchStyle(selBlock, sw); $("current-name").textContent = selBlock; }
  $("current-shape").textContent = tool === "erase" ? "" : shapeOf(selDef()).label;
  const g = $("grid");
  g.classList.remove("tool-paint", "tool-fill", "tool-erase", "tool-pick");
  g.classList.add("tool-" + tool);
  renderPlacement();
}

function setTool(t) { tool = t; renderTools(); }

// The "Placement" box: which way stairs face, top or bottom, etc.
function renderPlacement() {
  const box = $("placement");
  const sh = shapeOf(selDef());
  const fd = selDef() && selDef().facingY, ori = selDef() && selDef().orient;
  const canFace = sh.facing || !!fd || (ori && ori.kind === "facing"), canHalf = sh.half || sh.slab, canAxis = sh.axis || (ori && ori.kind === "axis"), canOpen = sh.open, canHang = sh.hang, canRail = sh.rail;
  const canUpDown = ori && ori.kind === "facing" && (ori.map.u || ori.map.d);
  if (tool === "erase" || !(canFace || canHalf || canAxis || canOpen || canHang || canRail)) { box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  const kids = [el("div", { class: "label", text: "Placement" })];
  if (canFace) {
    const btn = (f, label) => el("button", { class: "face-btn" + (place.f === f ? " on" : ""), text: label, title: "Face " + FACING_WORDS[f], onclick: () => { place.f = f; placementChanged(); } });
    kids.push(el("div", { class: "compass" },
      el("span"), btn("n", "▲ N"), el("span"),
      btn("w", "◀ W"), el("span", { class: "compass-mid", text: shapeIcon(selBlock) }), btn("e", "E ▶"),
      el("span"), btn("s", "▼ S"), el("span")));
    // some mod blocks (funnels, fans, bearings) can also point up or down
    if (canUpDown) kids.push(el("div", { class: "compass", style: { gridTemplateColumns: "1fr 1fr" } },
      ...[["u", "⬆ Up"], ["d", "⬇ Down"]].filter(([f]) => ori.map[f]).map(([f, label]) => btn(f, label))));
  }
  if (canHalf) {
    const opts = sh.slab ? [["b", "Bottom"], ["t", "Top"], ["d", "Double"]] : [["b", "Normal"], ["t", "Upside-down"]];
    kids.push(el("div", { class: "seg small-seg" }, ...opts.map(([h, label]) =>
      el("button", { class: place.h === h || (h === "t" && place.h === "d" && !sh.slab) ? "on" : "", text: label, onclick: () => { place.h = h; placementChanged(); } }))));
  }
  if (canAxis) {
    kids.push(el("div", { class: "seg small-seg" }, ...[["y", "Standing"], ["x", "E–W"], ["z", "N–S"]].map(([a, label]) =>
      el("button", { class: place.a === a ? "on" : "", text: label, onclick: () => { place.a = a; placementChanged(); } }))));
  }
  if (canOpen) {
    kids.push(el("div", { class: "seg small-seg" }, ...[[false, "Closed"], [true, "Open"]].map(([o, label]) =>
      el("button", { class: place.o === o ? "on" : "", text: label, onclick: () => { place.o = o; placementChanged(); } }))));
  }
  if (canRail) {
    // Rails bend and slope by themselves, but you can pick the shape too
    const straightOnly = /(powered|detector|activator)_rail$/.test(selDef().id || "");
    const opts = [[null, "✨ Auto"], ["north_south", "│ N–S"], ["east_west", "─ E–W"],
      ...(straightOnly ? [] : [["north_east", "└ N–E"], ["north_west", "┘ N–W"], ["south_east", "┌ S–E"], ["south_west", "┐ S–W"]]),
      ["ascending_north", "⬆ Up N"], ["ascending_east", "⬆ Up E"], ["ascending_south", "⬆ Up S"], ["ascending_west", "⬆ Up W"]];
    kids.push(el("div", { class: "label", text: "Rail shape", style: { marginTop: "2px" } }));
    kids.push(el("div", { class: "corner-grid" }, ...opts.map(([k, label]) =>
      el("button", { class: "face-btn" + (place.rs === k ? " on" : ""), text: label,
        title: k ? "Always use this shape" : "Let Blockprint link it to the rails around it, like Minecraft does. A rail one layer up makes a slope.",
        onclick: () => { place.rs = k; placementChanged(); } }))));
  }
  if (canHang) {
    kids.push(el("div", { class: "seg small-seg" }, ...[[null, "Auto"], ["stand", "Standing"], ["hang", "Hanging"]].map(([l, label]) =>
      el("button", { class: place.l === l ? "on" : "", text: label, title: l ? "" : "Hangs when there's nothing under it and something over it, like in Minecraft", onclick: () => { place.l = l; placementChanged(); } }))));
  }
  if (sh.corner) {
    // Stairs bend at corners by themselves, but you can pick the shape too
    const opts = [[null, "Auto"], ["straight", "Straight"], ["outer_left", "◸ Outer L"], ["outer_right", "◹ Outer R"], ["inner_left", "◺ Inner L"], ["inner_right", "◿ Inner R"]];
    kids.push(el("div", { class: "label", text: "Corner", style: { marginTop: "2px" } }));
    kids.push(el("div", { class: "corner-grid" }, ...opts.map(([k, label]) =>
      el("button", { class: "face-btn" + (place.k === k ? " on" : ""), text: label, title: k ? "Always use this shape" : "Let Blockprint bend it at corners, like Minecraft does",
        onclick: () => { place.k = k; placementChanged(); } }))));
  }
  kids.push(el("div", { class: "hint", text: [canFace || canAxis ? "R = turn" : null, canHalf ? "T = flip" : null, canOpen ? "O = open/close" : null, sh.corner ? "C = corner" : null, canHang ? "H = hang" : null, canRail ? "Rails link up by themselves" : null].filter(Boolean).join(" · ") }));
  const just = lastPlacedCells().length;
  if (just) kids.push(el("div", { class: "just-placed", text: `✏️ Changes here also fix the ${just === 1 ? "block" : just + " blocks"} you just placed` }));
  box.replaceChildren(...kids);
}

function rotatePlacement(dir = 1) {
  const sh = shapeOf(selDef()), ori = selDef() && selDef().orient;
  if (ori && ori.kind === "facing") {
    // goes around the compass, then up and down if the block can do that
    const order = [...FACINGS, ...["u", "d"].filter((f) => ori.map[f])];
    place.f = order[(order.indexOf(place.f) + dir + order.length) % order.length];
  }
  else if (sh.facing || (selDef() && selDef().facingY)) place.f = FACINGS[(Math.max(0, FACINGS.indexOf(place.f)) + dir + 4) % 4];
  else if (sh.axis || (ori && ori.kind === "axis")) place.a = { y: "x", x: "z", z: "y" }[place.a];
  else return;
  placementChanged((sh.axis || (ori && ori.kind === "axis")) && !sh.facing ? `Now ${place.a === "y" ? "standing up" : place.a === "x" ? "lying east–west" : "lying north–south"}` : `Now facing ${FACING_WORDS[place.f]}`);
}
function flipPlacement() {
  const sh = shapeOf(selDef());
  if (sh.slab) place.h = { b: "t", t: "d", d: "b" }[place.h];
  else if (sh.half) place.h = place.h === "b" ? "t" : "b";
  else return;
  placementChanged(sh.slab ? { b: "Bottom half", t: "Top half", d: "Double slab" }[place.h] : place.h === "t" ? "Upside-down" : "Right-side up");
}

// Which of the "just placed" blocks are still there, unchanged?
function lastPlacedCells() {
  if (!lastPlaced || !build) return [];
  const l = build.layers[lastPlaced.y];
  if (!l || lastPlaced.name !== selBlock) return [];
  return lastPlaced.cells.map((k) => k.split(",").map(Number)).filter(([r, c]) => l.cells[r] && cellName(l.cells[r][c]) === lastPlaced.name);
}

// Called whenever the Placement box changes (buttons or R, T, O, C keys).
// Re-does the blocks you just placed with the new setting.
function reapplyPlacement() {
  const list = lastPlacedCells();
  if (!list.length) return false;
  const l = build.layers[lastPlaced.y];
  const isDoor = selDef() && selDef().shape === "door";
  // a block the mirror made gets the mirrored version of the change
  const valFor = (t) => mirroredValue(!!t[2], !!t[3]);
  const changes = list.filter((t) => l.cells[t[0]][t[1]] !== valFor(t));
  if (!changes.length) return false;
  pushHistory();
  for (const t of changes) {
    const [r, c] = t, val = valFor(t);
    ownCells(l)[r][c] = val;
    // a door's other half turns and opens with it
    if (isDoor) for (const dy of [-1, 1]) {
      const l2 = build.layers[lastPlaced.y + dy];
      if (l2 && cellName(l2.cells[r][c]) === selBlock) ownCells(l2)[r][c] = val;
    }
    if (lastPlaced.y === active) { updateCell(r, c, true); updateCell(r - 1, c); updateCell(r + 1, c); updateCell(r, c - 1); updateCell(r, c + 1); }
  }
  if (lastPlaced.y !== active) schedule3D();
  renderMaterials(); markDirty();
  return true;
}

// Any change in the Placement box goes through here
function placementChanged(message) {
  const n = reapplyPlacement() ? lastPlacedCells().length : 0;
  renderPlacement();
  if (message || n) toast((message || "Placement changed") + (n ? ` · updated the ${n === 1 ? "block" : n + " blocks"} you just placed ✨` : ""));
}

/* ----- the block palette ----- */

function renderPaletteSets() {
  const sel = $("palette-set");
  const sets = Blocks.sets.filter((s) => s.names.length);
  if (!sets.some((s) => s.id === paletteSet)) paletteSet = "basics";
  sel.replaceChildren(...sets.map((s) => el("option", { value: s.id, text: `${s.label} (${s.names.length})`, selected: s.id === paletteSet })));
}

function renderPalette() {
  const q = paletteSearch.trim().toLowerCase();
  let names;
  if (q) {
    const words = q.split(/\s+/);
    names = Object.keys(Blocks.defs).filter((n) => { const h = (n + " " + (Blocks.defs[n].id || "")).toLowerCase(); return words.every((w) => h.includes(w)); })
      .sort((a, b) => (a.toLowerCase().startsWith(q) ? 0 : 1) - (b.toLowerCase().startsWith(q) ? 0 : 1) || a.localeCompare(b)).slice(0, 300);
  } else {
    const set = Blocks.sets.find((s) => s.id === paletteSet);
    names = set ? set.names.filter((n) => Blocks.get(n)) : [];
  }
  const rows = names.map((name) => {
    const sw = el("span", { class: "swatch" });
    swatchStyle(name, sw);
    const def = Blocks.get(name);
    return el("div", {
      class: "block-row" + (name === selBlock && tool !== "erase" ? " on" : ""), title: name + (def.id ? "  ·  " + def.id : "") + "\nRight-click to put it in the drawer",
      onclick: () => selectBlock(name),
      oncontextmenu: (e) => { e.preventDefault(); addToDrawer(name); },
    }, sw, el("span", { class: "block-name", text: name }), def.shape !== "cube" ? el("span", { class: "shape-tag", text: shapeOf(def).label }) : null);
  });
  if (!rows.length) rows.push(el("div", { class: "hint", style: { padding: "10px" }, text: q ? "No blocks match that search." : "This tab is empty." }));
  // The ⚙ Create tab only has simple stand-ins until the real mod is added
  if (!q && paletteSet === "create" && !Blocks.sets.some((s) => s.id.startsWith("mod:create"))) {
    rows.unshift(el("div", { class: "create-tip" },
      el("b", { text: "These are simple stand-ins." }),
      el("span", { text: " Blockprint can read the real machines (shapes, pictures, which way they face) right out of your Create mod." }),
      el("button", { class: "btn btn-small btn-yellow", text: "⚙ Get the real Create blocks", onclick: (e) => getRealCreate(e.target) })));
  }
  $("palette").replaceChildren(...rows);
}

function selectBlock(name) {
  selBlock = name;
  if (tool === "erase" || tool === "pick") tool = "paint";
  renderTools(); renderPalette(); renderDrawer();
}

/* ----- the block drawer ----- */

// Like sorting your pieces into a tray before you build: put the blocks
// this build needs in the drawer, then just click them as you go.
function renderDrawer() {
  if (!build) return;
  const names = (build.drawer || []).filter((n) => Blocks.get(n));
  const box = $("drawer-tiles");
  if (!names.length) {
    box.replaceChildren(el("div", { class: "drawer-empty", text: "Empty. Right-click a block in the list below, or use the buttons, to put blocks in here." }));
    return;
  }
  box.replaceChildren(...names.map((n) => {
    const sw = el("span", { class: "swatch drawer-swatch" });
    swatchStyle(n, sw);
    return el("button", {
      class: "drawer-tile" + (n === selBlock && tool !== "erase" ? " on" : ""), title: `${n}\nClick to use · Right-click to take out`,
      onclick: () => selectBlock(n),
      oncontextmenu: (e) => { e.preventDefault(); removeFromDrawer(n); },
    }, sw, el("span", { class: "drawer-name", text: n }));
  }));
}
function addToDrawer(names, quiet) {
  const list = build.drawer || (build.drawer = []);
  let added = 0;
  for (const n of [].concat(names)) if (Blocks.get(n) && !list.includes(n) && list.length < 60) { list.push(n); added++; }
  renderDrawer(); markDirty();
  if (!quiet) toast(added ? `Put ${added === 1 ? [].concat(names)[0] : added + " blocks"} in the drawer 🧺` : "That's already in the drawer");
}
function removeFromDrawer(n) {
  build.drawer = (build.drawer || []).filter((x) => x !== n);
  renderDrawer(); markDirty();
  toast(`Took ${n} out of the drawer`);
}
function usedBlockNames() {
  const counts = {};
  for (const l of build.layers) for (const row of l.cells) for (const v of row) if (v) { const n = cellName(v); counts[n] = (counts[n] || 0) + 1; }
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
}

function renderLayers() {
  const bar = $("layer-bar");
  const items = [el("span", { class: "label", text: "Layers" })];
  if (!build.ground) items.push(el("button", { class: "btn btn-small ground-btn", text: "🌱 Ground", title: "Add a Ground layer under Layer 1, for paths, farmland and ponds that sit in the grass (so fences and walls can go on top)", onclick: addGroundLayer }));
  build.layers.forEach((l, i) => {
    const isGround = build.ground && i === 0;
    const tab = el("div", { class: "layer-tab" + (i === active ? " on" : "") + (l.visible ? "" : " hidden-layer") + (isGround ? " ground-tab" : "") });
    tab.append(el("button", {
      class: "layer-eye", text: l.visible ? "👁" : "🙈", title: l.visible ? "Hide this layer" : "Show this layer",
      onclick: () => { l.visible = !l.visible; markDirty(); renderLayers(); refreshGhost(); updateAllCells(); },
    }));
    const nameBtn = el("button", {
      class: "layer-name", text: l.name, title: "Click to pick · Double-click to rename · PageUp/PageDown to move",
      onclick: () => setActiveLayer(i),
      ondblclick: () => startRename(i, tab, nameBtn),
    });
    tab.append(nameBtn);
    if (build.layers.length > 1 && (!build.ground || i > 0 || build.layers.length > 2)) tab.append(el("button", { class: "layer-x", text: "✕", title: isGround ? "Take away the Ground layer" : "Delete this layer", onclick: () => deleteLayer(i) }));
    items.push(tab);
  });
  if (build.layers.length < MAX_LAYERS) items.push(el("button", { class: "btn btn-small btn-green add-layer", text: "＋ Layer", onclick: addLayer }));
  bar.replaceChildren(...items);
  const on = bar.querySelector(".layer-tab.on");
  if (on) on.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function setActiveLayer(i) {
  if (i < 0 || i >= build.layers.length || i === active) return;
  active = i; lastPlaced = null; renderLayers(); refreshGhost(); updateAllCells(); renderNotes(); renderPlacement();
}

function startRename(i, tab, nameBtn) {
  const l = build.layers[i];
  const before = snapshot();
  const input = el("input", { class: "input layer-rename", value: l.name, maxlength: 30 });
  const done = () => {
    const newName = input.value.trim() || `Layer ${i + 1}`;
    if (newName !== l.name) { undoStack.push(before); redoStack = []; renderUndoButtons(); l.name = newName; markDirty(); }
    renderLayers(); renderNotes();
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === "Escape") input.blur(); });
  input.addEventListener("blur", done);
  nameBtn.replaceWith(input);
  input.focus(); input.select();
}

function addLayer() {
  if (build.layers.length >= MAX_LAYERS) return;
  pushHistory();
  build.layers.push(newLayer(build.gridSize, build.layers.length + (build.ground ? 0 : 1)));
  active = build.layers.length - 1;
  afterBigChange();
}

// The Ground layer goes under Layer 1. It takes the place of the green
// grass, so a dirt path or farmland sits IN the ground, and your fences
// and walls go right on top of it on Layer 1, like in Minecraft.
function addGroundLayer() {
  if (build.ground || build.layers.length >= MAX_LAYERS) return;
  pushHistory();
  const g = newLayer(build.gridSize, 0);
  g.name = "🌱 Ground";
  g.notes = "Paths, farmland, ponds and anything else that sits IN the grass. Your build starts on Layer 1, right on top.";
  build.layers.unshift(g);
  build.ground = true;
  active = 0;
  afterBigChange(); refreshGhost(); updateAllCells();
  toast("Added a 🌱 Ground layer under Layer 1. Paint paths here, then fences go on Layer 1!");
}

function deleteLayer(i) {
  if (build.layers.length <= 1) return;
  pushHistory();
  const name = build.layers[i].name;
  if (build.ground && i === 0) build.ground = false;
  build.layers.splice(i, 1);
  if (active >= build.layers.length) active = build.layers.length - 1;
  else if (active > i) active--;
  afterBigChange();
  toast(`Deleted “${name}” · Ctrl+Z brings it back`);
}

function changeGridSize(n) {
  if (n === build.gridSize) return;
  pushHistory();
  build.gridSize = n;
  build.mirrorAt = null; // the mirror line goes back to the middle of the new grid
  build.layers.forEach((l) => (l.cells = fitCells(l.cells, n)));
  afterBigChange();
  toast(`Grid is now ${n}×${n} · Ctrl+Z to undo`);
}

function afterBigChange() {
  renderSizes(); renderLayers(); buildGridDom(); renderNotes(); renderMaterials();
  markDirty();
}

function renderNotes() {
  $("notes-layer-name").textContent = layer().name;
  $("layer-notes").value = layer().notes;
}

/* ----- the little pictures in each grid square ----- */

// Each shape gets a tiny drawing (an SVG picture) so you can tell a
// fence from a door from a torch, looking down from above.
const iconCache = new Map();
const svg = (body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'>${body}</svg>`)}")`;
const ROT = { n: 0, e: 90, s: 180, w: 270 };
const rot = (f, body) => `<g transform='rotate(${ROT[f] || 0} 8 8)'>${body}</g>`;

function cellIcon(def, p, mask, color) {
  const key = [def.name, def.shape, p.f, p.h, p.a, p.o, mask, color].join("|");
  if (iconCache.has(key)) return iconCache.get(key);
  const c = color, d = mixHex(color, "#000000", 0.4);
  const has = (k) => mask.includes(k);
  const soul = /soul/i.test(def.name);
  let b = "", full = false, overlay = "";
  switch (def.shape) {
    case "slab": full = true;
      if (p.h !== "d") overlay = `<rect x='0' y='7.4' width='16' height='1.2' fill='rgba(255,255,255,.85)'/><rect x='4' y='${p.h === "t" ? 2.5 : 9.5}' width='8' height='4' rx='1' fill='rgba(0,0,0,.38)'/>`;
      break;
    case "stairs": {
      full = true;
      // Corners: the arrow leans toward the corner, and a little square
      // shows where the high part of the step is
      const tilt = { outer_left: -45, inner_left: -45, outer_right: 45, inner_right: 45 }[mask] || 0;
      const corner = mask === "outer_left" ? "<rect x='1' y='1' width='5' height='5' rx='1'/>"
        : mask === "outer_right" ? "<rect x='10' y='1' width='5' height='5' rx='1'/>"
        : mask === "inner_left" ? "<path d='M1 1h14v5H6v9H1z'/>"
        : mask === "inner_right" ? "<path d='M1 1h14v14h-5V6H1z'/>" : "";
      overlay = rot(p.f, (corner ? `<g fill='rgba(0,0,0,.28)'>${corner}</g>` : "") +
        `<g transform='rotate(${tilt} 8 8)'><path d='M8 1.5 L13.5 8 H10 V14.5 H6 V8 H2.5 Z' fill='rgba(255,255,255,.88)' stroke='rgba(0,0,0,.5)' stroke-width='.8'/></g>`) +
        (p.h === "t" ? `<circle cx='13' cy='13' r='1.8' fill='rgba(0,0,0,.55)'/>` : "");
      break;
    }
    case "facecube": full = true; overlay = rot(p.f, `<rect x='3' y='0' width='10' height='2.2' fill='rgba(0,0,0,.5)'/>`); break;
    case "pillar": full = true;
      overlay = p.a === "x" ? `<path d='M0 5h16M0 11h16' stroke='rgba(0,0,0,.25)'/>` : p.a === "z" ? `<path d='M5 0v16M11 0v16' stroke='rgba(0,0,0,.25)'/>` : "";
      break;
    case "liquid": full = true; overlay = `<path d='M1 5 q2 -2 4 0 t4 0 t4 0 M1 11 q2 -2 4 0 t4 0 t4 0' stroke='rgba(255,255,255,.6)' fill='none' stroke-width='1.2'/>`; break;
    case "path": full = true; overlay = `<rect x='0' y='0' width='16' height='16' fill='none' stroke='rgba(0,0,0,.28)' stroke-width='1.4'/>`; break;
    case "rail": {
      // mask is the rail's shape, like "north_south" or "ascending_east"
      const tie = "#7a5634", steel = "#9aa0a6";
      const straightRail = `<g fill='${tie}'><rect x='2' y='1' width='12' height='2'/><rect x='2' y='5' width='12' height='2'/><rect x='2' y='9' width='12' height='2'/><rect x='2' y='13' width='12' height='2'/></g><g fill='${steel}' stroke='#5c6066' stroke-width='.4'><rect x='4' y='0' width='1.6' height='16'/><rect x='10.4' y='0' width='1.6' height='16'/></g>`;
      const curveRail = `<g stroke='${tie}' stroke-width='2'><path d='M16 1v6M10 3l3 5M4 8l6 3M1 12h7M0 16h0'/></g><g fill='none' stroke='${steel}' stroke-width='1.6'><path d='M16 4.5A11.5 11.5 0 0 0 4.5 16'/><path d='M16 11A5 5 0 0 0 11 16'/></g>`;
      const turn = { north_south: "n", east_west: "e", south_east: "n", south_west: "e", north_west: "s", north_east: "w",
        ascending_north: "n", ascending_east: "e", ascending_south: "s", ascending_west: "w" }[mask] || "n";
      const upArrow = mask.startsWith("ascending_") ? `<path d='M8 2.5 L11 6.5 H9.2 V9 H6.8 V6.5 H5 Z' fill='#fff' stroke='rgba(0,0,0,.6)' stroke-width='.6'/>` : "";
      b = rot(turn, (/^(north|south)_(east|west)$/.test(mask) ? curveRail : straightRail) + upArrow);
      break;
    }
    case "carpet": full = true; overlay = `<g fill='rgba(255,255,255,.4)'><rect x='3' y='3' width='1.2' height='1.2'/><rect x='11' y='3' width='1.2' height='1.2'/><rect x='7' y='7' width='1.2' height='1.2'/><rect x='3' y='11' width='1.2' height='1.2'/><rect x='11' y='11' width='1.2' height='1.2'/></g>`; break;
    case "trapdoor":
      if (p.o) b = rot(p.f, `<rect x='0' y='12.5' width='16' height='3.5' fill='${c}' stroke='${d}' stroke-width='.6'/>`);
      else { full = true; overlay = `<rect x='1.5' y='1.5' width='13' height='13' fill='none' stroke='rgba(0,0,0,.45)'/><rect x='4' y='7' width='8' height='2' fill='rgba(0,0,0,.4)'/>`; }
      break;
    case "fence":
      b = `<g fill='${c}' stroke='${d}' stroke-width='.5'>${has("n") ? "<rect x='7' y='0' width='2' height='7'/>" : ""}${has("s") ? "<rect x='7' y='9' width='2' height='7'/>" : ""}${has("w") ? "<rect x='0' y='7' width='7' height='2'/>" : ""}${has("e") ? "<rect x='9' y='7' width='7' height='2'/>" : ""}<rect x='5.5' y='5.5' width='5' height='5'/></g>`;
      break;
    case "wall": {
      const straight = (has("n") && has("s") && !has("e") && !has("w")) || (has("e") && has("w") && !has("n") && !has("s"));
      b = `<g fill='${c}' stroke='${d}' stroke-width='.5'>${has("n") ? "<rect x='5' y='0' width='6' height='8'/>" : ""}${has("s") ? "<rect x='5' y='8' width='6' height='8'/>" : ""}${has("w") ? "<rect x='0' y='5' width='8' height='6'/>" : ""}${has("e") ? "<rect x='8' y='5' width='8' height='6'/>" : ""}${straight ? "" : "<rect x='3.5' y='3.5' width='9' height='9'/>"}</g>`;
      break;
    }
    case "pane": {
      const any = mask.length > 0;
      b = `<g fill='${c}' stroke='${d}' stroke-width='.4'>${has("n") ? "<rect x='7' y='0' width='2' height='8'/>" : ""}${has("s") ? "<rect x='7' y='8' width='2' height='8'/>" : ""}${has("w") ? "<rect x='0' y='7' width='8' height='2'/>" : ""}${has("e") ? "<rect x='8' y='7' width='8' height='2'/>" : ""}${any ? "<rect x='6.5' y='6.5' width='3' height='3'/>" : "<rect x='7' y='2' width='2' height='12'/><rect x='2' y='7' width='12' height='2'/>"}</g>`;
      break;
    }
    case "gate": b = rot(p.f, p.o
      ? `<rect x='0' y='8' width='2.5' height='8' fill='${c}' stroke='${d}' stroke-width='.5'/><rect x='13.5' y='8' width='2.5' height='8' fill='${c}' stroke='${d}' stroke-width='.5'/><rect x='0' y='5.5' width='2.5' height='5' fill='${d}'/><rect x='13.5' y='5.5' width='2.5' height='5' fill='${d}'/>`
      : `<rect x='0' y='6.5' width='16' height='3' fill='${c}' stroke='${d}' stroke-width='.5'/><rect x='0' y='5.5' width='2.5' height='5' fill='${d}'/><rect x='13.5' y='5.5' width='2.5' height='5' fill='${d}'/>`); break;
    case "door": b = rot(p.f, p.o
      ? `<rect x='12.5' y='0' width='3.5' height='16' fill='${c}' stroke='${d}' stroke-width='.6'/><path d='M12.5 16 A12.5 12.5 0 0 0 0 3.5' fill='none' stroke='${d}' stroke-width='.6' stroke-dasharray='1.2 1'/>`
      : `<rect x='0' y='12.5' width='16' height='3.5' fill='${c}' stroke='${d}' stroke-width='.6'/><circle cx='3' cy='11.2' r='1.1' fill='${d}'/>`); break;
    case "ladder": b = rot(p.f, `<rect x='1' y='14' width='14' height='2' fill='${c}'/><path d='M3 12v4M8 12v4M13 12v4' stroke='${d}' stroke-width='1.2'/>`); break;
    case "torch": b = `<circle cx='8' cy='8' r='3.6' fill='${soul ? "rgba(90,220,240,.35)" : "rgba(255,200,60,.35)"}'/><circle cx='8' cy='8' r='2' fill='${soul ? "#6fe8ff" : "#ffcf4a"}' stroke='#7a5020' stroke-width='.9'/>`; break;
    case "lantern": b = (mask === "h" ? `<path d='M8 0v4.5' stroke='#55555e' stroke-width='1.4' stroke-dasharray='1.2 .8'/>` : "") +
      `<rect x='4.5' y='4.5' width='7' height='7' rx='1.2' fill='#3a3a42'/><rect x='6' y='6' width='4' height='4' fill='${soul ? "#6fe8ff" : "#ffd060"}'/>`; break;
    case "campfire": b = `<path d='M2 3 L14 13 M14 3 L2 13' stroke='#6b4a2a' stroke-width='2.6' stroke-linecap='round'/><path d='M8 3.5 C10.5 6.5 11.5 8 10.6 10.5 C9.8 12.5 6.2 12.5 5.4 10.5 C4.6 8.5 6.4 6.5 8 3.5Z' fill='${soul ? "#3ad9e0" : "#f08a1b"}'/>`; break;
    case "fire": b = `<path d='M8 1 C11 5 13 7 12 11 C11 14 5 14 4 11 C3 8 6 6 8 1 Z' fill='${soul ? "#2ab7c9" : "#f08a1b"}'/><path d='M8 6 C9.5 8 10 9.5 9.5 11 C9 12.5 7 12.5 6.5 11 C6 9.5 7 8.5 8 6Z' fill='${soul ? "#bff8ff" : "#ffd84a"}'/>`; break;
    case "cross": b = `<path d='M3.5 3.5 L12.5 12.5 M12.5 3.5 L3.5 12.5' stroke='${c}' stroke-width='2.4' stroke-linecap='round'/><circle cx='8' cy='8' r='2.2' fill='${c}' stroke='${d}' stroke-width='.6'/>`; break;
    case "chest": b = `<rect x='1.5' y='1.5' width='13' height='13' rx='1.6' fill='${c}' stroke='${d}' stroke-width='.8'/>` + rot(p.f, `<rect x='6.8' y='0.6' width='2.4' height='3' rx='.4' fill='#e0e0e0' stroke='#555' stroke-width='.4'/>`); break;
    case "rod": case "thinrod": case "pipe": {
      const w = def.shape === "pipe" ? 8 : def.shape === "rod" ? 4.4 : 2.4;
      b = p.a === "y" ? `<circle cx='8' cy='8' r='${w / 2 + 0.4}' fill='${c}' stroke='${d}' stroke-width='.7'/>`
        : p.a === "x" ? `<rect x='0' y='${8 - w / 2}' width='16' height='${w}' fill='${c}' stroke='${d}' stroke-width='.6'/>`
        : `<rect x='${8 - w / 2}' y='0' width='${w}' height='16' fill='${c}' stroke='${d}' stroke-width='.6'/>`;
      break;
    }
    case "cog": case "bigcog": {
      const big = def.shape === "bigcog";
      b = p.a === "y" ? `<circle cx='8' cy='8' r='${big ? 7.6 : 6}' fill='${c}' stroke='${d}' stroke-width='1.6' stroke-dasharray='1.6 1.2'/><circle cx='8' cy='8' r='2' fill='${d}'/>`
        : rot(p.a === "x" ? "e" : "n", `<rect x='${big ? 0 : 1.5}' y='6' width='${big ? 16 : 13}' height='4' fill='${c}' stroke='${d}' stroke-width='.7'/><rect x='6' y='0' width='4' height='16' fill='${d}' opacity='.5'/>`);
      break;
    }
    case "model": {
      full = true;
      const ori = def.orient;
      let arrow = "";
      if (ori && ori.kind === "facing") arrow = p.f === "u" ? `<circle cx='8' cy='8' r='3' fill='rgba(255,255,255,.85)' stroke='rgba(0,0,0,.5)' stroke-width='.7'/><circle cx='8' cy='8' r='1' fill='rgba(0,0,0,.6)'/>`
        : p.f === "d" ? `<circle cx='8' cy='8' r='3' fill='rgba(255,255,255,.85)' stroke='rgba(0,0,0,.5)' stroke-width='.7'/><path d='M6.3 6.3l3.4 3.4M9.7 6.3l-3.4 3.4' stroke='rgba(0,0,0,.6)' stroke-width='.9'/>`
        : rot(p.f, `<path d='M8 2 L11.5 6.5 H9.3 V11 H6.7 V6.5 H4.5 Z' fill='rgba(255,255,255,.85)' stroke='rgba(0,0,0,.5)' stroke-width='.6'/>`);
      else if ((ori && ori.kind === "axis") || def.facingY) arrow = ori && ori.kind === "axis" ? (p.a === "x" ? `<path d='M1 8h14' stroke='rgba(255,255,255,.85)' stroke-width='2.2'/>` : p.a === "z" ? `<path d='M8 1v14' stroke='rgba(255,255,255,.85)' stroke-width='2.2'/>` : `<circle cx='8' cy='8' r='2.4' fill='rgba(255,255,255,.85)'/>`)
        : rot(p.f, `<path d='M8 2 L11.5 6.5 H9.3 V11 H6.7 V6.5 H4.5 Z' fill='rgba(255,255,255,.85)' stroke='rgba(0,0,0,.5)' stroke-width='.6'/>`);
      overlay = `<rect x='1' y='1' width='14' height='14' rx='2' fill='none' stroke='rgba(255,255,255,.55)' stroke-dasharray='2 1.5'/>` + arrow;
      break;
    }
    default: full = true;
  }
  const res = { full, overlay: overlay ? svg(overlay) : null, icon: b ? svg(b) : null };
  iconCache.set(key, res);
  return res;
}

// A little emoji for the middle of the placement compass
function shapeIcon(name) {
  const s = (Blocks.get(name) || {}).shape;
  return { stairs: "🪜", door: "🚪", trapdoor: "🟫", chest: "🧰", ladder: "🪜", gate: "🚧", facecube: "🔲", model: "🧩" }[s] || "⬛";
}

function neighborMask(r, c, def, p) {
  if (def.shape === "rail" && p) {
    const n = build.gridSize;
    const at = (y, rr, cc) => { const l = build.layers[y]; return !l || !l.visible || rr < 0 || cc < 0 || rr >= n || cc >= n ? null : l.cells[rr][cc]; };
    return railShape(p, (dx, dy, dz) => at(active + dy, r + dz, c + dx), def);
  }
  if (def.shape === "lantern" && p) {
    const at = (y) => (build.layers[y] && build.layers[y].visible ? build.layers[y].cells[r][c] : null);
    return lanternHangs(p, at(active - 1), at(active + 1)) ? "h" : "";
  }
  if (def.shape === "stairs" && p) {
    const cells = layer().cells, n = build.gridSize;
    return stairShape(p, (dx, dz) => { const rr = r + dz, cc = c + dx; return rr < 0 || cc < 0 || rr >= n || cc >= n ? null : cells[rr][cc]; });
  }
  if (!shapeOf(def).connect) return "";
  const cells = layer().cells, n = build.gridSize;
  const get = (rr, cc) => (rr < 0 || cc < 0 || rr >= n || cc >= n ? null : cellName(cells[rr][cc]));
  return ["n", "e", "s", "w"].filter((d) => connectsTo(def, d === "n" ? get(r - 1, c) : d === "s" ? get(r + 1, c) : d === "e" ? get(r, c + 1) : get(r, c - 1))).join("");
}

/* ----- the grid itself ----- */

function buildGridDom() {
  const grid = $("grid"), n = build.gridSize;
  cellEls = [];
  const frag = document.createDocumentFragment();
  for (let r = 0; r < n; r++) {
    const row = [];
    for (let c = 0; c < n; c++) {
      const d = el("div", { class: "cell" });
      d.dataset.r = r; d.dataset.c = c;
      row.push(d); frag.append(d);
    }
    cellEls.push(row);
  }
  frag.append(el("div", { class: "grid-guides" }));
  grid.replaceChildren(frag);
  sizeGrid();
  refreshGhost();
  updateAllCells();
}

// Picks a square size. "Fit" makes the whole grid fit the space you
// have; zooming in makes the squares bigger, and you scroll around.
let gridZoom = 1;          // 1 = fit, 2 = twice as big, and so on
let gridCell = 20;         // how many pixels wide one square is right now
const GRID_ZOOMS = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6];
try { gridZoom = Number(localStorage.getItem("blockprint-grid-zoom")) || 1; } catch {}
function fitCellSize() {
  const area = $("grid-area"), n = build.gridSize;
  const room = Math.min(area.clientWidth, area.clientHeight) - 40;
  return Math.max(6, Math.min(52, Math.floor(room / n) - 1));
}
function sizeGrid() {
  if (!build) return;
  const n = build.gridSize;
  const size = Math.max(5, Math.min(140, Math.round(fitCellSize() * gridZoom)));
  gridCell = size;
  const grid = $("grid");
  grid.style.gridTemplateColumns = `repeat(${n}, ${size}px)`;
  grid.style.gridAutoRows = `${size}px`;
  // tiny squares squeeze out the gaps between them
  grid.classList.toggle("tight", size < 12);
  drawGuides();
  $("gz-label").textContent = gridZoom === 1 ? "Fit" : Math.round(gridZoom * 100) + "%";
}

// Counting lines every 4 squares, and a colored line down the middle,
// so it's easy to count blocks and keep both sides of a house even
function drawGuides() {
  const g = $("grid").querySelector(".grid-guides");
  if (!g || !build) return;
  const n = build.gridSize, gap = $("grid").classList.contains("tight") ? 0 : 1, P = gridCell + gap;
  const total = n * P - gap;
  g.style.width = total + "px"; g.style.height = total + "px";
  const every = look.guideEvery || 4;
  // (a 2px line that sits right on the gap between square 4 and square 5, 8 and 9...)
  const line = (dir, color) => `repeating-linear-gradient(${dir}, ${color} 0 1px, transparent 1px ${every * P - 1}px, ${color} ${every * P - 1}px ${every * P}px)`;
  const mid = Math.round((n / 2) * P - gap / 2);
  const midLine = (dir) => `linear-gradient(${dir}, transparent ${mid - 1}px, var(--guide-mid) ${mid - 1}px ${mid + 1}px, transparent ${mid + 1}px)`;
  const parts = [];
  // the mirror line(s) are thick, so you can see where the mirror flips
  // (it sits wherever the mirror line is, which isn't always the middle)
  const ax = mirrorAxis(), at = (h2) => Math.round(((h2 + 1) / 2) * P - gap / 2);
  const thick = (dir, m) => `linear-gradient(${dir}, transparent ${m - 2}px, #e40cbb ${m - 2}px ${m + 2}px, transparent ${m + 2}px)`;
  if (mirror === "lr" || mirror === "both") parts.push(thick("90deg", at(ax.c2)));
  if (mirror === "fb" || mirror === "both") parts.push(thick("180deg", at(ax.r2)));
  if (look.centerLine) parts.push(midLine("90deg"), midLine("180deg"));
  parts.push(line("90deg", "var(--guide)"), line("180deg", "var(--guide)"));
  g.style.backgroundImage = parts.join(",");
  g.style.backgroundPosition = "0 0";
  $("grid").classList.toggle("guides-off", !look.guides && mirror === "off");
}

function setGridZoom(z, anchor) {
  const sc = $("grid-scroll"), before = gridCell;
  // remember which spot is under the mouse (or the middle), so it stays put
  const r = sc.getBoundingClientRect();
  const ax = anchor ? anchor.x - r.left : sc.clientWidth / 2, ay = anchor ? anchor.y - r.top : sc.clientHeight / 2;
  const gx = sc.scrollLeft + ax, gy = sc.scrollTop + ay;
  gridZoom = Math.max(0.5, Math.min(6, z));
  try { localStorage.setItem("blockprint-grid-zoom", String(gridZoom)); } catch {}
  sizeGrid();
  const k = gridCell / before;
  sc.scrollLeft = gx * k - ax; sc.scrollTop = gy * k - ay;
}
function gridZoomStep(dir, anchor) {
  const i = GRID_ZOOMS.findIndex((z) => z >= gridZoom - 0.001);
  const next = GRID_ZOOMS[Math.min(GRID_ZOOMS.length - 1, Math.max(0, (i < 0 ? GRID_ZOOMS.length - 1 : i) + dir))];
  setGridZoom(next, anchor);
}

function refreshGhost() {
  const n = build.gridSize;
  ghost = mkGrid(n);
  // Layers closest to the one you're on show through first
  const order = build.layers.map((_, i) => i).filter((i) => i !== active).sort((a, b) => Math.abs(a - active) - Math.abs(b - active));
  for (const i of order) {
    const l = build.layers[i];
    if (!l.visible) continue;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!ghost[r][c] && l.cells[r][c]) ghost[r][c] = cellName(l.cells[r][c]);
  }
}

function updateCell(r, c, pop = false) {
  const d = cellEls[r] && cellEls[r][c];
  if (!d) return;
  const v = layer().cells[r][c], g = ghost[r][c];
  const ghostBg = g ? hexToRgba(blockColor(g), 0.3) : "";
  if (v) {
    const p = parseCell(v), def = Blocks.get(p.name) || { name: p.name, shape: "cube", color: colorFromText(p.name) };
    const color = blockColor(p.name);
    const look = cellIcon(def, p, neighborMask(r, c, def, p), color);
    const k = look.full && Textures.enabled ? Textures.keyFor(def, def.shape === "pillar" ? "side" : "top") : null;
    const url = k && Textures.url(k);
    const layers = [], sizes = [], blends = [];
    if (look.overlay) { layers.push(look.overlay); sizes.push("100% 100%"); blends.push("normal"); }
    if (look.icon) { layers.push(look.icon); sizes.push("100% 100%"); blends.push("normal"); }
    const tint = url && Textures.tint(def, k);
    if (url) { layers.push(`url("${url}")`); sizes.push(`100% ${Textures.frames(k) * 100}%`); blends.push(tint ? "multiply" : "normal"); }
    d.style.backgroundImage = layers.join(",");
    d.style.backgroundSize = sizes.join(",");
    d.style.backgroundBlendMode = blends.join(",");
    d.style.backgroundColor = look.full ? tint || color : ghostBg;
    d.classList.toggle("filled", look.full);
    d.classList.toggle("shaped", !look.full);
    d.title = describeCell(v);
  } else {
    d.style.backgroundImage = ""; d.style.backgroundSize = ""; d.style.backgroundBlendMode = "";
    d.style.backgroundColor = ghostBg;
    d.classList.remove("filled", "shaped");
    d.title = g ? `${g} (on another layer)` : "";
  }
  if (pop) { d.classList.remove("pop"); void d.offsetWidth; d.classList.add("pop"); }
  schedule3D();
}

function updateAllCells() {
  const n = build.gridSize;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) updateCell(r, c);
}

function cellFromPoint(x, y) {
  const t = document.elementFromPoint(x, y);
  return t && t.classList.contains("cell") && t.parentElement === $("grid") ? t : null;
}

/* ----- the mirror ----- */

// Mirror paints the other side for you. "lr" flips across the up-and-down
// middle line (left side <-> right side), "fb" flips across the
// side-to-side middle line (front <-> back), "both" does all four corners.
let mirror = "off";
try { mirror = localStorage.getItem("blockprint-mirror") || "off"; } catch {}
const MIRRORS = ["off", "lr", "fb", "both"];
const MIRROR_WORDS = { off: "Mirror off", lr: "Mirror ↔ left and right", fb: "Mirror ↕ front and back", both: "Mirror ✚ all four corners" };
function setMirror(m) {
  mirror = MIRRORS.includes(m) ? m : "off";
  try { localStorage.setItem("blockprint-mirror", mirror); } catch {}
  renderMirror();
  if (build) drawGuides();
}
// Clicking the 🪞 button goes off -> left/right -> front/back -> all four -> off.
// The line stays where you put it (it's saved with the build).
function nextMirror() {
  setMirror(MIRRORS[(MIRRORS.indexOf(mirror) + 1) % MIRRORS.length]);
  toast("🪞 " + MIRROR_WORDS[mirror] + (mirror !== "off" ? " · Shift+click a square to move the line, right-click 🪞 to center it on your build" : ""));
}
function renderMirror() {
  const b = $("gz-mirror");
  if (!b) return;
  b.textContent = { off: "🪞 Mirror", lr: "🪞 ↔", fb: "🪞 ↕", both: "🪞 ✚" }[mirror];
  b.classList.toggle("on", mirror !== "off");
  b.title = MIRROR_WORDS[mirror] + " · click to change (M) · right-click: line to the middle of your build · Shift+click a square: line goes there";
}
// Where the mirror line sits. It's counted in HALF squares, so it can go
// right down the middle of a square (odd-width builds, like 15 wide) or on
// the line between two squares (even-width builds, like 16 wide).
//   c2 = 2 x the column of the line, r2 = 2 x the row of the line
// A square at column c lands on column (c2 - c) on the other side.
function mirrorAxis() {
  const n = build.gridSize, mid = n - 1, a = build.mirrorAt;
  const ok = (v) => Number.isInteger(v) && v >= 0 && v <= 2 * (n - 1);
  return { c2: a && ok(a.c2) ? a.c2 : mid, r2: a && ok(a.r2) ? a.r2 : mid };
}
// Finds the middle of everything you've built (all layers), so the mirror
// line can sit right down the middle of your house instead of the grid.
function buildMiddle() {
  const n = build.gridSize;
  let r0 = n, r1 = -1, c0 = n, c1 = -1;
  for (const l of build.layers) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!l.cells[r][c]) continue;
    if (r < r0) r0 = r; if (r > r1) r1 = r; if (c < c0) c0 = c; if (c > c1) c1 = c;
  }
  return r1 < 0 ? null : { c2: c0 + c1, r2: r0 + r1 };
}
function setMirrorAt(a, words) {
  build.mirrorAt = a;
  drawGuides(); markDirty();
  if (words) toast(words);
}
function centerMirrorOnBuild(quiet) {
  const m = buildMiddle();
  if (!m) { if (!quiet) toast("There's nothing built yet, so the mirror line stays in the middle of the grid."); return; }
  setMirrorAt(m, quiet ? null : "🪞 The mirror line is now down the middle of your build.");
}
// The square(s) that copy this one: [row, column, flipLR, flipFB]
function mirrorTargets(r, c) {
  const n = build.gridSize, { c2, r2 } = mirrorAxis(), out = [[r, c, false, false]];
  if (mirror === "lr" || mirror === "both") out.push([r, c2 - c, true, false]);
  if (mirror === "fb" || mirror === "both") out.push([r2 - r, c, false, true]);
  if (mirror === "both") out.push([r2 - r, c2 - c, true, true]);
  const seen = new Set();
  return out.filter(([rr, cc]) => {
    if (rr < 0 || cc < 0 || rr >= n || cc >= n) return false; // the other side is off the grid
    const k = rr + "," + cc; if (seen.has(k)) return false; seen.add(k); return true;
  });
}
// Turns a block to match its mirror side: stairs facing east on the
// left become stairs facing west on the right, and so on.
const SWAP_LR = { e: "w", w: "e" }, SWAP_FB = { n: "s", s: "n" };
const SWAP_CORNER = { outer_left: "outer_right", outer_right: "outer_left", inner_left: "inner_right", inner_right: "inner_left" };
function mirrorState(st, lr, fb) {
  if (!lr && !fb) return st;
  const out = { ...st };
  if (lr && SWAP_LR[out.f]) out.f = SWAP_LR[out.f];
  if (fb && SWAP_FB[out.f]) out.f = SWAP_FB[out.f];
  if (lr !== fb && out.k && SWAP_CORNER[out.k]) out.k = SWAP_CORNER[out.k];
  if (out.rs) out.rs = out.rs.replace(/east|west|north|south/g, (w) => (lr && { east: "west", west: "east" }[w]) || (fb && { north: "south", south: "north" }[w]) || w);
  return out;
}
const mirroredValue = (lr, fb) => makeCell(selBlock, mirrorState(place, lr, fb));

function applyAt(r, c, mode) {
  let changed = false;
  for (const [rr, cc, lr, fb] of mirrorTargets(r, c)) {
    const val = mode === "erase" ? null : mirroredValue(lr, fb);
    if (val && stroke && stroke.placed) stroke.placed.add([rr, cc, lr ? 1 : 0, fb ? 1 : 0].join(","));
    if (layer().cells[rr][cc] === val) continue;
    ownCells(layer())[rr][cc] = val;
    updateCell(rr, cc, val !== null);
    // neighbors may need to connect (fences, walls, panes)
    updateCell(rr - 1, cc); updateCell(rr + 1, cc); updateCell(rr, cc - 1); updateCell(rr, cc + 1);
    changed = true;
  }
  return changed;
}


function floodFill(r, c) {
  const cells = ownCells(layer()), n = build.gridSize;
  const filled = [];
  let any = false;
  // with the mirror on, the matching spot on the other side gets filled too
  for (const [sr, sc, lr, fb] of mirrorTargets(r, c)) {
    const target = cells[sr][sc], v = mirroredValue(lr, fb);
    if (target === v) continue;
    const queue = [[sr, sc]];
    while (queue.length) {
      const [cr, cc] = queue.pop();
      if (cr < 0 || cr >= n || cc < 0 || cc >= n || cells[cr][cc] !== target) continue;
      cells[cr][cc] = v; any = true;
      if (v && filled.length < 400) filled.push([cr, cc, lr ? 1 : 0, fb ? 1 : 0].join(","));
      queue.push([cr - 1, cc], [cr + 1, cc], [cr, cc - 1], [cr, cc + 1]);
    }
  }
  if (!any) return false;
  const val = placedValue();
  lastPlaced = val ? { y: active, name: selBlock, cells: filled } : null;
  renderPlacement();
  updateAllCells();
  return true;
}

// Opens or closes a door, trapdoor or fence gate that's already placed
function toggleOpenAt(y, r, c, quiet) {
  const l = build.layers[y], v = l && l.cells[r] && l.cells[r][c];
  if (!v) return false;
  const p = parseCell(v), def = Blocks.get(p.name);
  if (!def || !shapeOf(def).open) { if (!quiet) toast("Ctrl+click opens and closes doors, trapdoors and fence gates."); return false; }
  pushHistory();
  const nv = makeCell(p.name, { ...p, o: !p.o });
  ownCells(l)[r][c] = nv;
  // doors are two blocks tall: swing the matching half above or below too
  if (def.shape === "door") for (const dy of [-1, 1]) {
    const l2 = build.layers[y + dy];
    if (l2 && cellName(l2.cells[r][c]) === p.name) ownCells(l2)[r][c] = makeCell(p.name, { ...parseCell(l2.cells[r][c]), o: !p.o });
  }
  if (y === active) updateCell(r, c, true); else schedule3D();
  markDirty(); renderUndoButtons();
  if (!quiet) toast(`${p.name} ${p.o ? "closed" : "opened"} 🚪`);
  return true;
}
window.toggleOpenAt = toggleOpenAt; // the 3D walk mode uses this for right-click

// Picks up the block (and how it's turned) from a square
function pickAt(r, c) {
  const v = layer().cells[r][c] || null;
  if (!v) { toast("That square is empty."); return; }
  const p = parseCell(v);
  if (!Blocks.get(p.name)) { toast(`Blockprint doesn't know “${p.name}”.`); return; }
  Object.assign(place, { f: p.f, h: p.h, a: p.a, o: p.o, k: p.k, l: p.l, rs: p.rs });
  selectBlock(p.name);
  lastPlaced = { y: active, name: p.name, cells: [r + "," + c] }; // now the Placement box can turn this one
  renderPlacement();
  const set = Blocks.sets.find((s) => s.names.includes(p.name));
  if (set && !paletteSearch) { paletteSet = set.id; renderPaletteSets(); renderPalette(); }
  toast(`Picked ${describeCell(v)} 💧`);
}

let spaceDown = false, pan = null, pathTipShown = false;
function setupGridMouse() {
  const grid = $("grid"), sc = $("grid-scroll");
  // Ctrl + mouse wheel zooms the grid (right where the mouse is)
  sc.addEventListener("wheel", (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault(); e.stopPropagation();
    gridZoomStep(e.deltaY < 0 ? 1 : -1, { x: e.clientX, y: e.clientY });
  }, { passive: false });
  // Hold Space and drag to slide around (like in Photoshop)
  sc.addEventListener("pointerdown", (e) => {
    if (!spaceDown) return;
    e.preventDefault(); e.stopPropagation();
    pan = { x: e.clientX, y: e.clientY, l: sc.scrollLeft, t: sc.scrollTop };
    sc.classList.add("dragging"); sc.setPointerCapture(e.pointerId);
  }, true);
  sc.addEventListener("pointermove", (e) => {
    if (pan) { sc.scrollLeft = pan.l - (e.clientX - pan.x); sc.scrollTop = pan.t - (e.clientY - pan.y); return; }
    const cell = cellFromPoint(e.clientX, e.clientY), box = $("grid-coords");
    if (cell && build && look.coords) {
      const n = build.gridSize, r = +cell.dataset.r, c = +cell.dataset.c;
      const ax = mirrorAxis(), fromLine = mirror === "fb" ? Math.abs(2 * r - ax.r2) / 2 : Math.abs(2 * c - ax.c2) / 2;
      box.textContent = `${layer().name} · row ${r + 1} · column ${c + 1}` + (mirror !== "off"
        ? `  (${fromLine} from the mirror line)`
        : n % 2 === 0 ? `  (${Math.abs(c + 0.5 - n / 2) + 0.5} from the middle)` : "");
      box.classList.remove("hidden");
    } else box.classList.add("hidden");
  });
  sc.addEventListener("pointerleave", () => $("grid-coords").classList.add("hidden"));
  const endPan = () => { pan = null; sc.classList.remove("dragging"); };
  sc.addEventListener("pointerup", endPan); sc.addEventListener("pointercancel", endPan);
  const spaceOk = (e) => e.code === "Space" && build && !modalClose && !$("editor-view").classList.contains("hidden") &&
    !["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) && !(window.Viewer3D && Viewer3D.isWalking());
  window.addEventListener("keydown", (e) => {
    if (!spaceOk(e)) return;
    e.preventDefault(); // (so Space doesn't also press whatever button you clicked last)
    if (!spaceDown) { spaceDown = true; sc.classList.add("panning"); }
  });
  window.addEventListener("keyup", (e) => { if (e.code === "Space") { if (spaceOk(e)) e.preventDefault(); spaceDown = false; sc.classList.remove("panning"); } });
  window.addEventListener("blur", () => { spaceDown = false; sc.classList.remove("panning"); });

  grid.addEventListener("contextmenu", (e) => e.preventDefault());
  grid.addEventListener("pointerdown", (e) => {
    if (spaceDown || pan) return;
    const cell = cellFromPoint(e.clientX, e.clientY);
    if (!cell) return;
    e.preventDefault();
    const r = +cell.dataset.r, c = +cell.dataset.c;
    if (e.button === 1 || e.altKey || tool === "pick") { pickAt(r, c); return; }
    if (e.ctrlKey && e.button === 0) { toggleOpenAt(active, r, c); return; }
    // Shift+click with the mirror on: the mirror line moves to this square
    if (e.shiftKey && e.button === 0 && mirror !== "off") {
      const a = mirrorAxis();
      setMirrorAt({ c2: mirror === "fb" ? a.c2 : 2 * c, r2: mirror === "lr" ? a.r2 : 2 * r }, "🪞 Mirror line moved. Right-click the 🪞 button to put it back in the middle of your build.");
      return;
    }
    const mode = e.button === 2 || tool === "erase" ? "erase" : tool;
    pushHistory();
    if (mode === "fill") {
      if (floodFill(r, c)) { renderMaterials(); markDirty(); } else undoStack.pop();
      renderUndoButtons();
      return;
    }
    stroke = { mode, placed: mode === "erase" ? null : new Set() };
    stroke.changed = applyAt(r, c, mode);
    grid.setPointerCapture(e.pointerId);
  });
  grid.addEventListener("pointermove", (e) => {
    if (!stroke) return;
    const cell = cellFromPoint(e.clientX, e.clientY);
    if (cell && applyAt(+cell.dataset.r, +cell.dataset.c, stroke.mode)) stroke.changed = true;
  });
  const end = () => {
    if (!stroke) return;
    if (stroke.changed) { renderMaterials(); markDirty(); }
    if (stroke.changed && stroke.mode !== "erase" && selDef() && selDef().shape === "path" && !(build.ground && active === 0) && !pathTipShown) {
      pathTipShown = true;
      toast("Tip: paths and farmland usually go IN the grass. Click 🌱 Ground in the layer bar to add a Ground layer, so fences can go on top.");
    }
    else undoStack.pop();
    // remember what was just placed, so the Placement box can still change it
    if (stroke.placed && stroke.placed.size) lastPlaced = { y: active, name: selBlock, cells: [...stroke.placed].slice(0, 400) };
    else if (stroke.mode === "erase") lastPlaced = null;
    stroke = null;
    renderUndoButtons();
    renderPlacement();
  };
  grid.addEventListener("pointerup", end);
  grid.addEventListener("pointercancel", end);
}

/* ----- clipboard ----- */

function copyLayer() {
  clipboard = layer().cells.map((row) => row.slice());
  toast(`Copied “${layer().name}” 📋`);
  renderClipButtons();
}
function pasteLayer() {
  if (!clipboard) return;
  pushHistory();
  layer().cells = fitCells(clipboard, build.gridSize);
  updateAllCells(); renderMaterials(); markDirty();
}
function pasteNewLayer() {
  if (!clipboard || build.layers.length >= MAX_LAYERS) return;
  pushHistory();
  const l = newLayer(build.gridSize, build.layers.length + 1);
  l.cells = fitCells(clipboard, build.gridSize);
  build.layers.push(l);
  active = build.layers.length - 1;
  afterBigChange();
}
function clearLayer() {
  pushHistory();
  layer().cells = mkGrid(build.gridSize);
  updateAllCells(); renderMaterials(); markDirty();
  toast("Layer cleared · Ctrl+Z to undo");
}
function renderClipButtons() {
  $("btn-paste").disabled = !clipboard;
  $("btn-paste-new").disabled = !clipboard || (build && build.layers.length >= MAX_LAYERS);
}

/* ----- materials ----- */

function renderMaterials() {
  renderClipButtons();
  const counts = {};
  for (const l of build.layers) for (const row of l.cells) for (const v of row) if (v) { const n = cellName(v); counts[n] = (counts[n] || 0) + 1; }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const box = $("materials");
  if (!total) {
    box.replaceChildren(el("div", { class: "mat-empty" }, el("span", { class: "big-emoji", text: "🪣" }), "No blocks yet.", el("br"), "Start painting!"));
    return;
  }
  // Group the list by palette tab
  const groups = new Map();
  for (const name of Object.keys(counts)) {
    const def = Blocks.get(name);
    const set = def && Blocks.sets.find((s) => s.id === def.set);
    const label = set ? set.label : "❓ Unknown";
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(name);
  }
  const out = [];
  for (const [label, names] of groups) {
    out.push(el("div", { class: "mat-group", text: label }));
    for (const n of names.sort((a, b) => counts[b] - counts[a])) {
      const sw = el("span", { class: "swatch" });
      swatchStyle(n, sw);
      out.push(el("div", { class: "mat-row clickable" + (n === selBlock && tool !== "erase" ? " on" : ""), title: `${n}${stacks(counts[n]) ? " · " + stacks(counts[n]) : ""}\nClick to build with it · Right-click to put it in the drawer`,
        onclick: () => { selectBlock(n); renderMaterials(); }, oncontextmenu: (e) => { e.preventDefault(); addToDrawer(n); } },
        sw, el("span", { class: "mat-name", text: n, title: n }),
        el("span", { class: "mat-count" }, String(counts[n]), stacks(counts[n]) ? el("small", { text: stacks(counts[n]) }) : null)));
    }
  }
  out.push(el("div", { class: "mat-total" }, el("strong", { text: total }),
    `blocks across ${build.layers.length} layer${build.layers.length > 1 ? "s" : ""}`, stacks(total) ? el("div", { class: "small", text: stacks(total) }) : null));
  box.replaceChildren(...out);
}

/* ----- exporting a picture ----- */

async function exportPicture() {
  const n = build.gridSize, px = n >= 48 ? 14 : 24, head = 56, pad = 16;
  const cv = el("canvas");
  cv.width = n * px + pad * 2; cv.height = n * px + head + pad * 2;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#eaf6ff"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = "#2e86de"; ctx.fillRect(0, 0, cv.width, head);
  ctx.fillStyle = "#ffffff"; ctx.font = "600 22px Fredoka, Nunito, sans-serif"; ctx.textBaseline = "middle";
  ctx.fillText(build.name, pad, 22, cv.width - pad * 2);
  ctx.font = "700 13px Nunito, sans-serif";
  const shown = build.layers.filter((l) => l.visible).length;
  ctx.fillText(`${typeInfo(build.type).name} · ${n}×${n} · ${shown} layer${shown === 1 ? "" : "s"} · Made with Blockprint`, pad, 43, cv.width - pad * 2);
  drawBuild(ctx, build, px, pad, head + pad);
  const saved = await Storage.exportPng(cv.toDataURL("image/png"), safeFileName(build.name) + ".png");
  if (saved) toast("Picture saved! 🖼");
}

async function exportFile() {
  await flushSave();
  const saved = await Storage.exportJson(build, safeFileName(build.name) + ".json");
  if (saved) toast("Build file saved! 💾");
}

function showExportMenu() {
  openModal({
    title: "💾 Export",
    body: [
      el("div", { text: "How do you want to save this build?" }),
      el("button", { class: "btn btn-purple full big-choice", onclick: () => { closeModal(); showSendToWorld(); } },
        "🌍 Send to a world", el("small", { text: "Pick your world and Blockprint puts it in the right folder for you." })),
      el("button", { class: "btn btn-blue full big-choice", onclick: () => { closeModal(); exportFile(); } },
        "📄 Blockprint file (.json)", el("small", { text: "To back up, or to share with someone who has Blockprint." })),
      el("button", { class: "btn btn-green full big-choice", onclick: () => { closeModal(); exportNbt(); } },
        "⛏ Minecraft structure (.nbt)", el("small", { text: "Load it into your world with a Structure Block." })),
    ],
    actions: [{ label: "Cancel", cls: "btn-ghost" }],
  });
}

/* ---------------- 6. THE 3D PREVIEW ---------------- */

const view3d = { open: false, upToActive: false, spin: false, night: false, queued: false, rev: 0 };
try {
  const saved = JSON.parse(localStorage.getItem("blockprint-3d") || "{}");
  Object.assign(view3d, { open: !!saved.open, upToActive: !!saved.upToActive, spin: !!saved.spin, night: !!saved.night });
} catch {}
function remember3D() {
  try { localStorage.setItem("blockprint-3d", JSON.stringify({ open: view3d.open, upToActive: view3d.upToActive, spin: view3d.spin, night: view3d.night })); } catch {}
}

// Waits for the next screen refresh, then redraws once. So painting
// 20 blocks in one swipe only redraws the 3D view about once a frame.
function schedule3D() {
  view3d.rev++;
  if (!view3d.open || view3d.queued || !window.Viewer3D) return;
  view3d.queued = true;
  requestAnimationFrame(() => {
    view3d.queued = false;
    if (build && view3d.open) Viewer3D.update(build, active, { upToActive: view3d.upToActive, rev: view3d.rev });
  });
}

function render3DPanel() {
  $("view3d").classList.toggle("hidden", !view3d.open);
  $("btn-3d").classList.toggle("on", view3d.open);
  $("btn-3d").textContent = view3d.open ? "🧊 Hide 3D" : "🧊 3D View";
  $("v3-upto").classList.toggle("on", view3d.upToActive);
  $("v3-spin").classList.toggle("on", view3d.spin);
  $("v3-night").classList.toggle("on", view3d.night);
  $("v3-night").textContent = view3d.night ? "🌙 Night" : "☀️ Day";
  if (view3d.open && window.Viewer3D) {
    Viewer3D.mount($("view3d-host"));
    Viewer3D.setAutoSpin(view3d.spin);
    Viewer3D.setNight(view3d.night);
    schedule3D();
  }
  requestAnimationFrame(sizeGrid);
}

function toggle3D() {
  if (isFull3D()) exitFull3D();
  view3d.open = !view3d.open; remember3D(); render3DPanel();
}

// Full screen: the 3D view fills your whole monitor. Esc brings it back.
const isFull3D = () => $("view3d").classList.contains("full");
async function enterFull3D() {
  const v = $("view3d");
  v.classList.add("full");
  try { if (!document.fullscreenElement) await v.requestFullscreen(); } catch {} // if the real thing fails, it still fills the window
  $("v3-full").classList.add("on"); $("v3-full").textContent = "⛶ Exit full screen";
  if (window.Viewer3D) Viewer3D.resize();
}
function exitFull3D() {
  $("view3d").classList.remove("full");
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  $("v3-full").classList.remove("on"); $("v3-full").textContent = "⛶ Full screen";
  if (window.Viewer3D) Viewer3D.resize();
  requestAnimationFrame(sizeGrid);
}

// Walk mode: explore your build in first person, like a game
let fullBeforeWalk = false;
async function startWalk() {
  if (!window.Viewer3D || Viewer3D.isWalking()) return;
  if (!view3d.open) { view3d.open = true; remember3D(); render3DPanel(); }
  if (!Viewer3D.isReady()) { toast("🙈 Walk mode needs the 3D view, and your computer's graphics couldn't start it. Updating your graphics driver usually fixes this."); return; }
  fullBeforeWalk = isFull3D();
  if (!fullBeforeWalk) await enterFull3D();
  schedule3D();
  $("walk-hud").classList.remove("hidden");
  $("view3d").classList.add("walking");
  $("walk-click").classList.add("hidden");
  $("v3-walk").classList.add("on"); $("v3-walk").textContent = "🚶 Stop walking";
  Viewer3D.startWalk({
    onLock: (locked) => $("walk-click").classList.toggle("hidden", locked),
    onExit: () => {
      $("walk-hud").classList.add("hidden");
      $("view3d").classList.remove("walking");
      $("v3-walk").classList.remove("on"); $("v3-walk").textContent = "🚶 Walk";
      if (!fullBeforeWalk) exitFull3D();
    },
  });
}

async function snapshot3D() {
  if (!window.Viewer3D) return;
  const url = Viewer3D.snapshot();
  if (!url) return;
  const saved = await Storage.exportPng(url, safeFileName(build.name) + "_3D.png");
  if (saved) toast("3D picture saved! 📸");
}

/* ---------------- 6b. HOUSE PLANS ---------------- */

// Plans are PDFs, web pages (HTML) or pictures you attach to a build,
// shown right beside the grid so you can build from them.
const planState = { open: false, index: 0 };
try { planState.open = localStorage.getItem("blockprint-plan-open") === "1"; } catch {}

function renderPlanPanel() {
  const panel = $("plan-panel");
  panel.classList.toggle("hidden", !planState.open);
  $("btn-plan").classList.toggle("on", planState.open);
  requestAnimationFrame(sizeGrid);
  if (!planState.open || !build) return;
  const plans = build.plans || [];
  if (planState.index >= plans.length) planState.index = Math.max(0, plans.length - 1);
  $("plan-pick").replaceChildren(...plans.map((p, i) =>
    el("option", { value: i, text: `${p.kind === "pdf" ? "📄" : p.kind === "html" ? "🌐" : "🖼"} ${p.name}`, selected: i === planState.index })));
  const has = plans.length > 0;
  ["plan-pick", "plan-zoom-box", "plan-pages-nav", "plan-full", "plan-open", "plan-remove"].forEach((id) => $(id).classList.toggle("hidden", !has));
  if (!has) {
    if (window.PlanViewer) PlanViewer.close();
    $("plan-host").classList.remove("is-html");
    $("plan-host").replaceChildren(el("div", { class: "plan-empty" },
      el("div", { class: "big-emoji", text: "📐" }),
      el("div", { text: "Attach your house plans here: PDFs, web pages (.html) or pictures." }),
      el("div", { class: "small", text: "They sit right next to your grid while you build. Blockprint keeps a copy with this build." }),
      el("button", { class: "btn btn-blue", text: "＋ Attach a plan", onclick: attachPlan })));
    return;
  }
  const plan = plans[planState.index];
  $("plan-zoom-box").classList.toggle("hidden", plan.kind === "html");
  if (window.PlanViewer) PlanViewer.show($("plan-host"), build.id, plan, (info) => {
    $("plan-zoom-label").textContent = Math.round(info.zoom * 100) + "%";
    $("plan-pages-nav").classList.toggle("hidden", !(info.pages > 1));
    $("plan-page-label").textContent = `${info.page} / ${info.pages}`;
  });
}

function togglePlan() {
  planState.open = !planState.open;
  try { localStorage.setItem("blockprint-plan-open", planState.open ? "1" : "0"); } catch {}
  if (!planState.open && $("plan-panel").classList.contains("full")) exitPlanFull();
  renderPlanPanel();
}

async function attachPlan() {
  if (!Storage.isDesktop) { toast("Plans only work in the Blockprint desktop app."); return; }
  const added = await Storage.attachPlan(build.id);
  if (!added || !added.length) return;
  build.plans = [...(build.plans || []), ...added];
  planState.index = build.plans.length - 1;
  markDirty();
  if (!planState.open) togglePlan(); else renderPlanPanel();
  toast(`Attached ${added.length} plan${added.length > 1 ? "s" : ""} 📐`);
}

function removePlan() {
  const plan = build.plans[planState.index];
  if (!plan) return;
  openModal({
    title: "Take this plan off?",
    body: [el("div", { text: `“${plan.name}” will be taken off this build. Blockprint's copy goes to the Recycle Bin. Your original file isn't touched.` })],
    actions: [
      { label: "Keep it", cls: "btn-ghost" },
      { label: "🗑 Take it off", cls: "btn-red", onClick: async () => {
        await Storage.removePlan(build.id, plan.file);
        build.plans.splice(planState.index, 1);
        planState.index = Math.max(0, planState.index - 1);
        markDirty(); renderPlanPanel();
      } },
    ],
  });
}

async function enterPlanFull() {
  const p = $("plan-panel");
  p.classList.add("full");
  try { if (!document.fullscreenElement) await p.requestFullscreen(); } catch {}
  $("plan-full").classList.add("on");
}
function exitPlanFull() {
  $("plan-panel").classList.remove("full");
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  $("plan-full").classList.remove("on");
  requestAnimationFrame(sizeGrid);
}

/* ---------------- 7. MINECRAFT FILES: IMPORT AND EXPORT ---------------- */

// Minecraft's way of saying how a block is turned -> Blockprint's
function stateFromProps(def, props) {
  const st = {};
  if (["north", "east", "south", "west"].includes(props.facing)) st.f = props.facing[0];
  else if ((props.facing === "up" || props.facing === "down") && def.orient && def.orient.map[props.facing[0]]) st.f = props.facing[0];
  if (def.shape === "slab") st.h = props.type === "top" ? "t" : props.type === "double" ? "d" : "b";
  else if (props.half === "top") st.h = "t";
  if (props.axis === "x" || props.axis === "z") st.a = props.axis;
  if (props.open === "true" && ["trapdoor", "door", "gate"].includes(def.shape)) st.o = true;
  if (def.shape === "lantern" && props.hanging === "true") st.l = "hang";
  if (def.shape === "rail" && RAIL_TOKEN[props.shape]) st.rs = props.shape; // tidied up after import, see buildFromStructure
  return st;
}

// Turns a Minecraft structure (from main.js) into a Blockprint build
function buildFromStructure(s, fileName) {
  const { sx, sy, sz, palette, data } = s;
  let min = [Infinity, Infinity, Infinity], max = [-1, -1, -1];
  for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    if (data[(y * sz + z) * sx + x] < 0) continue;
    min = [Math.min(min[0], x), Math.min(min[1], y), Math.min(min[2], z)];
    max = [Math.max(max[0], x), Math.max(max[1], y), Math.max(max[2], z)];
  }
  if (max[0] < 0) throw new Error("There are no blocks in this file.");
  let w = max[0] - min[0] + 1, h = max[1] - min[1] + 1, d = max[2] - min[2] + 1;
  const cropped = w > 64 || h > 64 || d > 64;
  w = Math.min(w, 64); h = Math.min(h, 64); d = Math.min(d, 64);
  const n = GRID_SIZES.find((g) => g >= Math.max(w, d)) || 64;
  const ox = Math.floor((n - w) / 2), oz = Math.floor((n - d) / 2);

  const b = newBuild({ name: titleCase(fileName.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ")).trim() || "Imported Build", type: "Mixed", gridSize: n });
  b.tags = ["imported"];
  const unknown = new Set();
  Blocks.addSet("extras", "📌 Imported extras");
  // Every kind of block in the file becomes a cell value once
  const AIR = /^minecraft:(air|cave_air|void_air|structure_void)$/;
  const values = palette.map((e) => {
    if (AIR.test(e.name)) return null;
    let def = Blocks.fromId(e.name);
    if (!def) {
      const made = makeDefFromId(e.name);
      // An unknown block that faces a direction (like a mod's stove) keeps its facing
      if (made.shape === "cube" && /^(north|east|south|west)$/.test((e.props || {}).facing || "")) made.shape = "facecube";
      if (Textures.vanillaBlocks[e.name]) { const t = Textures.vanillaBlocks[e.name]; made.color = Textures.avgColor(t.side || t.top, made) || made.color; }
      const { name, id, color, shape, render, light } = made;
      b.customBlocks[name] = { name, id, color, shape, render, light };
      unknown.add(name);
      def = Blocks.get(name) || Blocks.register({ name, id, color, shape, render, light }, "extras");
    }
    // Extras always travel with the build, so it still knows them later
    if (def.set === "extras") { const { name, id, color, shape, render, light } = def; b.customBlocks[name] = { name, id, color, shape, render, light }; }
    return makeCell(def.name, stateFromProps(def, e.props || {}));
  });

  b.layers = [];
  for (let y = 0; y < h; y++) {
    const l = newLayer(n, y + 1);
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
      const i = data[((y + min[1]) * sz + (z + min[2])) * sx + (x + min[0])];
      if (i >= 0 && values[i]) l.cells[z + oz][x + ox] = values[i];
    }
    b.layers.push(l);
  }
  // Rails came in with their exact shape. Where Blockprint would pick the
  // same shape by itself, let it go back to "Auto", so the rails keep
  // linking up when you change things later.
  const cellAt = (y, z, x) => (y < 0 || y >= b.layers.length || z < 0 || x < 0 || z >= n || x >= n ? null : b.layers[y].cells[z][x]);
  b.layers.forEach((l, y) => l.cells.forEach((row, z) => row.forEach((v, x) => {
    if (!v) return;
    const p = parseCell(v), def = Blocks.get(p.name);
    if (!def || def.shape !== "rail" || !p.rs) return;
    if (railShape({ ...p, rs: null }, (dx, dy, dz) => cellAt(y + dy, z + dz, x + dx), def) === p.rs) l.cells[z][x] = makeCell(p.name, { ...p, rs: null });
  })));
  return { build: b, cropped, unknown: [...unknown], size: [w, h, d] };
}

async function importBuilds() {
  const files = await Storage.importFiles();
  if (!files.length) return;
  let ok = 0; const problems = [], notes = [];
  for (const f of files) {
    let b = null;
    try {
      if (f.error) throw new Error(f.error);
      if (f.kind === "structure") {
        const res = buildFromStructure(f.structure, f.fileName);
        b = res.build;
        if (res.cropped) notes.push(`${f.fileName} was bigger than 64×64×64, so Blockprint kept the first 64 in each direction.`);
        if (res.unknown.length) notes.push(`${f.fileName}: ${res.unknown.length} block${res.unknown.length > 1 ? "s" : ""} Blockprint didn't know (like ${res.unknown.slice(0, 3).join(", ")}) got made-up colors. Add the mod in 🎨 Blocks & Textures to get their real look.`);
      } else {
        b = normalizeBuild(f.data);
        if (!b) throw new Error("This doesn't look like a Blockprint build.");
      }
    } catch (err) { problems.push(`${f.fileName}: ${err.message}`); continue; }
    if (library.some((x) => x.id === b.id)) b.id = uid();
    b.updatedAt = Date.now();
    await Storage.save(b);
    library.push(b); ok++;
  }
  renderLibrary();
  if (ok) toast(`Imported ${ok} build${ok > 1 ? "s" : ""} 🎉`);
  if (problems.length || notes.length) {
    openModal({
      title: problems.length ? "Some files had trouble" : "Import notes",
      body: [...problems.map((p) => el("div", { class: "note bad", text: "⚠️ " + p })), ...notes.map((p) => el("div", { class: "note", text: "💡 " + p }))],
      actions: [{ label: "Okay", cls: "btn-blue" }],
    });
  }
}

// Blockprint's way of saying how a block is turned -> Minecraft's
function propsFor(def, p, nb) {
  const facing = FACING_WORDS[p.f];
  const conn = (d) => connectsTo(def, nb[d]);
  switch (def.shape) {
    case "stairs": return { facing, half: p.h === "t" ? "top" : "bottom", shape: nb.stairShape || "straight", waterlogged: "false" };
    case "slab": return { type: p.h === "t" ? "top" : p.h === "d" ? "double" : "bottom", waterlogged: "false" };
    case "pillar": case "rod": case "thinrod": case "pipe": case "cog": case "bigcog": return { axis: p.a };
    case "fence": case "pane": return { north: String(conn("n")), east: String(conn("e")), south: String(conn("s")), west: String(conn("w")), waterlogged: "false" };
    case "wall": return { north: conn("n") ? "low" : "none", east: conn("e") ? "low" : "none", south: conn("s") ? "low" : "none", west: conn("w") ? "low" : "none", up: "true", waterlogged: "false" };
    case "gate": return { facing, open: String(!!p.o), in_wall: "false", powered: "false" };
    case "door": return { facing, half: nb.lowerDoor ? "upper" : "lower", hinge: "left", open: String(!!p.o), powered: "false" };
    case "trapdoor": return { facing, half: p.h === "t" ? "top" : "bottom", open: String(!!p.o), powered: "false", waterlogged: "false" };
    case "ladder": case "chest": case "facecube": return { facing };
    case "lantern": return { hanging: String(!!nb.hang), waterlogged: "false" };
    case "rail": {
      const straightOnly = /(powered|detector|activator)_rail$/.test(def.id || "");
      const props = { shape: nb.railShape || "north_south", waterlogged: "false" };
      if (straightOnly) props.powered = "false";
      return props;
    }
    case "model": {
      const ori = def.orient;
      if (ori && ori.kind === "axis") return { axis: p.a };
      return ori || def.facingY ? { facing } : {};
    }
    default:
      if (/_leaves$/.test(def.id || "")) return { persistent: "true" };
      return {};
  }
}

function structureFromBuild(b) {
  const n = b.gridSize, blocks = [];
  let skipped = 0;
  const visible = b.layers.map((l) => l.visible);
  const nameAt = (y, z, x) => (y < 0 || y >= b.layers.length || !visible[y] || z < 0 || x < 0 || z >= n || x >= n) ? null : cellName(b.layers[y].cells[z][x]);
  b.layers.forEach((l, y) => {
    if (!l.visible) return;
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const v = l.cells[z][x];
      if (!v) continue;
      const p = parseCell(v), def = Blocks.get(p.name);
      if (!def || !def.id) { skipped++; continue; }
      // a door is "upper" if the same door is right below and that one is a lower half
      let lowerDoor = false;
      if (def.shape === "door") { let k = 0; while (nameAt(y - 1 - k, z, x) === p.name) k++; lowerDoor = k % 2 === 1; }
      const nb = { n: nameAt(y, z - 1, x), s: nameAt(y, z + 1, x), e: nameAt(y, z, x + 1), w: nameAt(y, z, x - 1), lowerDoor };
      if (def.shape === "stairs") nb.stairShape = stairShape(p, (dx, dz) => (nameAt(y, z + dz, x + dx) ? l.cells[z + dz][x + dx] : null));
      if (def.shape === "lantern") nb.hang = lanternHangs(p, nameAt(y - 1, z, x), nameAt(y + 1, z, x));
      if (def.shape === "rail") nb.railShape = railShape(p, (dx, dy, dz) => {
        const yy = y + dy, zz = z + dz, xx = x + dx;
        return nameAt(yy, zz, xx) ? b.layers[yy].cells[zz][xx] : null;
      }, def);
      blocks.push({ x, y, z, name: def.id, props: propsFor(def, p, nb) });
      // A door placed on just one layer: Minecraft needs its top half too
      if (def.shape === "door" && !lowerDoor && !nameAt(y + 1, z, x)) blocks.push({ x, y: y + 1, z, name: def.id, props: propsFor(def, p, { ...nb, lowerDoor: true }) });
    }
  });
  if (!blocks.length) return { error: "There are no blocks to export yet (hidden layers are left out)." };
  const min = ["x", "y", "z"].map((k) => Math.min(...blocks.map((bk) => bk[k])));
  const max = ["x", "y", "z"].map((k) => Math.max(...blocks.map((bk) => bk[k])));
  blocks.forEach((bk) => { bk.x -= min[0]; bk.y -= min[1]; bk.z -= min[2]; });
  return { structure: { size: [0, 1, 2].map((i) => max[i] - min[i] + 1), blocks, dataVersion: 3465 }, skipped };
}

// Send to a world: puts the .nbt right inside your world's folder
function agoText(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h > 1 ? "s" : ""} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d > 1 ? "s" : ""} ago`;
}

async function showSendToWorld(worldsIn) {
  if (!Storage.isDesktop) { toast("Sending to a world only works in the Blockprint desktop app."); return; }
  const res = structureFromBuild(build);
  if (res.error) { toast(res.error); return; }
  const worlds = worldsIn || await Storage.listWorlds();
  const fileBase = build.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "build";
  const nameInput = el("input", { class: "input", value: fileBase, maxlength: 40, title: "The name you'll type in the Structure Block" });
  const send = async (w) => {
    const name = nameInput.value.trim() || fileBase;
    const r = await Storage.sendToWorld(w.path, res.structure, name);
    closeModal();
    if (r.error) { toast("Uh oh: " + r.error); return; }
    const [sx, sy, sz] = res.structure.size;
    openModal({
      title: "🌍 It's in your world!",
      body: [
        el("div", { text: `“${build.name}” is saved in ${w.name}${r.replaced ? " (it replaced the older copy)" : ""}.` }),
        el("ol", { class: "steps" },
          el("li", { text: "If the world is open right now, click Save and Quit to Title, then open it again. (Minecraft only looks for new structures when a world loads.)" }),
          el("li", { text: "Place a Structure Block (type /give @s structure_block) and set it to LOAD." }),
          el("li", {}, "Type this name: ", el("b", { class: "copy-name", text: `minecraft:${r.name}` })),
          el("li", { text: "Click LOAD once to see the outline, then LOAD again to build it." })),
        Math.max(sx, sy, sz) > 48 ? el("div", { class: "note", text: `💡 It's ${sx}×${sy}×${sz}, which is bigger than a Structure Block can load (48). Stand where you want it and use: /place template minecraft:${r.name}` }) : null,
        build.ground ? el("div", { class: "note", text: "🌱 This build has a Ground layer (paths and floors that sit IN the grass). Put the Structure Block one block down, in the ground, so those blocks replace the grass." }) : null,
        res.skipped ? el("div", { class: "note", text: `💡 ${res.skipped} block${res.skipped > 1 ? "s were" : " was"} left out because Blockprint doesn't know their Minecraft name.` }) : null,
      ],
      actions: [{ label: "📂 Show file", cls: "btn-ghost", onClick: () => Storage.showFile(r.file) }, { label: "Yay! 🎉", cls: "btn-green" }],
    });
  };
  const list = worlds.length
    ? el("div", { class: "world-list" }, ...worlds.slice(0, 40).map((w) => el("button", { class: "world-row", onclick: () => send(w) },
        el("span", { class: "world-icon", text: "🌍" }),
        el("span", { class: "world-text" }, el("b", { text: w.name }), el("small", { text: `${w.instance} · played ${agoText(w.played)}` })),
        el("span", { class: "world-go", text: "Send ➜" }))))
    : el("div", { class: "note", text: "Blockprint didn't find any worlds in the usual places. Click “Find my world folder…” and pick the world's folder (it's inside a folder called saves)." });
  openModal({
    title: "🌍 Send to a world",
    wide: true,
    body: [
      el("div", { text: "Pick the world you want this build in. Your most recently played worlds are at the top." }),
      el("label", { class: "label", text: "Structure name" }), nameInput,
      list,
      el("button", { class: "btn btn-small btn-ghost", text: "📁 Find my world folder…", onclick: async () => {
        const r = await Storage.browseWorld();
        if (r.canceled) return;
        if (r.error) { toast(r.error); return; }
        closeModal(); showSendToWorld(r.worlds);
      } }),
    ],
    actions: [{ label: "Cancel", cls: "btn-ghost" }],
  });
}

async function exportNbt() {
  if (!Storage.isDesktop) { toast("Minecraft export only works in the Blockprint desktop app."); return; }
  const res = structureFromBuild(build);
  if (res.error) { toast(res.error); return; }
  const fileBase = build.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "build";
  const file = await Storage.exportNbt(res.structure, fileBase + ".nbt");
  if (!file) return;
  const [sx, sy, sz] = res.structure.size;
  const tooBig = Math.max(sx, sy, sz) > 48;
  openModal({
    title: "⛏ Saved for Minecraft!",
    body: [
      el("div", { text: `Your build is ${sx} wide × ${sy} tall × ${sz} deep. Here's how to put it in your world:` }),
      el("ol", { class: "steps" },
        el("li", { text: "Open File Explorer and go to your world's folder: %APPDATA%\\.minecraft\\saves\\(your world). With CurseForge it's C:\\Users\\(you)\\curseforge\\minecraft\\Instances\\(your pack)\\saves\\(your world)." }),
        el("li", { text: "Make these folders if they aren't there: generated → minecraft → structures. Then put your .nbt file in the structures folder." }),
        el("li", { text: `In the game, get a Structure Block (type /give @s structure_block), place it, set it to LOAD, and type the name: minecraft:${fileBase}` }),
        el("li", { text: "Click LOAD once to see the outline, then LOAD again to build it." })),
      tooBig ? el("div", { class: "note", text: "💡 This build is bigger than 48 blocks, which is the most a Structure Block can load. Use this command instead while standing where you want it: /place template minecraft:" + fileBase }) : null,
      res.skipped ? el("div", { class: "note", text: `💡 ${res.skipped} block${res.skipped > 1 ? "s were" : " was"} left out because Blockprint doesn't know their Minecraft name.` }) : null,
    ],
    actions: [
      { label: "📂 Show file", cls: "btn-ghost", onClick: () => Storage.showFile(file) },
      { label: "Got it!", cls: "btn-green" },
    ],
  });
}

/* ---------------- 8. BLOCKS & TEXTURES WINDOW ---------------- */

async function reloadAssets() {
  try {
    const all = await Storage.assetsGetAll();
    await Textures.load(all);
    Textures.status = await Storage.assetStatus();
  } catch (err) { console.error(err); }
  iconCache.clear();
  if (window.Viewer3D) Viewer3D.forget();
  if (build) { registerCustomBlocks(build); renderPaletteSets(); renderPalette(); renderTools(); updateAllCells(); renderMaterials(); }
  else renderLibrary();
}

// Finds Create in your modpacks and loads it, so the ⚙ Create tab gets
// the real machines. If it can't find it, you pick the .jar yourself.
async function getRealCreate(btn) {
  if (btn) { btn.disabled = true; btn.textContent = "Looking for Create…"; }
  const found = (await Storage.findMod("^create-1\\.\\d+(\\.\\d+)?-.*\\.jar$")) || [];
  let res;
  if (found.length) {
    toast(`Found ${found[0].file} in ${found[0].pack}. Reading it…`);
    res = await Storage.addModPaths([found[0].path]);
  } else {
    toast("Couldn't find Create on its own. Pick the create-….jar file from your modpack's mods folder.");
    res = await Storage.addMods();
  }
  if (res && res.results) {
    const good = res.results.filter((r) => !r.error), bad = res.results.filter((r) => r.error);
    await reloadAssets();
    if (good.length) toast(`Added ${good.map((g) => g.name).join(", ")}! The ⚙ Create tab now has the real machines ⚙✨`);
    if (bad.length) setTimeout(() => toast(bad.map((b) => `${b.file}: ${b.error}`).join(" · ")), 3000);
  } else if (res && res.error) toast(res.error);
  if (build) renderPalette();
}

async function showAssetsWindow() {
  const s = Textures.status || await Storage.assetStatus();
  Textures.status = s;
  const busy = (btn, text) => { btn.disabled = true; btn.textContent = text; };
  const after = async (res, okText) => {
    if (!res || res.canceled) { showAssetsWindow(); return; }
    if (res.error) { toast("Uh oh: " + res.error); showAssetsWindow(); return; }
    await reloadAssets();
    toast(okText);
    showAssetsWindow();
  };

  const section = (title, ...kids) => el("div", { class: "asset-section" }, el("div", { class: "asset-title", text: title }), ...kids);

  // 1. Minecraft's own textures
  const mc = [];
  if (s.vanilla) {
    mc.push(el("div", { class: "asset-row" }, el("span", { text: `✅ Loaded from Minecraft ${s.vanilla.version} (${s.vanilla.count} blocks)` }),
      el("button", { class: "btn btn-small btn-ghost", text: "Remove", onclick: async () => { await Storage.removeAsset("vanilla"); await reloadAssets(); showAssetsWindow(); } })));
  } else {
    mc.push(el("div", { class: "hint", text: "Blockprint can borrow the real block pictures from the Minecraft on your computer. They stay on your PC and are never put inside files you share." }));
    const found = (s.versionsFound || []).slice(0, 6);
    if (found.length) {
      mc.push(el("div", { class: "chip-row" }, ...found.map((v) => el("button", {
        class: "btn btn-small btn-green", text: `Use ${v.version}` + (v.from && v.from !== "Minecraft Launcher" ? ` (${v.from})` : ""),
        onclick: async (e) => { busy(e.target, "Loading…"); await after(await Storage.loadVanilla(v.jar), `Textures from ${v.version} loaded! 🎨`); },
      }))));
    }
    mc.push(el("button", { class: "btn btn-small btn-blue", text: found.length ? "Pick a different game file…" : "Find my Minecraft game file…",
      onclick: async (e) => { busy(e.target, "Loading…"); await after(await Storage.loadVanilla(null), "Minecraft textures loaded! 🎨"); } }));
    if (!found.length) mc.push(el("div", { class: "hint", text: "Normal launcher: %APPDATA%\\.minecraft\\versions\\1.20.1\\1.20.1.jar. CurseForge: C:\\Users\\(you)\\curseforge\\minecraft\\Install\\versions\\1.20.1\\1.20.1.jar. You need to have played that version at least once." }));
  }

  // 2. Texture pack
  const tp = [];
  if (s.pack) {
    tp.push(el("div", { class: "asset-row" }, el("span", { text: `✅ ${s.pack.name} (${s.pack.count} pictures)` }),
      el("button", { class: "btn btn-small btn-ghost", text: "Remove", onclick: async () => { await Storage.removeAsset("pack"); await reloadAssets(); showAssetsWindow(); } })));
  } else {
    tp.push(el("div", { class: "hint", text: "A texture pack swaps in its own pictures on top of Minecraft's. Load Minecraft's textures first so every block has a picture." }));
    tp.push(el("button", { class: "btn btn-small btn-blue", text: "Load a texture pack (.zip)…", onclick: async (e) => { busy(e.target, "Loading…"); await after(await Storage.loadPack(), "Texture pack loaded! 🖌"); } }));
  }

  // 3. Mod palettes
  const mods = (s.palettes || []).map((p) => el("div", { class: "asset-row" },
    el("span", { text: `🧩 ${p.name} · ${p.count} blocks` }),
    el("button", { class: "btn btn-small btn-ghost", text: "Remove", onclick: async () => { await Storage.removeAsset("palette", p.id); await reloadAssets(); showAssetsWindow(); } })));
  if (!mods.length) mods.push(el("div", { class: "hint", text: "Add a mod's .jar file and its blocks show up as their own tab, with their real pictures and shapes. Works great with your own mods too!" }));
  mods.push(el("button", { class: "btn btn-small btn-blue", text: "Add mod .jar files…", onclick: async (e) => {
    busy(e.target, "Reading mods…");
    const res = await Storage.addMods();
    if (res && res.results) {
      const bad = res.results.filter((r) => r.error), good = res.results.filter((r) => !r.error);
      await reloadAssets();
      if (good.length) toast(`Added ${good.map((g) => g.name).join(", ")} 🧩`);
      if (bad.length) setTimeout(() => toast(bad.map((b) => `${b.file}: ${b.error}`).join(" · ")), 2600);
    }
    showAssetsWindow();
  } }));
  mods.push(el("div", { class: "hint", text: "Tip: load Minecraft textures first, so mod blocks that borrow Minecraft pictures look right. CurseForge keeps mods in C:\\Users\\(you)\\curseforge\\minecraft\\Instances\\(your pack)\\mods." }));

  // 0. Blockprint's own pictures
  const pick = async (choice) => {
    Textures.pictures = choice;
    try { localStorage.setItem("blockprint-pictures", choice); } catch {}
    await reloadAssets();
    toast(choice === "cozy" ? "Using Cozy Pixels 🍪" : choice === "toy" ? "Using Toy Blocks 🧸" : choice === "minecraft" ? "Using Minecraft's pictures" : "Picking pictures for you");
    showAssetsWindow();
  };
  const now = Textures.pictures;
  const own = [
    el("div", { class: "hint", text: "Pictures drawn by Shady Apple Studio, built right into Blockprint. Great for trying out every block shape, even before you load anything from Minecraft." }),
    el("div", { class: "chip-row" },
      ...[["auto", "✨ Pick for me"], ["minecraft", "⛏ Minecraft's"], ["cozy", "🍪 Cozy Pixels"], ["toy", "🧸 Toy Blocks"]].map(([id, label]) =>
        el("button", { class: "chip" + (now === id ? " on" : ""), text: label, disabled: id === "minecraft" && !s.vanilla, onclick: () => pick(id) }))),
    el("div", { class: "hint", text: "“Pick for me” uses Minecraft's pictures when they're loaded, and Cozy Pixels when they're not. Mod blocks always keep their own pictures." }),
  ];
  const starterPreview = el("div", { class: "starter-preview" });
  for (const n of ["Oak Planks", "Stone Bricks", "Cobblestone", "Bricks", "Oak Log", "Grass Block", "Glass", "Oak Door", "Iron Trapdoor", "Lantern", "Bookshelf", "Red Wool", "Diamond Ore", "Gold Block"]) {
    const sw = el("span", { class: "swatch", title: n }); swatchStyle(n, sw); starterPreview.append(sw);
  }
  own.push(starterPreview);

  // 4. The on/off switch
  const toggle = el("button", { class: "chip" + (Textures.wanted ? " on" : ""), text: Textures.wanted ? "🎨 Real textures: ON" : "🎨 Real textures: OFF",
    disabled: !Textures.available, onclick: () => {
      Textures.wanted = !Textures.wanted;
      try { localStorage.setItem("blockprint-textures", Textures.wanted ? "on" : "off"); } catch {}
      Textures.version++; iconCache.clear(); if (window.Viewer3D) Viewer3D.forget();
      if (build) { renderPalette(); renderTools(); updateAllCells(); renderMaterials(); } else renderLibrary();
      showAssetsWindow();
    } });

  openModal({
    title: "🎨 Blocks & Textures",
    wide: true,
    body: [
      section("Blockprint's own pictures", ...own),
      section("1 · Minecraft textures", ...mc),
      section("2 · Texture pack (optional)", ...tp),
      section("3 · Mod blocks", ...mods),
      el("div", { class: "asset-foot" }, toggle, el("span", { class: "hint", text: Storage.isDesktop ? "" : "Minecraft textures and mods only work in the desktop app." })),
    ],
    actions: [{ label: "Done", cls: "btn-green" }],
  });
}

/* ---------------- 9. UNDO / REDO AND AUTO-SAVE ---------------- */

// Undo works by keeping "snapshots" of your layers from before each
// change. To keep memory small, snapshots share the grids that didn't
// change. A grid is only copied the first time you paint on it after
// a snapshot ("copy on write").
let undoStack = [], redoStack = [];
let shared = new WeakSet(); // grids that a snapshot is holding on to

function snapshot() {
  build.layers.forEach((l) => shared.add(l.cells));
  return { gridSize: build.gridSize, active, ground: !!build.ground, layers: build.layers.map((l) => ({ ...l })) };
}
function ownCells(l) {
  if (shared.has(l.cells)) l.cells = l.cells.map((row) => row.slice());
  return l.cells;
}
function pushHistory() {
  undoStack.push(snapshot());
  if (undoStack.length > 80) undoStack.shift();
  redoStack = [];
  renderUndoButtons();
}
function restore(s) {
  build.gridSize = s.gridSize;
  build.ground = !!s.ground;
  build.layers = s.layers.map((l) => ({ ...l }));
  build.layers.forEach((l) => shared.add(l.cells));
  active = Math.min(s.active, build.layers.length - 1);
  afterBigChange();
  renderUndoButtons();
}
function undo() { if (!undoStack.length) return; redoStack.push(snapshot()); restore(undoStack.pop()); renderPlacement(); }
function redo() { if (!redoStack.length) return; undoStack.push(snapshot()); restore(redoStack.pop()); renderPlacement(); }
function renderUndoButtons() {
  $("btn-undo").disabled = !undoStack.length;
  $("btn-redo").disabled = !redoStack.length;
}

// Auto-save: every change waits a moment, then saves on its own.
let dirty = false, saveTimer = null;
function markDirty() {
  if (!build) return;
  build.updatedAt = Date.now();
  dirty = true;
  setSaveStatus("saving");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 700);
}
async function flushSave() {
  clearTimeout(saveTimer);
  if (!dirty || !build) return;
  dirty = false;
  try {
    await Storage.save(build);
    if (!dirty) setSaveStatus("saved");
  } catch (err) {
    console.error(err);
    dirty = true;
    setSaveStatus("error");
    toast("Uh oh, that didn't save. Try again in a sec.");
  }
}
function setSaveStatus(s) {
  const p = $("save-status");
  p.className = "save-pill" + (s === "saved" ? "" : " " + s);
  p.textContent = s === "saved" ? "Saved ✓" : s === "saving" ? "Saving…" : "Not saved!";
}

/* ---------------- 10. POP-UP WINDOWS AND MESSAGES ---------------- */

let modalClose = null;
function openModal({ title, body, actions, onEnter, wide }) {
  const bd = $("modal-backdrop");
  $("modal-title").textContent = title;
  $("modal-body").replaceChildren(...body.filter(Boolean));
  bd.querySelector(".modal").classList.toggle("wide", !!wide);
  $("modal-actions").replaceChildren(...actions.map((a) =>
    el("button", { class: "btn " + (a.cls || ""), text: a.label, onclick: async () => { closeModal(); if (a.onClick) await a.onClick(); } })));
  modalClose = { close: closeModal, onEnter: onEnter ? async () => { closeModal(); await onEnter(); } : null };
  bd.classList.remove("hidden");
}
function closeModal() { $("modal-backdrop").classList.add("hidden"); modalClose = null; }

let toastTimer = null;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  t.style.animation = "none"; void t.offsetWidth; t.style.animation = "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), msg.length > 60 ? 4500 : 2400);
}

/* ---------------- 10b. SCREEN SIZE ---------------- */

// Big TV or small laptop? This makes the whole app bigger or smaller.
const ZOOMS = [0.5, 0.6, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
let zoom = 1;
try { zoom = Number(localStorage.getItem("blockprint-zoom")) || 1; } catch {}
function applyZoom(z, announce) {
  zoom = Math.min(2, Math.max(0.5, z));
  Storage.setZoom(zoom);
  try { localStorage.setItem("blockprint-zoom", String(zoom)); } catch {}
  $("zoom-label").textContent = Math.round(zoom * 100) + "%";
  if ($("look-zoom-label")) $("look-zoom-label").textContent = Math.round(zoom * 100) + "%";
  if (announce) toast(`Screen size: ${Math.round(zoom * 100)}%`);
  setTimeout(() => { sizeGrid(); if (window.Viewer3D) Viewer3D.resize(); }, 60);
}
function zoomStep(dir) {
  const i = ZOOMS.findIndex((z) => z >= zoom - 0.001);
  const next = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, (i < 0 ? ZOOMS.length - 1 : i) + dir))];
  applyZoom(next, true);
}

/* ---------------- 10c. THE LOOK: THEMES, GRID LINES, PANELS ---------------- */

// Each theme is a set of colors in styles.css (look for "THEMES").
// "dots" are just for the little preview in the Look window.
const THEMES = [
  { id: "sky", name: "☁️ Sky Blue", dots: ["#eaf6ff", "#2e86de", "#4cbb5e", "#ffcc3d", "#8e6cf0"] },
  { id: "sage", name: "🌿 Sage Cottage", dots: ["#eef2e6", "#6f9157", "#e9c46a", "#d4775a", "#fffdf7"] },
  { id: "peach", name: "🍑 Peach Sunset", dots: ["#fff1ea", "#ec7f61", "#ffc857", "#5fb48d", "#a979b4"] },
  { id: "lavender", name: "💜 Lavender Dream", dots: ["#f3f0ff", "#8573f2", "#bd7ff8", "#4fbf9f", "#ffd36e"] },
  { id: "blossom", name: "🌸 Cherry Blossom", dots: ["#fff0f4", "#e2709a", "#7fb877", "#f9c74f", "#a387d6"] },
  { id: "ocean", name: "🌊 Ocean & Sand", dots: ["#e9f5f3", "#2a9d8f", "#e9c46a", "#e76f51", "#1d3b44"] },
  { id: "night", name: "🌙 Cozy Night", dots: ["#1b1f2e", "#242a3c", "#5d9cf5", "#ffcc5c", "#f1ede4"] },
  { id: "contrast", name: "👓 Extra Clear", dots: ["#ffffff", "#000000", "#0047ab", "#ffd400", "#c40000"] },
];
const look = { theme: "sky", guides: true, centerLine: true, guideEvery: 4, coords: true, panels: { left: true, right: true, notes: true } };
try { Object.assign(look, JSON.parse(localStorage.getItem("blockprint-look") || "{}")); } catch {}
function saveLook() { try { localStorage.setItem("blockprint-look", JSON.stringify(look)); } catch {} }

function applyTheme(id) {
  look.theme = THEMES.some((t) => t.id === id) ? id : "sky";
  if (look.theme === "sky") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = look.theme;
  saveLook();
  // the 3D sky and the library pictures use theme colors too
  if (window.Viewer3D && Viewer3D.themeChanged) Viewer3D.themeChanged();
  if (build) drawGuides(); else renderLibrary();
}
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function applyPanels() {
  const body = document.querySelector(".ed-body");
  body.classList.toggle("no-left", !look.panels.left);
  body.classList.toggle("no-right", !look.panels.right);
  body.classList.toggle("no-notes", !look.panels.notes);
  $("pt-left").classList.toggle("on", look.panels.left);
  $("pt-right").classList.toggle("on", look.panels.right);
  $("pt-notes").classList.toggle("on", look.panels.notes);
  saveLook();
  requestAnimationFrame(() => { sizeGrid(); if (window.Viewer3D) Viewer3D.resize(); });
}
function togglePanel(which) {
  look.panels[which] = !look.panels[which];
  applyPanels();
  const names = { left: "Blocks panel", right: "Materials list", notes: "Notes" };
  toast(`${names[which]} ${look.panels[which] ? "showing" : "hidden"}`);
}

function showLookWindow() {
  const themeCards = THEMES.map((t) => {
    const card = el("button", { class: "theme-card" + (look.theme === t.id ? " on" : ""), title: "Use the " + t.name.slice(2).trim() + " colors",
      style: { background: t.dots[0], color: t.id === "night" ? "#f1ede4" : "#1f2a44" },
      onclick: () => { applyTheme(t.id); themeGrid.querySelectorAll(".theme-card").forEach((c) => c.classList.remove("on")); card.classList.add("on"); } },
      el("span", { text: t.name }),
      el("span", { class: "theme-dots" }, ...t.dots.map((d) => el("span", { style: { background: d } }))));
    return card;
  });
  const themeGrid = el("div", { class: "theme-grid" }, ...themeCards);
  const check = (label, key, after) => {
    const box = el("input", { type: "checkbox" }); box.checked = !!look[key];
    box.onchange = () => { look[key] = box.checked; saveLook(); if (after) after(); };
    return el("label", { class: "toggle-row" }, box, el("span", { text: label }));
  };
  const everySel = el("select", { class: "input select", style: { padding: "5px 8px" } },
    ...[2, 4, 5, 8, 10, 16].map((n) => el("option", { value: n, text: `every ${n} squares`, selected: look.guideEvery === n })));
  everySel.onchange = () => { look.guideEvery = Number(everySel.value); saveLook(); if (build) drawGuides(); };
  openModal({
    title: "🌈 Make it comfy",
    wide: true,
    body: [
      el("div", { class: "label", text: "Colors" }), themeGrid,
      el("div", { class: "hint", text: "Extra Clear has bold black lines, made for tired eyes and big TVs. Cozy Night is easy on the eyes after dark." }),
      el("div", { class: "label", text: "Text and button size", style: { marginTop: "8px" } }),
      el("div", { class: "look-row" },
        el("div", { class: "zoom-box" },
          el("button", { class: "zoom-btn", text: "A−", onclick: () => zoomStep(-1) }),
          el("span", { id: "look-zoom-label", text: Math.round(zoom * 100) + "%" }),
          el("button", { class: "zoom-btn", text: "A+", onclick: () => zoomStep(1) })),
        el("span", { class: "hint", style: { margin: 0 }, text: "Makes everything bigger, up to 200% for TVs. (Ctrl + and Ctrl − work anywhere.)" })),
      el("div", { class: "label", text: "Grid helpers", style: { marginTop: "8px" } }),
      el("div", { class: "look-row" }, check("Counting lines", "guides", () => build && drawGuides()), everySel),
      check("A colored line down the middle (handy for keeping both sides even)", "centerLine", () => build && drawGuides()),
      check("Show which row and column the mouse is on", "coords"),
      el("div", { class: "hint", text: "Zoom the grid with the ＋ and － buttons in its corner, Ctrl + mouse wheel, or the + and − keys. Hold Space and drag to slide around." }),
    ],
    actions: [{ label: "All done", cls: "btn-green" }],
  });
}

/* ---------------- 11. KEYBOARD SHORTCUTS AND START-UP ---------------- */

function setupEvents() {
  // Library buttons
  $("btn-new").onclick = showNewBuildDialog;
  $("btn-import").onclick = importBuilds;
  $("btn-examples").onclick = showExamples;
  $("btn-assets").onclick = showAssetsWindow;
  $("btn-open-folder").onclick = async () => { if (!(await Storage.openFolder())) toast("The Builds folder only opens in the desktop app."); };
  $("lib-search").oninput = (e) => { libState.search = e.target.value; renderLibrary(); };
  $("fav-filter").onclick = () => { libState.favOnly = !libState.favOnly; renderLibrary(); };
  $("lib-sort").onchange = (e) => { libState.sort = e.target.value; renderLibrary(); };

  // Planner buttons
  $("btn-back").onclick = closeEditor;
  $("btn-undo").onclick = undo;
  $("btn-redo").onclick = redo;
  $("btn-export-png").onclick = exportPicture;
  $("btn-export").onclick = showExportMenu;
  $("btn-assets-ed").onclick = showAssetsWindow;
  $("btn-copy").onclick = copyLayer;
  $("btn-paste").onclick = pasteLayer;
  $("btn-paste-new").onclick = pasteNewLayer;
  $("btn-clear").onclick = clearLayer;
  $("ed-fav").onclick = () => { build.favorite = !build.favorite; renderFav(); markDirty(); };
  $("ed-name").oninput = (e) => { build.name = e.target.value || "My Build"; markDirty(); };
  $("ed-type").onchange = (e) => { build.type = e.target.value; markDirty(); };
  $("ed-tags").oninput = (e) => {
    build.tags = [...new Set(e.target.value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))];
    markDirty();
  };
  $("layer-notes").oninput = (e) => { layer().notes = e.target.value; markDirty(); };
  $("palette-set").onchange = (e) => { paletteSet = e.target.value; paletteSearch = ""; $("palette-search").value = ""; renderPalette(); };
  $("palette-search").oninput = (e) => { paletteSearch = e.target.value; renderPalette(); };
  $("drawer-add").onclick = () => addToDrawer(selBlock);
  $("drawer-fill").onclick = () => { const used = usedBlockNames(); if (!used.length) toast("This build has no blocks yet."); else addToDrawer(used); };
  setupGridMouse();
  new ResizeObserver(() => sizeGrid()).observe($("grid-area"));

  // 3D preview buttons
  $("btn-3d").onclick = toggle3D;
  $("v3-upto").onclick = () => { view3d.upToActive = !view3d.upToActive; remember3D(); render3DPanel(); };
  $("v3-spin").onclick = () => { view3d.spin = !view3d.spin; remember3D(); render3DPanel(); };
  $("v3-night").onclick = () => { view3d.night = !view3d.night; remember3D(); render3DPanel(); };
  $("v3-reset").onclick = () => window.Viewer3D && Viewer3D.resetView();
  $("v3-snap").onclick = snapshot3D;
  $("v3-full").onclick = () => (isFull3D() ? exitFull3D() : enterFull3D());
  $("btn-plan").onclick = togglePlan;
  $("plan-add").onclick = attachPlan;
  $("plan-remove").onclick = removePlan;
  $("plan-pick").onchange = (e) => { planState.index = Number(e.target.value); renderPlanPanel(); };
  $("plan-open").onclick = () => { const p = build.plans[planState.index]; if (p) Storage.openPlanOutside(build.id, p.file); };
  $("plan-zoom-in").onclick = () => window.PlanViewer && PlanViewer.zoomIn();
  $("plan-zoom-out").onclick = () => window.PlanViewer && PlanViewer.zoomOut();
  $("plan-fit").onclick = () => window.PlanViewer && PlanViewer.fit();
  $("plan-prev").onclick = () => { const n = parseInt($("plan-page-label").textContent, 10) || 1; PlanViewer.goToPage(n - 1); };
  $("plan-next").onclick = () => { const n = parseInt($("plan-page-label").textContent, 10) || 1; PlanViewer.goToPage(n + 1); };
  $("plan-full").onclick = () => ($("plan-panel").classList.contains("full") ? exitPlanFull() : enterPlanFull());
  window.addEventListener("plans-ready", () => { if (build) renderPlanPanel(); });
  $("v3-walk").onclick = () => (window.Viewer3D && Viewer3D.isWalking() ? Viewer3D.stopWalk() : startWalk());
  document.addEventListener("fullscreenchange", () => {
    // Pressing Esc leaves the real full screen; tidy up our side too
    if (!document.fullscreenElement && $("plan-panel").classList.contains("full")) { exitPlanFull(); return; }
    if (document.fullscreenElement || !isFull3D()) return;
    if (window.Viewer3D && Viewer3D.isWalking()) { fullBeforeWalk = false; Viewer3D.stopWalk(); }
    else exitFull3D();
  });
  window.addEventListener("viewer3d-ready", () => { if (build) render3DPanel(); });

  // Pop-up: Esc closes, Enter confirms
  $("modal-backdrop").addEventListener("mousedown", (e) => { if (e.target.id === "modal-backdrop" && modalClose) modalClose.close(); });

  $("zoom-in").onclick = () => zoomStep(1);
  $("zoom-out").onclick = () => zoomStep(-1);
  $("btn-look").onclick = showLookWindow;
  $("btn-look-ed").onclick = showLookWindow;
  $("gz-in").onclick = () => gridZoomStep(1);
  $("gz-out").onclick = () => gridZoomStep(-1);
  $("gz-fit").onclick = () => setGridZoom(1);
  $("gz-mirror").onclick = () => nextMirror();
  $("gz-mirror").oncontextmenu = (e) => { e.preventDefault(); if (build && mirror !== "off") centerMirrorOnBuild(false); };
  renderMirror();
  $("pt-left").onclick = () => togglePanel("left");
  $("pt-right").onclick = () => togglePanel("right");
  $("pt-notes").onclick = () => togglePanel("notes");
  document.addEventListener("keydown", (e) => {
    // Screen size works everywhere: Ctrl + and Ctrl − and Ctrl 0
    if ((e.ctrlKey || e.metaKey) && (e.key === "=" || e.key === "+")) { e.preventDefault(); zoomStep(1); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === "-" || e.key === "_")) { e.preventDefault(); zoomStep(-1); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === "0") { e.preventDefault(); applyZoom(1, true); return; }
    if (modalClose) {
      if (e.key === "Escape") modalClose.close();
      if (e.key === "Enter" && modalClose.onEnter && !["SELECT", "BUTTON"].includes(e.target.tagName)) modalClose.onEnter();
      return;
    }
    if (!build) return;
    if (e.key === "Escape" && isFull3D() && !(window.Viewer3D && Viewer3D.isWalking())) { exitFull3D(); return; }
    if (e.key === "Escape" && $("plan-panel").classList.contains("full")) { exitPlanFull(); return; }
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName);
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (ctrl && k === "s") { e.preventDefault(); flushSave().then(() => toast("Saved ✓")); return; }
    if (ctrl && k === "f") { e.preventDefault(); $("palette-search").focus(); $("palette-search").select(); return; }
    if (typing) { if (e.key === "Escape") e.target.blur(); return; } // let text boxes use their own keys
    if (ctrl && k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (ctrl && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); }
    else if (ctrl) return;
    else if (k === "b") setTool("paint");
    else if (k === "f") setTool("fill");
    else if (k === "e") setTool("erase");
    else if (k === "i") setTool("pick");
    else if (k === "r") rotatePlacement(e.shiftKey ? -1 : 1);
    else if (k === "t") flipPlacement();
    else if (k === "o" && shapeOf(selDef()).open) { place.o = !place.o; placementChanged(place.o ? "Open" : "Closed"); }
    else if (k === "c" && shapeOf(selDef()).corner) {
      const order = [null, "straight", "outer_left", "outer_right", "inner_left", "inner_right"];
      place.k = order[(order.indexOf(place.k) + 1) % order.length];
      placementChanged("Stair corner: " + (place.k ? place.k.replace("_", " ") : "automatic"));
    }
    else if (k === "h" && shapeOf(selDef()).hang) {
      place.l = { null: "stand", stand: "hang", hang: null }[place.l];
      placementChanged("Lantern: " + (place.l ? place.l === "hang" ? "hanging" : "standing" : "automatic"));
    }
    else if (k === "m") nextMirror();
    else if (e.key === "+" || e.key === "=") gridZoomStep(1);
    else if (e.key === "-" || e.key === "_") gridZoomStep(-1);
    else if (e.key === "0") setGridZoom(1);
    else if (k === "3") toggle3D();
    else if (k === "g") startWalk();
    else if (k === "p") togglePlan();
    else if (e.key === "PageUp" || e.key === "]") { e.preventDefault(); setActiveLayer(active + 1); }
    else if (e.key === "PageDown" || e.key === "[") { e.preventDefault(); setActiveLayer(active - 1); }
  });

  // If you close the window right after a change, finish saving first.
  let closingAfterSave = false;
  window.addEventListener("beforeunload", (e) => {
    if (dirty && !closingAfterSave) {
      e.preventDefault(); e.returnValue = "";
      flushSave().then(() => { closingAfterSave = true; window.close(); });
    }
  });
}

async function start() {
  applyTheme(look.theme);
  setupEvents();
  applyPanels();
  applyZoom(zoom, false);
  try {
    const raw = await Storage.list();
    library = raw.map(normalizeBuild).filter(Boolean);
    library.forEach(registerCustomBlocks);
  } catch (err) {
    console.error(err);
    toast("Couldn't open your library folder.");
  }
  renderLibrary();
  // Textures and mod palettes load in the background, then everything redraws
  await reloadAssets();
}

start();
