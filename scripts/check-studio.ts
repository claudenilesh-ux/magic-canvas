// The icon studio: primitives become valid drawings, the studio prompt's own examples pass, a thin drawing is asked for again,
// and the lesson stream puts each step's pictures in place without changing the order of its lines.
import assert from "node:assert/strict";
import { cleanPic, primitive } from "../libs/core/src/board.ts";
import { STUDIO, drawIcons } from "../libs/server/src/studio.ts";

// every shape kind gives a path the board accepts
assert.match(primitive({ s: "circle", x: 50, y: 50, r: 20 }), /^M30 50 A20 20 0 1 0 70 50 A20 20 0 1 0 30 50 Z$/);
assert.equal(primitive({ s: "circle", x: 50, y: 50, r: 0 }), "", "no radius, no shape");
assert.match(primitive({ s: "rect", x: 10, y: 10, w: 30, h: 20, r: 4 }), /^M14 10 H36 Q40 10 40 14/);
assert.equal(primitive({ s: "rect", x: 10, y: 10, w: 20, h: 20, rot: 90 }), "M30 10 L30 30 L10 30 L10 10 Z", "a turned rect is a polygon");
assert.equal(primitive({ s: "poly", pts: [[0, 0], [10, 0]] }), "", "a polygon needs three points");
assert.match(primitive({ s: "line", pts: [[10, 10], [50, 0], [90, 10]], curve: true }), /^M10 10 Q50 0 70 5 L90 10$/);

// the composer: parts say where they sit, code places them
import { compose } from "../libs/core/src/compose.ts";
{
  const out = compose([{ id: "b", s: "circle", w: 80, fill: "#e0a458", at: "center" }, { s: "circle", w: 10, fill: "#b8322a", at: "scatter:b", n: 6 }, { s: "tri", w: 8, h: 12, at: "ring:b out", n: 4 }, { s: "circle", w: 9, at: "in:missing" }, { s: "circle", x: 20, y: 20, r: 5 }]);
  assert.equal(out.length, 1 + 6 + 4 + 1, "base, six scattered, four around, and the already-placed one; a part of an unknown parent is skipped");
  const dots = out.slice(1, 7) as { x: number; y: number }[];
  assert.ok(dots.every((d) => Math.hypot(d.x - 50, d.y - 50) < 40 - 5), "scattered parts sit inside their parent");
  assert.equal(new Set(dots.map((d) => `${d.x.toFixed(1)},${d.y.toFixed(1)}`)).size, 6, "and apart from each other");
  assert.ok(compose([{ id: "w", s: "wedge", w: 80, span: 56, at: "center" }, { s: "circle", w: 8, at: "scatter:w", n: 3 }]).length === 4, "a wedge is one polygon, and takes toppings");
  assert.deepEqual(compose("nope"), [], "junk gives nothing");
  assert.ok(cleanPic([{ id: "a", s: "circle", w: 70, fill: "#e8c58a", at: "center" }, { s: "circle", w: 12, fill: "#c0392b", at: "scatter:a", n: 5 }])?.length === 6, "a composition becomes a picture");
}

// the examples in the studio prompt are good drawings (they are what the model copies the style of)
const examples = [...STUDIO.matchAll(/Example, idea "[^"]+": (\{.*\})/g)].map((m) => JSON.parse(m[1]).parts);
assert.equal(examples.length, 2);
for (const ex of examples) { const pic = cleanPic(ex); assert.ok(pic && pic.length >= 6 && new Set(pic.map((p) => p.fill ?? p.color)).size >= 4, "an example is rich"); assert.ok(pic.length >= ex.length, "no example part is dropped"); }
assert.equal(cleanPic([{ s: "circle", x: 50, y: 50, r: 40, fill: "red" }, { s: "circle", x: 50, y: 50, r: 20, fill: "#fff" }])?.[0].fill, "#4f6df5", "a colour that is not hex falls back");

// a mocked model: round 1 returns "dough" thin and "sauce" rich; round 2 (asked only about dough) returns it rich
const rich = (c: string) => Array.from({ length: 8 }, (_, i) => ({ s: "circle", x: 20 + i * 8, y: 30 + (i % 3) * 20, r: 10, fill: [c, "#ffffff", "#333333"][i % 3] }));
const thin = [{ s: "circle", x: 50, y: 50, r: 30, fill: "#e5c29f" }, { s: "circle", x: 50, y: 50, r: 15, fill: "#d9a066" }];
const calls: string[] = [];
const real = globalThis.fetch;
globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
  const user = JSON.parse(init.body).messages[1].content as string;
  calls.push(user);
  const ids = [...user.matchAll(/"id":"(\w+)"/g)].map((m) => m[1]);
  const out = ids.map((id) => JSON.stringify({ id, pic: calls.length === 1 && id === "dough" ? thin : rich(id === "dough" ? "#e5c29f" : "#c0392b") })).join("\n");
  return new Response(JSON.stringify({ choices: [{ message: { content: out } }] }));
}) as typeof fetch;
const ai = { key: "k", own: true, base: "http://x", model: "m", provider: "x", tokens: "max_tokens" } as const;
const abort = new AbortController();
const got = await drawIcons(ai, "Pizza", [{ id: "dough", title: "Dough", idea: "a ball of dough" }, { id: "sauce", title: "Sauce", idea: "a spoon of sauce" }], abort.signal);
assert.equal(calls.length, 2, "one retry");
assert.ok(calls[1].includes('"id":"dough"') && !calls[1].includes('"id":"sauce"'), "only the thin card is redrawn");
assert.equal(got.get("dough")?.length, 8, "the richer drawing replaces the thin one");
assert.equal(got.get("sauce")?.length, 8);
assert.equal((await drawIcons({ ...ai, key: undefined }, "x", [{ id: "a", title: "A", idea: "i" }], abort.signal)).size, 0, "no key, no drawing, no crash");
// the prompt asks for {"id","plan","parts"}: an answer in that shape must be read (it once was read as "pic" only, so every card failed)
globalThis.fetch = (async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ id: "oven", plan: "p", parts: rich("#c0392b") }) } }] }))) as typeof fetch;
assert.equal((await drawIcons(ai, "Pizza", [{ id: "oven", title: "Oven", idea: "an oven" }], abort.signal)).get("oven")?.length, 8, "an answer with `parts` is drawn");

