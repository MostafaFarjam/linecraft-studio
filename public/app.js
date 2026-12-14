import { extractSvg, closePartial, readSSE } from "/svg.js";
const $ = (id) => document.getElementById(id);
const SIZE = 2048;
let prepared, box, abort, ready = false, url;

const say = (text) => ($("status").textContent = text);
const sync = () => {
  $("run").disabled = !ready || !prepared || !!abort;
  $("stop").disabled = !abort;
};

fetch("/api/status").then((r) => r.json()).then((s) => {
  ready = s.ready;
  say(ready ? "آماده. یک تصویر انتخاب کنید."
    : "سرور مدل وصل نیست. فعلاً می‌توانید فایل SVG را باز و بررسی کنید.");
  sync();
}).catch(() => say("وضعیت سرور خوانده نشد. صفحه را دوباره باز کنید."));

// SVG is shown through <img>, so scripts inside it never run.
function show(svg) {
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  $("vector").src = url;
}

async function load(file) {
  if (!file || abort) return;
  $("code-out").value = "";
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
    catch { return say("این فایل تصویر قابل خواندن نیست."); }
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

async function run() {
  abort = new AbortController();
  sync();
  $("vector").removeAttribute("src");
  $("code-out").value = "";
  say("در حال ارسال…");
  let raw = "", last = 0, reason;
  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      signal: abort.signal,
      headers: { "content-type": "application/json", "x-access-code": encodeURIComponent($("code").value) },
      body: JSON.stringify({ image: prepared, temperature: Number($("temp").value) }),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `خطای ${res.status}`);
    for await (const chunk of readSSE(res.body)) {
      raw += chunk.choices?.[0]?.delta?.content || "";
      reason = chunk.choices?.[0]?.finish_reason || reason;
      if (Date.now() - last > 700) {
        last = Date.now();
        $("code-out").value = raw;
        const partial = closePartial(raw);
        if (partial) show(partial);
        say(`در حال ترسیم… ${raw.length.toLocaleString("fa")} نویسه`);
      }
    }
    const svg = extractSvg(raw);
    if (!svg || new DOMParser().parseFromString(svg, "image/svg+xml").querySelector("parsererror"))
      throw new Error(reason === "length" ? "خروجی به سقف طول رسید و ناقص ماند." : "SVG کامل و معتبری دریافت نشد.");
    $("code-out").value = svg;
    show(svg);
    say("تمام شد. خط صورتی را بکشید و مقایسه کنید.");
  } catch (error) {
    $("code-out").value = raw;
    say(error.name === "AbortError" ? "متوقف شد." : error.message);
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
$("stop").onclick = () => abort?.abort();
$("code-out").onchange = (e) => e.target.value && show(e.target.value);
$("copy").onclick = () => navigator.clipboard.writeText($("code-out").value).then(() => say("کد کپی شد."), () => say("کپی نشد."));
$("save").onclick = () => {
  const text = $("code-out").value;
  if (!text) return say("هنوز کدی برای دانلود نیست.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([cropped(text)], { type: "image/svg+xml" }));
  a.download = "trace.svg";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
