import { Editor, hex } from "/editor.js";
import { extractSvg, readSSE } from "/svg.js";
const $ = (id) => document.getElementById(id);
const all = (sel) => [...document.querySelectorAll(sel)];
let editor, bitmap, refUrl = "", abort, aiReady = false, timers = {};
const mobile = matchMedia("(max-width:900px)");

const mk = (tag, props = {}) => Object.assign(document.createElement(tag), props);

// ---- icons ----
const ICONS = {
  upload: "M12 16V4m0 0L8 8m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3", compare: "M12 3v18M4 6h6v12H4zM14 6h6v12h-6z",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3", redo: "M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3", grid: "M4 4h16v16H4zM4 12h16M12 4v16",
  sun: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5",
  moon: "M20 14a8 8 0 01-10-10 8 8 0 1010 10z", help: "M9.5 9a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4M12 17v.5M12 3a9 9 0 100 18 9 9 0 000-18z",
  search: "M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5", download: "M12 4v12m0 0l-4-4m4 4l4-4M4 20h16", layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z",
  eyeoff: "M3 3l18 18M10 6.2A9.7 9.7 0 0112 6c6 0 10 6 10 6a17 17 0 01-3 3.6M6.6 7.6A16 16 0 002 12s4 7 10 7a9.6 9.6 0 004-.9",
  lock: "M6 11h12v9H6zM8 11V8a4 4 0 118 0v3", unlock: "M6 11h12v9H6zM8 11V8a4 4 0 017.5-2", trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  flipx: "M12 3v18M8 7L3 12l5 5zM16 7l5 5-5 5z", flipy: "M3 12h18M7 8l5-5 5 5zM7 16l5 5 5-5z", rotate: "M4 12a8 8 0 108-8M4 4v5h5",
  minus: "M5 12h14", plus: "M12 5v14M5 12h14", copy: "M9 9h11v11H9zM5 15V4h11", palette: "M12 3a9 9 0 100 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 003-3c0-6-3.5-11-8-11z",
  sliders: "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6", wand: "M5 19L17 7M14 4l1-2 1 2 2 1-2 1-1 2-1-2-2-1z",
  select: "M5 3l14 8-6 2-3 6z", hand: "M8 11V5a1.5 1.5 0 013 0v5m0-1V4a1.5 1.5 0 013 0v6m0-3a1.5 1.5 0 013 0v7a6 6 0 01-6 6H12a5 5 0 01-4-2l-3-4a1.5 1.5 0 012.3-1.8L8 15",
  pen: "M12 3l5 9-3 7h-4l-3-7zM12 3v8", pencil: "M4 20l1-5L16 4l4 4L9 19z", line: "M5 19L19 5", rect: "M4 6h16v12H4z",
  part: "M12 3v4M12 17v4M3 12h4M17 12h4M12 9a3 3 0 100 6 3 3 0 000-6z", brush: "M20 4l-9 9M9 13c-3 0-5 2-5 5 0 1.5-1 2-1 2s4 1 6-1c1.5-1.5 1-4 0-6z",
  restore: "M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8M3 3v5h5",
  tone: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v18M12 7a5 5 0 010 10",
  ellipse: "M12 5a9 7 0 100 14a9 7 0 100-14z", text: "M5 6V4h14v2M12 4v16M9 20h6", eraser: "M4 16l8-9 8 8-4 4H8zM9 11l6 6",
};
const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
const paintIcons = () => all("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon) + (el.tagName === "BUTTON" && !el.classList.contains("ico") ? el.innerHTML.replace(/<svg[\s\S]*<\/svg>/, "") : "")));

// ---- toast and theme ----
function say(text) {
  const t = $("status");
  t.textContent = text; t.style.opacity = 1;
  clearTimeout(timers.toast);
  timers.toast = setTimeout(() => (t.style.opacity = 0), 6000);
}
function theme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  $("theme").dataset.icon = dark ? "sun" : "moon";
  $("theme").innerHTML = icon(dark ? "sun" : "moon");
  try { localStorage.setItem("lc-theme", dark ? "dark" : "light"); } catch {}
}
let saved = null;
try { saved = localStorage.getItem("lc-theme"); } catch {}

