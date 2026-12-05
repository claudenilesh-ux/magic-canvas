// One chat with the tutor, and the canvas it draws on. Platform-free: the web app and a React Native app both create a
// Session, render `messages` and `scene()`, and call ask(). The AI picks every drawing tool (style, slots, items,
// arrows) itself; the learner only talks. After each diagram the review notes and stated preferences are remembered,
// and sent with the next question.
import { STYLES, startBoard, type BoardPage, type Item } from "./board.ts";
import { fromShot, move, type El } from "./elements.ts";
import { EMPTY, learn, loadMemory, promptNotes, remember, type Memory, type Store } from "./memory.ts";
import { ADVICE, reviewLesson } from "./review.ts";
import { H, W } from "./shapes.ts";

export type Msg = { role: "user" | "tutor" | "note"; text: string; title?: string; image?: string; pic?: boolean; error?: boolean };
export type Rect = { x: number; y: number; w: number; h: number };
export type Scene = { pages: (Rect & { title: string; paper?: string })[]; els: El[]; focus?: Rect };

export type Options = {
  endpoint: string;                         // URL of the lesson handler (src/server/lesson.ts)
  store?: Store;                            // keeps the chat, canvas and memory (web: localStorage; Expo: AsyncStorage)
  storeKey?: string;
  speak?: (text: string) => Promise<void> | undefined; // reads a step aloud and the next step waits for it; undefined: not spoken
  fetch?: typeof fetch;
};

// a lesson on the canvas: its source lines (so it can be rebuilt after a reload) and the built pages
type Source = { key: string; row: number; header: unknown; steps: unknown[]; previous: Item[] };
type Diagram = Source & { lesson: BoardPage };
// the learner's own changes, kept on top of what the AI drew (AI shapes have stable ids, so changes survive a reload):
// over: changed AI shapes, added: new shapes, removed: deleted AI shapes, order: drawing order once anything was edited
type Edits = { over: Record<string, El>; added: El[]; removed: string[]; order: string[] };
const NO_EDITS: Edits = { over: {}, added: [], removed: [], order: [] };

const GAP_X = 80, GAP_Y = 160, MAX_STEPS = 12;
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((done) => { const t = setTimeout(done, ms); signal.addEventListener("abort", () => { clearTimeout(t); done(); }); });
// how long a step stays before the next one when it is not read aloud: a teacher's pace, not the network's
export const readTime = (text: string) => Math.min(6000, Math.max(1400, text.split(/\s+/).length * 260));

const build = (s: Source): Diagram => {
  const lesson = startBoard(s.header, s.previous, [], undefined, MAX_STEPS);
  for (const step of s.steps) lesson.add(step);
  return { ...s, lesson };
};

export class Session {
  messages: Msg[] = [];
  memory: Memory = EMPTY;
  busy = false;
  private diagrams: Diagram[] = [];
  private focus?: { key: string; page: number; rect?: Rect }; // page -1: the whole lesson
  private cached?: Scene;
  private drawn?: Scene; // the AI's drawing alone, before the learner's edits
  private edits: Edits = NO_EDITS;
  private saving?: ReturnType<typeof setTimeout>;
  private version = 0;
  private listeners = new Set<() => void>();
  private abort?: AbortController;
  private opts: Options;

  constructor(opts: Options) { this.opts = opts; }

  // change feed (fits React's useSyncExternalStore)
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getVersion = () => this.version;
  private changed(redraw = true) { this.version++; this.cached = undefined; if (redraw) this.drawn = undefined; this.listeners.forEach((fn) => fn()); }

  // everything to draw, in world units: one page frame per lesson page (pages run right, lessons run down)
  scene(): Scene {
    if (this.cached) return this.cached;
    const { over, added, removed, order } = this.edits, gone = new Set(removed), base = this.aiScene();
    let els = base.els.filter((e) => !gone.has(e.id)).map((e) => over[e.id] ?? e).concat(added);
    if (order.length) { const at = new Map(order.map((id, i) => [id, i])); els = els.map((e, i) => [e, at.get(e.id) ?? order.length + i] as const).sort((a, b) => a[1] - b[1]).map(([e]) => e); } // shapes the AI adds later go on top
    return (this.cached = { ...base, els });
  }

