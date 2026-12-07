// Icon composer. A small model cannot place coordinates, but it can say what a thing is made of: "a round base, a sauce disc
// inside it, six pepperoni scattered inside, basil on top". Each part names its shape, size, colour and WHERE it sits
// (relative to the canvas or to an earlier part); this file turns that into the shapes board.ts draws (primitive()).
// Canvas: 100 x 100, y down. Parts are drawn in order, back to front.
//   {"id":"base","s":"circle","w":70,"fill":"#e8c58a","at":"center"}
//   {"s":"circle","w":12,"fill":"#c0392b","at":"scatter:base","n":6}
// s: circle, ellipse, rect, tri, wedge, leaf, drop, star, ring (hollow circle), line (pts, canvas units; curve:true smooths)
// at: center, top, bottom, left, right, top-left, top-right, bottom-left, bottom-right (of the canvas), or a relation to a part:
//   in:ID (centred inside), in:ID top|bottom|left|right, on:ID (sitting on its top edge), under:ID, left:ID, right:ID,
//   ring:ID (n copies on its rim, pointing out), ring:ID out (n copies just outside it, like sun rays), scatter:ID (n copies spread inside it), row:ID (n copies in a line across it)
// Sizes: w, h in canvas units (h defaults to w for circle/rect/star, 0.6 w for ellipse/leaf/drop/tri); r rounds a rect; rot turns it.
type Obj = Record<string, unknown>;
type Box = { x: number; y: number; w: number; h: number }; // centre and size
const n = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ANCHOR: Record<string, [number, number]> = { center: [50, 50], top: [50, 24], bottom: [50, 76], left: [24, 50], right: [76, 50], "top-left": [26, 26], "top-right": [74, 26], "bottom-left": [26, 74], "bottom-right": [74, 74] };

const turn = ([px, py]: [number, number], [cx, cy]: [number, number], deg: number): [number, number] => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [cx + (px - cx) * c - (py - cy) * s, cy + (px - cx) * s + (py - cy) * c]; };
const poly = (pts: [number, number][], o: Obj, extra: Obj = {}): Obj => ({ s: "poly", pts: pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]), ...(o.fill !== undefined && { fill: o.fill }), ...(o.color !== undefined && { color: o.color }), ...extra });

// one part at centre (cx, cy) as a drawable primitive
function shape(o: Obj, cx: number, cy: number, w: number, h: number, rot: number): Obj | undefined {
  const keep = { ...(o.fill !== undefined && { fill: o.fill }), ...(o.color !== undefined && { color: o.color }) };
  const at = (x: number, y: number) => turn([x, y], [cx, cy], rot);
  switch (o.s) {
    case "circle": return { s: "circle", x: cx, y: cy, r: w / 2, ...keep };
    case "ellipse": return { s: "ellipse", x: cx, y: cy, rx: w / 2, ry: h / 2, rot, ...keep };
    case "ring": return { s: "circle", x: cx, y: cy, r: w / 2, fill: "none", color: o.color ?? o.fill };
    case "rect": return { s: "rect", x: cx - w / 2, y: cy - h / 2, w, h, r: n(o.r), rot, ...keep };
    case "tri": return poly([at(cx, cy - h / 2), at(cx + w / 2, cy + h / 2), at(cx - w / 2, cy + h / 2)], o);
    case "star": { const pts: [number, number][] = [], k = clampN(Math.round(n(o.n, 5)), 4, 8); for (let i = 0; i < k * 2; i++) { const a = (i * Math.PI) / k - Math.PI / 2, r = i % 2 ? w * 0.22 : w / 2; pts.push(at(cx + Math.cos(a) * r, cy + Math.sin(a) * r)); } return poly(pts, o); }
    case "wedge": { // a slice of a circle of diameter w, point at the bottom of the box, opening upward; span degrees wide
      const span = clampN(n(o.span, 60), 10, 180), r = w / 2, pts: [number, number][] = [at(cx, cy + r / 2)];
      for (let i = 0; i <= 8; i++) { const a = ((-90 - span / 2 + (span * i) / 8) * Math.PI) / 180; pts.push(at(cx + Math.cos(a) * r, cy + r / 2 + Math.sin(a) * r)); }
      return poly(pts, o);
    }
    case "leaf": case "drop": {
      const top = o.s === "leaf" ? [cx - w / 2, cy] : [cx, cy - h / 2], bottom = o.s === "leaf" ? [cx + w / 2, cy] : [cx, cy + h / 2];
      const side = o.s === "leaf" ? h / 2 : w / 2, mid = o.s === "leaf" ? [[cx, cy - side * 1.1], [cx, cy + side * 1.1]] : [[cx + side * 1.2, cy + h * 0.15], [cx - side * 1.2, cy + h * 0.15]];
      const p = (q: number[]) => at(q[0], q[1]);
      const [a, b, c1, c2] = [p(top), p(bottom), p(mid[0]), p(mid[1])];
      return { s: "path", d: `M${a[0].toFixed(1)} ${a[1].toFixed(1)} Q${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)} Q${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${a[0].toFixed(1)} ${a[1].toFixed(1)} Z`, ...keep };
    }
    case "line": return Array.isArray(o.pts) ? { s: "line", pts: o.pts, ...(o.curve && { curve: true }), color: o.color ?? o.fill } : undefined;
  }
  return undefined;
}

