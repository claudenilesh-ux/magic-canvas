// React Native Skia adapter self-check (apps/mobile/src/skia-surface.ts), run in Node with a recording stand-in for
// Skia (the real one is native): every sample lesson style, every shape and animation frame, draws through the
// adapter without throwing, with finite coordinates, and text alignment maths matches Canvas2D. Run: npm run check
import assert from "node:assert/strict";
import { register } from "node:module";

const mock = `
const log = globalThis.__skiaLog = { paths: 0, texts: [], bad: 0 };
const num = (...v) => { if (v.some((x) => typeof x === "number" && !Number.isFinite(x))) log.bad++; };
const builder = () => { const b = { built: 0 }; for (const k of ["moveTo", "lineTo", "quadTo", "close", "addOval", "arcToOval"]) b[k] = (...a) => { num(...a.filter((x) => typeof x === "number")); return b; }; b.build = () => ({ kind: "path" }); return b; };
const paint = () => { const p = { a: 1 }; for (const k of ["setAntiAlias", "setColor", "setStyle", "setStrokeWidth", "setStrokeCap", "setStrokeJoin", "setPathEffect", "setImageFilter"]) p[k] = () => {}; p.getAlphaf = () => p.a; p.setAlphaf = (a) => { num(a); p.a = a; }; return p; };
const font = (size) => ({ size, getSize: () => size, getGlyphIDs: (t) => [...t].map(() => 1), getGlyphWidths: (ids) => ids.map(() => size / 2), getMetrics: () => ({ ascent: -size * 0.8, descent: size * 0.2, leading: 0 }) });
export const Skia = {
  PathBuilder: { Make: builder }, Path: { Make: () => ({ kind: "path" }), MakeFromSVGString: (d) => (d ? { kind: "svg" } : null) },
  Paint: paint, Color: (c) => c, XYWHRect: (x, y, w, h) => (num(x, y, w, h), { x, y, w, h }), Font: (_t, size) => font(size),
  FontMgr: { System: () => ({ matchFamilyStyle: () => ({ kind: "face" }) }) },
  PathEffect: { MakeDash: () => ({}) }, ImageFilter: { MakeBlur: () => ({}), MakeDropShadow: () => ({}) },
};
export const ClipOp = { Difference: 0, Intersect: 1 }, PaintStyle = { Fill: 0, Stroke: 1 }, StrokeCap = { Butt: 0, Round: 1, Square: 2 }, StrokeJoin = { Miter: 0, Round: 1, Bevel: 2 };
`;
const rn = `export const Platform = { OS: "ios" };`;
const hooks = `
const mods = { "@shopify/react-native-skia": ${JSON.stringify("data:text/javascript," + encodeURIComponent(mock))}, "react-native": ${JSON.stringify("data:text/javascript," + encodeURIComponent(rn))} };
export async function resolve(spec, ctx, next) { return mods[spec] ? { url: mods[spec], shortCircuit: true } : next(spec, ctx); }`;
register("data:text/javascript," + encodeURIComponent(hooks));

const { skiaSurface, skiaPen } = await import("../apps/mobile/src/skia-surface.ts");
const { drawEl, drawFlow, fromShot } = await import("../libs/core/src/elements.ts");
const { playBoard } = await import("../libs/core/src/board.ts");
const { SAMPLES } = await import("../libs/server/src/samples.ts");
const log = (globalThis as unknown as { __skiaLog: { paths: number; texts: { text: string; x: number; y: number }[]; bad: number } }).__skiaLog;

const calls: string[] = [];
const canvas = new Proxy({}, { get: (_, k: string) => (...a: unknown[]) => {
  calls.push(k);
  if (k === "drawPath") log.paths++;
  if (k === "drawText") log.texts.push({ text: a[0] as string, x: a[1] as number, y: a[2] as number });
} });

// text: centred and middle-aligned like Canvas2D (mock font: every letter is size/2 wide, ascent -0.8, descent 0.2)
const ctx = skiaSurface(canvas as never);
ctx.font = "700 20px sans"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("abcd", 100, 50);
assert.deepEqual(log.texts.at(-1), { text: "abcd", x: 80, y: 56 }, "centre: x - width/2, middle: y - (ascent + descent)/2");
assert.equal(ctx.measureText("abcd").width, 40);
// a weight past what the face has (system faces stop at bold) gets an outline: drawn twice, same place
const before = log.texts.length;
ctx.font = "900 20px sans"; ctx.fillText("Heavy", 0, 0);
assert.equal(log.texts.length - before, 2, "heavy text: fill + outline");
ctx.font = "400 20px sans"; ctx.fillText("Plain", 0, 0);
assert.equal(log.texts.length - before, 3, "regular text: fill only");
// save/restore brings back the style, as on a canvas
ctx.save(); ctx.globalAlpha = 0.3; ctx.restore(); assert.equal(ctx.globalAlpha, 1);

let styles = 0, els = 0;
for (const [id, board] of Object.entries(SAMPLES)) {
  for (const shot of playBoard(board).shots) for (const e of fromShot(shot)) {
    for (const [t, sec] of [[0.3, 0.2], [1, 1.7], [1, 6.1]]) { drawEl(ctx, e, skiaPen, t, sec); drawFlow(ctx, e, sec); }
    els++;
  }
  styles++;
  assert.equal(log.bad, 0, `${id}: every coordinate is a number`);
}
// a designed picture whose parts act: a level is a clip, a turn is a rotate, both undone by restore
{
  const { cleanPic } = await import("../libs/core/src/board.ts");
  const pic = cleanPic([{ id: "jar", s: "rect", w: 50, h: 70, r: 8, fill: "#dde3f0", at: "center" }, { s: "rect", w: 40, h: 56, fill: "#4f6df5", at: "in:jar", move: "fill" }, { s: "rect", w: 30, h: 4, fill: "#333333", at: "top", move: "spin" }])!;
  const moving = fromShot({ chapter: 0, title: "", angle: "", tilt: 0, close: 0, lines: [], look: "build", icons: [{ parts: pic, x: 0, y: 0, s: 2, depth: 1 }] }).filter((e) => e.move);
  const from = calls.length;
  for (const e of moving) drawEl(ctx, e, skiaPen, 1, 0.9);
  assert.ok(calls.slice(from).includes("clipPath") && calls.slice(from).includes("rotate"), "a moving picture clips and turns on Skia");
  assert.equal(log.bad, 0, "with real numbers");
}
assert.ok(log.paths > els && log.texts.length > 50, `lessons draw shapes (${log.paths}) and words (${log.texts.length})`);
assert.ok(log.texts.every((t) => Number.isFinite(t.x + t.y)), "text lands at real points");
assert.equal(calls.filter((c) => c === "save").length, calls.filter((c) => c === "restore").length, "every save is restored");
console.log(`native adapter checks passed (${styles} styles, ${els} shapes)`);
