// Whiteboard lessons: plain data (what to draw, in which slot, what to say). Each style is a page layout, a list of
// slots; code decides every coordinate and the hand-drawn wobble, so an AI only writes words and picks slots.
// Everything an AI sends is checked and clipped here before it is drawn.
import { W, at, type Icon, type Part, type Shot } from "./shapes.ts";
import { cleanAnim, type Anim } from "./anim.ts";

const NAVY = "#1f2a52", BLUE = "#3b6fd8", BROWN = "#b0652b", RED = "#e05a5a", SLATE = "#6b7690", GREEN = "#3f8f4f";
const TONES = {
  blue: { line: BLUE, fill: "#eef5fe", text: NAVY },
  amber: { line: BROWN, fill: "#fdf0c4", text: "#6e4318" },
  green: { line: GREEN, fill: "#eaf6e4", text: "#24502c" },
  red: { line: RED, fill: "#fdecec", text: "#7a2626" },
};
type Tone = keyof typeof TONES;

// A look is how a style is drawn. "sketch": pencil, wobbly lines, handwriting. "build": crisp cards that pop in,
// a sans font, and data dots flowing along arrows (the renderer reads shot.look).
type Look = "sketch" | "build";
const PALETTES = {
  sketch: { ink: NAVY, muted: SLATE, accent: BLUE, arrow: NAVY, label: SLATE, frameLine: "#c9c3b4", frameFill: "#f3efe4", cell: "#dbe8fd", em: 0.53, tones: TONES },
  build: { ink: "#111827", muted: "#6b7280", accent: "#2f9e44", arrow: "#94a3b8", label: "#2f9e44", frameLine: "#dfe6da", frameFill: "#f3f7f1", cell: "#f1f5f9", em: 0.56, tones: {
    blue: { line: "#cbd5e1", fill: "#ffffff", text: "#111827" },
    amber: { line: "#e9c46a", fill: "#fff8e1", text: "#5b4300" },
    green: { line: "#86c79a", fill: "#ecf8ef", text: "#14532d" },
    red: { line: "#f3a5a5", fill: "#fdf0f0", text: "#7f1d1d" } } },
};
export const FRAME_FILLS: string[] = Object.values(PALETTES).map((p) => p.frameFill); // lane panels, told apart from cards when a board becomes editable
// ponytail: module-level "current look", set before each synchronous drawing call; pass it explicitly if drawing ever goes async
let P: (typeof PALETTES)[Look] = PALETTES.sketch, crisp = false;
const useLook = (look: Look = "sketch") => { P = PALETTES[look]; crisp = look === "build"; };

// ---- styles: one page layout each ----
type Rect = { x: number; y: number; w: number; h: number }; // centre and size
const R = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
const row = (y: number, w: number, h: number, xs: number[]) => xs.map((x) => R(x, y, w, h));
// pick: when auto mode should choose it. guide: the slot map the AI is told. fill: items take the whole slot.
// frames: labelled panels behind the slots. spokes: arrows from slot 0 to every other item.
// lanes: slots that read in order; each new item gets an arrow from the one before it in its lane. numbered: a number badge on each item.
type Style = { name: string; pick: string; guide: string; slots: Rect[]; fill?: boolean; frames?: Rect[]; spokes?: boolean; lanes?: number[][]; numbered?: boolean; look?: Look; rows?: number[]; foot?: number; h?: number; paper?: string };
// h, paper: page height and colour when not the default
// rows: y of the section headings (labels) above each row of numbered cards; foot: footer baseline (default 592)
export const STYLES = {
  whiteboard: { name: "Whiteboard", pick: "system design: the parts of a system and how they talk", guide: "slots 0-2 top row left to right, 3-5 bottom row",
    slots: [...row(245, 280, 190, [140, 450, 760]), ...row(455, 280, 190, [140, 450, 760])] },
  pipeline: { name: "Pipeline", pick: "a process or data pipeline in two phases, plus where it shines and where it breaks",
    guide: 'labels (required) name the two lanes. Slots 0-3 first lane left to right, 4-7 second lane, as boxes with titles of 1 or 2 words (arrows between neighbours are drawn for you). Slot 8 a list of strengths (mark "check"), 9 a list of limits (mark "cross")',
    fill: true, look: "build", lanes: [[0, 1, 2, 3], [4, 5, 6, 7]], frames: [R(450, 220, 840, 120), R(450, 355, 840, 120)],
    slots: [...row(232, 150, 72, [135, 345, 555, 765]), ...row(367, 150, 72, [135, 345, 555, 765]), ...row(485, 400, 115, [235, 665])] },
  deepdive: { name: "Deep Dive", pick: "a concept or theory: why it works, before versus after",
    guide: 'labels (required) name two panels to compare. Slots 0-1 left panel, 2-3 right panel (each panel reads left to right; arrows are drawn for you), 4 a wide list of 3 key points (mark "roman")',
    fill: true, lanes: [[0, 1], [2, 3]], frames: [R(235, 255, 410, 190), R(665, 255, 410, 190)], slots: [...row(275, 160, 100, [135, 335, 565, 765]), R(450, 455, 840, 170)] },
  spotlight: { name: "Spotlight", pick: "quick facts, big numbers, one idea at a time; great for young kids",
    guide: "one big item per scene, and every step with an item opens a new scene. Use stat for a number, icon or box for an idea", fill: true, slots: [R(450, 370, 700, 330)] },
  mindmap: { name: "Mind Map", pick: "the types, parts or categories of one thing",
    guide: "slot 0 the central idea (box without icon), slots 1-5 the branches (box with icon and a short sub). Arrows from the centre are drawn for you",
    fill: true, spokes: true, slots: [R(450, 215, 280, 96), ...row(445, 150, 170, [110, 280, 450, 620, 790])] },
  roadmap: { name: "Roadmap", pick: "learning paths, plans, timelines and steps in order",
    guide: "slots 0-7 are the phases in order, 0-3 along the top and 4-7 back along the bottom; each a box with icon, title (the phase) and sub (what you do in it). Numbers and arrows are drawn for you; more phases continue on a new page",
    fill: true, numbered: true, lanes: [[0, 1, 2, 3, 4, 5, 6, 7]], slots: [...row(265, 180, 150, [135, 345, 555, 765]), ...row(465, 180, 150, [765, 555, 345, 135])] },
  toolbox: { name: "Toolbox", pick: "comparing tools, options or products, and when to use each",
    guide: "slots 0-3 are wide rows, one option each: a box with icon, title, sub (what it is) and tag (when to use it). More options continue on a new page",
    fill: true, slots: [205, 295, 385, 475].map((y) => R(450, y, 820, 80)) },
  versus: { name: "Versus", pick: "X versus Y comparisons", guide: "labels (required) name the two sides. Slots 0-2 left column top to bottom, 3-5 right column, each read top to bottom (arrows are drawn for you). The footer is the verdict",
    fill: true, lanes: [[0, 1, 2], [3, 4, 5]], frames: [R(235, 340, 410, 360), R(665, 340, 410, 360)], slots: [...[245, 345, 445].map((y) => R(235, y, 370, 70)), ...[245, 345, 445].map((y) => R(665, y, 370, 70))] },
  concepts: { name: "Concepts", pick: "an overview of a field as a few groups of key concepts, like 9 concepts of X in 3 groups",
    guide: 'labels (required) name the 3 rows, like "Knowledge · what the model can draw on". Header "accent": 1-3 words copied exactly from the title, drawn in colour. Add one box per step, in slot order, and explain that one concept in the say of its step (the camera zooms to it). Slots 0-2 first row, 3-5 second, 6-8 third; each a box with title (1-2 words), sub (a tagline of <= 26 chars), tag (two words joined by " / ", like "pick / order") and "anim", a small moving diagram (see ANIMATIONS); icon only when no anim fits. Cards are numbered for you',
    fill: true, look: "build", h: 1100, paper: "#f1efe9", rows: [160, 466, 772], foot: 1080, slots: [304, 610, 916].flatMap((y) => row(y, 260, 264, [170, 450, 730])) },
  cheatsheet: { name: "Cheat Sheet", pick: "a summary of several related ideas", guide: "6 panels: slots 0-2 top row, 3-5 bottom row; each a box with icon, title and a sub of one or two short sentences",
    fill: true, slots: [...row(255, 270, 180, [160, 450, 740]), ...row(450, 270, 180, [160, 450, 740])] },
} satisfies Record<string, Style>;
export type StyleId = keyof typeof STYLES;
export const isStyle = (v: unknown): v is StyleId => typeof v === "string" && Object.hasOwn(STYLES, v);

