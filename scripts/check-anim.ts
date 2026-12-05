// Animation engine self-check: AI input is cleaned, every recipe draws at many moments without errors, a frame
// depends only on its time (needed for video export), and the concepts sample turns its cards into animated elements.
// Run: npm run check
import assert from "node:assert/strict";
import { cleanAnim, drawAnim, type Anim } from "../src/core/anim.ts";
import { playBoard, startBoard } from "../src/core/board.ts";
import { reviewLesson } from "../src/core/review.ts";
import { fromShot, type Surface } from "../src/core/elements.ts";
import { SAMPLES } from "./samples.ts";

// a surface that records every call, so two frames can be compared
const recorder = () => {
  const log: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => k in o ? o[k] : (...a: unknown[]) => { log.push(`${k}(${a.map((x) => typeof x === "number" ? x.toFixed(2) : String(x)).join(",")})`); return { width: 10 }; },
    set: (o, k: string, v) => { o[k] = v; log.push(`${k}=${typeof v === "number" ? v.toFixed(3) : v}`); return true; },
  }) as unknown as Surface;
  return { ctx, log };
};
const fonts = { hand: "h", sans: "s", code: "c" };
const frame = (a: Anim, t: number) => { const r = recorder(); drawAnim(r.ctx, a, { x: 0, y: 0, w: 228, h: 164 }, t, fonts); return r.log.join(";"); };

assert.equal(cleanAnim({ kind: "nope" }), undefined, "unknown recipe dropped");
assert.equal(cleanAnim({ kind: "trace", rows: [{ label: "only" }] }), undefined, "a trace needs two rows");
const stack = cleanAnim({ kind: "stack", box: "x".repeat(99), chips: ["a", 5, null, "b", "c", "d", "e"] }) as Extract<Anim, { kind: "stack" }>;
assert.equal(stack.box.length, 16, "words clipped");
assert.deepEqual(stack.chips, ["a", "5", "b"], "bad chips dropped, at most 4 kept");
assert.equal((cleanAnim({ kind: "grid", total: 999, pass: 5000 }) as { total: number; pass: number }).pass, 32, "numbers clamped");

const kinds = SAMPLES.concepts.steps.flatMap((s) => s.add).flatMap((i) => "anim" in i && i.anim ? [cleanAnim(i.anim)!] : []);
assert.equal(new Set(kinds.map((k) => k.kind)).size, 9, "all nine recipes in the sample");
for (const a of kinds) {
  for (let t = 0; t < 12; t += 0.37) assert.doesNotThrow(() => frame(a, t), a.kind);
  assert.equal(frame(a, 3.3), frame(a, 3.3), `${a.kind}: a frame depends only on its time`);
  assert.notEqual(frame(a, 1), frame(a, 3), `${a.kind}: it moves`);
}

const els = fromShot(playBoard(SAMPLES.concepts).shots[0]);
const anims = els.filter((e) => e.type === "anim");
assert.equal(anims.length, 9, "each card holds one animated element");
assert.ok(anims.every((e) => e.w > 200 && e.h > 120), "animations get a real area of the card");
// self-review: still or repeated motion becomes a design note for the next lesson
const still = startBoard({ board: { style: "concepts", title: "t" } });
still.add({ say: "Two.", add: [{ id: "a", type: "box", at: 0, title: "A", icon: "gear" }, { id: "b", type: "box", at: 1, title: "B", anim: { kind: "loop" } }, { id: "c", type: "box", at: 2, title: "C", anim: { kind: "loop" } }] });
const kindsFound = reviewLesson(still, []).map((f) => f.kind);
assert.ok(kindsFound.includes("no-motion") && kindsFound.includes("motion-repeats"), "review flags still and repeated motion");
assert.ok(!reviewLesson(playBoard(SAMPLES.concepts), SAMPLES.concepts.steps).some((f) => f.kind === "no-motion" || f.kind === "motion-repeats"), "the sample moves, each card its own way");
console.log("anim checks passed");
