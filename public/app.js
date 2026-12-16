import { Editor, hex } from "/editor.js";
import { extractSvg, readSSE } from "/svg.js";
const $ = (id) => document.getElementById(id);
let editor, bitmap, refUrl = "", abort, aiReady = false, timer;

const say = (text) => ($("status").textContent = text);
const ai = () => $("engine").value === "ai";
editor = new Editor($("canvas"), {
  change: () => { if (!editor) return; clearTimeout(timer); timer = setTimeout(palette, 200); },
  select: () => editor && syncProps(),
  tool: (t) => { for (const b of document.querySelectorAll("[data-tool]")) b.ariaPressed = String(b.dataset.tool === t); },
  zoom: (k) => ($("zoomv").textContent = Math.round(k * 100) + "%"),
  status: say,
  editText: () => { $("text").focus(); $("text").select(); },
});

// ---- tool dock ----
const TOOLS = [
  ["select", "Select (V)", "M5 3l14 8-6 2-3 6z"],
  ["hand", "Hand (H)", "M8 11V5a1.5 1.5 0 013 0v5m0-1V4a1.5 1.5 0 013 0v6m0-3a1.5 1.5 0 013 0v7a6 6 0 01-6 6H12a5 5 0 01-4-2l-3-4a1.5 1.5 0 012.3-1.8L8 15"],
  ["|"],
  ["pen", "Pen (P)", "M12 3l5 9-3 7h-4l-3-7zM12 3v8"],
  ["pencil", "Pencil (B)", "M4 20l1-5L16 4l4 4L9 19z"],
  ["line", "Line (L)", "M5 19L19 5"],
  ["rect", "Rectangle (R)", "M4 6h16v12H4z"],
  ["ellipse", "Ellipse (O)", "M12 5a9 7 0 100 14a9 7 0 100-14z"],
  ["text", "Text (T)", "M5 6V4h14v2M12 4v16M9 20h6"],
  ["|"],
  ["eraser", "Eraser (E): click or drag over parts", "M4 16l8-9 8 8-4 4H8zM9 11l6 6"],
];
for (const [tool, title, d] of TOOLS) {
  if (tool === "|") { $("dock").append(document.createElement("i")); continue; }
  const b = Object.assign(document.createElement("button"), { title, ariaLabel: title.replace(/ \(.\)/, ""), innerHTML: `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>` });
  b.dataset.tool = tool;
  b.ariaPressed = String(tool === "select");
  b.onclick = () => editor.setTool(tool);
  $("dock").append(b);
}

// ---- properties ----
function syncProps() {
  const el = editor.sel[0], s = editor.style;
  $("propTitle").textContent = !el ? "New shapes" : editor.sel.length > 1 ? `${editor.sel.length} shapes` : el.localName === "text" ? "Text" : "Shape";
  const get = (prop) => el ? (el.style.getPropertyValue(prop) || el.getAttribute(prop) || (prop === "fill" ? "#000000" : "none")) : s[prop];
  const fill = get("fill"), stroke = get("stroke");
  if (hex(fill)) $("fill").value = hex(fill);
  if (hex(stroke)) $("stroke").value = hex(stroke);
  $("fillNone").ariaPressed = String(!hex(fill)); $("strokeNone").ariaPressed = String(!hex(stroke));
  $("width").value = el ? el.getAttribute("stroke-width") || 1 : s.width;
  $("opacity").value = el ? el.getAttribute("opacity") || 1 : s.opacity;
  $("textRow").hidden = !(editor.sel.length === 1 && el.localName === "text");
  if (!$("textRow").hidden) $("text").value = el.textContent;
}
const live = (id, prop, value) => {
  $(id).oninput = () => editor.setStyle(prop, value(), false);
  $(id).onchange = () => { editor.setStyle(prop, value(), true); syncProps(); };
};
live("fill", "fill", () => $("fill").value);
live("stroke", "stroke", () => $("stroke").value);
live("width", "width", () => Number($("width").value) || 0);
live("opacity", "opacity", () => Number($("opacity").value));
$("fillNone").onclick = () => { editor.setStyle("fill", $("fillNone").ariaPressed === "true" ? $("fill").value : "none", true); syncProps(); };
$("strokeNone").onclick = () => { editor.setStyle("stroke", $("strokeNone").ariaPressed === "true" ? $("stroke").value : "none", true); syncProps(); };
$("text").oninput = () => editor.setText($("text").value);
$("text").onchange = () => editor.commit();
$("front").onclick = () => editor.order(true);
$("back").onclick = () => editor.order(false);
$("copy").onclick = () => editor.duplicate();
$("del").onclick = () => editor.remove();

// ---- colors ----
function palette() {
  $("palette").replaceChildren(...editor.colors().slice(0, 200).map(([color, n]) => {
    const li = document.createElement("li");
    const swatch = Object.assign(document.createElement("input"), { type: "color", value: color, ariaLabel: `Recolor ${color}` });
    swatch.onchange = () => editor.recolor(color, swatch.value);
    const label = Object.assign(document.createElement("span"), { textContent: `${color}  ·  ${n}` });
    const remove = Object.assign(document.createElement("button"), { textContent: "✕", title: "Remove this color", ariaLabel: `Remove ${color}` });
    remove.onclick = () => say(`Removed ${editor.eraseColor(color)} shape(s). Ctrl+Z restores them.`);
    li.append(swatch, label, remove);
    return li;
  }));
}
$("similar").oninput = () => (editor.tol = Number($("similar").value));