// ---- items ----
export const ICON_NAMES = ["house", "server", "database", "user", "phone", "cloud", "lock", "globe", "mail", "clock", "document", "search", "gear", "code", "robot", "chart"] as const;
type IconName = (typeof ICON_NAMES)[number];
const MARKS = ["num", "roman", "check", "cross", "dot"] as const;
type Mark = (typeof MARKS)[number];
export type Item =
  | { id: string; type: "box"; at: number; title: string; sub?: string; icon?: IconName; tag?: string; tone?: Tone; anim?: Anim }
  | { id: string; type: "log"; at: number; title: string; cells: string[] }
  | { id: string; type: "icon"; at: number; name: IconName; caption: string }
  | { id: string; type: "note"; at: number; lines: string[] }
  | { id: string; type: "list"; at: number; title?: string; points: string[]; mark: Mark }
  | { id: string; type: "stat"; at: number; value: string; label?: string; tone?: Tone }
  | { type: "link"; from: string; to: string; label?: string }
  | { type: "footer"; text: string };
export type Board = { style?: StyleId; title: string; subtitle: string; labels?: string[]; accent?: string; steps: { say: string; add: Item[] }[] };

// ---- hand-drawn pieces ----
// a line that bows slightly, like a quick hand stroke
const stroke = (x1: number, y1: number, x2: number, y2: number, bow = 2.5) => crisp ? `L${x2} ${y2}` : `Q${(x1 + x2) / 2 + (y1 === y2 ? 0 : bow)} ${(y1 + y2) / 2 + (y1 === y2 ? bow : 0)} ${x2} ${y2}`;
const rough = (w: number, h: number, r = 12) => {
  const x = w / 2, y = h / 2;
  if (crisp) return `M${-x + r} ${-y} H${x - r} Q${x} ${-y} ${x} ${-y + r} V${y - r} Q${x} ${y} ${x - r} ${y} H${-x + r} Q${-x} ${y} ${-x} ${y - r} V${-y + r} Q${-x} ${-y} ${-x + r} ${-y} Z`;
  return `M${-x + r} ${-y} ${stroke(-x + r, -y, x - r, -y, -3)} Q${x} ${-y} ${x} ${-y + r} ${stroke(x, -y + r, x, y - r)} Q${x} ${y} ${x - r} ${y + 1} ${stroke(x - r, y + 1, -x + r, y + 1, 3)} Q${-x} ${y} ${-x} ${y - r} ${stroke(-x, y - r, -x, -y + r, -2)} Q${-x} ${-y} ${-x + r + 3} ${-y - 1}`;
};
// written text; shrinks to fit width (P.em: average letter width in em for the look's font)
export const MONO_EM = 0.6;
const text = (value: string, x: number, y: number, size: number, color = P.ink, width = Infinity, left = false, mono = false): Icon => {
  const em = mono ? MONO_EM : P.em, s = Math.min(size, Math.floor(width / (Math.max(1, value.length) * em))), w = value.length * s * em;
  return at([{ d: `M${left ? 0 : -w / 2} 0 h${Math.max(1, w)}`, text: value, size: s, color, left, ...(mono && { mono }) }], x, y);
};
const wrap = (s: string, chars: number, max: number) => {
  const rows: string[] = [];
  for (const word of s.split(" ")) if (rows.length && `${rows[rows.length - 1]} ${word}`.length <= chars) rows[rows.length - 1] += ` ${word}`; else rows.push(word);
  if (rows.length > max && max > 0) rows[max - 1] += "…"; // show that something was cut
  return rows.slice(0, max);
};
const shape = (x: number, y: number, ...parts: Part[]) => at(parts, x, y);
const underline = (x1: number, x2: number, y: number, color: string) => shape(0, 0, { d: `M${x1} ${y} ${stroke(x1, y, x2, y, -5)}`, color });
const ring = (cx: number, cy: number, rx: number, ry = rx) => `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0`;

