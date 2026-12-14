import { extractSvg, readSSE } from "/svg.js";
const $ = (id) => document.getElementById(id);
let editor, bitmap, abort, aiReady = false;

const say = (text) => ($("status").textContent = text);
const ai = () => $("engine").value === "ai";
const sync = () => {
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
  say("Import an image to trace it, or start drawing.");
  sync();
}
addEventListener("message", (e) => e.origin === location.origin && e.data === "editor-ready" && ready());
ready();
fetch("/api/status").then((r) => r.json()).then((s) => (aiReady = s.ready)).catch(() => {});

function open(svg) {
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
    numberofcolors: Number($("colors").value), colorsampling: 2, pathomit: 8, roundcoords: 2, ltres: 0.1, qtres: 1,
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
