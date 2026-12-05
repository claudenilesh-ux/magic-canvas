// Turns the LLM's chapter JSON into camera shots. The model only picks a template and writes text;
// all layout happens here, and anything it sends is checked and clipped before drawing.
import { ICONS, at, type Icon, type Line, type Shot, type Who } from "./story";
import { arrow, box, code, db, shot } from "./lessons";

const BLUE = "#cfe8fb", YELLOW = "#ffe58a", GREEN = "#cdeab6", GREY = "#e2e2e2";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const str = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);
const strs = (v: unknown, count: number, max: number) => list(v, count).map((x) => str(x, max)).filter(Boolean);
const nums = (v: unknown) => list(v, 12).filter((x): x is number => Number.isInteger(x));
const fit = (text: string, width: number, size = 28) => Math.min(size, Math.floor(width / (Math.max(1, text.length) * 0.5)));
const cell = (x: number, y: number, w: number, h: number, text: string, fill = BLUE) => box(x, y, w, h, text, fill, fit(text, w - 10));

function diagram(d: Obj): Icon[] {
  const items = strs(d.items, 9, 14), hi = nums(d.highlight), dim = nums(d.dim);
  const fill = (i: number) => (hi.includes(i) ? YELLOW : dim.includes(i) ? GREY : BLUE);
  switch (d.type) {
    case "array": {
      const w = Math.min(86, 780 / Math.max(1, items.length)), x = (i: number) => 450 + (i - (items.length - 1) / 2) * w;
      const pointers = list(d.pointers, 3).map(obj).filter((p) => Number.isInteger(p.index) && (p.index as number) >= 0 && (p.index as number) < items.length);
      return [...items.flatMap((t, i) => cell(x(i), 430, w - 8, 70, t.slice(0, 6), fill(i))),
        ...pointers.flatMap((p) => { const px = x(p.index as number); return [arrow(px, 545, px, 475, "#c2552d"), code(str(p.label, 8), px - str(p.label, 8).length * 6, 575)]; })];
    }
    case "stack":
      return items.slice(0, 5).flatMap((t, i) => cell(450, 615 - i * 52, 240, 46, t, fill(i)));
    case "flow": {
      const nodes = items.slice(0, 4), gap = 600 / Math.max(1, nodes.length), x = (i: number) => 450 + (i - (nodes.length - 1) / 2) * gap;
      return nodes.flatMap((t, i) => [...cell(x(i), 470, gap - 34, 70, t, fill(i)), ...(i ? [arrow(x(i - 1) + gap / 2 - 17, 470, x(i) - gap / 2 + 17, 470)] : [])]);
    }
    case "hub": {
      const kids = strs(d.children, 4, 14), gap = 600 / Math.max(1, kids.length), x = (i: number) => 450 + (i - (kids.length - 1) / 2) * gap;
      return [...cell(450, 415, 240, 60, str(d.center, 18), GREEN), ...kids.flatMap((t, i) => [arrow(450, 447, x(i), 538), ...(d.storage === true ? db(x(i), 595, t.slice(0, 9)) : cell(x(i), 575, gap - 20, 64, t))])];
    }
    case "tree": {
      const nodes = strs(d.items, 7, 5);
      const pos = (i: number) => { const level = Math.floor(Math.log2(i + 1)), count = 2 ** level; return { x: 150 + (600 * (i + 1 - count + 0.5)) / count, y: 400 + level * 100 }; };
      return nodes.flatMap((t, i) => { const p = pos(i), up = pos((i - 1) >> 1); return [...(i ? [arrow(up.x, up.y + 28, p.x, p.y - 28)] : []), ...cell(p.x, p.y, 76, 52, t, fill(i))]; });
    }
    case "notes": {
      const points = strs(d.items, 5, 38);
      return [...box(450, 495, 540, 40 + points.length * 46, "", "#fff"), ...points.map((t, i) => code(t, 220, 505 - (points.length - 1) * 23 + i * 46))];
    }
    case "scene": { // picture for school kids: repeat a name to show a quantity
      const names = strs(d.items, 6, 10).filter((n): n is keyof typeof ICONS => Object.hasOwn(ICONS, n));
      const gap = 600 / Math.max(1, names.length);
      return names.map((n, i) => at(ICONS[n], 450 + (i - (names.length - 1) / 2) * gap, ["sun", "cloud", "rain", "heart", "flower"].includes(n) ? 450 : 600, names.length > 4 ? 0.65 : 0.9));
    }
    default:
      return [];
  }
}

export function parseChapter(raw: unknown, chapter: number): Shot | null {
  const c = obj(raw);
  const lines: Line[] = list(c.lines, 3).map(obj).flatMap((l) => {
    const text = str(l.text, 90), who: Who = l.who === "bruno" || l.who === "mimi" ? l.who : "teller";
    return text ? [{ who, text }] : [];
  });
  if (!lines.length) return null;
  return shot(chapter, str(c.title, 28) || "Next idea", "AI lesson", diagram(obj(c.diagram)), lines, chapter % 2 ? 0.015 : -0.015);
}