// small pictures drawn around (0,0), about 185 x 145 (y from -88 to 57)
const LIGHT = "#dbe8fd", PAPER = "#f6f8fb", SUN = "#fdf3c9";
const PICTURES: Record<IconName, Part[]> = {
  house: [
    { d: "M-92 -38 L-2 -88 L92 -38 Z", color: BLUE, fill: LIGHT },
    { d: "M-76 -38 L-76 52 L76 52 L76 -38", color: SLATE, fill: PAPER },
    { d: "M-17 52 L-17 -14 L17 -14 L17 52 Z", color: SLATE, fill: SUN },
    { d: "M-62 -22 h26 v24 h-26 Z M36 -22 h26 v24 h-26 Z", color: SLATE, fill: "#fff" },
    { d: "M-66 20 h30 v21 h-30 Z M-66 20 L-51 32 L-36 20", color: SLATE }],
  server: [
    { d: "M-62 -82 h124 v40 h-124 Z M-62 -34 h124 v40 h-124 Z M-62 14 h124 v40 h-124 Z", color: SLATE, fill: PAPER },
    { d: "M-46 -62 h44 M-46 -14 h44 M-46 34 h44", color: BLUE },
    { d: `${ring(40, -62, 5)} ${ring(40, -14, 5)} ${ring(40, 34, 5)}`, color: GREEN, fill: "#cdeab6" }],
  database: [
    { d: "M-62 -62 v100 a62 18 0 0 0 124 0 v-100", color: BLUE, fill: LIGHT },
    { d: ring(0, -62, 62, 18), color: BLUE, fill: "#eef5fe" },
    { d: "M-62 -12 a62 18 0 0 0 124 0", color: BLUE }],
  user: [
    { d: ring(0, -52, 28), color: SLATE, fill: SUN },
    { d: "M-58 52 q0 -64 58 -64 q58 0 58 64 Z", color: BLUE, fill: LIGHT }],
  phone: [
    { d: "M-36 -84 h72 q10 0 10 10 v128 q0 10 -10 10 h-72 q-10 0 -10 -10 v-128 q0 -10 10 -10 Z", color: SLATE, fill: PAPER },
    { d: "M-34 -66 h68 v98 h-68 Z", color: BLUE, fill: LIGHT },
    { d: ring(0, 46, 6), color: SLATE }],
  cloud: [{ d: "M-58 40 q-38 0 -34 -36 q5 -30 38 -26 q10 -42 56 -36 q42 6 42 42 q36 0 34 30 q-2 26 -30 26 Z", color: BLUE, fill: LIGHT }],
  lock: [
    { d: "M-32 -16 v-28 a32 32 0 0 1 64 0 v28", color: SLATE },
    { d: "M-54 -16 h108 v72 h-108 Z", color: BROWN, fill: SUN },
    { d: `${ring(0, 12, 9)} M0 21 v16`, color: BROWN }],
  globe: [
    { d: ring(0, -14, 62), color: BLUE, fill: LIGHT },
    { d: `M-62 -14 h124 M-54 -44 q54 14 108 0 M-54 16 q54 -14 108 0 ${ring(0, -14, 26, 62)}`, color: BLUE }],
  mail: [
    { d: "M-70 -54 h140 v96 h-140 Z", color: SLATE, fill: PAPER },
    { d: "M-70 -54 L0 4 L70 -54", color: RED }],
  clock: [
    { d: ring(0, -14, 64), color: SLATE, fill: PAPER },
    { d: "M0 -14 v-40 M0 -14 l30 18", color: NAVY },
    { d: "M0 -74 v8 M60 -14 h-8 M0 46 v-8 M-60 -14 h8", color: SLATE }],
  document: [
    { d: "M-48 -84 h66 l30 30 v108 h-96 Z", color: SLATE, fill: PAPER },
    { d: "M18 -84 v30 h30", color: SLATE },
    { d: "M-30 -30 h60 M-30 -6 h60 M-30 18 h40", color: BLUE }],
  search: [
    { d: ring(-14, -30, 42), color: BLUE, fill: LIGHT },
    { d: "M16 2 L58 46 M24 -6 L66 38 M58 46 L66 38", color: NAVY }],
  gear: [
    { d: Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a); return `M${40 * c} ${-15 + 40 * s} L${58 * c} ${-15 + 58 * s}`; }).join(" "), color: SLATE },
    { d: ring(0, -15, 42), color: SLATE, fill: PAPER },
    { d: ring(0, -15, 14), color: BLUE, fill: LIGHT }],
  code: [
    { d: "M-86 -84 h172 v136 h-172 Z", color: SLATE, fill: PAPER },
    { d: "M-86 -62 h172", color: SLATE },
    { d: "M-28 -40 L-54 -12 L-28 16 M28 -40 L54 -12 L28 16", color: BLUE },
    { d: "M12 -48 L-12 24", color: RED }],
  robot: [
    { d: `M0 -60 v-18 ${ring(0, -84, 6)}`, color: SLATE },
    { d: "M-56 -60 h112 v86 h-112 Z", color: BLUE, fill: LIGHT },
    { d: `${ring(-24, -26, 10)} ${ring(24, -26, 10)}`, color: NAVY, fill: NAVY },
    { d: "M-22 6 h44 M-56 -34 h-12 v24 h12 M56 -34 h12 v24 h-12", color: SLATE }],
  chart: [
    { d: "M-60 52 v-50 h28 v50 M-20 52 v-90 h28 v90 M20 52 v-70 h28 v70", color: BLUE, fill: LIGHT },
    { d: "M-80 -84 v136 h164", color: SLATE },
    { d: "M-50 -24 L-6 -62 L34 -44 L72 -82", color: RED }],
};
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi"];

// picture whose height is ph, centred on (x, y)
const picture = (name: IconName, x: number, y: number, ph: number) => { const s = ph / 145; return at(PICTURES[name], x, y + 15.5 * s, s); };