  // replace everything on the canvas with `els` (what an editor holds after a change); kept as edits on the AI's drawing
  edit(els: El[]) {
    const base = new Map(this.aiScene().els.map((e) => [e.id, e])), ids = new Set(els.map((e) => e.id));
    const next: Edits = { over: {}, added: [], removed: [...base.keys()].filter((id) => !ids.has(id)), order: els.map((e) => e.id) };
    for (const e of els) { const b = base.get(e.id); if (!b) next.added.push(e); else if (b !== e && JSON.stringify(b) !== JSON.stringify(e)) next.over[e.id] = e; }
    this.edits = next;
    clearTimeout(this.saving); this.saving = setTimeout(() => this.save(), 400); // a drag edits on every move: save once it settles
    this.changed(false);
  }

  private aiScene(): Scene {
    if (this.drawn) return this.drawn;
    const scene: Scene = { pages: [], els: [] };
    // lessons run down in rows; a row is as tall as its tallest page
    const tall = new Map<number, number>();
    for (const d of this.diagrams) tall.set(d.row, Math.max(tall.get(d.row) ?? 0, ...d.lesson.shots.map((s) => s.h ?? H)));
    const rows = [...tall.keys()].sort((a, b) => a - b), top = new Map<number, number>();
    rows.reduce((y, r) => (top.set(r, y), y + tall.get(r)! + GAP_Y), 0);
    for (const d of this.diagrams) d.lesson.shots.forEach((shot, p) => {
      const x = p * (W + GAP_X), y = top.get(d.row)!, page = { x, y, w: W, h: shot.h ?? H, title: shot.title, ...(shot.paper && { paper: shot.paper }) };
      scene.pages.push(page);
      scene.els.push(...fromShot(shot, `${d.key}p${p}-`).map((e) => move(e, x, y)));
      const f = this.focus?.key === d.key ? this.focus : undefined, pad = 36;
      if (f && f.page === p) scene.focus = f.rect ? { x: x + f.rect.x - pad, y: y + f.rect.y - pad, w: f.rect.w + 2 * pad, h: f.rect.h + 2 * pad } : page;
      if (f && f.page === -1) { const a = scene.focus; scene.focus = a ? { x: a.x, y: a.y, w: Math.max(a.x + a.w, x + page.w) - a.x, h: Math.max(a.y + a.h, y + page.h) - a.y } : { ...page }; }
    });
    return (this.drawn = scene);
  }

  async load() {
    const { store, storeKey = "tutor" } = this.opts;
    if (!store) return;
    this.memory = await loadMemory(store, `${storeKey}.memory`);
    try {
      const saved = obj(JSON.parse((await store.getItem(storeKey)) ?? "null"));
      if (Array.isArray(saved.messages)) this.messages = saved.messages.filter((m: Msg) => m && typeof m.text === "string" && ["user", "tutor", "note"].includes(m.role))
        .map((m: Msg) => (m.role === "tutor" && !m.text ? { ...m, text: "Interrupted. Please ask again.", error: true } : m)); // the page closed mid-answer
      if (Array.isArray(saved.diagrams)) this.diagrams = saved.diagrams.map((s: Source) => build({ ...s, steps: Array.isArray(s.steps) ? s.steps : [], previous: Array.isArray(s.previous) ? s.previous : [] }));
      const e = obj(saved.edits);
      this.edits = { over: obj(e.over) as Edits["over"], added: Array.isArray(e.added) ? e.added : [], removed: Array.isArray(e.removed) ? e.removed : [], order: Array.isArray(e.order) ? e.order : [] };
      const last = this.diagrams.at(-1);
      if (last) this.focus = { key: last.key, page: last.lesson.shots.length - 1 };
    } catch { /* unreadable save: start fresh */ }
    this.changed();
  }