// ---- editor ----
const later = (key, fn, ms = 250) => { clearTimeout(timers[key]); timers[key] = setTimeout(fn, ms); };
editor = new Editor($("stage"), {
  change: () => { if (editor) later("ui", refresh); },
  select: () => editor && (syncProps(), later("layers", renderLayers, 60)),
  tool: (t) => { all("[data-tool]").forEach((b) => (b.ariaPressed = String(b.dataset.tool === t))); $("opts").hidden = t !== "brush"; $("toneOpts").hidden = t !== "tone"; $("restoreOpts").hidden = t !== "restore"; if (t === "restore") say("Erased parts appear faded. Click or drag over them to restore."); syncProps(); },
  restoreInfo: (n) => ($("rcount").textContent = `${n} erased`),
  toneCount: (n) => say(n ? `${n} shape${n > 1 ? "s" : ""} marked in red will be removed. Click or release to apply.` : "Nothing would be removed here. Move over a part, or raise the strength."),
  fonts: () => renderFonts(),
  zoom: (k) => ($("zoomv").textContent = Math.round(k * 100) + "%"),
  status: say,
  editText: () => { $("text").focus(); $("text").select(); },
});
function insets() {
  editor.inset = mobile.matches ? { t: 76, b: 150, l: 8, r: 8 } : { t: 84, b: 84, l: 312, r: 332 };
}
insets();
const sheetOpen = (name) => (document.body.dataset.sheet || "") === name || (!mobile.matches && $("right").dataset.tab === name);
function refresh() {
  palette();
  if (sheetOpen("layers")) renderLayers();
  if (sheetOpen("export")) info();
}

// ---- tool dock ----
const TOOLS = [["select", "Select (V)"], ["hand", "Hand (H)"], ["|"], ["pen", "Pen (P)"], ["pencil", "Pencil (B)"], ["line", "Line (L)"], ["rect", "Rectangle (R)"], ["ellipse", "Ellipse (O)"], ["text", "Text (T)"], ["|"], ["eraser", "Part eraser (E): click or drag to remove whole parts"], ["brush", "Brush eraser (X): paint to erase, any size"], ["tone", "Tone remover (C): remove only dark or only light colors"], ["restore", "Restore (U): click an erased part to bring it back"]];
for (const [tool, title] of TOOLS) {
  if (tool === "|") { $("dock").append(Object.assign(document.createElement("i"), { className: "sep" })); continue; }
  const b = Object.assign(document.createElement("button"), { title, ariaLabel: title.replace(/ \(.\).*/, ""), innerHTML: icon(tool === "eraser" ? "part" : tool) });
  b.dataset.tool = tool; b.ariaPressed = String(tool === "select");
  b.onclick = () => editor.setTool(tool);
  $("dock").append(b);
}

// ---- panels, tabs, sheets ----
function setTab(tab) {
  $("right").dataset.tab = tab;
  all(".tabs [data-tab]").forEach((b) => (b.ariaSelected = String(b.dataset.tab === tab)));
  later("tab", refresh, 0);
}
all(".tabs [data-tab]").forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));
setTab("style");
all(".tabbar [data-sheet]").forEach((b) => (b.onclick = () => {
  const open = document.body.dataset.sheet === b.dataset.sheet ? "" : b.dataset.sheet;
  document.body.dataset.sheet = open;
  all(".tabbar [data-sheet]").forEach((x) => (x.ariaPressed = String(x.dataset.sheet === open)));
  later("tab", refresh, 0);
}));
$("exportTop").onclick = () => {
  if (mobile.matches) document.body.dataset.sheet = "export"; else setTab("export");
  info();
};