function box(item: Extract<Item, { type: "box" }>, { x, y, w, h }: Rect): Icon[] {
  const c = P.tones[item.tone ?? "blue"], top = y - h / 2, left = x - w / 2;
  const out = [shape(x, y, { d: rough(w, h, Math.min(12, h / 5)), color: c.line, fill: c.fill })];
  const notes = (from: number, step: number, size: number, tx: number, width: number, centre = false) =>
    wrap(item.sub ?? "", Math.floor(width / (size * P.em * 1.05)), Math.max(0, Math.floor((y + h / 2 - 8 - from) / step) + 1))
      .forEach((r, i) => out.push(text(r, tx, from + i * step, size, c.text, width, !centre)));
  if (item.icon && w >= 2.2 * h && w >= 300) { // wide row: picture on the left, text beside it
    const t = h - 14, tx = left + t + 22, tw = w - t - 40;
    out.push(picture(item.icon, left + 7 + t / 2, y, t * 0.85), text(item.title, tx, y - (item.sub || item.tag ? h * 0.1 : -h * 0.1), Math.min(34, h * 0.36), c.text, tw, true));
    if (item.sub) out.push(text(item.sub, tx, y + h * 0.17, Math.min(24, h * 0.26), c.text, tw, true));
    if (item.tag) out.push(text(`Use for: ${item.tag}`, tx, y + h * 0.4, Math.min(21, h * 0.22), BROWN, tw, true));
  } else if (item.icon && h >= 150 && w < 1.4 * h) { // tall card: picture on top
    const ph = Math.min(h * 0.38, w * 0.7), ty = top + ph + 34;
    out.push(picture(item.icon, x, top + 10 + ph / 2, ph), text(item.title, x, ty, Math.min(30, w * 0.2), c.text, w - 16));
    notes(ty + 22, 20, 19, x, w - 12, true);
  } else if (item.icon && h >= 110) { // panel: small picture beside the title, notes underneath
    const ph = Math.min(64, h * 0.36), tx = left + 26 + ph * 1.3;
    out.push(picture(item.icon, left + 14 + ph * 0.65, top + 12 + ph / 2, ph), text(item.title, tx, top + 22 + ph / 2, Math.min(30, h * 0.3), c.text, x + w / 2 - tx - 12, true));
    notes(top + ph + 44, 25, 22, left + 16, w - 32);
  } else { // plain: centred title and sub (grow on big slots)
    const ts = Math.min(Math.max(36, h * 0.22), 80, h * 0.42), ss = Math.min(Math.max(27, h * 0.09), h * 0.3), sub = item.sub ?? "";
    const oneLine = sub.length * ss * P.em <= (w - 16) * 1.25, s2 = Math.min(ss, 22), rows = Math.floor((h * 0.36 - 6) / (s2 * 1.1)) + 1;
    if (!sub || oneLine || rows < 2) { // title with a one-line sub (shrunk to fit if needed)
      out.push(text(item.title, x, sub ? y - h * 0.07 : y + ts * 0.3, ts, c.text, w - 20));
      if (sub) out.push(text(sub, x, y + h * 0.27, ss, c.text, w - 16));
    } else { // long sub: wrap it under a raised title
      out.push(text(item.title, x, y - h * 0.12, ts, c.text, w - 20));
      notes(y + h * 0.14, s2 * 1.1, s2, x, w - 16, true);
    }
  }
  return out;
}

// poster heading (rows styles): the title with its last words in colour, a typewriter subtitle
function heading(title: string, accent: string, subtitle: string): Icon[] {
  if (accent && !title.toLowerCase().includes(accent.toLowerCase())) accent = accent.split(" ").at(-1)!; // models paraphrase: colour its last word
  const s = Math.min(54, Math.floor((W - 80) / (title.length * P.em))), at = accent ? title.toLowerCase().indexOf(accent.toLowerCase()) : -1;
  const parts = at < 0 ? [[title, P.ink]] : [[title.slice(0, at), P.ink], [title.slice(at, at + accent.length), "#4c8b57"], [title.slice(at + accent.length), P.ink]];
  let x = 40;
  const words = parts.filter(([t]) => t).map(([t, color]) => { const icon = text(t, x, 70, s, color, Infinity, true); x += t.length * s * P.em; return icon; });
  return [...words,
    text(subtitle, 40, 108, 15, P.ink, W - 80, true, true)];
}

// a numbered concept card (rows styles): title and number, a tagline in the row's colour, a picture, a "• TAG ↗" foot
const ROWS = ["#6d5bd0", "#c8692f", "#4c8b57"];
function card(item: Extract<Item, { type: "box" }>, { x, y, w, h }: Rect, n: number, color: string): Icon[] {
  const top = y - h / 2, left = x - w / 2, right = x + w / 2, bottom = y + h / 2;
  const out = [shape(x, y, { d: rough(w, h, 14), color: "#e6e1d6", fill: "#fbfaf7" }),
    text(item.title, left + 16, top + 30, 22, P.ink, w - 64, true), text(String(n).padStart(2, "0"), right - 32, top + 26, 12, P.muted, 24, true, true)];
  const subs = wrap(item.sub ?? "", Math.floor((w - 32) / (12 * MONO_EM)), 2), pt = top + 56 + 15 * subs.length; // a long tagline wraps, never shrinks
  subs.forEach((r, i) => out.push(text(r, left + 16, top + 50 + 15 * i, 12, color, w - 32, true, true)));
  if (item.anim) { const l = left + 12, r = right - 12, b = bottom - 30; out.push(shape(0, 0, { d: `M${l} ${pt} H${r} V${b} H${l} Z`, anim: item.anim })); } // the engine animates it
  else if (item.icon) out.push(picture(item.icon, x, (pt + bottom - 26) / 2, Math.min(120, bottom - 26 - pt)));
  if (item.tag) out.push(text(`• ${item.tag.toUpperCase()}`, left + 16, bottom - 12, 11, "#52525b", w - 60, true, true), text("↗", right - 26, bottom - 12, 13, P.muted, 16, true));
  return out;
}

function list(item: Extract<Item, { type: "list" }>, { x, y, w, h }: Rect, start: number): Icon[] {
  const tone = item.mark === "check" ? P.tones.green : item.mark === "cross" ? P.tones.red : undefined, left = x - w / 2 + 16;
  const out: Icon[] = tone ? [shape(x, y, { d: rough(w, h, 10), color: tone.line, fill: tone.fill })] : [];
  let top = y - h / 2 + 8;
  if (item.title) { out.push(text(item.title, left, top + 22, 25, tone?.text ?? P.muted, w - 32, true)); top += 32; }
  const rowH = Math.min(48, (y + h / 2 - 6 - top) / item.points.length), size = Math.min(28, rowH * 0.66);
  item.points.forEach((p, i) => {
    const by = top + rowH * (i + 0.5) + size * 0.32, my = by - size * 0.32;
    out.push(item.mark === "check" ? shape(left + 10, my, { d: "M-9 0 l6 7 l12 -14", color: GREEN })
      : item.mark === "cross" ? shape(left + 10, my, { d: "M-7 -7 l14 14 M7 -7 l-14 14", color: RED })
      : item.mark === "dot" ? shape(left + 10, my, { d: ring(0, 0, 4), color: P.ink, fill: P.ink })
      : text(item.mark === "roman" ? `${ROMAN[i]}.` : `${start + i}.`, left, by, size, item.mark === "roman" ? BROWN : P.accent, 40, true),
      text(p, left + 40, by, size, P.ink, w - 72, true));
  });
  return out;
}