  private save() {
    const { store, storeKey = "tutor" } = this.opts;
    if (!store) return;
    // pictures are not kept (too big for storage); the chat shows that one was sent
    void store.setItem(storeKey, JSON.stringify({ messages: this.messages.slice(-60).map(({ image, ...m }) => (image ? { ...m, pic: true } : m)), diagrams: this.diagrams.map(({ lesson, ...s }) => s), edits: this.edits }));
    void store.setItem(`${storeKey}.memory`, JSON.stringify(this.memory));
  }

  stop() { this.abort?.abort(); }
  // hold a step on screen until it has been read aloud (30 s at most) or for its reading time
  private async hold(say: string, signal: AbortSignal) {
    const spoken = this.opts.speak?.(say);
    if (!spoken) return wait(readTime(say), signal);
    const cap = new AbortController(), end = () => cap.abort(); // the 30 s cap is cleared as soon as speech ends
    signal.addEventListener("abort", end);
    await Promise.race([spoken.catch(() => {}), wait(30000, cap.signal)]);
    end(); signal.removeEventListener("abort", end);
  }
  get canReplay() { return !this.busy && this.diagrams.length > 0; }
  // play the latest lesson again from its saved steps: cards appear, the camera tours them, the words are said again,
  // then it zooms out. It plays under a fresh key so every shape animates in again; the learner's edits return after.
  async replay() {
    const d = this.diagrams.at(-1);
    if (!d || this.busy) return;
    const abort = (this.abort = new AbortController()), i = this.diagrams.indexOf(d);
    const play = build({ ...d, key: `${d.key}-r${Date.now().toString(36)}`, steps: [] });
    this.busy = true; this.diagrams[i] = play; this.focus = { key: play.key, page: 0, rect: play.lesson.focus }; this.changed();
    const first = obj(obj(d.header).say ? d.header : {}).say; // a first step that came on the header line is already drawn
    if (typeof first === "string") await this.hold(first, abort.signal);
    for (const step of d.steps) {
      if (abort.signal.aborted) break;
      if (!play.lesson.add(step)) continue;
      const s = obj(step), say = typeof s.say === "string" ? s.say : "";
      this.focus = { key: play.key, page: play.lesson.shots.length - 1, rect: play.lesson.focus }; this.changed();
      await this.hold(say, abort.signal);
    }
    this.focus = { key: play.key, page: -1 }; this.changed();
    await wait(1500, abort.signal);
    this.diagrams[i] = d; this.focus = { key: d.key, page: -1 }; this.busy = false; this.changed();
  }
  clear() { this.stop(); this.messages = []; this.diagrams = []; this.edits = NO_EDITS; this.focus = undefined; this.save(); this.changed(); }
  forget() { this.memory = EMPTY; this.save(); this.changed(); }

