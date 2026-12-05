"use client";
import { useEffect, useRef, useState } from "react";
import { Caveat, Space_Grotesk } from "next/font/google";
import { H, INK, W, type Icon, type Line, type Shot, type Who } from "./story";
import { STORIES } from "./lessons";
import { parseChapter } from "./ai";
import { STYLES, startBoard, type BoardPage, type Item } from "./board";
import { fromShot, type El } from "./draw";
import Editor from "./Editor";

// Story player: shots are sketched live on a dotted canvas while a virtual camera follows the pencil,
// frames whoever is talking, changes angle, and finally pulls back to show the whole story.
const hand = Caveat({ subsets: ["latin"], weight: ["500", "700"] });
const sans = Space_Grotesk({ subsets: ["latin"], weight: ["500", "700"] });
const FONT = hand.style.fontFamily;
// per look: font for drawn text, caption colour and size, paper
const LOOKS = {
  sketch: { font: FONT, caption: "#c2552d", size: 28, paper: "#fbf8f0", mark: "#c9c3b4" },
  build: { font: sans.style.fontFamily, caption: "#374151", size: 22, paper: "#f6f8f4", mark: "#e3e9df" },
};
type LookName = keyof typeof LOOKS;
const TOP = 52, BOTTOM = 104, COLS = 3, GAPX = 220, GAPY = 180, SPEED = 520;
// tempo: words shown per second, voice rate, pencil speed, and the pause after each sentence (seconds)
const PACE = {
  slow: { wps: 2, rate: 0.85, draw: 0.6, hold: 1.6 },
  normal: { wps: 2.6, rate: 0.95, draw: 0.85, hold: 1 },
  fast: { wps: 3.4, rate: 1.1, draw: 1.3, hold: 0.45 },
};
type Speed = keyof typeof PACE;
// the most chapters / board steps each length may play; the AI is asked for a little less
// board caps sit well above the asked-for step count: the model often adds the summary steps, and max_completion_tokens already stops runaways
const LIMIT = { short: { story: 5, board: 8 }, medium: { story: 7, board: 10 }, long: { story: 10, board: 14 } };
const SELECT = { font: "inherit", padding: "2px 8px", borderRadius: 10, minWidth: 0, flex: "0 1 auto" } as const; // shrink before the question box does
const SPEAKER = {
  teller: { color: "#6d5a3a", pitch: 1, rate: 0.95 },
  bruno: { color: "#b5651d", pitch: 0.7, rate: 0.95 },
  mimi: { color: "#7b4fc4", pitch: 1.7, rate: 1.05 },
};

type Cam = { x: number; y: number; z: number; r: number };
type Rect = { x: number; y: number; w: number; h: number };
type Point = { x: number; y: number };

// Split icons into pen strokes: one per subpath, with its exact length.
function strokes(icons: Icon[]) {
  const probe = document.createElementNS("http://www.w3.org/2000/svg", "path");
  return icons.flatMap((icon) => icon.parts.flatMap((part) => {
    const subs = part.d.split(/(?=M)/).filter(Boolean);
    return subs.map((d, i) => {
      probe.setAttribute("d", d);
      return { icon, part, path: new Path2D(d), whole: new Path2D(part.d), el: probe.cloneNode() as SVGPathElement, len: probe.getTotalLength(), first: i === 0, last: i === subs.length - 1 };
    });
  }));
}
type Strokes = ReturnType<typeof strokes>;
const length = (list: Strokes) => list.reduce((a, s) => a + s.len, 0);

type View = { list: Strokes; dist: number; words: number[]; pop: number[]; talking?: Who; hop: number; alpha: number; tip?: Point };
type World = { shots: Shot[]; views: View[]; cam: Cam; target: () => Cam; active: number; finale: boolean };
const newWorld = (shots: Shot[]): World => ({ shots, views: [], cam: wideCam(0), target: () => wideCam(0), active: 0, finale: false });

const origin = (i: number): Point => ({ x: (i % COLS) * (W + GAPX), y: Math.floor(i / COLS) * (H + GAPY) });