type Placed = Rect;
type Pt = [number, number];
// does the segment come within pad of the rect?
const near = ([x1, y1]: Pt, [x2, y2]: Pt, r: Rect, pad: number) => {
  for (let k = 0; k <= 30; k++) { const x = x1 + ((x2 - x1) * k) / 30, y = y1 + ((y2 - y1) * k) / 30; if (Math.abs(x - r.x) < r.w / 2 + pad && Math.abs(y - r.y) < r.h / 2 + pad) return true; }
  return false;
};
const clearOf = (pts: Pt[], obstacles: Rect[]) => pts.slice(1).every((q, i) => obstacles.every((r) => !near(pts[i], q, r, 5)));

// An arrow from card a to card b that goes around everything in `obstacles` (other cards, lane titles, earlier labels):
// the first clear route of straight, elbow, detour over or under the row, or entering b from the side.
// ponytail: fixed candidate routes, not a grid path-finder; add one if boards ever get dense enough to need it
function arrow(a: Placed, b: Placed, label: string | undefined, obstacles: Rect[]): { icons: Icon[]; label?: Rect } {
  const flat = Math.abs(a.y - b.y) < Math.min(a.h, b.h) / 2, dx = Math.sign(b.x - a.x) || 1, dy = Math.sign(b.y - a.y) || 1;
  const aEdge = (side: "x" | "y", s: number): Pt => side === "x" ? [a.x + (s * a.w) / 2 + s * 3, a.y] : [a.x, a.y + (s * a.h) / 2 + s * 5];
  const bEdge = (side: "x" | "y", s: number): Pt => side === "x" ? [b.x - (s * b.w) / 2 - s * 6, b.y] : [b.x, b.y - (s * b.h) / 2 - s * 7];
  const routes: Pt[][] = [];
  if (flat) {
    routes.push([aEdge("x", dx), bEdge("x", dx)]);
    for (const off of [16, 26, 36]) for (const s of [-1, 1]) { // over the top, then under the bottom
      const y = s < 0 ? Math.min(a.y - a.h / 2, b.y - b.h / 2) - off : Math.max(a.y + a.h / 2, b.y + b.h / 2) + off;
      routes.push([[a.x, a.y + (s * a.h) / 2], [a.x, y], [b.x, y], [b.x, b.y + (s * b.h) / 2 + s * 7]]);
    }
  } else {
    const [x1, y1] = aEdge("y", dy), yEnd = bEdge("y", dy)[1], ym = (y1 + yEnd) / 2;
    if (Math.abs(b.x - a.x) < Math.min(a.w, b.w) / 2) routes.push([[(a.x + b.x) / 2, y1], [(a.x + b.x) / 2, yEnd]]);
    for (const k of [0, 0.3, -0.3]) { const xd = b.x + dx * k * b.w; routes.push([[x1, y1], [x1, ym], [xd, ym], [xd, yEnd]]); }
    for (const s of [-dx, dx]) { const xs = b.x + s * (b.w / 2 + 18); routes.push([[x1, y1], [x1, ym], [xs, ym], [xs, b.y], [b.x + (s * b.w) / 2 + s * 6, b.y]]); }
    routes.push([[x1, y1], [b.x, yEnd]]);
  }
  const pts = routes.find((r) => clearOf(r, obstacles)) ?? routes[0];
  const [p, q] = pts.slice(-2), angle = Math.atan2(q[1] - p[1], q[0] - p[0]), [x2, y2] = q;
  const head = (side: number) => `M${x2} ${y2} L${x2 - 15 * Math.cos(angle + side)} ${y2 - 15 * Math.sin(angle + side)}`;
  const d = `M${pts[0][0]} ${pts[0][1]} ${pts.slice(1).map((t, i) => stroke(pts[i][0], pts[i][1], t[0], t[1], 3)).join(" ")} ${head(0.5)} ${head(-0.5)}`;
  const line = shape(0, 0, { d, color: P.arrow, flow: true });
  if (!label) return { icons: [line] };
  // label: beside a segment (middle first, then a third along), wherever it is clear of everything and of the arrow itself
  const heads = [0.5, -0.5].map((side) => [q, [x2 - 15 * Math.cos(angle + side), y2 - 15 * Math.sin(angle + side)]] as [Pt, Pt]); // the arrowhead is in the way too
  const segs = pts.slice(1).map((t, i) => [pts[i], t] as [Pt, Pt]).sort((u, v) => Math.hypot(v[1][0] - v[0][0], v[1][1] - v[0][1]) - Math.hypot(u[1][0] - u[0][0], u[1][1] - u[0][1]));
  for (const size of crisp ? [25, 20] : [21, 18]) { // hand-drawn letters are wider: a smaller size keeps the same footprint
    const lw = Math.min(label.length * size * P.em, 160), lh = size + 2;
    for (const t of [0.5, 0.33, 0.67]) for (const [u, v] of segs) {
      const mx = u[0] + (v[0] - u[0]) * t, my = u[1] + (v[1] - u[1]) * t, horiz = Math.abs(v[1] - u[1]) < Math.abs(v[0] - u[0]);
      for (const r of horiz ? [R(mx, my - lh / 2 - 5, lw, lh), R(mx, my + lh / 2 + 5, lw, lh)] : [R(mx + lw / 2 + 10, my, lw, lh), R(mx - lw / 2 - 10, my, lw, lh)])
        if (obstacles.every((o) => !near([r.x - r.w / 2, r.y], [r.x + r.w / 2, r.y], o, r.h / 2 + 2)) && [...segs, ...heads].every(([a1, b1]) => !near(a1, b1, r, 2)))
          return { icons: [line, text(label, r.x, r.y + size * 0.35, size, P.ink, r.w)], label: r };
    }
  }
  return { icons: [line] }; // no room anywhere: the narration still says it
}