// ---- properties ----
function syncProps() {
  const el = editor.sel[0], s = editor.style;
  $("propTitle").textContent = !el ? "New shapes" : editor.sel.length > 1 ? `${editor.sel.length} shapes selected` : el.localName === "text" ? "Text" : "Shape";
  const get = (prop) => el ? (el.style.getPropertyValue(prop) || el.getAttribute(prop) || (prop === "fill" ? "#000000" : "none")) : s[prop];
  const fill = get("fill"), stroke = get("stroke");
  if (hex(fill)) $("fill").value = hex(fill);
  if (hex(stroke)) $("stroke").value = hex(stroke);
  $("fillNone").ariaPressed = String(!hex(fill)); $("strokeNone").ariaPressed = String(!hex(stroke));
  $("width").value = $("wval").textContent = el ? el.getAttribute("stroke-width") || 1 : s.width;
  const o = el ? el.getAttribute("opacity") || 1 : s.opacity;
  $("opacity").value = o; $("oval").textContent = Math.round(o * 100) + "%";
  const texts = editor.sel.filter((e) => e.localName === "text");
  $("textBox").hidden = !(texts.length || editor.tool === "text");
  $("textRow").hidden = !(editor.sel.length === 1 && el.localName === "text");
  if (!$("textRow").hidden) $("text").value = el.textContent;
  if (!$("textBox").hidden) {
    const fam = (texts[0]?.getAttribute("font-family") || editor.style.font || FONTS[0][1]).split(",")[0].replace(/['"]/g, "").trim().toLowerCase();
    const opt = [...$("font").options].find((o) => o.value.split(",")[0].replace(/['"]/g, "").trim().toLowerCase() === fam);
    if (opt) $("font").value = opt.value;
    $("fsize").value = Math.round(Number(texts[0]?.getAttribute("font-size")) || editor.style.fontSize || editor.box[3] / 14);
  }
  const fillOn = !!hex(fill), strokeOn = !!hex(stroke);
  $("mFill").ariaPressed = String(fillOn && !strokeOn); $("mLine").ariaPressed = String(!fillOn && strokeOn); $("mBoth").ariaPressed = String(fillOn && strokeOn);
}
const live = (id, prop, value) => {
  $(id).oninput = () => { editor.setStyle(prop, value(), false); $("wval").textContent = $("width").value; $("oval").textContent = Math.round($("opacity").value * 100) + "%"; };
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
// Appearance: filled, outline only, or both.
function applyMode(mode) {
  const fillNone = $("fillNone").ariaPressed === "true", strokeNone = $("strokeNone").ariaPressed === "true";
  const w = Math.max(Number($("width").value) || 0, 2);
  if (mode === "fill") {
    if (fillNone) $("fill").value = $("stroke").value;
    editor.setStyle("fill", $("fill").value); editor.setStyle("stroke", "none");
  } else {
    if (strokeNone && !fillNone) $("stroke").value = $("fill").value;
    editor.setStyle("stroke", $("stroke").value); editor.setStyle("width", w);
    editor.setStyle("fill", mode === "line" ? "none" : fillNone ? $("stroke").value : $("fill").value);
  }
  editor.commit(); syncProps();
}
$("mFill").onclick = () => applyMode("fill");
$("mLine").onclick = () => applyMode("line");
$("mBoth").onclick = () => applyMode("both");
const step = () => Math.min(180, Math.max(1, Number($("rotStep").value) || 15));
$("rotL").onclick = () => editor.rotate(-step());
$("rotR").onclick = () => editor.rotate(step());

// ---- text: fonts ----
const FONTS = [["Sans", "Inter, Helvetica, Arial, sans-serif"], ["Serif", "Georgia, 'Times New Roman', serif"], ["Mono", "'JetBrains Mono', ui-monospace, monospace"], ["Rounded", "'Trebuchet MS', 'Segoe UI', sans-serif"], ["Script", "'Brush Script MT', cursive"]];
function renderFonts() {
  const keep = $("font").value;
  $("font").replaceChildren(...FONTS.map(([n, v]) => mk("option", { textContent: n, value: v })),
    ...[...editor.fonts.keys()].map((n) => mk("option", { textContent: `${n} (uploaded)`, value: `'${n}', sans-serif` })));
  if (keep) $("font").value = keep;
}
renderFonts();
$("font").onchange = () => editor.setFont($("font").value);
$("fsize").onchange = () => editor.setFontSize(Math.max(4, Number($("fsize").value) || 32));
$("fontUp").onclick = () => $("fontFile").click();
$("fontFile").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const name = await editor.addFont(file);
    renderFonts();
    $("font").value = `'${name}', sans-serif`;
    editor.setFont($("font").value);
    say(`Font “${name}” added. It is embedded when you export the SVG.`);
  } catch (err) { say(err.message || "This font could not be loaded."); }
};
// Tone remover options
const toneSet = (patchObj, on, off) => { Object.assign(editor.tone, patchObj); on.ariaPressed = "true"; off.ariaPressed = "false"; editor.refreshTone(); };
$("toneDark").onclick = () => toneSet({ mode: "dark" }, $("toneDark"), $("toneLight"));
$("toneLight").onclick = () => toneSet({ mode: "light" }, $("toneLight"), $("toneDark"));
$("toneArea").onclick = () => toneSet({ scope: "area" }, $("toneArea"), $("toneAll"));
$("toneAll").onclick = () => toneSet({ scope: "all" }, $("toneAll"), $("toneArea"));
$("tamount").oninput = () => { editor.tone.amount = Number($("tamount").value); $("tval").textContent = $("tamount").value + "%"; };
$("restoreAll").onclick = () => { editor.restoreAll(); say("Everything erased was restored."); };
$("bsize").oninput = () => { editor.brush = Number($("bsize").value); $("bval").textContent = $("bsize").value; };
$("flipx").onclick = () => editor.flip("x");
$("flipy").onclick = () => editor.flip("y");
$("rot").onclick = () => editor.rotate(90);

// ---- drag to reorder (pointer based, so it also works on touch) ----
const grip = () => mk("button", { className: "grip mini", innerHTML: "⋮⋮", title: "Drag to reorder, or press ↑ ↓", ariaLabel: "Reorder" });
function sortable(list, onDrop) {
  list.addEventListener("pointerdown", (e) => {
    const g = e.target.closest(".grip"), row = g?.closest("li");
    if (!row) return;
    e.preventDefault();
    g.setPointerCapture(e.pointerId);
    const from = Number(row.dataset.i);
    let to = from;
    row.classList.add("drag");
    const rows = () => [...list.children].filter((li) => li.dataset.i !== undefined);
    const mark = () => rows().forEach((li) => li.classList.remove("before", "end"));
    const move = (ev) => {
      const r = list.getBoundingClientRect();
      if (ev.clientY < r.top + 24) list.scrollTop -= 12; else if (ev.clientY > r.bottom - 24) list.scrollTop += 12;
      const all = rows();
      const next = all.find((li) => li.getBoundingClientRect().top + li.offsetHeight / 2 > ev.clientY);
      to = next ? Number(next.dataset.i) : all.length;
      mark();
      (next || all[all.length - 1])?.classList.add(next ? "before" : "end");
    };
    const up = () => {
      g.removeEventListener("pointermove", move); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up);
      mark(); row.classList.remove("drag");
      if (to !== from && to !== from + 1) onDrop(from, to, rows().length);
    };
    g.addEventListener("pointermove", move); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
  });
  list.addEventListener("keydown", (e) => {
    const g = e.target.closest?.(".grip");
    if (!g || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const from = Number(g.closest("li").dataset.i), n = [...list.children].filter((li) => li.dataset.i !== undefined).length;
    const to = e.key === "ArrowUp" ? from - 1 : from + 2;
    if (to < 0 || to > n) return;
    onDrop(from, to, n);
    const target = e.key === "ArrowUp" ? from - 1 : from + 1;
    setTimeout(() => list.querySelector(`li[data-i="${target}"] .grip`)?.focus(), 30);
  });
}
sortable($("palette"), (from, to, n) => {
  const colors = JSON.parse($("palette").dataset.colors || "[]");
  const ok = to >= n ? editor.moveColor(colors[from], colors[n - 1], false) : editor.moveColor(colors[from], colors[to], true);
  say(ok ? "Color moved. Everything of that color changed stacking order." : "Some shapes sit in groups and stayed in place.");
  palette(); renderLayers();
});
sortable($("layerList"), (from, to, n) => {
  const shapes = editor.layers();
  const ok = to >= n ? editor.moveLayer(shapes[from], shapes[n - 1], false) : editor.moveLayer(shapes[from], shapes[to], true);
  if (!ok) say("This shape is in a group, so it can only move inside that group.");
  renderLayers(); palette();
});

// ---- colors ----
function palette() {
  const list = editor.colorStack().slice(0, 200);
  $("ccount").textContent = list.length ? `${list.length}` : "";
  $("palette").replaceChildren(...list.map(([color, n], i) => {
    const li = mk("li");
    li.dataset.i = i;
    const swatch = mk("input", { type: "color", value: color, ariaLabel: `Recolor ${color}` });
    swatch.onchange = () => editor.recolor(color, swatch.value);
    const name = mk("button", { className: "name mono", textContent: `${color}  ·  ${n}`, title: "Select these shapes" });
    name.onclick = () => editor.selectColor(color);
    const remove = mk("button", { className: "mini", innerHTML: "✕", title: "Remove every shape of this color", ariaLabel: `Remove ${color}` });
    remove.onclick = () => say(`Removed ${editor.eraseColor(color)} shape(s). Ctrl+Z restores them.`);
    li.append(grip(), swatch, name, remove);
    return li;
  }));
  $("palette").dataset.colors = JSON.stringify(list.map((c) => c[0]));
}
$("similar").oninput = () => (editor.tol = Number($("similar").value));
$("removeBg").onclick = () => say(editor.removeBackground() ? "Background removed. Ctrl+Z restores it." : "No large background shape found.");

// ---- layers ----
function renderLayers() {
  if (!sheetOpen("layers")) return;
  const shapes = editor.layers(), cap = 300;
  $("lcount").textContent = shapes.length;
  $("layerList").replaceChildren(...shapes.slice(0, cap).map((el, i) => {
    const li = mk("li", { className: (editor.sel.includes(el) ? "on " : "") + (el.hasAttribute("data-hidden") ? "off" : "") });
    const color = editor.colorOf(el);
    const sw = mk("span", { className: "sw" });
    sw.style.background = color || "transparent";
    const label = el.localName === "text" ? `Text “${el.textContent.slice(0, 18)}”` : `${el.localName[0].toUpperCase() + el.localName.slice(1)} ${shapes.length - i}`;
    const name = mk("button", { className: "name", textContent: label });
    name.onclick = () => { editor.setTool("select"); editor.setSel([el]); };
    const btn = (ic, title, fn) => { const b = mk("button", { className: "mini", innerHTML: icon(ic), title, ariaLabel: title }); b.onclick = (e) => { e.stopPropagation(); fn(); renderLayers(); }; return b; };
    li.dataset.i = i;
    li.append(grip(), sw, name,
      btn(el.hasAttribute("data-hidden") ? "eyeoff" : "eye", "Show or hide", () => editor.toggleFlag(el, "data-hidden")),
      btn(el.hasAttribute("data-locked") ? "lock" : "unlock", "Lock or unlock", () => editor.toggleFlag(el, "data-locked")),
      btn("trash", "Delete", () => { editor.setSel([el]); editor.remove(); }));
    return li;
  }));
  if (shapes.length > cap) $("layerList").append(mk("small", { textContent: `Showing the top ${cap} of ${shapes.length} layers.` }));
}

// ---- trace ----
const PRESETS = { logo: [6, 8, 0], art: [16, 6, 0], photo: [48, 5, 2], line: [2, 8, 0] };
const clamp = (v) => Math.min(128, Math.max(2, Math.round(Number(v)) || 16));
const setColors = (n) => ($("colors").value = $("range").value = $("cval").textContent = n);
$("range").oninput = () => setColors($("range").value);
$("colors").onchange = () => setColors(clamp($("colors").value));
$("detail").oninput = () => ($("dval").textContent = $("detail").value);
$("smooth").oninput = () => ($("sval").textContent = $("smooth").value);
all("[data-preset]").forEach((b) => (b.onclick = () => {
  const [c, d, s] = PRESETS[b.dataset.preset];
  setColors(c); $("detail").value = $("dval").textContent = d; $("smooth").value = $("sval").textContent = s;
  all("[data-preset]").forEach((x) => x.classList.toggle("on", x === b));
  if (bitmap) run();
}));
const ai = () => $("engine").value === "ai";
function canvasFor(width, height, source = bitmap) {
  const c = mk("canvas", { width, height });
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
  const smooth = Number($("smooth").value);
  return { svg: ImageTracer.imagedataToSVG(c.getContext("2d").getImageData(0, 0, c.width, c.height), {
    numberofcolors: clamp($("colors").value), colorsampling: 2, pathomit: Math.round(40 / Number($("detail").value)),
    roundcoords: 2, ltres: 0.5, qtres: 1, blurradius: smooth, blurdelta: 20,
  }) };
}
async function traceAI() {
  if (!aiReady) throw new Error("The AI server is not configured. Use the Browser engine.");
  const k = 2048 / Math.max(bitmap.width, bitmap.height);
  const w = Math.round(bitmap.width * k), h = Math.round(bitmap.height * k);
  const c = mk("canvas", { width: 2048, height: 2048 });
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
  if (!bitmap || abort) return;
  if (editor.edited && !confirm("Tracing again replaces your edits. Continue?")) return;
  abort = new AbortController();
  busy();
  try {
    const { svg, crop } = await (ai() ? traceAI() : traceLocal());
    insets();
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
const SAMPLE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800"><rect width="1200" height="800" fill="#fff6e5"/><circle cx="880" cy="230" r="120" fill="#ffb703"/><path d="M0 560C200 420 380 420 560 540S960 640 1200 500V800H0z" fill="#2557d6"/><path d="M0 650C240 560 420 600 640 660S1000 720 1200 640V800H0z" fill="#143a8f"/><circle cx="300" cy="300" r="46" fill="#fff"/><circle cx="350" cy="280" r="58" fill="#fff"/><circle cx="410" cy="305" r="44" fill="#fff"/></svg>`;
async function loadSvgText(text, note) {
  bitmap = null;
  $("empty").hidden = true;
  insets();
  await editor.importFonts(text);
  if (!editor.load(text)) { say("This SVG could not be read."); $("empty").hidden = false; return busy(); }
  say(note); busy(); refresh();
}
async function load(file) {
  if (!file || abort) return;
  if (file.type === "image/svg+xml" || file.name.endsWith(".svg")) return loadSvgText(await file.text(), "SVG opened. Click a shape to edit it.");
  try { bitmap = await createImageBitmap(file); }
  catch { return say("This image cannot be read."); }
  $("empty").hidden = true;
  URL.revokeObjectURL(refUrl);
  refUrl = URL.createObjectURL(file);
  await run();
}
const download = (blob, name) => {
  const a = mk("a", { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$("open").onclick = $("choose").onclick = () => $("file").click();
$("file").onchange = (e) => { load(e.target.files[0]); e.target.value = ""; };
$("blank").onclick = () => { $("empty").hidden = true; insets(); editor.fit(); };
$("sample").onclick = () => loadSvgText(SAMPLE, "Sample opened. Try recoloring or erasing parts.");
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => { e.preventDefault(); load(e.dataTransfer.files[0]); });
addEventListener("paste", (e) => load(e.clipboardData.files[0]));
$("run").onclick = run;
$("stop").onclick = () => abort?.abort();
$("engine").onchange = busy;
$("compare").onclick = () => { const on = $("compare").ariaPressed !== "true"; $("compare").ariaPressed = String(on); editor.compare(on); };
$("undo").onclick = () => editor.undo();
$("redo").onclick = () => editor.redo();
$("grid").onclick = () => { const on = $("grid").ariaPressed !== "true"; $("grid").ariaPressed = String(on); $("stage").classList.toggle("nogrid", !on); };
$("theme").onclick = () => theme(document.documentElement.dataset.theme !== "dark");
$("zin").onclick = () => editor.zoomBy(1.25);
$("zout").onclick = () => editor.zoomBy(0.8);
$("fit").onclick = () => { insets(); editor.fit(); };
addEventListener("resize", () => { insets(); editor.drawUI(); });
mobile.addEventListener("change", () => { insets(); editor.fit(); });

// ---- export ----
function info() {
  const svg = editor.toSVG(), [, , w, h] = editor.box;
  $("info").textContent = `${Math.round(w)} × ${Math.round(h)} px · ${editor.shapes().length.toLocaleString("en")} shapes · ${(new Blob([svg]).size / 1024).toFixed(1)} KB`;
}
$("save").onclick = () => download(new Blob([editor.toSVG()], { type: "image/svg+xml" }), "linecraft.svg");
$("copyCode").onclick = () => navigator.clipboard.writeText(editor.toSVG()).then(() => say("SVG code copied."), () => say("Copy failed."));
$("png").onclick = () => {
  const img = new Image();
  const src = URL.createObjectURL(new Blob([editor.toSVG()], { type: "image/svg+xml" }));
  img.onload = () => {
    const k = Math.min(Number($("scale").value), 8192 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = mk("canvas", { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
    const ctx = c.getContext("2d");
    if ($("pngBg").value === "white") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(img, 0, 0, c.width, c.height);
    c.toBlob((blob) => download(blob, "linecraft.png"));
    URL.revokeObjectURL(src);
  };
  img.onerror = () => say("This drawing cannot be rendered.");
  img.src = src;
};

// ---- command palette and shortcuts ----
const COMMANDS = [
  ["Import image or SVG", "", () => $("file").click()], ["Open the sample drawing", "", () => $("sample").click()], ["Restore everything erased", "", () => editor.restoreAll()], ["Discard erased parts for good", "", () => { editor.discardErased(); say("Erased parts were discarded permanently."); }], ["Download SVG", "", () => $("save").click()], ["Download PNG", "", () => $("png").click()],
  ["Copy SVG code", "", () => $("copyCode").click()], ["Trace again", "", run], ["Remove background", "", () => $("removeBg").click()],
  ["Undo", "Ctrl Z", () => editor.undo()], ["Redo", "Ctrl Shift Z", () => editor.redo()], ["Select all", "Ctrl A", () => { editor.setTool("select"); editor.setSel(editor.shapes()); }],
  ["Duplicate", "Ctrl D", () => editor.duplicate()], ["Delete", "Del", () => editor.remove()], ["Flip horizontally", "", () => editor.flip("x")],
  ["Flip vertically", "", () => editor.flip("y")], ["Rotate 90°", "", () => editor.rotate(90)], ["Fit to screen", "", () => $("fit").click()],
  ["Toggle grid", "", () => $("grid").click()], ["Toggle light or dark", "", () => $("theme").click()], ["Compare with original", "", () => $("compare").click()],
  ...TOOLS.filter((t) => t[0] !== "|").map(([id, t]) => [`Tool: ${t.replace(/ \(.\).*/, "")}`, t.match(/\((.)\)/)?.[1] || "", () => editor.setTool(id)]),
];
let cmdIdx = 0, cmdShown = [];
function drawCmds() {
  const q = $("cmdInput").value.toLowerCase();
  cmdShown = COMMANDS.filter((c) => c[0].toLowerCase().includes(q));
  cmdIdx = Math.min(cmdIdx, Math.max(0, cmdShown.length - 1));
  $("cmdList").replaceChildren(...cmdShown.map((c, i) => {
    const li = mk("li", { className: i === cmdIdx ? "on" : "" });
    li.append(mk("span", { textContent: c[0] }), mk("kbd", { textContent: c[1] }));
    li.onclick = () => runCmd(c);
    return li;
  }));
}
function runCmd(c) { $("cmdModal").hidden = true; c[2](); }
function openCmd() { $("cmdModal").hidden = false; $("cmdInput").value = ""; cmdIdx = 0; drawCmds(); $("cmdInput").focus(); }
$("cmd").onclick = openCmd;
$("cmdInput").oninput = () => { cmdIdx = 0; drawCmds(); };
$("cmdInput").onkeydown = (e) => {
  if (e.key === "ArrowDown") cmdIdx = Math.min(cmdShown.length - 1, cmdIdx + 1);
  else if (e.key === "ArrowUp") cmdIdx = Math.max(0, cmdIdx - 1);
  else if (e.key === "Enter" && cmdShown[cmdIdx]) return runCmd(cmdShown[cmdIdx]);
  else return;
  e.preventDefault(); drawCmds();
};
const KEYS = [["Select / Hand", "V / H"], ["Pen / Pencil", "P / B"], ["Line / Rectangle / Ellipse", "L / R / O"], ["Text", "T"], ["Part eraser / Brush eraser", "E / X"], ["Tone remover (dark or light)", "C"], ["Restore erased parts", "U"], ["Brush size", "[ and ]"], ["Rotate", "Drag the round handle (Shift = 15°)"], ["Undo / Redo", "Ctrl Z / Ctrl Shift Z"], ["Duplicate", "Ctrl D"], ["Select all", "Ctrl A"], ["Delete", "Del"], ["Nudge", "Arrows (Shift = 10×)"], ["Pan", "Space + drag"], ["Zoom", "Scroll"], ["Command palette", "Ctrl K"], ["Finish pen path", "Enter or double-click"], ["Edit points", "Double-click a path"]];
$("keys").replaceChildren(...KEYS.flatMap(([a, b]) => [mk("dt", { textContent: a }), mk("dd", { innerHTML: `<kbd>${b}</kbd>` })]));
$("help").onclick = () => ($("helpModal").hidden = false);
$("helpClose").onclick = () => ($("helpModal").hidden = true);
for (const id of ["cmdModal", "helpModal"]) $(id).onclick = (e) => e.target.id === id && ($(id).hidden = true);
addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); return openCmd(); }
  if (e.key === "Escape") { $("cmdModal").hidden = $("helpModal").hidden = true; }
  if ((e.key === "[" || e.key === "]") && editor.tool === "brush") { const v = Math.min(200, Math.max(4, Number($("bsize").value) + (e.key === "]" ? 8 : -8))); $("bsize").value = v; $("bsize").oninput(); }
  if (e.key === "?" && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) $("helpModal").hidden = false;
});

// ---- start ----
paintIcons();
theme(saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
fetch("/api/status").then((r) => r.json()).then((s) => (aiReady = s.ready)).catch(() => {});
say("Drop an image to begin.");
busy(); refresh(); syncProps();
