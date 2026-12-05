// Chat session self-check with a fake AI stream: a lesson is drawn, a stated preference and the review are remembered
// and sent with the next question, a follow-up edit replaces the board in place, and everything survives a reload.
// Run: npm run check
import assert from "node:assert/strict";
import { Session } from "../src/core/session.ts";
import { learn, promptNotes, remember, EMPTY } from "../src/core/memory.ts";

const lines = (...objs: unknown[]) => objs.map((o) => JSON.stringify(o)).join("\n");
const replies: string[] = [], sent: Record<string, unknown>[] = [];
const fakeFetch = (async (_url: string, init: { body: string }) => {
  sent.push(JSON.parse(init.body));
  const text = replies.shift()!, bytes = new TextEncoder().encode(text);
  // two chunks split mid-line, like a real stream
  return new Response(new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, 40)); c.enqueue(bytes.slice(40)); c.close(); } }));
}) as unknown as typeof fetch;
const saved = new Map<string, string>(), store = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) };
const quiet = () => Promise.resolve(); // "spoken" instantly, so the check does not wait reading time

const s = new Session({ endpoint: "/api/lesson", store, fetch: fakeFetch, speak: quiet });
replies.push(lines(
  { remember: "Keep lessons short" },
  { board: { style: "whiteboard", title: "Kafka", subtitle: "A post office" } },
  { say: "The producer writes.", add: [{ id: "producer", type: "box", at: 0, title: "Producer" }] },
  { say: "The broker stores.", add: [{ id: "broker", type: "box", at: 1, title: "Broker" }, { type: "link", from: "producer", to: "broker", label: "publish" }] },
));
await s.ask("What is Kafka?");
assert.equal(s.busy, false);
assert.deepEqual(s.messages.map((m) => m.role), ["user", "note", "tutor", "note"], "question, learned note, reply, review");
assert.equal(s.messages[2].title, "Kafka");
assert.equal(s.messages[2].text, "The producer writes. The broker stores.");
assert.deepEqual(s.memory.prefs, ["Keep lessons short"]);
assert.ok(s.memory.notes.some((n) => n.kind === "no-footer" && n.style === "Whiteboard"), "review notes the missing footer");
const scene = s.scene();
assert.equal(scene.pages.length, 1);
assert.ok(scene.els.some((e) => e.type === "text" && e.text === "Producer") && scene.els.some((e) => e.type === "arrow"));
assert.deepEqual(scene.focus, scene.pages[0]);

// the next question carries preferences, notes and the board; a follow-up with keep edits the same board
replies.push(lines(
  { board: { style: "whiteboard", title: "Kafka v2", subtitle: "A post office" }, keep: ["producer", "broker"] },
  { say: "Add a consumer.", add: [{ id: "consumer", type: "box", at: 2, title: "Consumer" }, { type: "footer", text: "Storage and reading are apart." }] },
));
await s.ask("Add a consumer");
assert.deepEqual(sent[1].prefs, ["Keep lessons short"]);
assert.ok((sent[1].notes as string[]).some((n) => n.includes("footer")));
assert.equal((sent[1].board as unknown[]).length, 3, "current board items go along for edits");
assert.equal(s.scene().pages.length, 1, "edit replaces the board in place");
assert.ok(s.scene().els.some((e) => e.text === "Consumer") && s.scene().els.some((e) => e.text === "Producer"));
assert.equal(s.messages.at(-1)!.text, "Review: clean layout, nothing to improve.");

// a new topic goes below; errors and empty answers are reported, not drawn
replies.push(lines({ board: { style: "mindmap", title: "Trees" } }, { say: "A root.", add: [{ id: "root", type: "box", at: 0, title: "Root" }] }));
await s.ask("What is a tree?");
assert.equal(s.scene().pages.length, 2);
assert.ok(s.scene().pages[1].y > s.scene().pages[0].y, "new lesson goes below");
replies.push(lines({ error: "Too many questions right now. Try again shortly." }));
await s.ask("Again");
assert.equal(s.messages.at(-1)!.text, "Too many questions right now. Try again shortly.");
assert.equal(s.messages.at(-1)!.error, true);

// a picture model that skips the header line still gets a board, titled by the question
replies.push(lines({ say: "I see three boxes.", add: [{ id: "sensor", type: "box", at: 0, title: "Sensor" }] }));
await s.ask("My IoT notes", "data:image/png;base64,AAAA");
assert.equal(s.scene().pages.length, 3);
assert.equal(s.messages.findLast((m) => m.role === "tutor")!.title, "My IoT notes");
assert.equal(sent.at(-1)!.image, "data:image/png;base64,AAAA");

// the learner's edits sit on top of the AI drawing: change, add, delete, reorder; they survive a reload
const before = s.scene().els, card = before.find((e) => e.text === "Producer")!;
s.edit([{ ...card, x: card.x + 50, font: "sans" }, ...before.filter((e) => e !== card && e.text !== "Consumer"), { ...card, id: "mine", text: "Mine" }]);
assert.equal(s.scene().els[0].id, card.id, "edited order kept");
assert.equal(s.scene().els[0].x, card.x + 50);
assert.ok(!s.scene().els.some((e) => e.text === "Consumer"), "deleted shape stays gone");
assert.equal(s.scene().els.at(-1)!.text, "Mine");
await new Promise((r) => setTimeout(r, 450)); // edits are saved once a drag settles

// reload: the canvas rebuilds from saved lines with the same ids; memory comes back
const again = new Session({ endpoint: "/api/lesson", store, fetch: fakeFetch, speak: quiet });
await again.load();
assert.deepEqual(again.scene().els, s.scene().els, "AI drawing and edits come back the same");
assert.deepEqual(again.memory.prefs, ["Keep lessons short"]);
// replay: plays the saved steps again (camera on each card), then the board, edits and save are as before
const shown = again.scene().els, saves = saved.get("tutor"), focusSeen: unknown[] = [];
const unsubscribe = again.subscribe(() => focusSeen.push(again.scene().focus));
assert.ok(again.canReplay);
await again.replay();
unsubscribe();
assert.ok(!again.busy && again.canReplay, "replay ends");
assert.deepEqual(again.scene().els, shown, "board and edits come back after a replay");
assert.equal(saved.get("tutor"), saves, "a replay saves nothing");
assert.ok(focusSeen.length > 2, "the camera moved during the replay");
again.forget();
assert.deepEqual(again.memory, EMPTY);

// memory: restated preferences move to the end, notes rank by how often they come back
let m = remember(remember(remember(EMPTY, "a"), "b"), "A");
assert.deepEqual(m.prefs, ["b", "A"]);
m = learn(learn(m, [{ kind: "no-footer", where: "", detail: "" }], "X"), [{ kind: "sparse-page", where: "", detail: "" }, { kind: "no-footer", where: "", detail: "" }], "X");
assert.equal(m.notes[0].kind, "no-footer");
assert.equal(promptNotes(m).length, 2);
console.log("session checks passed");