// Camera that makes a world rectangle fill the window (below the toolbar).
function fit(r: Rect, pad: number): Cam {
  const w = typeof window === "undefined" ? 1200 : window.innerWidth, h = typeof window === "undefined" ? 800 : window.innerHeight;
  return { x: r.x + r.w / 2, y: r.y + r.h / 2, z: Math.min(w / (r.w + pad * 2), (h - TOP - BOTTOM) / (r.h + pad * 2)), r: 0 };
}
function wideCam(i: number): Cam { return fit({ ...origin(i), w: W, h: H }, 10); }
function overviewCam(count: number): Cam {
  const rows = Math.ceil(count / COLS), cols = Math.min(COLS, count);
  return fit({ x: 0, y: 0, w: cols * W + (cols - 1) * GAPX, h: rows * H + (rows - 1) * GAPY }, 60);
}
const mix = (a: Cam, b: Cam, k: number): Cam => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z * (b.z / a.z) ** k, r: a.r + (b.r - a.r) * k });

function wrap(ctx: CanvasRenderingContext2D, words: string[], max: number) {
  const lines: string[][] = [[]];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last.length && ctx.measureText([...last, w].join(" ")).width > max) lines.push([w]); else last.push(w);
  }
  return lines;
}

function headOf(shot: Shot, who: Who) {
  const icon = [...shot.icons, ...shot.lines.flatMap((l) => l.draw ?? [])].find((i) => i.who === who && i.head);
  return icon && { x: icon.x + icon.head![0] * icon.s, y: icon.y + icon.head![1] * icon.s, s: icon.s };
}

// Where each line of a shot sits: narration along the top, speech bubbles stacked above whoever says them.
function layout(ctx: CanvasRenderingContext2D, shot: Shot) {
  let y = 66;
  return shot.lines.map((line) => {
    const teller = line.who === "teller";
    ctx.font = `500 ${teller ? 32 : 34}px ${FONT}`;
    const rows = wrap(ctx, line.text.split(" "), teller ? W - 60 : 440);
    const textW = Math.max(...rows.map((r) => ctx.measureText(r.join(" ")).width));
    const bw = teller ? textW : Math.max(textW + 44, 150), bh = rows.length * 34 + (teller ? 0 : 30);
    const head = headOf(shot, line.who);
    const x = teller || !head ? 30 : Math.min(W - 30 - bw, Math.max(30, head.x - bw / 2));
    const box = { x, y, w: bw, h: bh, rows, head };
    y += bh + (teller ? 22 : 26);
    return box;
  });
}

function words(ctx: CanvasRenderingContext2D, shot: Shot, v: View) {
  ctx.setLineDash([]); ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  if (shot.board) return caption(ctx, shot, v);
  ctx.font = `700 40px ${FONT}`; ctx.fillStyle = "#c2552d";
  const title = `Chapter ${shot.chapter} · ${shot.title}`;
  ctx.fillText(title, 30, 40);
  const tw = ctx.measureText(title).width;
  ctx.font = `500 26px ${FONT}`; ctx.fillStyle = "#98917f"; ctx.fillText(`— ${shot.angle}`, 42 + tw, 40);

  layout(ctx, shot).forEach((b, i) => {
    const line = shot.lines[i], who = SPEAKER[line.who], teller = line.who === "teller", pop = v.pop[i] ?? 0;
    if (pop <= 0) return;
    ctx.save();
    if (!teller) {
      const tx = Math.min(b.x + b.w - 34, Math.max(b.x + 34, b.head?.x ?? b.x));
      const k = 1 + 2.7 * (pop - 1) ** 3 + 1.7 * (pop - 1) ** 2; // ease-out-back: the bubble "pops"
      ctx.translate(tx, b.y + b.h); ctx.scale(k, k); ctx.translate(-tx, -b.y - b.h);
      ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 26);
      ctx.fillStyle = "#fff"; ctx.strokeStyle = who.color; ctx.lineWidth = 3; ctx.fill(); ctx.stroke();
      const tail = new Path2D(`M${tx - 12} ${b.y + b.h - 2} L${tx} ${b.y + b.h + 20} L${tx + 12} ${b.y + b.h - 2}`);
      ctx.fill(tail); ctx.stroke(tail);
      ctx.font = `700 22px ${FONT}`; ctx.fillStyle = who.color; ctx.fillText(line.who === "bruno" ? "Bruno" : "Mimi", b.x + 22, b.y + 21);
    }
    ctx.font = `500 ${teller ? 32 : 34}px ${FONT}`; ctx.fillStyle = teller ? who.color : INK;
    let used = 0;
    b.rows.forEach((r, j) => {
      const shown = r.slice(0, Math.max(0, (v.words[i] ?? 0) - used));
      used += r.length;
      ctx.fillText(shown.join(" "), teller ? b.x : b.x + 22, b.y + (teller ? 28 : 50) + j * 34);
    });
    ctx.restore();
  });
}

