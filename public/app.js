import { extractSvg, closePartial, readSSE } from "/svg.js";
const $ = (id) => document.getElementById(id);
const SIZE = 2048;
let prepared, box, abort, ready = false, url;

const say = (text) => ($("status").textContent = text);
const ai = () => $("engine").value === "ai";
const sync = () => {
  $("run").disabled = !prepared || !!abort || (ai() && !ready);
  $("stop").disabled = !abort;
};

fetch("/api/status").then((r) => r.json()).then((s) => {
  ready = s.ready;
  sync();
}).catch(() => {});

// SVG is shown through <img>, so scripts inside it never run.
function show(svg) {
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  $("vector").src = url;
  const paths = (svg.match(/<(path|rect|circle|ellipse|line|polyline|polygon|text)\b/g) || []).length;
  $("stats").textContent = `${paths.toLocaleString("en")} elements, ${(new Blob([svg]).size / 1024).toFixed(1)} KB`;
}

async function load(file) {
  if (!file || abort) return;
  $("code-out").value = $("stats").textContent = "";
  $("vector").removeAttribute("src");
  prepared = box = null;
  if (file.type === "image/svg+xml" || file.name.endsWith(".svg")) {
    const text = await file.text();
    $("code-out").value = text;
    show(text);
    $("raster").hidden = $("handle").hidden = $("split").hidden = true;
  } else {
    let bitmap;
    try { bitmap = await createImageBitmap(file); }
    catch { return say("This image file cannot be read."); }
    // Same contract as the original scripts: long edge 2048, gray padding, alpha on white.
    const canvas = Object.assign(document.createElement("canvas"), { width: SIZE, height: SIZE });
    const ctx = canvas.getContext("2d");
    const k = SIZE / Math.max(bitmap.width, bitmap.height);
    const w = Math.round(bitmap.width * k), h = Math.round(bitmap.height * k);
    box = { x: (SIZE - w) >> 1, y: (SIZE - h) >> 1, w, h };
    ctx.fillStyle = "rgb(127,127,127)";
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = "#fff";
    ctx.fillRect(box.x, box.y, w, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, box.x, box.y, w, h);
    prepared = canvas.toDataURL("image/png");
    $("raster").src = prepared;
    $("raster").hidden = $("handle").hidden = $("split").hidden = false;
  }
  $("drop").hidden = true;
  $("compare").hidden = false;
  sync();
}

// Free engine: traces only the picture area, then places it back on the 2048 canvas
// so comparison and cropped export work the same as with the AI engine.
async function traceLocal() {
  say("Tracing…");
  $("run").disabled = true;
  const img = $("raster");
  await img.decode();
  const k = Math.min(1, 1024 / Math.max(box.w, box.h));
  const c = Object.assign(document.createElement("canvas"), {
    width: Math.max(1, Math.round(box.w * k)), height: Math.max(1, Math.round(box.h * k)),
  });
  const ctx = c.getContext("2d");
  ctx.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height);
  await new Promise((r) => setTimeout(r, 50));
  const inner = ImageTracer.imagedataToSVG(ctx.getImageData(0, 0, c.width, c.height), {
    numberofcolors: Number($("colors").value), colorsampling: 2, pathomit: 8, roundcoords: 2, viewbox: true,
  }).replace(/^<svg[^>]*>|<\/svg>$/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}"><g transform="translate(${box.x} ${box.y}) scale(${box.w / c.width} ${box.h / c.height})">${inner}</g></svg>`;
  $("code-out").value = svg;
  show(svg);
  say("Done. Drag the pink line to compare.");
  sync();
}

