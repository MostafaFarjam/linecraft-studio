const NS = "http://www.w3.org/2000/svg";
const SHAPES = "path,rect,circle,ellipse,line,polyline,polygon,text";
const ALLOWED = new Set("svg g path rect circle ellipse line polyline polygon text tspan defs lineargradient radialgradient stop clippath mask title desc".split(" "));
const make = (name, attrs = {}, parent) => {
  const node = document.createElementNS(NS, name);
  for (const k in attrs) node.setAttribute(k, attrs[k]);
  parent?.append(node);
  return node;
};
const n2 = (v) => +Number(v).toFixed(2);
const matrixStr = (m) => `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map((v) => +v.toFixed(4)).join(" ")})`;
const probe = document.createElement("canvas").getContext("2d");

export function hex(value) {
  if (!value || value === "none" || value.startsWith("url")) return null;
  probe.fillStyle = "#010203";
  probe.fillStyle = value;
  const out = probe.fillStyle;
  return out.startsWith("#") && !(out === "#010203" && value.replace(/\s/g, "") !== "#010203") ? out : null;
}
// getScreenCTM returns an SVGMatrix; DOMMatrix math needs a real DOMMatrix.
const screen = (el) => { const m = el.getScreenCTM(); return new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]); };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// Uploaded or AI-made SVG is untrusted: keep drawing elements only, drop scripts, events and external links.
export function sanitize(text) {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = doc.documentElement;
  if (root.localName !== "svg" || doc.querySelector("parsererror")) return null;
  const strip = (node) => {
    for (const c of [...node.children]) {
      if (!ALLOWED.has(c.localName.toLowerCase())) { c.remove(); continue; }
      for (const a of [...c.attributes])
        if (/^on/i.test(a.name) || /href$/i.test(a.name) || /javascript:|url\((?!\s*['"]?#)/i.test(a.value)) c.removeAttribute(a.name);
      strip(c);
    }
  };
  strip(root);
  let box = (root.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
  if (box.length !== 4 || box.some(isNaN) || box[2] <= 0 || box[3] <= 0)
    box = [0, 0, parseFloat(root.getAttribute("width")) || 512, parseFloat(root.getAttribute("height")) || 512];
  return { box, nodes: [...root.children].map((c) => document.importNode(c, true)) };
}

// Path data <-> absolute segments, so points can be dragged.
const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
export function parsePath(d) {
  const tok = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/g) || [];
  const segs = [];
  let i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0;
  while (i < tok.length) {
    if (/[a-zA-Z]/.test(tok[i])) cmd = tok[i++];
    const up = cmd.toUpperCase(), rel = cmd !== up, n = ARGS[up];
    if (n === undefined) return null;
    if (up === "Z") {
      segs.push({ c: "Z", a: [] });
      x = sx; y = sy;
      if (i < tok.length && !/[a-zA-Z]/.test(tok[i])) return null;
      continue;
    }
    const a = tok.slice(i, i + n).map(Number);
    if (a.length < n || a.some(isNaN)) return null;
    i += n;
    let c = up, out = a;
    if (up === "H") { c = "L"; out = [rel ? x + a[0] : a[0], y]; }
    else if (up === "V") { c = "L"; out = [x, rel ? y + a[0] : a[0]]; }
    else if (rel) out = a.map((v, k) => (up === "A" ? (k === 5 ? v + x : k === 6 ? v + y : v) : v + (k % 2 ? y : x)));
    x = out[out.length - 2]; y = out[out.length - 1];
    if (c === "M") { sx = x; sy = y; cmd = rel ? "l" : "L"; }
    segs.push({ c, a: out });
  }
  return segs.length ? segs : null;
}
const writePath = (segs) => segs.map((s) => s.c + s.a.map(n2).join(" ")).join(" ");
const smooth = (pts) => {
  const f = (p) => `${n2(p.x)} ${n2(p.y)}`;
  if (pts.length < 3) return `M${f(pts[0])} L${f(pts[pts.length - 1])}`;
  let d = `M${f(pts[0])}`;
  for (let i = 1; i < pts.length - 1; i++) d += ` Q${f(pts[i])} ${f({ x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2 })}`;
  return d + ` L${f(pts[pts.length - 1])}`;
};

export class Editor {
  constructor(host, hooks = {}) {
    this.hooks = hooks;
    this.k = 1; this.tx = 0; this.ty = 0;
    this.inset = { t: 30, b: 130, l: 40, r: 40 };
    this.brush = 24;
    this.tone = { mode: "dark", amount: 30, scope: "area" };
    this.fonts = new Map();
    this.tool = "select"; this.sel = []; this.hist = []; this.hi = -1; this.tol = 24;
    this.style = { fill: "#2557d6", stroke: "none", width: 2, opacity: 1 };
    this.box = [0, 0, 1200, 800];
    this.view = make("svg", { class: "view" });
    this.view.style.touchAction = "none";
    this.world = make("g", {}, this.view);
    this.paper = make("rect", { class: "paper", fill: "#fff" }, this.world);
    this.refImg = make("image", { preserveAspectRatio: "none", style: "display:none" }, this.world);
    this.doc = make("g", { class: "doc" }, this.world);
    this.ui = make("g", { class: "ui" }, this.world);
    host.prepend(this.view);
    const v = this.view;
    v.addEventListener("pointerdown", (e) => this.down(e));
    v.addEventListener("pointermove", (e) => this.move(e));
    v.addEventListener("pointerup", (e) => this.up(e));
    v.addEventListener("pointercancel", (e) => this.up(e));
    v.addEventListener("dblclick", (e) => this.dbl(e));
    v.addEventListener("wheel", (e) => {
      e.preventDefault();
      const r = v.getBoundingClientRect();
      if (e.shiftKey) { this.tx -= e.deltaY; this.ty -= e.deltaX; this.applyView(); }
      else this.zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    addEventListener("keydown", (e) => this.key(e));
    addEventListener("keyup", (e) => { if (e.code === "Space") { this.space = false; v.classList.remove("panning"); } });
    this.load('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800"/>');
  }

  // ---- document ----
  load(text, { ref = "", crop } = {}) {
    const parsed = sanitize(text);
    if (!parsed) return false;
    let box = parsed.box;
    if (crop) box = [box[0] + crop[0] * box[2], box[1] + crop[1] * box[3], crop[2] * box[2], crop[3] * box[3]];
    this.box = box;
    this._tp = null;
    this.doc.replaceChildren(...parsed.nodes);
    for (const el of [this.paper, this.refImg]) {
      el.setAttribute("x", box[0]); el.setAttribute("y", box[1]); el.setAttribute("width", box[2]); el.setAttribute("height", box[3]);
    }
    ref ? this.refImg.setAttribute("href", ref) : this.refImg.removeAttribute("href");
    this.compare(false);
    this.sel = []; this.nodes = this.pen = null; this.hist = []; this.hi = -1;
    this.commit();
    this.fit();
    this.hooks.select?.();
    return true;
  }
  toSVG() {
    const [x, y, w, h] = this.box.map(n2);
    // Hidden layers are not exported; editor-only flags are stripped.
    const copy = this.doc.cloneNode(true);
    copy.querySelectorAll("[data-hidden],[data-erased]").forEach((e) => e.remove());
    copy.querySelectorAll("[data-locked]").forEach((e) => e.removeAttribute("data-locked"));
    for (const m of copy.querySelectorAll('mask[id^="lc-m-"]'))
      if (!copy.querySelector(`[mask="url(#${m.id})"]`)) m.remove();
    copy.querySelectorAll("defs[data-erase]").forEach((d) => { if (!d.children.length) d.remove(); });
    const used = new Set([...copy.querySelectorAll("text")].map((t) => (t.getAttribute("font-family") || "").split(",")[0].replace(/['"]/g, "").trim()));
    const css = [...used].filter((n) => this.fonts.has(n)).map((n) => `@font-face{font-family:'${n}';src:url(${this.fonts.get(n).data}) format('${this.fonts.get(n).fmt}')}`).join("");
    if (css) {
      const defs = document.createElementNS(NS, "defs"), st = document.createElementNS(NS, "style");
      st.textContent = css;
      defs.append(st);
      copy.prepend(defs);
    }
    return `<svg xmlns="${NS}" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}">${copy.innerHTML}</svg>`;
  }
  // The original image is only shown while comparing; otherwise only the SVG is visible.
  compare(on) { this.doc.style.visibility = on ? "hidden" : ""; this.refImg.style.display = on ? "" : "none"; }
  hasReference() { return this.refImg.hasAttribute("href"); }

  commit() {
    this._tp = null;
    const snap = this.doc.innerHTML;
    if (snap === this.hist[this.hi]) return;
    this.hist.splice(this.hi + 1);
    this.hist.push(snap);
    if (this.hist.length > 60) this.hist.shift();
    this.hi = this.hist.length - 1;
    this.hooks.change?.();
  }
  step(dir) {
    const i = this.hi + dir;
    if (i < 0 || i >= this.hist.length) return;
    this.hi = i;
    this._tp = null;
    this.doc.innerHTML = this.hist[i];
    this.sel = []; this.nodes = this.pen = null;
    this.drawUI(); this.hooks.change?.(); this.hooks.select?.();
  }
  undo() { this.step(-1); }
  redo() { this.step(1); }
  get edited() { return this.hist.length > 1; }

  // ---- view ----
  applyView() {
    this.world.setAttribute("transform", `translate(${this.tx} ${this.ty}) scale(${this.k})`);
    this.drawUI();
    this.hooks.zoom?.(this.k);
  }
  fit() {
    const r = this.view.getBoundingClientRect(), { t, b, l, r: right } = this.inset;
    const [bx, by, bw, bh] = this.box;
    const aw = Math.max(80, r.width - l - right), ah = Math.max(80, r.height - t - b);
    this.k = Math.max(0.02, Math.min(aw / bw, ah / bh, 8));
    this.tx = l + (aw - bw * this.k) / 2 - bx * this.k;
    this.ty = t + (ah - bh * this.k) / 2 - by * this.k;
    this.applyView();
  }
  zoomAt(f, cx, cy) {
    const nk = Math.min(64, Math.max(0.02, this.k * f));
    f = nk / this.k;
    this.tx = cx - (cx - this.tx) * f; this.ty = cy - (cy - this.ty) * f; this.k = nk;
    this.applyView();
  }
  zoomBy(f) { const r = this.view.getBoundingClientRect(); this.zoomAt(f, r.width / 2, r.height / 2); }
  pt(e) {
    const r = this.view.getBoundingClientRect();
    return { x: (e.clientX - r.left - this.tx) / this.k, y: (e.clientY - r.top - this.ty) / this.k };
  }

  // ---- geometry ----
  bounds(els) {
    const inv = screen(this.doc).inverse();
    let x0 = 1e12, y0 = 1e12, x1 = -1e12, y1 = -1e12;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      for (const [cx, cy] of [[r.left, r.top], [r.right, r.bottom]]) {
        const p = new DOMPoint(cx, cy).matrixTransform(inv);
        x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
      }
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  // Apply a doc-space matrix T to an element whose own transform was `base`.
  apply(el, T, base = "") {
    const P = screen(this.doc).inverse().multiply(screen(el.parentNode));
    el.setAttribute("transform", `${matrixStr(P.inverse().multiply(T).multiply(P))} ${base}`.trim());
  }
  settle(els) {
    for (const el of els) {
      const c = el.transform?.baseVal?.consolidate();
      if (c) el.setAttribute("transform", matrixStr(c.matrix));
    }
  }
  leaf(t) {
    const el = t.closest?.(SHAPES);
    return el && this.doc.contains(el) ? el : null;
  }

  // ---- selection and overlay ----
  setSel(list) { this.sel = list; this.drawUI(); this.hooks.select?.(); }
  setTool(tool) {
    if (this.pen) this.penDone(false);
    this.nodes = null; this.tool = tool;
    this.view.dataset.tool = tool;
    this.view.classList.toggle("restoring", tool === "restore");
    if (tool !== "select") this.setSel([]);
    this.drawUI(); this.hooks.tool?.(tool);
  }
  drawUI() {
    this.ui.replaceChildren();
    if (this.tool === "restore") return this.drawRestore();
    const s = 1 / this.k;
    if (this.nodes) {
      const { el, segs } = this.nodes;
      const M = screen(this.doc).inverse().multiply(screen(el));
      segs.forEach((seg, i) => {
        if (seg.c === "Z") return;
        const p = new DOMPoint(seg.a[seg.a.length - 2], seg.a[seg.a.length - 1]).matrixTransform(M);
        make("circle", { class: `node${i === this.nodes.sel ? " on" : ""}`, cx: p.x, cy: p.y, r: 5 * s, "stroke-width": 1.5 * s, "data-n": i }, this.ui);
      });
      return;
    }
    if (!this.sel.length || this.tool !== "select" || this.pen) return;
    const b = this.bounds(this.sel);
    make("rect", { class: "sel", x: b.x, y: b.y, width: b.w, height: b.h, "stroke-width": 1.5 * s, "stroke-dasharray": `${5 * s} ${4 * s}` }, this.ui);
    const cursors = ["nwse", "ns", "nesw", "ew", "nwse", "ns", "nesw", "ew"];
    make("line", { class: "rotline", x1: b.x + b.w / 2, y1: b.y, x2: b.x + b.w / 2, y2: b.y - 26 * s, "stroke-width": 1.5 * s }, this.ui);
    make("circle", { class: "handle", "data-rot": "1", cx: b.x + b.w / 2, cy: b.y - 26 * s, r: 6 * s, "stroke-width": 1.5 * s }, this.ui).style.cursor = "grab";
    [[0, 0], [.5, 0], [1, 0], [1, .5], [1, 1], [.5, 1], [0, 1], [0, .5]].forEach(([hx, hy], i) => {
      const h = make("rect", { class: "handle", x: b.x + hx * b.w - 4.5 * s, y: b.y + hy * b.h - 4.5 * s, width: 9 * s, height: 9 * s, "stroke-width": 1.5 * s, "data-h": `${hx},${hy}` }, this.ui);
      h.style.cursor = cursors[i] + "-resize";
    });
  }

  // ---- styling ----
  paint(node, line) {
    const s = this.style;
    if (line) {
      const stroke = s.stroke !== "none" ? s.stroke : s.fill !== "none" ? s.fill : "#18181b";
      Object.entries({ fill: "none", stroke, "stroke-width": Math.max(s.width, 2), "stroke-linecap": "round", "stroke-linejoin": "round" }).forEach(([k, v]) => node.setAttribute(k, v));
    } else {
      node.setAttribute("fill", s.fill); node.setAttribute("stroke", s.stroke); node.setAttribute("stroke-width", s.width);
    }
    if (s.opacity < 1) node.setAttribute("opacity", s.opacity);
  }
  setStyle(prop, value, commit = false) {
    this.style[prop] = value;
    const attr = prop === "width" ? "stroke-width" : prop;
    for (const el of this.sel) { el.style.removeProperty(attr); el.setAttribute(attr, value); }
    if (commit && this.sel.length) this.commit();
    this.drawUI();
  }
  setText(value) { const t = this.sel[0]; if (t?.localName === "text") t.textContent = value; }
  order(front) {
    for (const el of front ? this.sel : [...this.sel].reverse())
      front ? el.parentNode.append(el) : el.parentNode.prepend(el);
    this.commit();
  }
  remove() {
    if (this.nodes) return this.removeNode();
    if (!this.sel.length) return;
    this.sel.forEach((el) => this.softRemove(el));
    this.setSel([]); this.commit();
  }
  duplicate() {
    if (!this.sel.length) return;
    const off = this.box[2] * 0.02;
    const copies = this.sel.map((el) => {
      const c = el.cloneNode(true);
      el.after(c);
      this.cloneMask(c);
      this.apply(c, new DOMMatrix().translate(off, off), c.getAttribute("transform") || "");
      this.settle([c]);
      return c;
    });
    this.setSel(copies); this.commit();
  }

  // ---- transform, layers, background ----
  transformSel(make) {
    if (!this.sel.length) return;
    const b = this.bounds(this.sel), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const T = make(new DOMMatrix().translate(cx, cy)).translate(-cx, -cy);
    for (const el of this.sel) this.apply(el, T, el.getAttribute("transform") || "");
    this.settle(this.sel); this.drawUI(); this.commit();
  }
  flip(axis) { this.transformSel((m) => m.scale(axis === "x" ? -1 : 1, axis === "y" ? -1 : 1)); }
  rotate(deg) { this.transformSel((m) => m.rotate(deg)); }
  layers() { return this.shapes().reverse(); }
  toggleFlag(el, attr) {
    el.hasAttribute(attr) ? el.removeAttribute(attr) : el.setAttribute(attr, "");
    if (attr === "data-hidden" || attr === "data-locked") this.sel = this.sel.filter((e) => e !== el);
    this.drawUI(); this.commit(); this.hooks.select?.();
  }
  // Stacking order. Layers are shapes; a "color" moves all of its shapes together.
  moveLayer(el, ref, above) {
    if (!el || !ref || el === ref) return true;
    if (el.parentNode !== ref.parentNode) return false;
    above ? ref.after(el) : ref.before(el);
    this.commit();
    return true;
  }
  colorStack() {
    const m = new Map();
    this.shapes().forEach((el, i) => {
      const c = this.colorOf(el);
      if (!c) return;
      const e = m.get(c) || { n: 0, top: 0 };
      e.n++; e.top = i; m.set(c, e);
    });
    return [...m].map(([c, e]) => [c, e.n, e.top]).sort((a, b) => b[2] - a[2]);
  }
  moveColor(color, target, above) {
    const all = this.shapes();
    const group = all.filter((el) => this.colorOf(el) === color), tgt = all.filter((el) => this.colorOf(el) === target);
    if (!group.length || !tgt.length || color === target) return true;
    const anchor = above ? tgt[tgt.length - 1] : tgt[0];
    const movable = group.filter((el) => el.parentNode === anchor.parentNode);
    if (above) { let ref = anchor; for (const el of movable) { ref.after(el); ref = el; } }
    else for (const el of movable) anchor.before(el);
    this.commit();
    return movable.length === group.length;
  }
  selectColor(color) { this.setTool("select"); this.setSel(this.shapes().filter((el) => this.near(this.colorOf(el), color))); }
  // Removes only the large shape(s) of the background color, not every shape of that color.
  removeBackground() {
    const p = this.paper.getBoundingClientRect(), area = p.width * p.height;
    const big = this.shapes().filter((el) => { const r = el.getBoundingClientRect(); return r.width * r.height > 0.6 * area; });
    if (!big.length) return 0;
    const color = this.colorOf(big[0]);
    const hit = big.filter((el) => this.near(this.colorOf(el), color));
    hit.forEach((el) => this.softRemove(el));
    this.setSel([]); this.commit();
    return hit.length;
  }

  // ---- colors ----
  colorOf(el) {
    let v = el.style.fill || el.getAttribute("fill");
    if (!v && !el.getAttribute("stroke")) v = getComputedStyle(el).fill;
    return hex(v) ?? hex(el.style.stroke || el.getAttribute("stroke"));
  }
  shapes() { return [...this.doc.querySelectorAll(SHAPES)].filter((el) => !el.closest("defs,mask,clipPath") && !el.hasAttribute("data-erased")); }
  near(a, b) { return a && Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i])) <= this.tol; }
  colors() {
    const m = new Map();
    for (const el of this.shapes()) { const c = this.colorOf(el); if (c) m.set(c, (m.get(c) || 0) + 1); }
    return [...m].sort((a, b) => b[1] - a[1]);
  }
  eraseColor(color) {
    const hit = this.shapes().filter((el) => this.near(this.colorOf(el), color));
    hit.forEach((el) => this.softRemove(el));
    this.setSel([]); this.commit();
    return hit.length;
  }
  recolor(from, to) {
    for (const el of this.shapes().filter((e) => this.near(this.colorOf(e), from)))
      for (const attr of ["fill", "stroke"])
        if (hex(el.style.getPropertyValue(attr) || el.getAttribute(attr))) { el.style.removeProperty(attr); el.setAttribute(attr, to); }
    this.commit();
  }

  // ---- eraser: removes only the shapes under the cursor ----
  eraseAt(x, y, d) {
    const leaf = this.leaf(document.elementFromPoint(x, y) || this.view);
    if (!leaf) return;
    // While dragging, leave the large background shape alone; a direct click can still remove it.
    if (d.dragging) {
      const r = leaf.getBoundingClientRect(), p = this.paper.getBoundingClientRect();
      if (r.width * r.height > 0.6 * p.width * p.height) return;
    }
    this.softRemove(leaf); d.n++;
  }
  eraserRing(e) {
    this.ui.replaceChildren();
    const p = this.pt(e);
    make("circle", { class: "ring", cx: p.x, cy: p.y, r: (this.tool === "brush" ? this.brush / 2 : 9) / this.k, "stroke-width": 1.5 / this.k }, this.ui);
  }

  // ---- brush eraser: paints black into a per-shape mask, so shapes keep their geometry ----
  eraseDefs() {
    let d = this.doc.querySelector(":scope > defs[data-erase]");
    if (!d) { d = make("defs", { "data-erase": "" }); this.doc.prepend(d); }
    return d;
  }
  maskFor(el) {
    const id = /url\(#(lc-m-\d+)\)/.exec(el.getAttribute("mask") || "")?.[1];
    const found = id && this.doc.querySelector(`mask[id="${id}"]`);
    if (found) return found;
    if (el.hasAttribute("mask")) return null;
    const nid = `lc-m-${++this.maskSeq}`;
    const mask = make("mask", { id: nid, maskUnits: "userSpaceOnUse", x: -1e5, y: -1e5, width: 2e5, height: 2e5 }, this.eraseDefs());
    make("rect", { x: -1e5, y: -1e5, width: 2e5, height: 2e5, fill: "#fff" }, mask);
    el.setAttribute("mask", `url(#${nid})`);
    return mask;
  }
  cloneMask(el) {
    const id = /url\(#(lc-m-\d+)\)/.exec(el.getAttribute("mask") || "")?.[1];
    const src = id && this.doc.querySelector(`mask[id="${id}"]`);
    if (!src) return;
    this.maskSeq = Math.max(0, ...[...this.doc.querySelectorAll('mask[id^="lc-m-"]')].map((m) => +m.id.slice(5)));
    const copy = src.cloneNode(true);
    copy.id = `lc-m-${++this.maskSeq}`;
    src.parentNode.append(copy);
    el.setAttribute("mask", `url(#${copy.id})`);
  }
  startBrush(p) {
    this.maskSeq = Math.max(0, ...[...this.doc.querySelectorAll('mask[id^="lc-m-"]')].map((m) => +m.id.slice(5)));
    const dinv = screen(this.doc).inverse();
    const cands = this.shapes().filter((el) => !el.hasAttribute("data-hidden") && !el.hasAttribute("data-locked")).map((el) => {
      const M = dinv.multiply(screen(el));
      return { el, b: this.rectOf(el, dinv), inv: M.inverse(), scale: Math.sqrt(Math.abs(M.a * M.d - M.b * M.c)) || 1 };
    });
    return { type: "brush", w: this.brush / this.k, cands, masks: new Map(), last: p };
  }
  rectOf(el, inv) {
    const r = el.getBoundingClientRect();
    const a = new DOMPoint(r.left, r.top).matrixTransform(inv), b = new DOMPoint(r.right, r.bottom).matrixTransform(inv);
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
  }
  brushAt(p, d) {
    const r = d.w / 2, touched = new Set();
    for (const c of d.cands) {
      const b = c.b;
      if (p.x < b.x - r || p.x > b.x + b.w + r || p.y < b.y - r || p.y > b.y + b.h + r) continue;
      let en = d.masks.get(c.el);
      if (!en) {
        const mask = this.maskFor(c.el);
        if (!mask) { c.b = { x: 1e12, y: 0, w: 0, h: 0 }; continue; }
        const path = make("path", { fill: "none", stroke: "#000", "stroke-linecap": "round", "stroke-linejoin": "round", "stroke-width": n2(d.w / c.scale) }, mask);
        en = { path, d: "", live: false };
        d.masks.set(c.el, en);
      }
      const q = new DOMPoint(p.x, p.y).matrixTransform(c.inv), pt = `${n2(q.x)} ${n2(q.y)}`;
      en.d += en.live ? ` L${pt}` : ` M${pt} L${pt}`;
      en.live = true; touched.add(en);
      en.path.setAttribute("d", en.d);
    }
    for (const en of d.masks.values()) if (!touched.has(en)) en.live = false;
  }

  // ---- restore: bring back erased shapes and brush-erased pieces ----
  softRemove(el) { el.setAttribute("data-erased", ""); }
  erasedCount() { return this.doc.querySelectorAll("[data-erased]").length + this.doc.querySelectorAll('mask[id^="lc-m-"] path').length; }
  ghostAt(x, y) { return document.elementsFromPoint(x, y).map((e) => this.leaf(e)).find((l) => l && l.hasAttribute("data-erased")) || null; }
  nearStroke(path, q) {
    const half = (parseFloat(path.getAttribute("stroke-width")) || 0) / 2 + 0.5 / this.k;
    const pts = [...(path.getAttribute("d") || "").matchAll(/([ML])\s*(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/g)];
    let prev = null;
    for (const [, c, x, y] of pts) {
      const cur = { x: +x, y: +y };
      const a = c === "L" && prev ? prev : cur, dx = cur.x - a.x, dy = cur.y - a.y, len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / len2)) : 0;
      if (Math.hypot(q.x - (a.x + t * dx), q.y - (a.y + t * dy)) <= half) return true;
      prev = cur;
    }
    return false;
  }
  restoreStrokes(p) {
    let n = 0;
    const dinv = screen(this.doc).inverse();
    for (const el of this.shapes()) {
      const id = /url\(#(lc-m-\d+)\)/.exec(el.getAttribute("mask") || "")?.[1];
      const mask = id && this.doc.querySelector(`mask[id="${id}"]`);
      if (!mask) continue;
      const q = new DOMPoint(p.x, p.y).matrixTransform(dinv.multiply(screen(el)).inverse());
      for (const path of [...mask.querySelectorAll("path")]) if (this.nearStroke(path, q)) { path.remove(); n++; }
      if (!mask.querySelector("path")) { el.removeAttribute("mask"); mask.remove(); }
    }
    return n;
  }
  restoreAt(x, y, d) {
    const ghost = this.ghostAt(x, y);
    if (ghost) { ghost.removeAttribute("data-erased"); d.n++; return; }
    d.n += this.restoreStrokes(this.pt({ clientX: x, clientY: y }));
  }
  restoreHover(e) {
    this.ui.querySelector(".hover")?.remove();
    const g = this.ghostAt(e.clientX, e.clientY);
    if (!g) return;
    const b = this.rectOf(g, screen(this.doc).inverse());
    make("rect", { class: "hit ok hover", x: b.x, y: b.y, width: b.w, height: b.h }, this.ui);
  }
  drawRestore() {
    this.ui.replaceChildren();
    const dinv = screen(this.doc).inverse(), layer = make("g", { class: "ghosts" }, this.ui);
    let n = 0;
    for (const el of this.doc.querySelectorAll("[data-erased]")) {
      if (!el.matches(SHAPES) || el.closest("defs,mask,clipPath")) continue;
      if (++n > 600) break;
      const wrap = make("g", { transform: matrixStr(dinv.multiply(screen(el.parentNode))), opacity: 0.4 }, layer);
      const copy = el.cloneNode(true);
      copy.removeAttribute("data-erased");
      wrap.append(copy);
    }
    for (const el of this.shapes()) {
      const id = /url\(#(lc-m-\d+)\)/.exec(el.getAttribute("mask") || "")?.[1];
      const mask = id && this.doc.querySelector(`mask[id="${id}"]`);
      if (!mask) continue;
      const M = matrixStr(dinv.multiply(screen(el)));
      for (const path of mask.querySelectorAll("path")) make("path", { class: "ghoststroke", d: path.getAttribute("d"), "stroke-width": path.getAttribute("stroke-width"), transform: M }, layer);
    }
    this.hooks.restoreInfo?.(this.erasedCount());
  }
  restoreAll() {
    this.doc.querySelectorAll("[data-erased]").forEach((e) => e.removeAttribute("data-erased"));
    this.doc.querySelectorAll("[mask]").forEach((e) => { if (/lc-m-/.test(e.getAttribute("mask"))) e.removeAttribute("mask"); });
    this.doc.querySelectorAll("defs[data-erase]").forEach((d) => d.remove());
    this.setSel([]); this.drawUI(); this.commit();
  }
  discardErased() {
    this.doc.querySelectorAll("[data-erased]").forEach((e) => e.remove());
    this.drawUI(); this.commit();
  }

  // ---- tone remover: delete only dark or only light colors in a chosen area ----
  tonePrep() {
    if (this._tp) return this._tp;
    const inv = screen(this.doc).inverse();
    const lum = (c) => { const [r, g, b] = rgb(c); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
    return (this._tp = this.shapes().filter((el) => !el.hasAttribute("data-hidden") && !el.hasAttribute("data-locked"))
      .map((el) => ({ el, b: this.rectOf(el, inv), c: this.colorOf(el) })).filter((x) => x.c).map((x) => ({ ...x, l: lum(x.c) })));
  }
  areaOf(a, b) { return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }; }
  toneMatches(region) {
    const { mode, amount } = this.tone, t = amount / 100;
    return this.tonePrep().filter(({ b, l }) => {
      if (!(mode === "dark" ? l <= t : l >= 1 - t)) return false;
      if (!region) return true;
      const w = Math.max(0, Math.min(b.x + b.w, region.x + region.w) - Math.max(b.x, region.x));
      const h = Math.max(0, Math.min(b.y + b.h, region.y + region.h) - Math.max(b.y, region.y));
      const area = b.w * b.h;
      // A shape counts when at least half of it lies inside the area.
      return area < 1e-6 ? w > 0 || h > 0 : (w * h) / area >= 0.5;
    });
  }
  toneRegion(e) {
    if (this.tone.scope === "all") return { all: true, region: null };
    const leaf = this.leaf(document.elementFromPoint(e.clientX, e.clientY) || this.view);
    return leaf ? { region: this.rectOf(leaf, screen(this.doc).inverse()) } : { none: true };
  }
  showTone(region, none = false) {
    this.ui.replaceChildren();
    const s = 1 / this.k, hits = none ? [] : this.toneMatches(region);
    if (region) make("rect", { class: "sel", x: region.x, y: region.y, width: region.w, height: region.h, "stroke-width": 1.5 * s, "stroke-dasharray": `${5 * s} ${4 * s}` }, this.ui);
    for (const { b } of hits.slice(0, 400)) make("rect", { class: "hit", x: b.x, y: b.y, width: b.w, height: b.h }, this.ui);
    this.hooks.toneCount?.(hits.length);
    return hits;
  }
  tonePreview(e) { const r = this.toneRegion(e); this.showTone(r.region, r.none); }
  refreshTone() { if (this.tool === "tone") this.showTone(null, true); }
  applyTone(d, e) {
    let region = null, none = false;
    if (this.tone.scope === "area") {
      if (Math.hypot(e.clientX - d.cx, e.clientY - d.cy) > 5) region = this.areaOf(d.p, this.pt(e));
      else { const r = this.toneRegion(e); region = r.region; none = !!r.none; }
    }
    const hits = none ? [] : this.toneMatches(region).map((x) => x.el);
    hits.forEach((el) => this.softRemove(el));
    this.setSel([]);
    if (hits.length) this.commit();
    this.ui.replaceChildren();
    this.hooks.status?.(hits.length ? `Removed ${hits.length} ${this.tone.mode} shape${hits.length > 1 ? "s" : ""}. Ctrl+Z restores them.` : "Nothing matched. Try a higher strength or a larger area.");
  }

  // ---- text and fonts ----
  setFont(family, commit = true) {
    this.style.font = family;
    for (const el of this.sel) if (el.localName === "text") el.setAttribute("font-family", family);
    if (commit && this.sel.some((e) => e.localName === "text")) this.commit();
    this.drawUI();
  }
  setFontSize(size, commit = true) {
    this.style.fontSize = size;
    for (const el of this.sel) if (el.localName === "text") el.setAttribute("font-size", size);
    if (commit && this.sel.some((e) => e.localName === "text")) this.commit();
    this.drawUI();
  }
  async addFont(file) {
    if (file.size > 8 * 1024 * 1024) throw new Error("That font file is larger than 8 MB.");
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const fmt = { ttf: "truetype", otf: "opentype", woff: "woff", woff2: "woff2" }[ext];
    if (!fmt) throw new Error("Use a .ttf, .otf, .woff or .woff2 file.");
    const buf = await file.arrayBuffer();
    const base = file.name.replace(/\.[^.]+$/, "").replace(/[^\w \-]/g, "").trim().slice(0, 40) || "Custom font";
    let name = base, i = 2;
    while (this.fonts.has(name)) name = `${base} ${i++}`;
    const face = new FontFace(name, buf.slice(0));
    await face.load();
    document.fonts.add(face);
    let bin = "";
    const u = new Uint8Array(buf);
    for (let k = 0; k < u.length; k += 0x8000) bin += String.fromCharCode(...u.subarray(k, k + 0x8000));
    this.fonts.set(name, { fmt, data: `data:font/${ext};base64,${btoa(bin)}` });
    this.hooks.fonts?.();
    return name;
  }
  // Fonts embedded in an SVG exported from here travel with the file.
  async importFonts(text) {
    for (const m of text.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
      const fam = /font-family:\s*['"]?([^;'"]+)['"]?/.exec(m[1])?.[1]?.trim();
      const src = /url\((data:font\/(\w+);base64,([A-Za-z0-9+/=]+))\)/.exec(m[1]);
      if (!fam || !src || this.fonts.has(fam)) continue;
      try {
        const u = Uint8Array.from(atob(src[3]), (c) => c.charCodeAt(0));
        const face = new FontFace(fam, u.buffer.slice(0));
        await face.load();
        document.fonts.add(face);
        this.fonts.set(fam, { fmt: { ttf: "truetype", otf: "opentype", woff: "woff", woff2: "woff2" }[src[2]] || "truetype", data: src[1] });
        this.hooks.fonts?.();
      } catch { /* ignore a broken embedded font */ }
    }
  }

  // ---- pen ----
  penDraw(cur, pen = this.pen) {
    const { node, pts } = pen;
    node.setAttribute("d", "M" + pts.map((p) => `${n2(p.x)} ${n2(p.y)}`).join(" L") + (cur ? ` L${n2(cur.x)} ${n2(cur.y)}` : ""));
  }
  penDone(close) {
    const { node, pts } = this.pen;
    this.pen = null;
    if (pts.length < 2) return node.remove();
    this.penDraw(undefined, { node, pts });
    if (close) { node.setAttribute("d", node.getAttribute("d") + " Z"); node.setAttribute("fill", this.style.fill); node.setAttribute("stroke", this.style.stroke); node.setAttribute("stroke-width", this.style.width); }
    this.setSel([node]); this.commit();
  }

  // ---- point editing ----
  enterNodes(el) {
    const segs = parsePath(el.getAttribute("d") || "");
    if (!segs) return this.hooks.status?.("This path cannot be edited by points.");
    this.nodes = { el, segs, sel: -1 };
    this.drawUI();
    this.hooks.status?.("Drag points. Delete removes the selected point. Esc to finish.");
  }
  removeNode() {
    const { el, segs, sel } = this.nodes;
    if (sel < 1 || segs.length < 3) return;
    segs.splice(sel, 1);
    this.nodes.sel = -1;
    el.setAttribute("d", writePath(segs));
    this.drawUI(); this.commit();
  }

  // ---- pointer ----
  down(e) {
    if (e.button === 2) return;
    this.view.setPointerCapture(e.pointerId);
    const p = this.pt(e), t = e.target;
    if (e.button === 1 || this.space || this.tool === "hand")
      return void (this.drag = { type: "pan", x: e.clientX, y: e.clientY, tx: this.tx, ty: this.ty });
    if (this.nodes) {
      if (t.dataset?.n !== undefined) { this.nodes.sel = +t.dataset.n; this.drag = { type: "node", i: this.nodes.sel }; this.drawUI(); return; }
      this.nodes = null; this.drawUI();
    }
    const leaf = this.leaf(t);
    switch (this.tool) {
      case "select":
        if (t.dataset?.rot !== undefined) {
          const b = this.bounds(this.sel), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
          this.drag = { type: "rotate", cx, cy, a0: Math.atan2(p.y - cy, p.x - cx), base: this.sel.map((el) => el.getAttribute("transform") || "") };
        } else if (t.dataset?.h !== undefined) {
          const [hx, hy] = t.dataset.h.split(",").map(Number), b = this.bounds(this.sel);
          this.drag = { type: "resize", hx, hy, b, ax: b.x + (1 - hx) * b.w, ay: b.y + (1 - hy) * b.h, base: this.sel.map((el) => el.getAttribute("transform") || "") };
        } else if (leaf) {
          if (e.shiftKey) this.setSel(this.sel.includes(leaf) ? this.sel.filter((x) => x !== leaf) : [...this.sel, leaf]);
          else if (!this.sel.includes(leaf)) this.setSel([leaf]);
          this.drag = { type: "move", p, cx: e.clientX, cy: e.clientY, base: this.sel.map((el) => el.getAttribute("transform") || "") };
        } else {
          if (!e.shiftKey) this.setSel([]);
          this.drag = { type: "marquee", x: e.clientX, y: e.clientY, p };
        }
        break;
      case "rect": case "ellipse": case "line": {
        const node = make(this.tool, {}, this.doc);
        this.paint(node, this.tool === "line");
        this.drag = { type: "shape", node, p };
        break;
      }
      case "pencil": {
        const node = make("path", { d: `M${n2(p.x)} ${n2(p.y)}` }, this.doc);
        this.paint(node, true);
        this.drag = { type: "pencil", node, pts: [p] };
        break;
      }
      case "pen":
        if (!this.pen) { const node = make("path", {}, this.doc); this.paint(node, true); this.pen = { node, pts: [p] }; }
        else {
          const f = this.pen.pts[0];
          if (this.pen.pts.length >= 3 && Math.hypot(p.x - f.x, p.y - f.y) < 10 / this.k) return this.penDone(true);
          this.pen.pts.push(p);
        }
        this.penDraw(p);
        break;
      case "text": {
        const text = make("text", { x: n2(p.x), y: n2(p.y), "font-size": n2(this.style.fontSize || this.box[3] / 14), "font-family": this.style.font || "Inter, Helvetica, Arial, sans-serif" }, this.doc);
        text.setAttribute("fill", this.style.fill !== "none" ? this.style.fill : "#18181b");
        text.textContent = "Text";
        this.setTool("select"); this.setSel([text]); this.commit();
        this.hooks.editText?.();
        break;
      }
      case "brush":
        this.setSel([]);
        this.drag = this.startBrush(p);
        this.brushAt(p, this.drag);
        break;
      case "restore":
        this.setSel([]);
        this.drag = { type: "restore", n: 0 };
        this.restoreAt(e.clientX, e.clientY, this.drag);
        this.drawRestore();
        break;
      case "tone":
        this.setSel([]);
        this.drag = { type: "tone", p, cx: e.clientX, cy: e.clientY };
        break;
      case "eraser":
        this.setSel([]);
        this.drag = { type: "erase", n: 0, last: { x: e.clientX, y: e.clientY } };
        this.eraseAt(e.clientX, e.clientY, this.drag);
        break;
    }
  }
  move(e) {
    const d = this.drag;
    if (!d) { if (this.pen) this.penDraw(this.pt(e)); else if (this.tool === "eraser" || this.tool === "brush") this.eraserRing(e); else if (this.tool === "tone") this.tonePreview(e); else if (this.tool === "restore") this.restoreHover(e); return; }
    const p = this.pt(e);
    if (d.type === "pan") { this.tx = d.tx + e.clientX - d.x; this.ty = d.ty + e.clientY - d.y; this.applyView(); }
    else if (d.type === "move") {
      if (!d.moved && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < 3) return;
      d.moved = true;
      const T = new DOMMatrix().translate(p.x - d.p.x, p.y - d.p.y);
      this.sel.forEach((el, i) => this.apply(el, T, d.base[i]));
      this.drawUI();
    } else if (d.type === "restore") {
      const last = d.last || { x: e.clientX, y: e.clientY }, dist = Math.hypot(e.clientX - last.x, e.clientY - last.y), n = Math.max(1, Math.ceil(dist / 4));
      for (let i = 1; i <= n; i++) this.restoreAt(last.x + (e.clientX - last.x) * i / n, last.y + (e.clientY - last.y) * i / n, d);
      d.last = { x: e.clientX, y: e.clientY };
      this.drawRestore(); this.restoreHover(e);
    } else if (d.type === "tone") {
      if (Math.hypot(e.clientX - d.cx, e.clientY - d.cy) > 5 && this.tone.scope === "area") this.showTone(this.areaOf(d.p, p));
      else this.tonePreview(e);
    } else if (d.type === "rotate") {
      let deg = (Math.atan2(p.y - d.cy, p.x - d.cx) - d.a0) * 180 / Math.PI;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      const T = new DOMMatrix().translate(d.cx, d.cy).rotate(deg).translate(-d.cx, -d.cy);
      this.sel.forEach((el, i) => this.apply(el, T, d.base[i]));
      this.hooks.status?.(`Rotation ${Math.round(deg)}°  (hold Shift to snap to 15°)`);
      this.drawUI();
    } else if (d.type === "brush") {
      const dist = Math.hypot(p.x - d.last.x, p.y - d.last.y), step = Math.max(d.w / 3, 0.5 / this.k), n = Math.max(1, Math.ceil(dist / step));
      for (let i = 1; i <= n; i++) this.brushAt({ x: d.last.x + (p.x - d.last.x) * i / n, y: d.last.y + (p.y - d.last.y) * i / n }, d);
      d.last = p;
      this.eraserRing(e);
    } else if (d.type === "resize") {
      const { b, hx, hy, ax, ay } = d;
      let sx = hx === 0.5 || !b.w ? 1 : (hx === 1 ? p.x - ax : ax - p.x) / b.w;
      let sy = hy === 0.5 || !b.h ? 1 : (hy === 1 ? p.y - ay : ay - p.y) / b.h;
      if (e.shiftKey && hx !== 0.5 && hy !== 0.5) { const u = Math.max(Math.abs(sx), Math.abs(sy)); sx = Math.sign(sx || 1) * u; sy = Math.sign(sy || 1) * u; }
      const T = new DOMMatrix().translate(ax, ay).scale(sx, sy).translate(-ax, -ay);
      this.sel.forEach((el, i) => this.apply(el, T, d.base[i]));
      this.drawUI();
    } else if (d.type === "shape") {
      const { node, p: a } = d, t = this.tool;
      let w = p.x - a.x, h = p.y - a.y;
      if (e.shiftKey && t !== "line") { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
      if (t === "rect") Object.entries({ x: Math.min(a.x, a.x + w), y: Math.min(a.y, a.y + h), width: Math.abs(w), height: Math.abs(h) }).forEach(([k, v]) => node.setAttribute(k, n2(v)));
      else if (t === "ellipse") Object.entries({ cx: a.x + w / 2, cy: a.y + h / 2, rx: Math.abs(w) / 2, ry: Math.abs(h) / 2 }).forEach(([k, v]) => node.setAttribute(k, n2(v)));
      else Object.entries({ x1: a.x, y1: a.y, x2: a.x + w, y2: a.y + h }).forEach(([k, v]) => node.setAttribute(k, n2(v)));
    } else if (d.type === "pencil") {
      const last = d.pts[d.pts.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) < 2 / this.k) return;
      d.pts.push(p);
      d.node.setAttribute("d", smooth(d.pts));
    } else if (d.type === "node") {
      const { el, segs } = this.nodes, seg = segs[d.i];
      const inv = screen(this.doc).inverse().multiply(screen(el)).inverse();
      const q = new DOMPoint(p.x, p.y).matrixTransform(inv);
      const n = seg.a.length, dx = q.x - seg.a[n - 2], dy = q.y - seg.a[n - 1];
      seg.a[n - 2] += dx; seg.a[n - 1] += dy;
      if (seg.c === "C") { seg.a[2] += dx; seg.a[3] += dy; }
      const next = segs[d.i + 1];
      if (next?.c === "C") { next.a[0] += dx; next.a[1] += dy; }
      el.setAttribute("d", writePath(segs));
      this.drawUI();
    } else if (d.type === "erase") {
      d.dragging = true;
      // Walk along the stroke so quick drags do not skip shapes.
      const dist = Math.hypot(e.clientX - d.last.x, e.clientY - d.last.y), steps = Math.max(1, Math.ceil(dist / 4));
      for (let i = 1; i <= steps; i++)
        this.eraseAt(d.last.x + (e.clientX - d.last.x) * i / steps, d.last.y + (e.clientY - d.last.y) * i / steps, d);
      d.last = { x: e.clientX, y: e.clientY };
      this.eraserRing(e);
    } else if (d.type === "marquee") {
      const s = 1 / this.k, x = Math.min(p.x, d.p.x), y = Math.min(p.y, d.p.y);
      this.ui.replaceChildren();
      make("rect", { class: "marq", x, y, width: Math.abs(p.x - d.p.x), height: Math.abs(p.y - d.p.y), "stroke-width": s }, this.ui);
    }
  }
  up(e) {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.type === "move" && d.moved) { this.settle(this.sel); this.commit(); }
    else if (d.type === "resize" || d.type === "rotate") { this.settle(this.sel); this.commit(); }
    else if (d.type === "tone") this.applyTone(d, e);
    else if (d.type === "restore") {
      if (d.n) { this.commit(); this.hooks.status?.(`Restored ${d.n} part${d.n > 1 ? "s" : ""}. Ctrl+Z removes them again.`); }
      this.drawRestore();
    }
    else if (d.type === "brush") {
      if (d.masks.size) { this.commit(); this.hooks.status?.("Erased with the brush. Ctrl+Z undoes the whole stroke."); }
      this.drawUI();
    }
    else if (d.type === "node") this.commit();
    else if (d.type === "erase") {
      if (d.n) { this.commit(); this.hooks.status?.(`Erased ${d.n} shape${d.n > 1 ? "s" : ""}. Ctrl+Z restores them.`); }
    }
    else if (d.type === "shape") {
      const b = d.node.getBoundingClientRect();
      if (b.width < 3 && b.height < 3) return d.node.remove();
      this.setTool("select"); this.setSel([d.node]); this.commit();
    } else if (d.type === "pencil") {
      if (d.pts.length < 2) return d.node.remove();
      this.setSel([]); this.commit();
    } else if (d.type === "marquee") {
      const x0 = Math.min(e.clientX, d.x), x1 = Math.max(e.clientX, d.x), y0 = Math.min(e.clientY, d.y), y1 = Math.max(e.clientY, d.y);
      const hit = x1 - x0 + y1 - y0 < 4 ? [] : this.shapes().filter((el) => {
        const r = el.getBoundingClientRect();
        return r.right >= x0 && r.left <= x1 && r.bottom >= y0 && r.top <= y1;
      });
      this.setSel(e.shiftKey ? [...new Set([...this.sel, ...hit])] : hit);
    }
  }
  dbl(e) {
    if (this.pen) { this.pen.pts.pop(); return this.penDone(false); }
    // Pointer capture retargets the event to the view, so look under the cursor instead.
    const leaf = this.tool === "select" && this.leaf(document.elementFromPoint(e.clientX, e.clientY) || e.target);
    if (!leaf) return;
    if (leaf.localName === "text") this.hooks.editText?.();
    else if (leaf.localName === "path") this.enterNodes(leaf);
  }
  key(e) {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (e.code === "Space") { e.preventDefault(); this.space = true; this.view.classList.add("panning"); return; }
    if (mod && k === "z") { e.preventDefault(); return e.shiftKey ? this.redo() : this.undo(); }
    if (mod && k === "y") { e.preventDefault(); return this.redo(); }
    if (mod && k === "d") { e.preventDefault(); return this.duplicate(); }
    if (mod && k === "a") { e.preventDefault(); this.setTool("select"); return this.setSel(this.shapes()); }
    if (e.key === "Escape") { if (this.pen) return this.penDone(false); if (this.nodes) { this.nodes = null; return this.drawUI(); } return this.setSel([]); }
    if (e.key === "Enter" && this.pen) return this.penDone(false);
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); return this.remove(); }
    if (e.key.startsWith("Arrow") && this.sel.length && !this.nodes) {
      e.preventDefault();
      const st = (e.shiftKey ? 10 : 1) / this.k;
      const T = new DOMMatrix().translate(e.key === "ArrowLeft" ? -st : e.key === "ArrowRight" ? st : 0, e.key === "ArrowUp" ? -st : e.key === "ArrowDown" ? st : 0);
      this.sel.forEach((el) => this.apply(el, T, el.getAttribute("transform") || ""));
      this.settle(this.sel); this.drawUI();
      clearTimeout(this.nudge); this.nudge = setTimeout(() => this.commit(), 400);
      return;
    }
    const tools = { v: "select", h: "hand", p: "pen", b: "pencil", r: "rect", o: "ellipse", l: "line", t: "text", e: "eraser", x: "brush", c: "tone", u: "restore" };
    if (!mod && tools[k]) this.setTool(tools[k]);
  }
}