// Whiteboard narration: only the sentence being spoken, under the drawing.
function caption(ctx: CanvasRenderingContext2D, shot: Shot, v: View) {
  const n = v.pop.length - 1;
  if (n < 0) return;
  const look = LOOKS[shot.look ?? "sketch"];
  ctx.font = `500 ${look.size}px ${look.font}`; ctx.fillStyle = look.caption; ctx.textAlign = "center";
  const shown = shot.lines[n].text.split(" ").slice(0, v.words[n] ?? 0).join(" ");
  wrap(ctx, shown.split(" "), W - 60).forEach((r, j) => ctx.fillText(r.join(" "), W / 2, 642 + j * (look.size + 4)));
}

// Sketch a shot up to v.dist. `shift` is the camera offset that moves near and far layers differently.
// "build" look: no pencil. Cards fade and pop in, lines grow, text slides up, and dots flow along arrows.
function sketch(ctx: CanvasRenderingContext2D, v: View, shift: Point, look: LookName = "sketch") {
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  let left = v.dist;
  v.tip = undefined;
  const build = look === "build", font = LOOKS[look].font, now = performance.now() / 1000;
  for (const s of v.list) {
    const k = Math.max(0, Math.min(1, left / s.len));
    if (k <= 0) return;
    left -= s.len;
    const { icon, part } = s;
    const dx = shift.x * (1 - icon.depth), dy = shift.y * (1 - icon.depth) * 0.4;
    const lift = v.talking && icon.who === v.talking ? v.hop : 0;
    if (build && (part.text !== undefined || part.fill)) {
      if (part.fill && !s.last) continue; // a filled shape appears whole, once its last piece is reached
      const e = 1 - (1 - k) ** 3, pop = part.fill ? 0.92 + 0.08 * e : 1;
      ctx.save(); ctx.globalAlpha *= e; ctx.translate(icon.x + dx, icon.y + dy + (1 - e) * 10); ctx.scale(icon.s * pop, icon.s * pop);
      ctx.lineWidth = 2 / icon.s; ctx.setLineDash([]); ctx.strokeStyle = part.color ?? INK; ctx.fillStyle = part.fill ?? part.color ?? INK;
      if (part.text !== undefined) {
        ctx.font = `700 ${part.size}px ${font}`; ctx.textAlign = "left";
        ctx.fillText(part.text, part.left ? 0 : -ctx.measureText(part.text).width / 2, 0);
      } else { ctx.fill(s.whole); ctx.stroke(s.whole); }
      ctx.restore();
      if (k < 1) { const p = s.el.getPointAtLength(s.len * k); v.tip = { x: icon.x + dx + p.x * icon.s, y: icon.y + dy + p.y * icon.s }; return; }
      continue;
    }
    ctx.save(); ctx.translate(icon.x + dx, icon.y + dy - lift); ctx.scale(icon.s, icon.s);
    ctx.lineWidth = build ? 2 / icon.s : (icon.depth > 1 ? 4.5 : icon.depth < 1 ? 2.6 : 3.5) / Math.sqrt(icon.s); // near = bolder ink
    ctx.strokeStyle = part.color ?? INK;
    ctx.setLineDash(k < 1 ? [s.len * k, s.len + 10] : []);
    if (part.text !== undefined) { // labels are written letter by letter
      ctx.font = `700 ${part.size}px ${font}`; ctx.textAlign = "left"; ctx.fillStyle = part.color ?? INK;
      ctx.fillText(part.text.slice(0, Math.ceil(part.text.length * k)), part.left ? 0 : -ctx.measureText(part.text).width / 2, 0);
    } else ctx.stroke(s.path);
    // part finished: colour it in, then re-ink the outline on top
    if (s.last && k >= 1 && part.fill) {
      ctx.setLineDash([]); ctx.fillStyle = part.fill; ctx.fill(s.whole); ctx.stroke(s.whole);
    }
    if (build && part.flow && s.first && k >= 1) { // live data flow: two dots travel along a finished arrow, forever
      ctx.setLineDash([]); ctx.fillStyle = "#2f9e44";
      // the path ends with the two 15px arrowhead strokes: dots ride only the body, so they stop at the tip
      const base = ctx.globalAlpha, body = Math.max(1, s.len - 30), trip = Math.max(1.4, body / 110); // short arrows still take a calm 1.4 s per trip
      for (const j of body > 90 ? [0, 0.5] : [0]) {
        const t = (now / trip + j) % 1, p = s.el.getPointAtLength(body * t);
        ctx.globalAlpha = base * Math.min(1, t * 6, (1 - t) * 6); // fade in as it leaves, out as it arrives: no visible jump on restart
        ctx.beginPath(); ctx.arc(p.x, p.y, 5 / icon.s, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = base;
    }
    ctx.restore();
    if (k < 1) {
      const p = s.el.getPointAtLength(s.len * k);
      v.tip = { x: icon.x + dx + p.x * icon.s, y: icon.y + dy + p.y * icon.s };
      return;
    }
  }
}

function pencil(ctx: CanvasRenderingContext2D, { x, y }: Point) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-Math.PI / 4); ctx.setLineDash([]); ctx.lineWidth = 2; ctx.strokeStyle = INK;
  const shape = (d: string, fill: string) => { const p = new Path2D(d); ctx.fillStyle = fill; ctx.fill(p); ctx.stroke(p); };
  shape("M0 0 L16 -7 L16 7 Z", "#f3d3a8");
  shape("M16 -7 H66 V7 H16 Z", "#ffd84a");
  shape("M66 -7 h10 v14 h-10 Z", "#f2879b");
  ctx.restore();
}