// the session: the lesson is drawn at once with the card's idea, then the studio's picture is put on the card in the background
{
  const { Session } = await import("../libs/core/src/session.ts");
  const urls: string[] = [], bodies: { cards: { id: string }[] }[] = [];
  const text = [{ board: { style: "concepts", title: "Pizza", labels: ["a", "b", "c"] } }, ...["dough", "sauce", "cheese", "bake"].map((id, i) => ({ say: `Step ${id}.`, add: [{ id, type: "box", at: i, title: id, sub: "x", idea: `idea of ${id}`, anim: { kind: "flow", nodes: ["a", "b", "c"] } }] }))].map((o) => JSON.stringify(o)).join("\n");
  const fake = (async (url: string, init: { body: string }) => {
    urls.push(url);
    if (url.endsWith("/icons")) {
      const body = JSON.parse(init.body); bodies.push(body);
      return Response.json({ pics: Object.fromEntries(body.cards.filter((c: { id: string }) => c.id !== "bake").map((c: { id: string }) => [c.id, rich("#c0392b")])) }); // the studio fails on "bake"
    }
    return new Response(text);
  }) as unknown as typeof fetch;
  const store = { getItem: () => null, setItem: () => {} };
  const s = new Session({ endpoint: "/api/lesson", store, fetch: fake });
  await s.ask("How to make pizza in 9 concepts");
  assert.ok(!JSON.stringify(s.scene().els).toLowerCase().includes("#c0392b"), "before the studio answers, the board has no picture yet (and is drawn once, as the canvas does)");
  while (urls.filter((u) => u.endsWith("/icons")).length < 2) await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(urls[0], "/api/lesson");
  assert.ok(urls.slice(1).every((u) => u === "/api/icons"), "pictures come from the sibling /icons endpoint");
  assert.deepEqual(bodies.map((b) => b.cards.map((c) => c.id)), [["dough", "sauce", "cheese"], ["bake"]], "three cards per batch");
  const steps = s.latestLesson!.steps as { add: { id: string; pic?: unknown[]; anim?: unknown }[] }[];
  const by = Object.fromEntries(steps.flatMap((st) => st.add ?? []).map((i) => [i.id, i]));
  assert.ok(by.dough.pic?.length === 8 && !by.dough.anim, "a drawn card has its picture, and no motion");
  assert.ok(!by.bake.pic && by.bake.anim, "a failed card keeps its motion");
  s.draw(); // pictures were painted into the prepared lesson in the background
  assert.ok(JSON.stringify(s.scene().els).toLowerCase().includes("#c0392b"), "and the board on the canvas shows it");
  assert.equal(bodies.length, 2, "a failed card is asked for once, not again and again");
  // the same lesson asked again (a restyle): pictures drawn before are remembered by idea, so only the card that failed is asked for
  await s.ask("How to make pizza in 9 concepts, different style");
  while (bodies.length < 3) await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(bodies.slice(2).map((b) => b.cards.map((c) => c.id)), [["bake"]], "remembered ideas are not drawn again");
  const again = s.latestLesson!.steps as { add: { id: string; pic?: unknown[] }[] }[];
  assert.ok(again.flatMap((st) => st.add).find((i) => i.id === "dough")?.pic?.length === 8, "and the new lesson has them at once");
}
globalThis.fetch = real;
console.log("studio checks passed");
