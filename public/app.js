import { extractSvg, readSSE } from "/svg.js";
const $ = (id) => document.getElementById(id);
let editor, bitmap, abort, aiReady = false;

const say = (text) => ($("status").textContent = text);
const ai = () => $("engine").value === "ai";
const sync = () => {
  $("pick").disabled = !editor || !!abort;
  $("open").disabled = !editor || !!abort;
  $("run").disabled = !bitmap || !!abort;
  $("ref").disabled = !bitmap;
  $("save").disabled = $("png").disabled = !editor || !!abort;
  $("stop").hidden = !abort;
  $("code").hidden = !ai();
};

function ready() {
  const win = $("studio").contentWindow;
  if (editor || !win.editor) return;
  editor = win.editor;
  // Let files dropped or pasted over the editor reach the importer.
  win.addEventListener("dragover", (e) => e.preventDefault(), true);
  win.addEventListener("drop", (e) => { e.preventDefault(); e.stopPropagation(); load(e.dataTransfer.files[0]); }, true);
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(palette, 250); })
    .observe(editor.svgCanvas.getSvgRoot(), { subtree: true, childList: true, attributeFilter: ["fill", "stroke"] });
  win.document.addEventListener("mouseup", () => setTimeout(eraseClicked, 50), true);
  win.addEventListener("paste", (e) => e.clipboardData.files[0] && load(e.clipboardData.files[0]), true);
  say("Import an image to begin.");
  sync();
}
addEventListener("message", (e) => e.origin === location.origin && e.data === "editor-ready" && ready());
ready();
fetch("/api/status").then((r) => r.json()).then((s) => (aiReady = s.ready)).catch(() => {});

function open(svg) {
  $("empty").hidden = true;
  editor.loadSvgString(svg);
  editor.svgCanvas.undoMgr.resetUndoStack();
  editor.zoomChanged(window, "canvas"); // fit to window
}

async function load(file) {
  if (!file || !editor || abort) return;
  if (file.type === "image/svg+xml" || file.name.endsWith(".svg")) {
    bitmap = null;
    $("original").hidden = true;
    open(await file.text());
    say("SVG opened. Click any shape to edit it.");
    return sync();
  }
  try { bitmap = await createImageBitmap(file); }
  catch { return say("This image file cannot be read."); }
  URL.revokeObjectURL($("original").src);
  $("original").src = URL.createObjectURL(file);
  sync();
  run();
}

function canvasFor(width, height, draw = bitmap) {
  const c = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(draw, 0, 0, width, height);
  return c;
}