function render(canvas: HTMLCanvasElement, world: World) {
  const w = window.innerWidth, h = window.innerHeight, dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d")!, cam = world.cam;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.setLineDash([]); ctx.globalAlpha = 1;
  // paper follows the page in focus: dots for sketching, a fine grid for crisp boards
  const lookName = world.shots[world.active]?.look ?? "sketch", look = LOOKS[lookName];
  ctx.fillStyle = look.paper; ctx.fillRect(0, 0, w, h);
  // the paper drifts slower than the drawings, so every camera move is felt
  const gap = (lookName === "build" ? 30 : 22) * Math.min(1.8, Math.max(0.7, Math.sqrt(cam.z)));
  const mod = (n: number) => ((n % gap) + gap) % gap;
  ctx.fillStyle = look.mark;
  for (let x = mod(-cam.x * cam.z * 0.5); x < w; x += gap)
    if (lookName === "build") ctx.fillRect(x, 0, 1, h);
    else for (let y = mod(-cam.y * cam.z * 0.5); y < h; y += gap) { ctx.beginPath(); ctx.arc(x, y, 1.3, 0, Math.PI * 2); ctx.fill(); }
  if (lookName === "build") for (let y = mod(-cam.y * cam.z * 0.5); y < h; y += gap) ctx.fillRect(0, y, w, 1);

  ctx.translate(w / 2, TOP + (h - TOP - BOTTOM) / 2); ctx.rotate(cam.r); ctx.scale(cam.z, cam.z); ctx.translate(-cam.x, -cam.y);
  world.views.forEach((v, i) => {
    const o = origin(i), near = Math.min(1, Math.max(0, (cam.z / wideCam(i).z - 0.55) / 0.45)); // no parallax when zoomed out
    const clamp = (n: number) => Math.max(-450, Math.min(450, n)) * near;
    ctx.save(); ctx.translate(o.x, o.y); ctx.globalAlpha = v.alpha;
    const look = world.shots[i].look ?? "sketch";
    sketch(ctx, v, { x: clamp(cam.x - o.x - W / 2), y: clamp(cam.y - o.y - H / 2) }, look);
    words(ctx, world.shots[i], v);
    if (v.tip && look === "sketch") pencil(ctx, v.tip);
    ctx.restore();
  });
}