async function run() {
  if (!ai()) return traceLocal().catch((e) => { say(e.message); sync(); });
  abort = new AbortController();
  sync();
  $("vector").removeAttribute("src");
  $("code-out").value = "";
  say("Uploading…");
  let raw = "", last = 0, reason;
  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      signal: abort.signal,
      headers: { "content-type": "application/json", "x-access-code": encodeURIComponent($("code").value) },
      body: JSON.stringify({ image: prepared, temperature: Number($("temp").value) }),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Error ${res.status}`);
    for await (const chunk of readSSE(res.body)) {
      raw += chunk.choices?.[0]?.delta?.content || "";
      reason = chunk.choices?.[0]?.finish_reason || reason;
      if (Date.now() - last > 700) {
        last = Date.now();
        $("code-out").value = raw;
        const partial = closePartial(raw);
        if (partial) show(partial);
        say(`Drawing… ${raw.length.toLocaleString("en")} characters`);
      }
    }
    const svg = extractSvg(raw);
    if (!svg || new DOMParser().parseFromString(svg, "image/svg+xml").querySelector("parsererror"))
      throw new Error(reason === "length" ? "The output hit the length limit and is incomplete." : "No complete, valid SVG was received.");
    $("code-out").value = svg;
    show(svg);
    say("Done. Drag the pink line to compare.");
  } catch (error) {
    $("code-out").value = raw;
    say(error.name === "AbortError" ? "Stopped." : error.message);
  }
  abort = null;
  sync();
}

// Download without the gray padding, by narrowing the viewBox.
function cropped(text) {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const svg = doc.documentElement;
  if (!box || doc.querySelector("parsererror")) return text;
  const [x, y, w, h] = (svg.getAttribute("viewBox") || `0 0 ${SIZE} ${SIZE}`).split(/[\s,]+/).map(Number);
  svg.setAttribute("viewBox", [x + (box.x / SIZE) * w, y + (box.y / SIZE) * h, (box.w / SIZE) * w, (box.h / SIZE) * h].join(" "));
  svg.setAttribute("width", box.w);
  svg.setAttribute("height", box.h);
  return new XMLSerializer().serializeToString(doc);
}

$("file").onchange = (e) => { load(e.target.files[0]); e.target.value = ""; };
$("change").onclick = () => $("file").click();
$("stage").ondragover = (e) => e.preventDefault();
$("stage").ondrop = (e) => { e.preventDefault(); load(e.dataTransfer.files[0]); };
$("split").oninput = (e) => $("compare").style.setProperty("--x", e.target.value + "%");
$("run").onclick = run;
$("engine").onchange = () => {
  $("code-row").hidden = $("temp-row").hidden = !ai();
  $("colors-row").hidden = ai();
  say(ai() && !ready ? "The AI server is not configured yet." : "Ready.");
  sync();
};
$("stop").onclick = () => abort?.abort();
$("code-out").onchange = (e) => e.target.value && show(e.target.value);
$("copy").onclick = () => navigator.clipboard.writeText($("code-out").value).then(() => say("Code copied."), () => say("Copy failed."));
$("save").onclick = () => {
  const text = $("code-out").value;
  if (!text) return say("There is no code to download yet.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([cropped(text)], { type: "image/svg+xml" }));
  a.download = "linecraft.svg";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

// Paste an image straight from the clipboard.
addEventListener("paste", (e) => load(e.clipboardData.files[0]));

$("sample").onclick = () => load(new File([`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#14213d"/><path d="M60 300C110 60 290 60 340 300" fill="none" stroke="#fff" stroke-width="10"/><path d="M60 300L110 120M340 300L290 120" stroke="#e0218a" stroke-width="3"/><g fill="#1f5eff"><circle cx="60" cy="300" r="14"/><circle cx="340" cy="300" r="14"/><circle cx="110" cy="120" r="10"/><circle cx="290" cy="120" r="10"/></g></svg>`], "sample.svg", { type: "image/svg+xml" }));

// Round long decimals in geometry attributes only, never in visible text.
$("optimize").onclick = () => {
  const before = $("code-out").value;
  if (!before) return say("Open or trace something first.");
  const after = before
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\s(d|points)="([^"]*)"/g, (_, name, v) => ` ${name}="${v.replace(/-?\d*\.\d{3,}/g, (n) => " " + Number(Number(n).toFixed(2))).trim()}"`)
    .replace(/>\s*\n\s*</g, "><");
  $("code-out").value = after;
  show(after);
  say(`Saved ${Math.max(0, before.length - after.length).toLocaleString("en")} characters.`);
};

$("png").onclick = () => {
  const text = $("code-out").value;
  if (!text) return say("Open or trace something first.");
  const img = new Image();
  const src = URL.createObjectURL(new Blob([cropped(text)], { type: "image/svg+xml" }));
  img.onload = () => {
    const k = 2048 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1);
    const c = Object.assign(document.createElement("canvas"), {
      width: Math.round((img.naturalWidth || 1) * k),
      height: Math.round((img.naturalHeight || 1) * k),
    });
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    c.toBlob((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "linecraft.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    URL.revokeObjectURL(src);
  };
  img.onerror = () => say("This SVG cannot be rendered.");
  img.src = src;
};