// Flat list of paths (no wrapper group), so every shape is directly selectable.
async function traceLocal() {
  say("Tracing…");
  await new Promise((r) => setTimeout(r, 50));
  const k = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const c = canvasFor(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
  return ImageTracer.imagedataToSVG(c.getContext("2d").getImageData(0, 0, c.width, c.height), {
    numberofcolors: Number($("colors").value), colorsampling: 2, pathomit: 8, roundcoords: 2, ltres: 0.5, qtres: 1,
  });
}

async function traceAI() {
  if (!aiReady) throw new Error("The AI server is not configured. Choose the Browser engine.");
  // The model expects a 2048 square with gray padding.
  const k = 2048 / Math.max(bitmap.width, bitmap.height);
  const inner = canvasFor(Math.round(bitmap.width * k), Math.round(bitmap.height * k));
  const c = canvasFor(2048, 2048, inner);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgb(127,127,127)";
  ctx.fillRect(0, 0, 2048, 2048);
  ctx.drawImage(inner, (2048 - inner.width) >> 1, (2048 - inner.height) >> 1);
  say("Uploading…");
  const res = await fetch("/api/generate", {
    method: "POST",
    signal: abort.signal,
    headers: { "content-type": "application/json", "x-access-code": encodeURIComponent($("code").value) },
    body: JSON.stringify({ image: c.toDataURL("image/png") }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Error ${res.status}`);
  let raw = "";
  for await (const chunk of readSSE(res.body)) {
    raw += chunk.choices?.[0]?.delta?.content || "";
    say(`Drawing… ${raw.length.toLocaleString("en")} characters`);
  }
  const svg = extractSvg(raw);
  if (!svg) throw new Error("No complete SVG was received.");
  return svg;
}

async function run() {
  abort = new AbortController();
  sync();
  try {
    open(await (ai() ? traceAI() : traceLocal()));
    say("Ready. Click a shape to edit; double-click a path to drag its points.");
  } catch (error) {
    say(error.name === "AbortError" ? "Stopped." : error.message);
  }
  abort = null;
  sync();
}

function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const current = () => editor.svgCanvas.getSvgString();

$("open").onclick = () => $("file").click();
$("file").onchange = (e) => { load(e.target.files[0]); e.target.value = ""; };
$("run").onclick = run;
$("stop").onclick = () => abort?.abort();
$("engine").onchange = sync;
$("ref").onclick = () => ($("original").hidden = !$("original").hidden);
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => { e.preventDefault(); load(e.dataTransfer.files[0]); });
addEventListener("paste", (e) => load(e.clipboardData.files[0]));
$("save").onclick = () => download(new Blob([current()], { type: "image/svg+xml" }), "linecraft.svg");
$("png").onclick = () => {
  const img = new Image();
  const src = URL.createObjectURL(new Blob([current()], { type: "image/svg+xml" }));
  img.onload = () => {
    const k = 2048 / Math.max(img.naturalWidth, img.naturalHeight);
    const c = Object.assign(document.createElement("canvas"), {
      width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k),
    });
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    c.toBlob((blob) => download(blob, "linecraft.png"));
    URL.revokeObjectURL(src);
  };
  img.onerror = () => say("This SVG cannot be rendered.");
  img.src = src;
};

// ---- Colors: list, recolor and erase ----
let timer;
const probe = document.createElement("canvas").getContext("2d");
function hex(value) {
  if (!value || value === "none" || value.startsWith("url")) return null;
  probe.fillStyle = "#010203";
  probe.fillStyle = value;
  return probe.fillStyle === "#010203" ? null : probe.fillStyle;
}
const shapes = () => [...editor.svgCanvas.getSvgContent().querySelectorAll("path,rect,circle,ellipse,polygon,polyline,line,text")];
// A shape's color is its fill, or its stroke when it has no fill.
const colorOf = (el) => hex(el.getAttribute("fill")) ?? hex(el.getAttribute("stroke"));
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const near = (a, b) => a && Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i])) <= Number($("similar").value);
const matching = (color) => shapes().filter((el) => near(colorOf(el), color));

function erase(color) {
  const found = matching(color);
  if (!found.length) return;
  const canvas = editor.svgCanvas;
  canvas.clearSelection();
  canvas.addToSelection(found);
  canvas.deleteSelectedElements();
  say(`Removed ${found.length} shape(s). Ctrl+Z restores them.`);
}

function recolor(from, to) {
  const found = matching(from);
  for (const attr of ["fill", "stroke"]) {
    const targets = found.filter((el) => hex(el.getAttribute(attr)));
    if (targets.length) editor.svgCanvas.changeSelectedAttribute(attr, to, targets);
  }
  editor.svgCanvas.clearSelection();
}

function palette() {
  const counts = new Map();
  for (const el of shapes()) {
    const c = colorOf(el);
    if (c) counts.set(c, (counts.get(c) || 0) + 1);
  }
  $("palette").replaceChildren(...[...counts].sort((a, b) => b[1] - a[1]).slice(0, 200).map(([color, n]) => {
    const li = document.createElement("li");
    const swatch = Object.assign(document.createElement("input"), { type: "color", value: color, ariaLabel: `Recolor ${color}` });
    swatch.onchange = () => recolor(color, swatch.value);
    const label = Object.assign(document.createElement("span"), { textContent: `${color} · ${n}` });
    const remove = Object.assign(document.createElement("button"), { textContent: "✕", title: "Remove this color", ariaLabel: `Remove ${color}` });
    remove.onclick = () => erase(color);
    li.append(swatch, label, remove);
    return li;
  }));
}

function eraseClicked() {
  if ($("pick").ariaPressed !== "true") return;
  const el = editor.svgCanvas.getSelectedElements().find(Boolean);
  const color = el && colorOf(el);
  if (color) erase(color);
}
$("pick").onclick = () => {
  const on = $("pick").ariaPressed !== "true";
  $("pick").ariaPressed = String(on);
  if (on) editor.svgCanvas.setMode("select");
  say(on ? "Eraser on: click any shape to remove its color." : "Eraser off.");
};

const clampColors = (v) => Math.min(128, Math.max(2, Math.round(Number(v)) || 16));
$("range").oninput = () => ($("colors").value = $("range").value);
$("colors").onchange = () => ($("colors").value = $("range").value = clampColors($("colors").value));
$("choose").onclick = () => $("file").click();
$("blank").onclick = () => ($("empty").hidden = true);

// ---- Studio toolbar (drives the SVG-Edit canvas) ----
const TOOLS = [
  ["select", "Select", "M5 3l14 8-6 2-3 6z"],
  ["ext-panning", "Move view", "M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"],
  ["fhpath", "Pencil", "M4 20l1-5L16 4l4 4L9 19z"],
  ["path", "Pen", "M12 3l5 9-3 7h-4l-3-7zM12 3v8"],
  ["line", "Line", "M5 19L19 5"],
  ["rect", "Rectangle", "M4 6h16v12H4z"],
  ["ellipse", "Ellipse", "M12 5a9 7 0 100 14a9 7 0 100-14z"],
  ["text", "Text", "M5 6V4h14v2M12 4v16M9 20h6"],
];
const cv = () => editor.svgCanvas;
function setTool(mode) {
  if (!editor) return;
  $("empty").hidden = true;
  if (cv().getMode() === "pathedit") cv().pathActions.clear();
  cv().setMode(mode);
  markTool();
}
function markTool() {
  const mode = editor && cv().getMode();
  for (const b of document.querySelectorAll("[data-tool]"))
    b.ariaPressed = String(b.dataset.tool === mode || (mode === "pathedit" && b.dataset.tool === "select"));
}
for (const [mode, name, d] of TOOLS) {
  const b = document.createElement("button");
  b.dataset.tool = mode;
  b.title = name;
  b.ariaLabel = name;
  b.innerHTML = `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
  b.onclick = () => setTool(mode);
  $("tools").append(b);
}

// Keep tool highlight and the shape panel in step with the canvas.
function syncShape() {
  markTool();
  const el = cv().getSelectedElements().find(Boolean);
  $("shape").hidden = !el;
  if (!el) return;
  const fill = hex(el.getAttribute("fill")), stroke = hex(el.getAttribute("stroke"));
  if (fill) $("fill").value = fill;
  if (stroke) $("stroke").value = stroke;
  $("width").value = el.getAttribute("stroke-width") || 1;
}
addEventListener("message", (e) => {
  if (e.origin !== location.origin || e.data !== "editor-ready") return;
  const doc = $("studio").contentDocument;
  for (const type of ["mouseup", "keyup"]) doc.addEventListener(type, () => setTimeout(syncShape, 80), true);
  markTool();
});

const act = (id, fn) => ($(id).onclick = () => {
  if (!editor) return;
  fn(cv());
  setTimeout(syncShape, 80);
});
act("undo", (c) => { c.clearSelection(); c.undoMgr.undo(); });
act("redo", (c) => { c.clearSelection(); c.undoMgr.redo(); });
act("zin", (c) => editor.bottomPanel.changeZoom(c.getZoom() * 125));
act("zout", (c) => editor.bottomPanel.changeZoom(c.getZoom() * 80));
act("fit", () => editor.zoomChanged(window, "canvas"));
act("nofill", (c) => c.setColor("fill", "none"));
act("nostroke", (c) => c.setColor("stroke", "none"));
act("front", (c) => c.moveToTopSelectedElement());
act("back", (c) => c.moveToBottomSelectedElement());
act("copy", (c) => c.cloneSelectedElements(20, 20));
act("del", (c) => (c.getMode() === "pathedit" ? c.pathActions.deletePathNode() : c.deleteSelectedElements()));
$("fill").onchange = () => editor && cv().setColor("fill", $("fill").value);
$("stroke").onchange = () => editor && cv().setColor("stroke", $("stroke").value);
$("width").onchange = () => editor && cv().setStrokeWidth(Number($("width").value));
addEventListener("resize", () => editor && editor.updateCanvas(true));