const sizeOf = (o: Obj): [number, number] => {
  const w = clampN(n(o.w, 20), 2, 100), square = o.s === "circle" || o.s === "rect" || o.s === "star" || o.s === "ring" || o.s === "wedge";
  return [w, clampN(n(o.h, square ? w : w * 0.6), 2, 100)];
};

// parts -> primitives (the format board.ts primitive() draws). Anything that is not understood is skipped.
export function compose(parts: unknown): Obj[] {
  const out: Obj[] = [], seen = new Map<string, Box>();
  for (const raw of (Array.isArray(parts) ? parts : []).slice(0, 24)) {
    const o = (raw && typeof raw === "object" ? raw : {}) as Obj;
    if (typeof o.at !== "string") { out.push(o); continue; } // no "at": already placed in canvas units (coordinates, a path)
    const [w, h] = sizeOf(o), rot = n(o.rot), at = typeof o.at === "string" ? o.at.trim() : "center", [rel, tail = ""] = at.split(":"), [target, where = ""] = tail.trim().split(/\s+/), b = seen.get(target);
    const place = (cx: number, cy: number, pw = w, ph = h, prot = rot) => { const s = shape(o, clampN(cx, 0, 100), clampN(cy, 0, 100), pw, ph, prot); if (s) out.push(s); return { x: cx, y: cy, w: pw, h: ph }; };
    let box: Box | undefined;
    if (ANCHOR[at]) box = place(...ANCHOR[at]);
    else if (b) {
      const count = clampN(Math.round(n(o.n, 1)), 1, 12);
      const dx = where.includes("left") ? -0.25 : where.includes("right") ? 0.25 : 0, dy = where.includes("top") ? -0.25 : where.includes("bottom") ? 0.25 : 0;
      if (rel === "in") box = place(b.x + b.w * dx, b.y + b.h * dy);
      else if (rel === "on") box = place(b.x, b.y - b.h / 2 - h / 2 + Math.min(h, b.h) * 0.2);
      else if (rel === "under") box = place(b.x, b.y + b.h / 2 + h / 2 - Math.min(h, b.h) * 0.2);
      else if (rel === "left") box = place(b.x - b.w / 2 - w / 2 + 3, b.y);
      else if (rel === "right") box = place(b.x + b.w / 2 + w / 2 - 3, b.y);
      else if (rel === "scatter") { // spread inside the parent, evenly, never on its edge or its centre pile
        for (let i = 0; i < count; i++) { const rr = Math.sqrt((i + 0.6) / count) * 0.74, a = i * 2.39996 + n(o.seed); place(b.x + Math.cos(a) * rr * (b.w / 2), b.y + Math.sin(a) * rr * (b.h / 2), w, h, rot + (i * 47) % 360); }
        box = { ...b };
      } else if (rel === "ring") { // around the parent's rim, each pointing outward (spokes, rays, petals, teeth)
        for (let i = 0; i < count; i++) { const deg = -90 + (360 * i) / count, a = (deg * Math.PI) / 180; const d = where.includes("out") ? 1 + (h / Math.max(b.w, b.h)) * 0.9 : 0.9; place(b.x + Math.cos(a) * (b.w / 2) * d, b.y + Math.sin(a) * (b.h / 2) * d, w, h, deg + 90 + rot); }
        box = { ...b };
      } else if (rel === "row") { // in a line across the parent (windows, slices, bars)
        for (let i = 0; i < count; i++) place(b.x - b.w * 0.32 + (b.w * 0.64 * (count === 1 ? 0.5 : i / (count - 1))), b.y + b.h * dy, w, h, rot);
        box = { ...b };
      }
    }
    if (box && o.s === "wedge") box = { x: box.x, y: box.y - w * 0.08, w: Math.max(10, w * Math.sin((clampN(n(o.span, 60), 10, 180) * Math.PI) / 360) * 0.95), h: w * 0.4 }; // a slice fills only its triangle
    if (box && typeof o.id === "string") seen.set(o.id, box);
  }
  return out;
}