// natural size of each item; styles with fill: true stretch items to the whole slot instead
const SIZE = { box: [200, 120], log: [270, 130], icon: [190, 180], note: [250, 90], list: [270, 170], stat: [200, 110] };
// first: how many slots earlier pages had, so numbering continues across pages
// marks: things arrows must stay clear of besides cards (lane titles, arrow labels); atOf: the slot of each placed id
type Page = { shot: Shot; placed: Map<string, Placed>; used: Set<number>; num: number; hub?: string; bySlot: Map<number, string>; first: number; marks: Rect[]; atOf: Map<string, number> };

function draw(item: Item, page: Page, style: Style, marker: boolean): Icon[] {
  if (item.type === "footer") {
    const s = Math.min(29, Math.floor((W - 80) / (item.text.length * P.em))), bw = item.text.length * s * P.em;
    const fy = style.foot ?? 592;
    return [...(marker ? [shape(40 + bw / 2, fy - 9, { d: rough(bw + 16, 36, 8), color: "#f2d860", fill: "#fbefa6" })] : []), text(item.text, 40, fy, 29, P.ink, W - 80, true)];
  }
  if (item.type === "link") {
    const a = page.placed.get(item.from), b = page.placed.get(item.to);
    if (!a || !b) return [];
    const ends = [page.atOf.get(item.from), page.atOf.get(item.to)], [nw, nh] = [270, 180]; // empty slots: the biggest item that could land there
    const cards = style.slots.flatMap((slot, i) => ends.includes(i) ? [] : [page.placed.get(page.bySlot.get(i) ?? "") ?? (style.fill ? slot : R(slot.x, slot.y, Math.min(nw, slot.w), Math.min(nh, slot.h)))]);
    const { icons, label } = arrow(a, b, item.label, [...cards, ...page.marks]);
    if (label) page.marks.push(label);
    return icons;
  }
  const slot = style.slots[item.at], [nw, nh] = SIZE[item.type];
  const r = style.fill ? slot : R(slot.x, slot.y, Math.min(nw, slot.w), Math.min(nh, slot.h)), { x, y, w, h } = r;
  page.placed.set(item.id, r); page.atOf.set(item.id, item.at);
  if (style.rows && item.type === "box") return card(item, r, page.first + item.at + 1, ROWS[Math.floor(item.at / 3) % ROWS.length]);
  if (style.numbered) { // badge in the top-left corner: the item's place in the whole lesson
    const n = String(page.first + item.at + 1), bx = x - w / 2 + 4, by = y - h / 2 + 4;
    return [...drawSlot(item, r, page), shape(bx, by, { d: ring(0, 0, 15), color: BROWN, fill: SUN }), text(n, bx, by + 8, 22, BROWN, 26)];
  }
  return drawSlot(item, r, page);
}

function drawSlot(item: Exclude<Item, { type: "link" | "footer" }>, r: Rect, page: Page): Icon[] {
  const { x, y, w, h } = r;
  switch (item.type) {
    case "box": return box(item, r);
    case "list": {
      if (h < 100) return box({ id: item.id, type: "box", at: item.at, title: item.title ?? item.points[0], sub: item.points.slice(item.title ? 0 : 1).join(", ") }, r); // too small for rows
      const icons = list(item, r, page.num); if (item.mark === "num") page.num += item.points.length; return icons; }
    case "log": {
      const k = Math.min(1.4, h / 130), cw = (w - 44) / Math.max(1, item.cells.length);
      return [shape(x, y, { d: rough(w, h), color: P.tones.blue.line, fill: P.tones.blue.fill }), text(item.title, x, y - 22 * k, 36 * k, P.ink, w - 20),
        ...item.cells.flatMap((c, i) => { const cx = x - (w - 44) / 2 + cw * (i + 0.5); return [shape(cx, y + 24 * k, { d: rough(cw - 3, 42 * k, 5), color: P.tones.blue.line, fill: P.cell }), text(c, cx, y + 33 * k, 27 * k, P.ink, cw - 8)]; })];
    }
    case "icon": {
      const s = Math.min(w / 190, h / 180, 1.8);
      return [at(PICTURES[item.name], x, y, s), text(item.caption, x, y + 84 * s, 27 * Math.min(1.5, Math.max(0.8, s)), P.ink, w + 80)];
    }
    case "note": {
      const k = Math.min(1.8, Math.max(0.8, h / 90));
      return [...item.lines.map((l, i) => text(l, x, y - 14 * k + i * 36 * k, 31 * k, P.ink, w)), underline(x - w / 2 + 14, x + w / 2 - 14, y - 2 * k + (item.lines.length - 1) * 36 * k, RED)];
    }
    case "stat": {
      const c = P.tones[item.tone ?? "blue"], vs = Math.min(h * (item.label ? 0.5 : 0.65), 160);
      return [shape(x, y, { d: rough(w, h, 12), color: c.line, fill: c.fill }), text(item.value, x, y + vs * 0.32 - (item.label ? h * 0.1 : 0), vs, c.text, w - 24),
        ...(item.label ? [text(item.label, x, y + h * 0.36, Math.min(Math.max(22, h * 0.1), h * 0.22), c.text, w - 20)] : [])];
    }
  }
}

const frame = (r: Rect, label?: string): Icon[] => [shape(r.x, r.y, { d: rough(r.w, r.h, 14), color: P.frameLine, fill: P.frameFill }),
  ...(label ? [text(label.toUpperCase(), r.x - r.w / 2 + 16, r.y - r.h / 2 + 24, 22, P.label, r.w - 32, true)] : [])];
// where a frame's title sits, so arrows keep clear of it
const frameTitle = (r: Rect, label: string) => { const w = Math.min(label.length * 22 * P.em, r.w - 32); return R(r.x - r.w / 2 + 16 + w / 2, r.y - r.h / 2 + 16, w, 24); };