// ---- trace ----
const clamp = (v) => Math.min(128, Math.max(2, Math.round(Number(v)) || 16));
$("range").oninput = () => ($("colors").value = $("cval").textContent = $("range").value);
$("colors").onchange = () => ($("colors").value = $("range").value = $("cval").textContent = clamp($("colors").value));

function canvasFor(width, height, source = bitmap) {
  const c = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return c;
}
async function traceLocal() {
  say("Tracing…");
  await new Promise((r) => setTimeout(r, 50));
  const k = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const c = canvasFor(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
  return { svg: ImageTracer.imagedataToSVG(c.getContext("2d").getImageData(0, 0, c.width, c.height), {
    numberofcolors: clamp($("colors").value), colorsampling: 2, pathomit: 8, roundcoords: 2, ltres: 0.5, qtres: 1,
  }) };
}
async function traceAI() {
  if (!aiReady) throw new Error("The AI server is not configured. Use the Browser engine.");
  const k = 2048 / Math.max(bitmap.width, bitmap.height);
  const w = Math.round(bitmap.width * k), h = Math.round(bitmap.height * k);
  const c = Object.assign(document.createElement("canvas"), { width: 2048, height: 2048 });
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgb(127,127,127)";
  ctx.fillRect(0, 0, 2048, 2048);
  ctx.drawImage(canvasFor(w, h), (2048 - w) >> 1, (2048 - h) >> 1);
  say("Uploading…");
  const res = await fetch("/api/generate", {
    method: "POST", signal: abort.signal,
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
  return { svg, crop: [((2048 - w) / 2) / 2048, ((2048 - h) / 2) / 2048, w / 2048, h / 2048] };
}
async function run() {
  if (!bitmap) return;
  if (editor.edited && !confirm("Tracing again replaces your edits. Continue?")) return;
  abort = new AbortController();
  busy();
  try {
    const { svg, crop } = await (ai() ? traceAI() : traceLocal());
    if (!editor.load(svg, { ref: refUrl, crop })) throw new Error("The result was not a valid SVG.");
    say("Done. Click a shape to edit it; double-click a path to move its points.");
  } catch (error) {
    say(error.name === "AbortError" ? "Stopped." : error.message);
  }
  abort = null;
  busy();
}
function busy() {
  $("run").disabled = !bitmap || !!abort;
  $("stop").hidden = !abort;
  $("code").hidden = !ai();
  $("compare").disabled = !editor.hasReference();
}

// ---- files ----
async function load(file) {
  if (!file || abort) return;
  $("empty").hidden = true;
  if (file.type === "image/svg+xml" || file.name.endsWith(".svg")) {
    bitmap = null;
    if (!editor.load(await file.text())) { say("This SVG could not be read."); $("empty").hidden = false; }
    else say("SVG opened. Click a shape to edit it.");
    return busy();
  }
  try { bitmap = await createImageBitmap(file); }
  catch { $("empty").hidden = false; return say("This image cannot be read."); }
  URL.revokeObjectURL(refUrl);
  refUrl = URL.createObjectURL(file);
  await run();
}
const download = (blob, name) => {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$("open").onclick = $("choose").onclick = () => $("file").click();
$("file").onchange = (e) => { load(e.target.files[0]); e.target.value = ""; };
$("blank").onclick = () => ($("empty").hidden = true);
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => { e.preventDefault(); load(e.dataTransfer.files[0]); });
addEventListener("paste", (e) => load(e.clipboardData.files[0]));
$("run").onclick = run;
$("stop").onclick = () => abort?.abort();
$("engine").onchange = busy;
$("compare").onclick = () => { const on = $("compare").ariaPressed !== "true"; $("compare").ariaPressed = String(on); editor.compare(on); };
$("undo").onclick = () => editor.undo();
$("redo").onclick = () => editor.redo();
$("zin").onclick = () => editor.zoomBy(1.25);
$("zout").onclick = () => editor.zoomBy(0.8);
$("fit").onclick = () => editor.fit();
$("save").onclick = () => download(new Blob([editor.toSVG()], { type: "image/svg+xml" }), "linecraft.svg");
$("png").onclick = () => {
  const img = new Image();
  const src = URL.createObjectURL(new Blob([editor.toSVG()], { type: "image/svg+xml" }));
  img.onload = () => {
    const k = 2048 / Math.max(img.naturalWidth, img.naturalHeight);
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    c.toBlob((blob) => download(blob, "linecraft.png"));
    URL.revokeObjectURL(src);
  };
  img.onerror = () => say("This drawing cannot be rendered.");
  img.src = src;
};
addEventListener("resize", () => editor.drawUI());

fetch("/api/status").then((r) => r.json()).then((s) => (aiReady = s.ready)).catch(() => {});
say("Import an image to begin, or start blank.");
busy();
palette();
syncProps();
