// Animation engine: small looping diagrams ("recipes") drawn inside a card. The AI only picks a recipe and its words;
// code owns every position and every moment. A frame is a pure function of time (t seconds since the card appeared),
// so the same lesson can be played live or rendered frame by frame (video export) with identical results.
// Draws on the same Surface as elements.ts (browser canvas as it is; a Skia wrapper on React Native). No DOM here.
import type { Font, Surface } from "./elements.ts";

export type Anim =
  | { kind: "stack"; box: string; chips: string[] }
  | { kind: "cluster"; groups: string[]; probe: string; near: number }
  | { kind: "retrieve"; to: string; out: string }
  | { kind: "call"; from: string; to: string; ask: string; done: string }
  | { kind: "hub"; hub: string; left: string[]; right: string[] }
  | { kind: "loop"; nodes: string[] }
  | { kind: "gate"; label: string; from: string; to: string }
  | { kind: "grid"; tag: string; total: number; pass: number; note: string }
  | { kind: "trace"; rows: { label: string; ms: number }[]; total: string };
export type AnimKind = Anim["kind"];

// what the AI is told (one line per recipe: its shape, then what it is for)
export const ANIM_GUIDE = `{"kind":"stack","box":"<= 16 chars","chips":["<= 13 chars", up to 4]}   things placed into a container in order
{"kind":"cluster","groups":["<= 12 chars", 3 of them],"probe":"<= 9 chars","near":0}   similar things sit close; the probe moves to group number "near"
{"kind":"retrieve","to":"prompt","out":"answer"}   look something up, then answer from it
{"kind":"call","from":"<= 7 chars","to":"<= 10 chars","ask":"<= 16 chars","done":"<= 9 chars"}   a request goes out and a result comes back
{"kind":"hub","hub":"<= 5 chars","left":["<= 6 chars", 3],"right":["<= 6 chars", 3]}   many things connect through one point
{"kind":"loop","nodes":["<= 6 chars", 3]}   a cycle that repeats until done
{"kind":"gate","label":"<= 8 chars","from":"<= 5 chars","to":"<= 5 chars"}   a check that lets good things pass and blocks bad ones
{"kind":"grid","tag":"<= 11 chars","total":32,"pass":30,"note":"<= 34 chars"}   many tests run and scored
{"kind":"trace","rows":[{"label":"<= 9 chars","ms":410}, 2 to 4 rows],"total":"<= 16 chars"}   steps over time`;

// ---- checking AI output ----
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown, max: number, dflt = "") => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, max) : "") || dflt;
const strs = (v: unknown, count: number, max: number, dflt: string[]) => {
  const out = (Array.isArray(v) ? v : []).slice(0, count).map((x) => str(x, max)).filter(Boolean);
  return out.length ? out : dflt;
};
const num = (v: unknown, lo: number, hi: number, dflt: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v))) : dflt);

export function cleanAnim(raw: unknown): Anim | undefined {
  const r = obj(raw);
  switch (r.kind) {
    case "stack": return { kind: "stack", box: str(r.box, 16, "context"), chips: strs(r.chips ?? r.items, 4, 13, ["one", "two", "three"]) };
    case "cluster": { const groups = strs(r.groups, 3, 12, ["a · b", "c · d", "e · f"]); return { kind: "cluster", groups, probe: str(r.probe, 9, "new"), near: num(r.near, 0, groups.length - 1, 0) }; }
    case "retrieve": return { kind: "retrieve", to: str(r.to, 8, "prompt"), out: str(r.out, 8, "answer") };
    case "call": return { kind: "call", from: str(r.from, 7, "model"), to: str(r.to, 10, "your code"), ask: str(r.ask, 16, "request()"), done: str(r.done, 9, "checked") };
    case "hub": return { kind: "hub", hub: str(r.hub, 5, "hub"), left: strs(r.left, 3, 6, ["a", "b", "c"]), right: strs(r.right, 3, 6, ["x", "y", "z"]) };
    case "loop": return { kind: "loop", nodes: strs(r.nodes, 3, 6, ["think", "act", "check"]) };
    case "gate": return { kind: "gate", label: str(r.label, 8, "check"), from: str(r.from, 5, "in"), to: str(r.to, 5, "out") };
    case "grid": { const total = num(r.total, 8, 32, 32); return { kind: "grid", tag: str(r.tag, 11, "version 2"), total, pass: num(r.pass, 0, total, total - 2), note: str(r.note, 34) }; }
    case "trace": {
      const rows = (Array.isArray(r.rows) ? r.rows : []).slice(0, 4).map((x) => { const o = obj(x); return { label: str(o.label ?? o.name, 9), ms: num(o.ms, 1, 60000, 100) }; }).filter((x) => x.label);
      return rows.length >= 2 ? { kind: "trace", rows, total: str(r.total, 16) } : undefined;
    }
  }
  return undefined;
}

