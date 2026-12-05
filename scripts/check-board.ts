// Fails if the whiteboard validator lets bad AI output through. Run: npm run check
import assert from "node:assert/strict";
import { STYLES, cleanItems, startBoard, playBoard, KAFKA, liner } from "../src/core/board.ts";

const kafka = playBoard(KAFKA);
assert.equal(kafka.steps, KAFKA.steps.length, "hand-written Kafka board must pass untouched");
assert.equal(kafka.shots.length, 1);
assert.equal(kafka.items.filter((i) => i.type === "link").length, 3);
assert.equal(kafka.shots[0].lines.length, 9, "steps with two sentences become two captions");

const page = startBoard({ board: { title: "x".repeat(99), subtitle: "s" } });
assert.equal(page.shots[0].title.length, 40, "title clipped");
page.add({ say: "a", add: [
  { id: "A", type: "box", at: 0, title: "One" },
  { id: "a", type: "box", at: 1, title: "Dup id" },               // duplicate id (case-folded)
  { id: "b", type: "box", at: 0, title: "Taken slot" },           // moves to the first free slot
  { id: "c", type: "box", at: 9, title: "..." },                  // filler text
] });
assert.deepEqual(page.items.map((i) => "id" in i && i.id), ["a", "b"]);
assert.equal((page.items[1] as { at: number }).at, 1);
page.add({ say: "b", add: [{ type: "link", from: "a", to: "zzz" }, { type: "link", from: "a", to: "b" }, { type: "link", from: "a", to: "b" }] });
assert.equal(page.items.filter((i) => i.type === "link").length, 1, "unknown id and duplicate links dropped");
page.add({ say: "c", add: [{ id: "d", type: "icon", name: "rocket", caption: "Ship" }, { id: "e", type: "icon", name: "database", caption: "DB" }] });
assert.equal(page.items.find((i) => "id" in i && i.id === "d")?.type, "box", "unknown picture becomes a box");
page.add({ say: "d", add: [{ id: "f", type: "note", lines: ["hi"] }, { id: "g", type: "note", lines: ["hi"] }, { id: "h", type: "note", lines: ["hi"] }] });
assert.equal(page.shots.length, 2, "full page continues on a new page");
assert.equal(page.add({ say: "" }), false, "step without sentence rejected");

// styles: forced style wins, spokes draw links, numbered lists keep counting, pages are capped
const map = startBoard({ board: { style: "versus", title: "t" } }, [], [], "mindmap");
assert.equal(map.style, "mindmap");
map.add({ say: "Centre.", add: [{ id: "c", type: "box", at: 0, title: "Centre" }, { id: "k1", type: "box", at: 1, title: "Kid", icon: "code" }] });
assert.ok(map.items.some((i) => i.type === "link" && i.from === "c" && i.to === "k1"), "mind map adds spokes");
const pipe = startBoard({ board: { style: "pipeline", title: "t" } });
pipe.add({ say: "Flow.", add: [{ id: "p1", type: "box", at: 0, title: "A" }, { id: "p2", type: "box", at: 1, title: "B" }, { id: "p5", type: "box", at: 4, title: "C" }, { id: "ok", type: "list", at: 8, points: ["x"], mark: "check" }] });
assert.deepEqual(pipe.items.filter((i) => i.type === "link").map((i) => i.type === "link" && `${i.from}>${i.to}`), ["p1>p2"], "lanes chain inside a lane only");
const spot = startBoard({ board: { style: "spotlight", title: "t" } });
for (let i = 0; i < 8; i++) spot.add({ say: `Scene ${i} is here.`, add: [{ id: `s${i}`, type: "stat", value: String(i) }] });
assert.equal(spot.shots.length, 5, "one scene per page, at most 5 pages");
const road = startBoard({ board: { style: "roadmap", title: "t" } });
road.add({ say: "Plan.", add: [{ id: "l1", type: "list", at: 3, points: ["a", "b"], mark: "num" }, { id: "l2", type: "list", at: 4, points: ["c"], mark: "num" }, { id: "x", type: "list", points: ["ok"], mark: "bogus" }] });
assert.equal(road.items.find((i) => "id" in i && i.id === "x")?.type === "list" && (road.items.find((i) => "id" in i && i.id === "x") as { mark: string }).mark, "dot", "unknown mark falls back");
assert.ok(Object.values(STYLES).every((s) => s.slots.every((r) => r.y - r.h / 2 >= 150 && r.y + r.h / 2 <= ("foot" in s ? s.foot : 592) - 30)), "slots stay between header and footer");

// follow-up edit: keep some ids, links between kept items survive
const edit = startBoard({ board: { title: "v2" }, keep: ["producer", "broker"] }, kafka.items);
assert.deepEqual(edit.items.map((i) => ("id" in i ? i.id : i.type === "link" ? `${i.from}>${i.to}` : "")), ["producer", "broker", "producer>broker"]);
assert.equal(cleanItems("nope").length, 0);
assert.equal(edit.add({ type: "footer", text: "Key idea" }), true, "bare footer becomes a step");
assert.equal(edit.shots[0].lines.at(-1)?.text, "Key idea");
// seen live: keep nested inside board, and the only step squeezed onto the header line
const squeezed = startBoard({ board: { title: "v3", keep: ["producer", "broker"] }, say: "Add the arrow.", add: [{ type: "link", from: "broker", to: "producer", label: "ack" }] }, kafka.items);
assert.equal(squeezed.steps, 1, "header-line step is played");
assert.ok(squeezed.items.some((i) => "id" in i && i.id === "broker"), "nested keep is honoured");
// run-together objects, split across stream chunks, with braces and quotes inside strings
const lineUp = liner(), chunks = ['{"a":{"b":1}}{"say":"x } {', ' \\"q\\" {"}', '{"c":2}\n'];
assert.deepEqual(chunks.map(lineUp).join("").split("\n").filter(Boolean).map((l) => JSON.parse(l)), [{ a: { b: 1 } }, { say: 'x } { "q" {' }, { c: 2 }]);
console.log("board checks passed");

// camera direction: each drawing step points at what it drew; the closing footer points back at the whole page
const cam = startBoard({ board: { style: "concepts", title: "t" } });
cam.add({ say: "One.", add: [{ id: "a", type: "box", at: 4, title: "A" }] });
const slot4 = STYLES.concepts.slots[4];
assert.deepEqual(cam.focus, { x: slot4.x - slot4.w / 2, y: slot4.y - slot4.h / 2, w: slot4.w, h: slot4.h }, "camera on the card just drawn");
cam.add({ say: "Just words." });
assert.ok(cam.focus, "a words-only step keeps the camera where it is");
cam.add({ say: "End.", add: [{ type: "footer", text: "key idea" }] });
assert.equal(cam.focus, undefined, "the footer shows the whole page");
console.log("camera checks passed");
const poster = startBoard({ board: { style: "concepts", title: "9 AI Engineering Concepts", accent: "9 concepts" } }).shots[0].icons.flatMap((i) => i.parts);
assert.ok(poster.some((p) => p.text === "Concepts" && p.color === "#4c8b57"), "a paraphrased accent still colours its last word");