  // ask by text, voice (already turned into text) or picture: lines stream in, and each step is drawn, then held for
  // reading time (or until it has been read aloud) so the diagram builds like a teacher at a board
  async ask(text: string, image?: string) {
    text = text.trim();
    if ((!text && !image) || this.busy) return;
    const abort = (this.abort = new AbortController());
    this.busy = true;
    const latest = this.diagrams.at(-1), reply: Msg = { role: "tutor", text: "" };
    const asked = this.messages.filter((m) => m.role === "user" && m.text).map((m) => m.text).slice(-3);
    this.messages.push({ role: "user", text, ...(image && { image }) }, reply);
    this.changed();

    const queue: Obj[] = [];
    let ended = false, problem = "", wake = () => {};
    const reading = this.read({ question: text, image, history: asked, board: latest?.lesson.items ?? [], boardStyle: latest?.lesson.style, prefs: this.memory.prefs, notes: promptNotes(this.memory) },
      abort.signal, (raw) => { queue.push(obj(raw)); wake(); })
      .catch(() => { problem ||= abort.signal.aborted ? "Stopped." : "Connection lost. Please ask again."; })
      .finally(() => { ended = true; wake(); });

    let draft: Diagram | undefined, shown = false;
    const show = async (say: string) => {
      if (!shown) { // the first drawn step puts the lesson on the canvas (an edit replaces the one it changes)
        shown = true;
        const i = this.diagrams.indexOf(latest!);
        if (draft!.previous.length && i >= 0) this.diagrams[i] = draft!; else this.diagrams.push(draft!);
      }
      reply.text = `${reply.text} ${say}`.trim();
      this.focus = { key: draft!.key, page: draft!.lesson.shots.length - 1, rect: draft!.lesson.focus }; // the camera glides to what this step drew
      this.changed();
      await this.hold(say, abort.signal);
    };
    while (!abort.signal.aborted) {
      if (!queue.length) { if (ended) break; await new Promise<void>((r) => (wake = r)); continue; }
      const raw = queue.shift()!;
      if (typeof raw.error === "string") { problem = raw.error; continue; }
      const pref = raw.remember ?? obj(raw.board).remember; // models sometimes nest it inside board
      if (typeof pref === "string" && pref.trim()) {
        const known = new Set(this.memory.prefs.map((p) => p.toLowerCase()));
        this.memory = remember(this.memory, pref);
        const p = this.memory.prefs.at(-1)!;
        if (!known.has(p.toLowerCase())) this.messages.splice(this.messages.indexOf(reply), 0, { role: "note", text: `Noted for next time: ${p}` }); // a restated preference is not news
        this.save(); this.changed();
      }
      if (!draft && (raw.board || typeof raw.say === "string")) {
        // a step with no header line first (seen from picture models): start a plain board titled by the question
        const header = raw.board ? raw : { board: { title: text || "Your picture" } };
        const keep = raw.keep ?? obj(raw.board).keep, edit = Array.isArray(keep) && latest;
        const row = edit ? latest.row : this.diagrams.length ? Math.max(...this.diagrams.map((d) => d.row)) + 1 : 0;
        draft = build({ key: Date.now().toString(36), row, header, steps: [], previous: edit ? latest.lesson.items : [] });
        reply.title = draft.lesson.shots[0]?.title;
        if (raw.board) { if (draft.lesson.steps) await show(String(raw.say)); continue; } // the first step came on the header line
      }
      if (draft && !raw.board && draft.lesson.add(raw)) {
        draft.steps.push(raw);
        await show(typeof raw.say === "string" ? raw.say : draft.lesson.shots.at(-1)!.lines.at(-1)?.text ?? "");
      }
    }
    await reading;

    if (shown && draft) {
      this.focus = { key: draft.key, page: -1 }; // the lesson is told: zoom out to all of it
      const findings = reviewLesson(draft.lesson, draft.steps, STYLES[draft.lesson.style].name), kinds = [...new Set(findings.map((f) => f.kind))];
      this.memory = learn(this.memory, findings, STYLES[draft.lesson.style].name);
      this.messages.push({ role: "note", text: kinds.length ? `Review: ${kinds.map((k) => ADVICE[k]).join(" ")} I will do this next time.` : "Review: clean layout, nothing to improve." });
      if (problem) this.messages.push({ role: "note", text: problem, error: true });
    } else {
      reply.text = problem || "I could not draw that one. Try asking another way.";
      reply.error = true;
    }
    this.busy = false;
    this.save();
    this.changed();
  }

  // POST the question and hand every complete JSON line to `line`
  private async read(body: unknown, signal: AbortSignal, line: (raw: unknown) => void) {
    const res = await (this.opts.fetch ?? fetch)(this.opts.endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
    const take = (text: string) => { try { line(JSON.parse(text)); } catch { /* not a complete JSON line */ } };
    if (!res.ok) { line({ error: obj(await res.json().catch(() => null)).error ?? `The tutor is not available (${res.status}).` }); return; }
    if (!res.body?.getReader) { (await res.text()).split("\n").forEach(take); return; } // fetch without streaming (older React Native)
    const reader = res.body.getReader(), decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (buffer + decoder.decode(value, { stream: true })).split("\n");
      buffer = lines.pop()!;
      lines.forEach(take);
    }
    take(buffer);
  }
}