// ---- drawing ----
// every recipe is drawn in a 228 x 164 design box, scaled to fit the space it is given
const DW = 228, DH = 164;
const INK = "#1f2421", MUTED = "#8c8a82", LINE = "#d9d5cc", PAPER = "#fbfaf7", TRACK = "#ecebe6";
const PURPLE = "#7c6fd6", GREEN = "#6f9e64", ORANGE = "#d0763f", RED = "#d65a4a";
const TINTS = [PURPLE, GREEN, ORANGE, INK];
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const seg = (u: number, a: number, b: number) => clamp((u - a) / (b - a)); // 0 before a, 1 after b
const ease = (v: number) => v * v * (3 - 2 * v);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const loopOf = (t: number, period: number) => ((t % period) + period) % period / period;

type Pen = { ctx: Surface; mono: string; sans: string };
function rr(ctx: Surface, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function box(p: Pen, x: number, y: number, w: number, h: number, r: number, fill?: string, line?: string, width = 1.2) {
  rr(p.ctx, x, y, w, h, r);
  if (fill) { p.ctx.fillStyle = fill; p.ctx.fill(); }
  if (line) { p.ctx.strokeStyle = line; p.ctx.lineWidth = width; p.ctx.stroke(); }
}
function circle(p: Pen, x: number, y: number, r: number, fill?: string, line?: string, width = 1.5) {
  p.ctx.beginPath(); p.ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { p.ctx.fillStyle = fill; p.ctx.fill(); }
  if (line) { p.ctx.strokeStyle = line; p.ctx.lineWidth = width; p.ctx.stroke(); }
}
function write(p: Pen, s: string, x: number, y: number, size: number, color: string, align: "left" | "center" | "right" = "center", sans = false) {
  p.ctx.fillStyle = color; p.ctx.font = `${sans ? 600 : 500} ${size}px ${sans ? p.sans : p.mono}`;
  p.ctx.textAlign = align; p.ctx.textBaseline = "middle"; p.ctx.fillText(s, x, y);
}
function path(p: Pen, pts: [number, number][], color: string, width = 1.2, dash: number[] = []) {
  p.ctx.beginPath(); p.ctx.moveTo(...pts[0]); for (const q of pts.slice(1)) p.ctx.lineTo(...q);
  p.ctx.setLineDash(dash); p.ctx.strokeStyle = color; p.ctx.lineWidth = width; p.ctx.stroke(); p.ctx.setLineDash([]);
}
const chipW = (s: string, size = 8) => s.length * size * 0.62 + 12;
function chip(p: Pen, s: string, cx: number, cy: number, fill: string, color = "#fff", alpha = 1) {
  if (alpha <= 0) return;
  const w = chipW(s), a = p.ctx.globalAlpha; p.ctx.globalAlpha = a * alpha;
  box(p, cx - w / 2, cy - 8, w, 16, 3, fill); write(p, s, cx, cy + 0.5, 8, color);
  p.ctx.globalAlpha = a;
}
// a point along a quadratic curve
const bez = (a: [number, number], c: [number, number], b: [number, number], k: number): [number, number] =>
  [(1 - k) ** 2 * a[0] + 2 * (1 - k) * k * c[0] + k * k * b[0], (1 - k) ** 2 * a[1] + 2 * (1 - k) * k * c[1] + k * k * b[1]];
function curve(p: Pen, a: [number, number], c: [number, number], b: [number, number], color: string) {
  p.ctx.beginPath(); p.ctx.moveTo(...a); p.ctx.quadraticCurveTo(c[0], c[1], b[0], b[1]); p.ctx.strokeStyle = color; p.ctx.lineWidth = 1.2; p.ctx.stroke();
}
function gear(p: Pen, x: number, y: number, r: number, color: string) {
  p.ctx.save(); p.ctx.fillStyle = color;
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; p.ctx.beginPath(); p.ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.3, 0, Math.PI * 2); p.ctx.fill(); }
  circle(p, x, y, r * 0.9, color); circle(p, x, y, r * 0.38, "#fff");
  p.ctx.restore();
}