// Ease the camera toward its target; long trips pull out first and push back in on arrival.
function moveCamera(world: World, dt: number) {
  const c = world.cam, goal = world.target(), a = 1 - Math.exp(-dt * 3.2);
  const dist = Math.hypot(goal.x - c.x, goal.y - c.y);
  world.cam = mix(c, { ...goal, z: goal.z / (1 + Math.max(0, dist - 300) / 1500) }, a);
  world.views.forEach((v, i) => { v.alpha += ((world.finale || i === world.active ? 1 : 0.16) - v.alpha) * a; });
}

export default function Page() {
  const [storyId, setStoryId] = useState(STORIES[0].id);
  // the AI lesson is a growing list: chapters are appended while the story is already playing
  const liveRef = useRef<{ shots: Shot[]; loading: boolean; abort?: AbortController; page?: BoardPage }>({ shots: [], loading: false });
  const [size, setSize] = useState<"short" | "medium" | "long">("medium");
  const [audience, setAudience] = useState<"kids" | "everyone" | "expert">("everyone");
  const [speed, setSpeed] = useState<Speed>("normal");
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const shots = storyId === "ai" ? liveRef.current.shots : STORIES.find((s) => s.id === storyId)!.shots;
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState<string[]>([]);
  const [reply, setReply] = useState("Ask me about DSA, system design or a school topic.");
  const [, setReceived] = useState(0);
  const ref = useRef<HTMLCanvasElement>(null);
  const [run, setRun] = useState(0);
  const [shot, setShot] = useState(-1);
  const [done, setDone] = useState(false);
  const [voice, setVoice] = useState(true);
  const [firstMs, setFirstMs] = useState<number>();
  const [said, setSaid] = useState("");
  const [drawing, setDrawing] = useState<{ els: El[]; key: string }>(); // open whiteboard editor: what it started from, where it saves
  const openDrawing = () => {
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    const page = shots[Math.max(0, shot)], key = page?.board ? `whiteboard:${page.title}:${page.chapter}` : "whiteboard";
    let saved: El[] | undefined;
    try { saved = JSON.parse(localStorage.getItem(key) ?? "null") ?? undefined; } catch {}
    setDrawing({ key, els: saved ?? (page?.board ? fromShot(page) : []) }); // your edits of this page, else the lesson page as editable shapes
  };
  const worldRef = useRef<World | null>(null);
  const voiceRef = useRef(voice);
  voiceRef.current = voice;

  useEffect(() => {
    const redraw = () => {
      const world = (worldRef.current ??= newWorld(STORIES[0].shots));
      world.cam = world.target();
      render(ref.current!, world);
    };
    redraw();
    document.fonts.load(`500 34px ${FONT}`).then(redraw);
    window.addEventListener("resize", redraw);
    return () => window.removeEventListener("resize", redraw);
  }, []);

  useEffect(() => {
    if (!run) return;
    const clickT = performance.now();
    let raf = 0, dead = false, first = true, last = clickT;
    const world = (worldRef.current = newWorld(shots));
    setDone(false); setSaid(""); setShot(0);

    // run step(seconds) every frame until it returns true; the camera and canvas update with it
    const until = (step: (sec: number) => boolean) => new Promise<void>((resolve) => {
      const t0 = performance.now();
      const frame = (now: number) => {
        if (dead) return;
        const finished = step(Math.max(0, now - t0) / 1000);
        moveCamera(world, Math.min(0.1, Math.max(0, now - last) / 1000));
        last = now;
        render(ref.current!, world);
        if (first) { first = false; setFirstMs(performance.now() - clickT); }
        if (finished) resolve(); else raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    });

    // camera loosely follows the pencil while something is being drawn
    const followPencil = (i: number): Cam => {
      const wide = wideCam(i), v = world.views[i], o = origin(i);
      if (!v.tip || shots[i].look === "build") return wide; // crisp boards pop in card by card: a chasing camera would lurch, so it holds still
      return mix(wide, { x: o.x + v.tip.x, y: o.y + v.tip.y, z: wide.z * 1.6, r: shots[i].tilt }, 0.35);
    };

    // one line: camera frames the speaker, bubble pops, words appear, anything new gets sketched
    const speak = async (i: number, n: number) => {
      const s = shots[i], v = world.views[i], line: Line = s.lines[n], o = origin(i);
      const count = line.text.split(" ").length, pace = PACE[speedRef.current], read = count / pace.wps;
      const extra = line.draw ? strokes(line.draw) : [];
      const before = length(v.list), added = length(extra);
      v.list.push(...extra);
      const box = layout(ref.current!.getContext("2d")!, s)[n];
      let spoken = !voiceRef.current || !("speechSynthesis" in window);
      if (!spoken) {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(line.text);
        u.pitch = SPEAKER[line.who].pitch; u.rate = SPEAKER[line.who].rate * pace.rate;
        u.onend = u.onerror = () => { spoken = true; };
        speechSynthesis.speak(u);
      }
      setSaid((x) => `${x} ${line.who}: ${line.text}`);
      v.talking = line.who;
      let sec = 0;
      world.target = () => {
        const wide = wideCam(i);
        let cam: Cam;
        if (line.who === "teller" || !box.head) cam = extra.length && v.tip ? followPencil(i) : { ...wide, z: wide.z * (1 + Math.min(sec, 5) * 0.012) };
        else {
          // close-up that holds both the bubble and the speaker's face
          const r = 95 * box.head.s, x1 = Math.min(box.x, box.head.x - r), y1 = Math.min(box.y, box.head.y - r);
          const x2 = Math.max(box.x + box.w, box.head.x + r), y2 = Math.max(box.y + box.h, box.head.y + r);
          const closeUp = fit({ x: o.x + x1, y: o.y + y1, w: x2 - x1, h: y2 - y1 }, 40);
          closeUp.z = Math.min(closeUp.z, wide.z * 1.8);
          cam = mix(wide, closeUp, s.close);
          const punch = line.text.endsWith("!") && sec < 0.7 ? 1.1 : 1;
          cam.z *= punch * (1 + Math.min(sec, 5) * 0.015); // slow push-in while they talk
        }
        if (s.look === "build") return wide; // no sway or push-in that restarts every sentence
        const shake = line.shake ? Math.max(0, 1 - sec / 1.4) * 22 : 0;
        return { x: cam.x + Math.sin(sec * 0.9) * 16 + Math.sin(sec * 47) * shake, y: cam.y + Math.cos(sec * 53) * shake, z: cam.z, r: s.tilt + Math.sin(sec * 0.6) * 0.006 };
      };
      // the pencil keeps moving for the whole sentence, then a natural pause (longer after a question: thinking time)
      const drawTime = Math.max(read * 0.9, added / (SPEED * pace.draw)), pause = pace.hold * (line.text.endsWith("?") ? 2.2 : 1);
      let doneAt = -1;
      await until((time) => {
        sec = time;
        v.pop[n] = Math.min(1, sec / 0.35);
        v.words[n] = Math.min(count, Math.floor(Math.max(0, sec - 0.2) * pace.wps) + 1);
        v.dist = before + added * Math.min(1, sec / drawTime);
        const finished = v.words[n] === count && sec > 0.35 && v.dist >= before + added && (spoken || sec > read * 2 + 8);
        v.hop = finished ? 0 : Math.abs(Math.sin(sec * 9)) * 9;
        if (finished && doneAt < 0) doneAt = sec;
        return doneAt >= 0 && sec - doneAt >= pause;
      });
      v.talking = undefined; v.hop = 0;
    };

    (async () => {
      await Promise.all([document.fonts.load(`500 34px ${FONT}`), document.fonts.load(`700 34px ${LOOKS.build.font}`)]);
      const live = storyId === "ai" ? liveRef.current : undefined;
      for (let i = 0; !dead; i++) {
        if (i >= shots.length && live?.loading) await until(() => i < shots.length || !live.loading); // next chapter still arriving
        if (i >= shots.length) break;
        setShot(i);
        const list = strokes(shots[i].icons), total = length(list);
        const v: View = { list, dist: 0, words: [], pop: [], hop: 0, alpha: 1 };
        world.views[i] = v; world.active = i;
        world.target = () => followPencil(i);
        const pace = () => PACE[speedRef.current];
        await until((sec) => (v.dist = Math.min(total, sec * Math.max(SPEED * pace().draw, total / 4))) >= total);
        await until((sec) => sec > pace().hold * 0.5); // a breath before the first sentence
        for (let n = 0; !dead; n++) {
          if (n >= shots[i].lines.length && live?.loading && i === shots.length - 1) await until(() => n < shots[i].lines.length || i < shots.length - 1 || !live.loading); // whiteboard step still arriving
          if (n >= shots[i].lines.length) break;
          await speak(i, n);
        }
        if (!dead) await until((sec) => sec > pace().hold * 1.5); // let the page sink in before moving on
      }
      if (dead) return;
      world.finale = true; world.target = () => overviewCam(shots.length); // pull back: the whole story at once
      await until((sec) => sec > 3.5);
      if (dead) return;
      world.cam = overviewCam(shots.length); world.views.forEach((v) => (v.alpha = 1));
      render(ref.current!, world);
      setDone(true);
      if (shots.some((s) => s.look === "build")) { const live = () => { if (dead) return; render(ref.current!, world); raf = requestAnimationFrame(live); }; raf = requestAnimationFrame(live); } // data keeps flowing
    })();
    return () => { dead = true; cancelAnimationFrame(raf); if ("speechSynthesis" in window) speechSynthesis.cancel(); };
  }, [run, storyId]);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    // follow-ups can edit the whiteboard on screen, by item id
    const board: Item[] = storyId === "ai" ? liveRef.current.page?.items ?? [] : STORIES.find((s) => s.id === storyId)?.board ?? [];
    const boardStyle = storyId === "ai" ? liveRef.current.page?.style : "whiteboard";
    liveRef.current.abort?.abort();
    const live: typeof liveRef.current = { shots: [], loading: true, abort: new AbortController() };
    liveRef.current = live;
    setQuestion(""); setAsked((a) => [...a, q]); setReply("Thinking… first chapter is on its way.");
    setStoryId("ai"); setFirstMs(undefined); setRun((r) => r + 1);
    const t0 = performance.now();
    let problem = "";
    const take = (text: string) => {
      let raw: unknown;
      try { raw = JSON.parse(text); } catch { return; } // skip anything that is not a complete JSON line
      if (typeof (raw as { error?: unknown })?.error === "string") { problem = (raw as { error: string }).error; return; }
      if ((raw as { board?: unknown })?.board && !live.page && !live.shots.length) {
        live.page = startBoard(raw, board, live.shots, undefined, LIMIT[size].board); // opens pages straight into the playing list; the AI picks the style
      } else if (live.page) {
        if (!live.page.add(raw)) return;
      } else {
        const next = parseChapter(raw, live.shots.length + 1);
        if (!next || live.shots.length > LIMIT[size].story) return;
        live.shots.push(next);
      }
      setReceived(live.shots.length);
      if (live.page ? live.page.steps === 1 : live.shots.length === 1) setReply(`First chapter arrived in ${((performance.now() - t0) / 1000).toFixed(1)} s. Writing the rest…`);
    };
    try {
      const res = await fetch("/api/lesson", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: q, history: asked.slice(-3), style: "auto", length: size, audience, board, boardStyle }), signal: live.abort.signal });
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done: end } = await reader.read();
        if (end) break;
        const lines = (buffer + value).split("\n");
        buffer = lines.pop()!;
        lines.forEach(take);
      }
      take(buffer);
    } catch {
      problem = "Connection lost. Please ask again.";
    }
    live.loading = false;
    if (liveRef.current !== live) return; // a newer question replaced this one
    const chapters = live.page ? live.page.steps : live.shots.length;
    setReply(problem || (chapters ? `Here is your ${live.page ? STYLES[live.page.style].name : "Storybook"} lesson in ${chapters} ${live.page ? "steps" : "chapters"}.` : "I could not make a lesson from that. Try rephrasing."));
  }

  return (
    <main style={{ position: "fixed", inset: 0, overflow: "hidden", background: "#fbf8f0" }}>
      <canvas ref={ref} aria-label={said} style={{ display: "block", width: "100%", height: "100%" }} />
      <div className={hand.className} style={{ position: "absolute", top: 0, left: 0, right: 0, height: TOP, padding: "0 16px", display: "flex", gap: 12, alignItems: "center", whiteSpace: "nowrap", overflow: "hidden", fontSize: 20, background: "#fbf8f0" }}>
        <button onClick={() => setRun((r) => r + 1)} style={{ padding: "4px 16px", font: "inherit", fontWeight: 700, background: "#ffd84a", border: "2px solid #222", borderRadius: 20, cursor: "pointer" }}>{run ? "↻ Tell it again" : "▶ Start story"}</button>
        <select aria-label="Choose a story" value={storyId} onChange={(e) => { setStoryId(e.target.value); setFirstMs(undefined); setRun((r) => r + 1); }} style={{ font: "inherit", padding: "2px 8px", borderRadius: 10 }}>
          {STORIES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          {liveRef.current.shots.length > 0 && <option value="ai">Your question (AI)</option>}
        </select>
        <select aria-label="Speed" value={speed} onChange={(e) => setSpeed(e.target.value as Speed)} style={{ ...SELECT, minWidth: 100 }}>
          <option value="slow">🐢 Slow</option><option value="normal">Normal pace</option><option value="fast">🐇 Fast</option>
        </select>
        <button onClick={openDrawing} title="Open the whiteboard: edit this board or draw your own" style={{ padding: "4px 14px", font: "inherit", background: "#fff", border: "2px solid #222", borderRadius: 20, cursor: "pointer" }}>✏️ Draw</button>
        <label><input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} /> Voices</label>
        <span>{done ? "The End ♥" : !shots[shot] ? "" : <>Chapter <b>{shots[shot].chapter}/{shots[shots.length - 1].chapter}</b> · 🎥 {shots[shot].angle}</>}{firstMs ? ` · first stroke ${firstMs.toFixed(0)} ms` : ""}</span>
      </div>
      <form onSubmit={ask} className={hand.className} style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: BOTTOM, boxSizing: "border-box", padding: "6px 16px 10px 70px", background: "#fbf8f0", borderTop: "2px dashed #c9c3b4", fontSize: 19 }}>
        <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: "#98917f" }}>{asked.length ? `You: ${asked[asked.length - 1]}` : " "}</div>
        <div role="status" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>Tutor: {reply}</div>
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <input aria-label="Your question" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} placeholder="Explain how a stack works…" style={{ flex: "1 1 200px", minWidth: 120, font: "inherit", padding: "2px 14px", border: "2px solid #222", borderRadius: 20 }} />
          <select aria-label="Length" value={size} onChange={(e) => setSize(e.target.value as typeof size)} style={SELECT}>
            <option value="short">Short</option><option value="medium">Medium</option><option value="long">Long</option>
          </select>
          <select aria-label="Audience" value={audience} onChange={(e) => setAudience(e.target.value as typeof audience)} style={SELECT}>
            <option value="kids">Kids</option><option value="everyone">Everyone</option><option value="expert">Experts</option>
          </select>
          <button type="submit" style={{ padding: "2px 22px", font: "inherit", fontWeight: 700, background: "#ffd84a", border: "2px solid #222", borderRadius: 20, cursor: "pointer" }}>Ask</button>
        </div>
      </form>
      {drawing && <Editor initial={drawing.els} storageKey={drawing.key} fonts={{ hand: FONT, sans: LOOKS.build.font }} onClose={() => setDrawing(undefined)}
        onAsk={() => { setDrawing(undefined); document.querySelector<HTMLInputElement>('input[aria-label="Your question"]')?.focus(); }} />}
    </main>
  );
}