// ---- checking AI output ----
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const clip = (v: unknown, max: number) => {
  let s = typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim() : "";
  if (s.length > max) { s = s.slice(0, max); const cut = s.lastIndexOf(" "); if (cut > max / 2) s = s.slice(0, cut); } // stop at a whole word
  return /^[.…\s_-]*$/.test(s) ? "" : s; // "..." and similar filler counts as empty
};
const idOf = (v: unknown) => (typeof v === "string" ? v.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 20) : "");
const many = (v: unknown, count: number, max: number) => (Array.isArray(v) ? v.slice(0, count).map((x) => clip(x, max)).filter(Boolean) : []);
const isIcon = (v: unknown): v is IconName => ICON_NAMES.includes(v as IconName);
const isTone = (v: unknown): v is Tone => typeof v === "string" && Object.hasOwn(TONES, v);
const SLOT_TYPES = new Set(["box", "log", "icon", "house", "note", "list", "stat"]);
// split a step into sentences so each gets its own caption and pause
const sentences = (s: string) => s.split(/(?<=[.!?])\s+/).reduce<string[]>((out, x) => (out.length && x.length < 14 ? (out[out.length - 1] += ` ${x}`) : out.push(x), out), []).slice(0, 4);

// used: taken slots on this page (absent when only re-checking items sent back by a client)
type Ctx = { slots: number; used?: Set<number>; ids: Set<string>; here: Set<string>; links: Set<string>; footer: boolean };

// the asked-for slot ([col,row] is accepted for the 3-column whiteboard) if free, else the first free one; null when full
function slotFor(v: unknown, ctx: Ctx): number | null {
  const want = Array.isArray(v) ? Number(v[0]) + 3 * Number(v[1]) : Number(v), ok = Number.isInteger(want) && want >= 0 && want < ctx.slots;
  if (!ctx.used) return ok ? want : 0;
  if (ok && !ctx.used.has(want)) return want;
  for (let i = 0; i < ctx.slots; i++) if (!ctx.used.has(i)) return i;
  return null;
}

export function cleanItem(raw: unknown, ctx: Ctx): Item | null {
  const r = obj(raw), type = r.type === "house" ? "icon" : r.type;
  if (type === "link") {
    const from = idOf(r.from), to = idOf(r.to), key = `${from}>${to}`, label = clip(r.label, 20);
    if (from === to || !ctx.here.has(from) || !ctx.here.has(to) || ctx.links.has(key)) return null;
    ctx.links.add(key);
    return { type, from, to, ...(label && { label }) };
  }
  if (type === "footer") {
    const text = clip(r.text, 90);
    if (!text || ctx.footer) return null;
    ctx.footer = true;
    return { type, text };
  }
  const id = idOf(r.id);
  if (!SLOT_TYPES.has(type as string) || !id || ctx.ids.has(id)) return null;
  const at = slotFor(r.at, ctx);
  if (at === null) return null;
  const tone = isTone(r.tone) ? r.tone : undefined;
  let item: Item | null = null;
  if (type === "box" || (type === "icon" && !isIcon(r.name))) { // unknown picture: fall back to a labelled box
    const title = clip(r.title ?? r.caption ?? r.name, 24), sub = clip(r.sub, 70), tag = clip(r.tag, 24), icon = isIcon(r.icon) ? r.icon : undefined, anim = cleanAnim(r.anim);
    if (title) item = { id, type: "box", at, title, ...(sub && { sub }), ...(icon && { icon }), ...(tag && { tag }), ...(tone && { tone }), ...(anim && { anim }) };
  } else if (type === "log") {
    const title = clip(r.title, 18);
    if (title) item = { id, type, at, title, cells: many(r.cells, 6, 4) };
  } else if (type === "icon") {
    item = { id, type, at, name: r.name as IconName, caption: clip(r.caption, 24) };
  } else if (type === "note") {
    const lines = many(r.lines, 3, 22);
    if (lines.length) item = { id, type, at, lines };
  } else if (type === "list") {
    const points = many(r.points ?? r.items, 6, 44), title = clip(r.title, 28), mark = MARKS.includes(r.mark as Mark) ? (r.mark as Mark) : "dot";
    if (points.length) item = { id, type, at, points, mark, ...(title && { title }) };
  } else if (type === "stat") {
    const value = clip(r.value, 8), label = clip(r.label, 24);
    if (value) item = { id, type, at, value, ...(label && { label }), ...(tone && { tone }) };
  }
  if (!item) return null;
  ctx.ids.add(id); ctx.here.add(id); ctx.used?.add(at);
  return item;
}

