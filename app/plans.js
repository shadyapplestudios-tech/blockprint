// ============================================================
//  Blockprint  -  plans.js
//  The plan viewer: shows house plans you attach to a build,
//  right next to your grid, so you can build from them.
//
//    PDF      drawn page by page with pdf.js (the same free PDF
//             reader Firefox uses, in app/vendor)
//    HTML     shown like a web page, buttons and all
//    Picture  PNG, JPG, WEBP, GIF or SVG
//
//  Zoom with the 🔍 buttons or Ctrl + mouse wheel.
//  Drag with the mouse to slide around a big plan.
// ============================================================

import * as pdfjs from "./vendor/pdf.min.mjs";
pdfjs.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.mjs";

let host = null;          // the box the plan is drawn in
let current = null;       // { buildId, plan }
let pdfDoc = null;        // the open PDF, if any
let zoom = 1;             // 1 = fit the width of the panel
let renderToken = 0;      // so an old drawing stops if you switch plans
let onInfo = () => {};    // tells the panel what page we're on

function clear() {
  renderToken++;
  if (pdfDoc) { pdfDoc.destroy().catch(() => {}); pdfDoc = null; }
  if (host) host.replaceChildren();
}

// Drag to slide around, Ctrl + wheel to zoom
function setupPanning(el) {
  let drag = null;
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.tagName === "IFRAME") return;
    drag = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop };
    el.setPointerCapture(e.pointerId);
    el.classList.add("dragging");
  });
  el.addEventListener("pointermove", (e) => {
    if (!drag) return;
    el.scrollLeft = drag.sl - (e.clientX - drag.x);
    el.scrollTop = drag.st - (e.clientY - drag.y);
  });
  const end = () => { drag = null; el.classList.remove("dragging"); };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("wheel", (e) => {
    if (!e.ctrlKey || !current || current.plan.kind === "html") return;
    e.preventDefault();
    setZoom(zoom * (e.deltaY > 0 ? 0.9 : 1.1));
  }, { passive: false });
  el.addEventListener("scroll", () => reportPage(), { passive: true });
}

function reportPage() {
  if (!host || !pdfDoc) { onInfo({ page: 0, pages: 0, zoom }); return; }
  const pages = [...host.querySelectorAll(".plan-page")];
  const mid = host.scrollTop + host.clientHeight / 3;
  let page = 1;
  pages.forEach((p, i) => { if (p.offsetTop <= mid) page = i + 1; });
  onInfo({ page, pages: pages.length, zoom });
}

async function drawPdf(data, token) {
  pdfDoc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  if (token !== renderToken) return;
  const width = Math.max(200, host.clientWidth - 28);
  const ratio = Math.min(2.5, window.devicePixelRatio || 1);
  const wrap = document.createElement("div");
  wrap.className = "plan-pages";
  host.append(wrap);
  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    if (token !== renderToken) return;
    const base = page.getViewport({ scale: 1 });
    const scale = (width / base.width) * zoom;
    const vp = page.getViewport({ scale: scale * ratio });
    const canvas = document.createElement("canvas");
    canvas.className = "plan-page";
    canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
    canvas.style.width = Math.floor(vp.width / ratio) + "px";
    canvas.style.height = Math.floor(vp.height / ratio) + "px";
    wrap.append(canvas);
    try { await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise; }
    catch (err) { if (token !== renderToken) return; throw err; } // switching plans mid-draw is fine
    if (i === 1) reportPage();
  }
  reportPage();
}

function drawImage(url) {
  const img = document.createElement("img");
  img.className = "plan-image";
  img.src = url;
  img.draggable = false;
  img.style.width = Math.round(zoom * 100) + "%";
  host.append(img);
  onInfo({ page: 0, pages: 0, zoom });
}

function drawHtml(url) {
  const frame = document.createElement("iframe");
  frame.className = "plan-frame";
  // The plan runs in its own little sandbox, away from the app
  frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-popups allow-forms allow-modals");
  frame.src = url;
  host.append(frame);
  onInfo({ page: 0, pages: 0, zoom: 1 });
}

/**
 * Shows a plan.
 * el      - the box to draw in
 * buildId - which build the plan belongs to
 * plan    - { file, kind, name }
 * info    - a function that hears about page numbers and zoom
 */
async function show(el, buildId, plan, info) {
  if (el !== host) { host = el; setupPanning(el); }
  onInfo = info || (() => {});
  const samePlan = current && current.buildId === buildId && current.plan.file === plan.file;
  if (!samePlan) zoom = 1;
  current = { buildId, plan };
  clear();
  const token = renderToken;
  host.classList.toggle("is-html", plan.kind === "html");
  try {
    if (plan.kind === "pdf") await drawPdf(await Storage.readPlan(buildId, plan.file), token);
    else if (plan.kind === "image") drawImage(Storage.planUrl(buildId, plan.file));
    else drawHtml(Storage.planUrl(buildId, plan.file));
  } catch (err) {
    console.error(err);
    if (token !== renderToken) return;
    const note = document.createElement("div");
    note.className = "plan-empty";
    note.textContent = "🙈 Blockprint couldn't open this plan. Try opening it outside the app with ↗ Open.";
    host.replaceChildren(note);
  }
}

// Changing the zoom redraws PDFs sharply, keeping your place on the page
function setZoom(z) {
  if (!current) return;
  const old = zoom;
  zoom = Math.min(6, Math.max(0.25, z));
  if (Math.abs(old - zoom) < 0.001) return;
  if (current.plan.kind === "image") {
    const img = host.querySelector(".plan-image");
    if (img) img.style.width = Math.round(zoom * 100) + "%";
    onInfo({ page: 0, pages: 0, zoom });
    return;
  }
  if (current.plan.kind !== "pdf") return;
  const keepY = host.scrollTop / Math.max(1, host.scrollHeight), keepX = host.scrollLeft / Math.max(1, host.scrollWidth);
  clearTimeout(setZoom.t);
  // stretch what's there right away, then redraw it sharp a moment later
  host.querySelectorAll(".plan-page").forEach((c) => {
    c.style.width = (parseFloat(c.style.width) * zoom) / old + "px";
    c.style.height = (parseFloat(c.style.height) * zoom) / old + "px";
  });
  host.scrollTop = keepY * host.scrollHeight; host.scrollLeft = keepX * host.scrollWidth;
  onInfo({ page: 1, pages: pdfDoc ? pdfDoc.numPages : 0, zoom });
  setZoom.t = setTimeout(async () => {
    if (!current || current.plan.kind !== "pdf") return;
    const { buildId, plan } = current;
    try {
      const data = await Storage.readPlan(buildId, plan.file);
      clear();
      const token = renderToken;
      await drawPdf(data, token);
      host.scrollTop = keepY * host.scrollHeight; host.scrollLeft = keepX * host.scrollWidth;
    } catch (err) { console.warn("Plan redraw skipped:", err.message); }
  }, 350);
}

function goToPage(n) {
  const pages = host ? host.querySelectorAll(".plan-page") : [];
  const p = pages[Math.max(0, Math.min(pages.length - 1, n - 1))];
  if (p) host.scrollTo({ top: p.offsetTop - 10, behavior: "smooth" });
}

function close() { clear(); current = null; }

window.PlanViewer = {
  show, close, goToPage,
  zoomIn: () => setZoom(zoom * 1.25),
  zoomOut: () => setZoom(zoom / 1.25),
  fit: () => setZoom(1),
  get zoom() { return zoom; },
};
window.dispatchEvent(new Event("plans-ready"));