const RECIPES: { [K in AnimKind]: (p: Pen, a: Extract<Anim, { kind: K }>, t: number) => void } = {
  stack(p, a, t) { // chips fly from the left into the container, stack in order, hold, then start over
    const u = loopOf(t, 7), fade = 1 - seg(u, 0.92, 1);
    box(p, 120, 8, 96, 148, 8, PAPER, INK, 1.4); write(p, a.box, 168, 22, 8, INK);
    const starts: [number, number][] = [[42, 30], [50, 62], [36, 94], [46, 126]];
    a.chips.forEach((c, i) => {
      const k = ease(seg(u, 0.08 + i * 0.14, 0.2 + i * 0.14)), [sx, sy] = starts[i];
      chip(p, c, mix(sx, 168, k), mix(sy, 44 + i * 22, k) - Math.sin(k * Math.PI) * 10, TINTS[i % TINTS.length], "#fff", fade);
    });
    const done = seg(u, 0.72, 0.8) * fade;
    if (done > 0) { p.ctx.globalAlpha *= done; write(p, "→ in order", 52, 148, 8, MUTED); p.ctx.globalAlpha /= done; }
  },
  cluster(p, a, t) { // groups of near meanings; the probe word drifts to its nearest group
    const u = loopOf(t, 6), fade = 1 - seg(u, 0.9, 1);
    path(p, [[14, 8], [14, 150], [220, 150]], LINE);
    const at: [number, number][] = [[62, 62], [176, 44], [120, 112]], tint = [GREEN, PURPLE, ORANGE];
    a.groups.forEach((g, i) => {
      const [x, y] = at[i];
      circle(p, x, y, 19, tint[i] + "33");
      for (let d = 0; d < 3; d++) circle(p, x + Math.cos(d * 2.1 + i) * 8, y + Math.sin(d * 2.1 + i) * 8, 2.6, tint[i]);
      write(p, g, x, y + 30, 8, INK);
    });
    const k = ease(seg(u, 0.15, 0.55)), [nx, ny] = at[a.near];
    chip(p, a.probe, mix(196, nx, k), mix(118, ny - 2, k), INK, "#fff", fade);
    const said = seg(u, 0.58, 0.66) * fade;
    if (said > 0) { p.ctx.globalAlpha *= said; write(p, `near ${a.groups[a.near]}`, 22, 16, 8, INK, "left"); p.ctx.globalAlpha /= said; }
  },
  retrieve(p, a, t) { // a line is found in the documents, copied into the prompt, then the answer is written
    const u = loopOf(t, 6), fade = 1 - seg(u, 0.92, 1);
    for (let i = 2; i >= 0; i--) box(p, 10 + i * 6, 18 + i * 6, 78, 104, 4, "#fff", LINE);
    for (let r = 0; r < 7; r++) { const y = 42 + r * 11; box(p, 30, y, r % 3 === 2 ? 40 : 54, 3, 1.5, TRACK); }
    const hit = seg(u, 0.08, 0.22) * fade;
    box(p, 30, 64, 54 * hit, 3, 1.5, PURPLE); box(p, 30, 75, 40 * hit, 3, 1.5, ORANGE);
    curve(p, [100, 70], [114, 40], [128, 34], INK);
    box(p, 128, 12, 92, 52, 7, "#fff", INK, 1.4); write(p, a.to, 140, 24, 8, INK, "left");
    const inP = seg(u, 0.25, 0.45) * fade;
    box(p, 138, 36, 66 * inP, 4, 2, ORANGE); box(p, 138, 46, 48 * seg(u, 0.32, 0.5) * fade, 4, 2, ORANGE);
    box(p, 128, 76, 92, 76, 7, INK); write(p, a.out, 140, 88, 8, "#d9d7cf", "left");
    [0.52, 0.6, 0.68, 0.76].forEach((s, i) => box(p, 138, 102 + i * 11, [66, 58, 70, 40][i] * seg(u, s, s + 0.08) * fade, 4, 2, "#ffffff"));
  },
  call(p, a, t) { // the request travels over the top arc, the result comes back along the bottom
    const u = loopOf(t, 6);
    p.ctx.beginPath(); p.ctx.arc(114, 84, 64, 0, Math.PI * 2); p.ctx.setLineDash([2, 4]); p.ctx.strokeStyle = LINE; p.ctx.lineWidth = 1.2; p.ctx.stroke(); p.ctx.setLineDash([]);
    box(p, 26, 62, 46, 44, 7, INK); write(p, a.from, 49, 84, 8, "#fff");
    box(p, 156, 62, 46, 44, 7, "#fff", INK, 1.6); gear(p, 179, 84, 9, PURPLE); write(p, a.to, 179, 116, 8, INK);
    const out = seg(u, 0.1, 0.45), back = seg(u, 0.52, 0.86);
    if (out > 0 && out < 1) { const g = Math.PI + ease(out) * Math.PI; chip(p, a.ask, 114 + Math.cos(g) * 64, 84 + Math.sin(g) * 64, ORANGE, "#fff", Math.min(1, out * 8, (1 - out) * 8)); }
    if (back > 0 && back < 1) { const g = ease(back) * Math.PI; chip(p, "result", 114 + Math.cos(g) * 64, 84 + Math.sin(g) * 64, GREEN, "#fff", Math.min(1, back * 8, (1 - back) * 8)); }
    const ok = seg(u, 0.86, 0.9) * (1 - seg(u, 0.97, 1));
    if (ok > 0) { p.ctx.globalAlpha *= ok; write(p, `✓ ${a.done}`, 200, 50, 8, GREEN, "right"); p.ctx.globalAlpha /= ok; }
  },
  hub(p, a, t) { // dots travel from each source into the hub and out to each client
    const ys = [34, 84, 134], tint = [GREEN, PURPLE, ORANGE], H: [number, number] = [114, 84];
    a.left.forEach((s, i) => { box(p, 8, ys[i] - 11, 44, 22, 4, "#fff", INK); write(p, s, 30, ys[i] + 0.5, 8, INK); curve(p, [52, ys[i]], [86, ys[i]], [96, 84], LINE); });
    a.right.forEach((s, i) => { curve(p, [132, 84], [146, ys[i]], [182, ys[i]], LINE); circle(p, 196, ys[i], 15, tint[i]); write(p, s, 196, ys[i] + 0.5, 8, "#fff"); });
    p.ctx.beginPath(); p.ctx.arc(H[0], H[1], 22, 0, Math.PI * 2); p.ctx.setLineDash([3, 3]); p.ctx.strokeStyle = INK; p.ctx.lineWidth = 1.2; p.ctx.stroke(); p.ctx.setLineDash([]);
    circle(p, H[0], H[1], 16, INK); write(p, a.hub, H[0], H[1] + 0.5, 8, "#fff");
    for (let i = 0; i < 3; i++) {
      const k1 = loopOf(t + i * 0.7, 2.2), k2 = loopOf(t + i * 0.7 + 1.1, 2.2);
      circle(p, ...bez([52, ys[i]], [86, ys[i]], [96, 84], k1), 2.6, [ORANGE, PURPLE, GREEN][i]);
      circle(p, ...bez([132, 84], [146, ys[i]], [182, ys[i]], k2), 2.6, [GREEN, PURPLE, ORANGE][i]);
    }
  },
  loop(p, a, t) { // a dot circles the steps; each step lights up as it is reached; the counter goes up, then done
    const u = loopOf(t, 8), C: [number, number] = [114, 82], R = 50, angles = [-90, 30, 150].map((d) => (d * Math.PI) / 180);
    circle(p, C[0], C[1], R, undefined, LINE, 1.2);
    const laps = Math.min(6, Math.floor(u * 7)), g = -Math.PI / 2 + (u * 7 % 1) * Math.PI * 2;
    a.nodes.forEach((n, i) => {
      const x = C[0] + Math.cos(angles[i]) * R, y = C[1] + Math.sin(angles[i]) * R;
      const near = Math.abs(Math.atan2(Math.sin(g - angles[i]), Math.cos(g - angles[i]))) < 0.35 && laps < 6;
      circle(p, x, y, 9, near ? PURPLE : "#fff", INK, 1.6);
      write(p, n, x + [0, 22, -22][i], y + [-17, 12, 12][i], 8, INK);
    });
    if (laps < 6) circle(p, C[0] + Math.cos(g) * R, C[1] + Math.sin(g) * R, 4, ORANGE);
    write(p, String(laps + 1 > 6 ? 6 : laps + 1), C[0], C[1] - 4, 15, INK, "center", true); write(p, "step", C[0], C[1] + 11, 8, MUTED);
    if (laps >= 6) chip(p, "done ✓", 196, 82, GREEN);
  },
  gate(p, a, t) { // three items walk through the check; the bad one is stopped
    const u = loopOf(t, 7), Y = 112;
    path(p, [[10, Y], [218, Y]], LINE, 1.4);
    path(p, [[104, Y + 6], [104, Y - 38], [124, Y - 38], [124, Y + 6]], INK, 5);
    write(p, a.label, 114, Y - 50, 8, INK); write(p, a.from, 18, Y + 14, 8, INK, "left"); write(p, a.to, 210, Y + 14, 8, INK, "right");
    [0, 1, 2].forEach((i) => {
      const bad = i === 1, k = seg(u, 0.05 + i * 0.28, 0.3 + i * 0.28);
      if (k <= 0) return;
      const x = bad ? mix(24, 96, ease(Math.min(1, k * 1.6))) : mix(24, 204, ease(k));
      const a0 = p.ctx.globalAlpha;
      p.ctx.globalAlpha = a0 * (bad ? 1 - seg(k, 0.75, 1) : 1); // the stopped one fades out where it was stopped
      box(p, x - 11, Y - 14, 22, 10, 2, bad ? RED : GREEN); write(p, bad ? "✕" : "✓", x, Y - 9, 7, "#fff");
      p.ctx.globalAlpha = a0;
      if (bad && k > 0.6 && k < 1) write(p, "blocked", 114, Y + 26, 8, RED);
    });
  },
  grid(p, a, t) { // tests run cell by cell; a scan line sweeps; the pass counter climbs; regressions are flagged
    const u = loopOf(t, 8), cols = 8, rows = Math.ceil(a.total / cols), cw = 15, chh = 12, X = 8, Y = 34;
    box(p, 8, 8, chipW(a.tag) + 6, 16, 3, INK); write(p, a.tag, 8 + (chipW(a.tag) + 6) / 2, 16.5, 8, "#fff");
    write(p, "new change →", 30 + chipW(a.tag), 16.5, 8, INK, "left");
    const fails = new Set(Array.from({ length: a.total - a.pass }, (_, i) => (11 + i * 9) % a.total)), done = Math.floor(seg(u, 0.08, 0.78) * a.total);
    let passed = 0;
    for (let i = 0; i < a.total; i++) {
      const x = X + (i % cols) * (cw + 3), y = Y + Math.floor(i / cols) * (chh + 3), ran = i < done;
      if (ran && !fails.has(i)) passed++;
      box(p, x, y, cw, chh, 2, ran ? (fails.has(i) ? RED : GREEN) : TRACK);
    }
    if (done < a.total) { const x = X + (done % cols) * (cw + 3) + cw / 2; path(p, [[x, Y - 4], [x, Y + rows * (chh + 3)]], PURPLE, 2); }
    write(p, String(passed), 196, 64, 20, INK, "center", true); write(p, `of ${a.total} pass`, 196, 84, 8, MUTED);
    const n = seg(u, 0.8, 0.86) * (1 - seg(u, 0.96, 1));
    if (n > 0 && a.note) { p.ctx.globalAlpha *= n; box(p, 8, 140, chipW(a.note) + 4, 16, 3, RED + "2a"); write(p, a.note, 10 + chipW(a.note) / 2, 148.5, 8, RED); p.ctx.globalAlpha /= n; }
  },
  trace(p, a, t) { // a waterfall: each step's bar grows in turn behind a moving time cursor
    const u = loopOf(t, 7), all = a.rows.reduce((s, r) => s + r.ms, 0), X = 64, BW = 156, tint = [PURPLE, ORANGE, GREEN, ORANGE];
    const now = seg(u, 0.05, 0.8) * all, rows = [{ label: "request", ms: all }, ...a.rows];
    let start = 0;
    rows.forEach((r, i) => {
      const y = 16 + i * 24, s = i ? start : 0;
      write(p, r.label, 8, y, 8, INK, "left"); box(p, X, y - 4, BW, 8, 4, TRACK);
      const grown = Math.max(0, Math.min(r.ms, now - s));
      if (grown > 0) {
        box(p, X + (s / all) * BW, y - 4, Math.max(3, (grown / all) * BW), 8, 4, i ? tint[(i - 1) % tint.length] : INK);
        if (i && grown >= r.ms) write(p, `${r.ms}ms`, X + ((s + r.ms) / all) * BW + 4, y, 7, MUTED, "left");
      }
      if (i) start += r.ms;
    });
    const cx = X + (now / all) * BW; path(p, [[cx, 8], [cx, 16 + rows.length * 24 - 14]], RED, 1.2);
    if (a.total && u > 0.8) write(p, a.total, 220, 150, 8, INK, "right");
  },
};

// draw recipe `a` inside x, y, w, h at time t (seconds since it appeared); alpha: how far the card has faded in
export function drawAnim(ctx: Surface, a: Anim, r: { x: number; y: number; w: number; h: number }, t: number, fonts: Record<Font, string>, alpha = 1) {
  const s = Math.min(r.w / DW, r.h / DH);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(r.x + (r.w - DW * s) / 2, r.y + (r.h - DH * s) / 2); ctx.scale(s, s);
  (RECIPES[a.kind] as (p: Pen, a: Anim, t: number) => void)({ ctx, mono: fonts.code, sans: fonts.sans }, a, Math.max(0, t));
  ctx.restore();
}