// A lesson that grows one step at a time, so drawing can start before the AI has finished.
// Pages are pushed into `shots` as they open: a full page continues on a new one (up to 5).
// keep: ids from the previous version that stay where they were (follow-up edits); they are drawn first.
// force: the style the user picked, which wins over the one the AI wrote.
// maxSteps: the length the learner chose; models sometimes write more than asked.
export function startBoard(header: unknown, previous: Item[] = [], shots: Shot[] = [], force?: StyleId, maxSteps = 12) {
  const hd = obj(header), h = obj(hd.board), id: StyleId = force ?? (isStyle(h.style) ? h.style : "whiteboard"), style: Style = STYLES[id];
  const title = clip(h.title, 40) || style.name, subtitle = clip(h.subtitle, 70), labels = many(h.labels, 3, 44), accent = clip(h.accent, 30);
  const kept = hd.keep ?? h.keep, keep = new Set(Array.isArray(kept) ? kept.map(idOf) : []); // models sometimes nest keep inside board
  const ctx: Ctx = { slots: style.slots.length, ids: new Set(), here: new Set(), links: new Set(), footer: false };
  const items: Item[] = [];
  let pages = 0, steps = 0, talks = 0;
  const open = (): Page => {
    pages++; useLook(style.look);
    const name = pages > 1 ? `${title} (${pages})` : title;
    const head = style.rows ? heading(name, accent, subtitle) : [text(name, 40, 66, 52, P.ink, W - 80, true), text(subtitle, 40, 106, 29, P.ink, W - 80, true), underline(40, 430, 138, P.accent)];
    const shot: Shot = { chapter: pages, title, angle: style.name, tilt: 0, close: 0, board: true, look: style.look, lines: [], ...(style.h && { h: style.h }), ...(style.paper && { paper: style.paper }), icons: [
      ...head,
      ...(style.frames ?? []).flatMap((r, i) => frame(r, labels[i])),
      ...(style.rows ?? []).flatMap((y, i) => labels[i] ? [shape(46, y - 5, { d: ring(0, 0, 4), color: ROWS[i % ROWS.length], fill: ROWS[i % ROWS.length] }), text(labels[i].toUpperCase(), 58, y, 13, "#3f3f46", W - 100, true, true)] : [])] };
    shots.push(shot);
    ctx.used = new Set(); ctx.here = new Set();
    const marks = (style.frames ?? []).flatMap((r, i) => labels[i] ? [frameTitle(r, labels[i])] : []);
    return { shot, placed: new Map(), used: ctx.used, num: 1, bySlot: new Map(), first: (pages - 1) * style.slots.length, marks, atOf: new Map() };
  };
  let page = open();
  const put = (raw: unknown): Icon[] => {
    useLook(style.look);
    const item = cleanItem(raw, ctx);
    if (!item) return [];
    if (item.type !== "footer") items.push(item);
    const icons = draw(item, page, style, id !== "whiteboard");
    if ("at" in item) {
      page.bySlot.set(item.at, item.id);
      const lane = style.lanes?.find((l) => l.includes(item.at)), before = lane && page.bySlot.get(lane[lane.indexOf(item.at) - 1]);
      if (style.spokes && item.at === 0) page.hub = item.id;
      const from = style.spokes ? (item.at ? page.hub : undefined) : before;
      if (from) icons.unshift(...put({ type: "link", from, to: item.id })); // the arrow first, then the card
    }
    return icons;
  };
  page.shot.icons.push(...previous.filter((i) => i.type === "link" || (i.type !== "footer" && keep.has(i.id))).flatMap(put));
  let focus: { x: number; y: number; w: number; h: number } | undefined; // top-left box of what the latest drawing step added
  const api = {
    shots, items, style: id,
    get steps() { return steps; },
    // where the camera should look while this step is explained (undefined: the whole page)
    get focus() { return focus; },
    // one checked step; false when nothing usable came in
    add(step: unknown) {
      let s = obj(step);
      if (!s.say && s.type) s = { say: s.type === "footer" ? s.text : s.type === "link" ? `${idOf(s.from)} to ${idOf(s.to)}.` : s.title ?? s.caption, add: [s] }; // a bare item becomes its own step
      const say = clip(s.say, 320), raw = Array.isArray(s.add) ? s.add.slice(0, 4) : [];
      if (!say || (raw.length ? steps : talks) >= maxSteps) return false; // words-only steps have their own budget, so they never crowd out drawing
      if (raw.length) steps++; else talks++;
      const need = raw.filter((r) => SLOT_TYPES.has(obj(r).type as string)).length;
      if (need && need > style.slots.length - page.used.size && page.used.size && pages < 5) page = open();
      const drawn = raw.flatMap(put);
      const boxes = raw.flatMap((r) => { const b = page.placed.get(idOf(obj(r).id)); return b && page.bySlot.get(page.atOf.get(idOf(obj(r).id)) ?? -1) ? [b] : []; });
      if (boxes.length) {
        const x1 = Math.min(...boxes.map((b) => b.x - b.w / 2)), y1 = Math.min(...boxes.map((b) => b.y - b.h / 2));
        focus = { x: x1, y: y1, w: Math.max(...boxes.map((b) => b.x + b.w / 2)) - x1, h: Math.max(...boxes.map((b) => b.y + b.h / 2)) - y1 };
      } else if (raw.some((r) => obj(r).type === "footer")) focus = undefined; // the closing line: show the whole page
      sentences(say).forEach((text, i) => page.shot.lines.push({ who: "teller", text, ...(i === 0 && { draw: drawn }) }));
      return true;
    },
  };
  if (hd.say) api.add(hd); // models sometimes put the first step on the header line
  return api;
}
// models sometimes run the JSON objects together on one line: end a line after every top-level object (strings are skipped)
export function liner() {
  let depth = 0, str = false, esc = false;
  return (text: string) => {
    let out = "";
    for (const ch of text) {
      out += ch;
      if (str) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') str = false; }
      else if (ch === '"') str = true;
      else if (ch === "{") depth++;
      else if (ch === "}" && depth > 0 && --depth === 0) out += "\n";
    }
    return out;
  };
}
export type BoardPage = ReturnType<typeof startBoard>;

// items a client sent back for a follow-up edit: re-checked from scratch before they reach the prompt
export function cleanItems(raw: unknown): Item[] {
  const ids = new Set<string>(), ctx: Ctx = { slots: 12, ids, here: ids, links: new Set(), footer: true };
  return (Array.isArray(raw) ? raw.slice(0, 40) : []).map((i) => cleanItem(i, ctx)).filter((i): i is Item => !!i);
}

export function playBoard(board: Board): BoardPage {
  const page = startBoard({ board }, [], [], board.style);
  board.steps.forEach((s) => page.add(s));
  return page;
}

export const KAFKA: Board = {
  title: "Kafka — a durable event stream",
  subtitle: "Think of a post office that keeps a copy of every letter.",
  steps: [
    { say: "Imagine a post office that never throws a copy away.", add: [{ id: "post", type: "icon", name: "house", at: 3, caption: "Post office analogy" }] },
    { say: "The order service is the producer. It writes events.", add: [{ id: "producer", type: "box", at: 0, title: "Producer", sub: "Order service" }] },
    { say: "It publishes them to the Kafka broker, in order: 0, 1, 2, 3.", add: [{ id: "broker", type: "log", at: 1, title: "Kafka broker", cells: ["0", "1", "2", "3"] }, { type: "link", from: "producer", to: "broker", label: "publish" }] },
    { say: "The notification service is a consumer. It polls when it is ready.", add: [{ id: "consumer", type: "box", at: 2, title: "Consumer", sub: "Notification" }, { type: "link", from: "broker", to: "consumer", label: "poll" }] },
    { say: "Events stay in a retained log, so they can be replayed from any offset.", add: [{ id: "log", type: "box", at: 4, title: "Retained log", sub: "Replay from an offset", tone: "amber" }, { type: "link", from: "broker", to: "log" }] },
    { say: "So a consumer can go offline, come back and catch up.", add: [{ id: "tip", type: "note", at: 5, lines: ["Consumers can be", "offline and catch up!"] }] },
    { say: "That is why Kafka is called a durable event stream.", add: [{ type: "footer", text: "Key idea: storage and consumption are independent." }] },
  ],
};
