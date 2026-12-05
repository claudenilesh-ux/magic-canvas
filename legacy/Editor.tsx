"use client";
// Our whiteboard editor: toolbar, properties panel, and mouse/keyboard handling around the elements in draw.ts.
import { useEffect, useRef, useState } from "react";
import { DEFAULT, FILLS, STROKES, drawEl, fitPoints, isLine, measureText, move, newId, pick, resize, shiftEnds, tieAt, type El, type Font, type Kind, type Pt, type Style } from "./draw";

type Tool = "hand" | "select" | Exclude<Kind, "path"> | "eraser";
type View = { x: number; y: number; z: number }; // world point at the screen's top-left, and zoom
type Drag =
  | { kind: "pan"; sx: number; sy: number; view: View }
  | { kind: "move"; start: Pt; orig: El[]; tied: El[] }
  | { kind: "resize"; corner: number; orig: El }
  | { kind: "create"; id: string; start: Pt }
  | { kind: "erase" }
  | { kind: "marquee"; start: Pt; now: Pt };
type Editing = { id: string; cell?: [number, number] };

// icons drawn on a 24x24 grid
const TOOLS: { id: Tool; key?: string; title: string; d: string }[] = [
  { id: "hand", key: "h", title: "Hand (pan)", d: "M8 13V5.5a1.5 1.5 0 0 1 3 0V11 M11 11V4a1.5 1.5 0 0 1 3 0v7 M14 11V5.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.8L3.2 13a1.5 1.5 0 0 1 2.6-1.5L8 14" },
  { id: "select", key: "1", title: "Select", d: "M6 3l12 9-5.5 1.2L9.5 19z" },
  { id: "rect", key: "2", title: "Rectangle", d: "M6 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" },
  { id: "diamond", key: "3", title: "Diamond", d: "M12 3l9 9-9 9-9-9z" },
  { id: "ellipse", key: "4", title: "Ellipse", d: "M12 3.5a8.5 8.5 0 1 0 0.01 0z" },
  { id: "arrow", key: "5", title: "Arrow", d: "M4 12h15 M14 7l5 5-5 5" },
  { id: "line", key: "6", title: "Line", d: "M4 12h16" },
  { id: "draw", key: "7", title: "Draw", d: "M4 20l4-1L19 8l-3-3L5 16z M14 7l3 3" },
  { id: "text", key: "8", title: "Text", d: "M5 6V5h14v1 M12 5v14 M9 19h6" },
  { id: "table", key: "9", title: "Table", d: "M4 5h16v14H4z M4 10h16 M4 15h16 M10 5v14 M15 5v14" },
  { id: "note", key: "n", title: "Sticky note", d: "M5 4h10l4 4v12H5z M15 4v4h4 M8 12h8 M8 16h5" },
  { id: "eraser", key: "0", title: "Eraser", d: "M4 15l8.5-8.5 6 6L12 19H8z M10 19h10" },
];
const SHAPES = new Set<Tool>(["rect", "diamond", "ellipse", "arrow", "line", "draw", "text", "table", "note"]);
const RED = "#e8615c";

export default function Editor({ initial, storageKey, fonts, onClose, onAsk }: { initial: El[]; storageKey: string; fonts: Record<Font, string>; onClose: () => void; onAsk: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [els, setEls] = useState<El[]>(initial);
  const [sel, setSel] = useState<string[]>([]);
  const [tool, setTool] = useState<Tool>("select");
  const [locked, setLocked] = useState(false);
  const [style, setStyle] = useState<Style>(DEFAULT);
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const [editing, setEditing] = useState<Editing>();
  const [draft, setDraft] = useState("");
  const [marquee, setMarquee] = useState<[Pt, Pt]>();
  const drag = useRef<Drag | undefined>(undefined);
  const past = useRef<El[][]>([]), future = useRef<El[][]>([]);
  const elsRef = useRef(els);
  elsRef.current = els;

  // undo history: call before a change you want to be able to take back
  const remember = () => { past.current.push(elsRef.current); future.current = []; if (past.current.length > 100) past.current.shift(); };
  const undo = () => { const prev = past.current.pop(); if (prev) { future.current.push(elsRef.current); setEls(prev); setSel([]); } };
  const redo = () => { const next = future.current.pop(); if (next) { past.current.push(elsRef.current); setEls(next); setSel([]); } };

  const toWorld = (sx: number, sy: number): Pt => [view.x + sx / view.z, view.y + sy / view.z];
  const selected = els.filter((e) => sel.includes(e.id));
  const withGroup = (e: El) => (e.group ? els.filter((o) => o.group === e.group).map((o) => o.id) : [e.id]);

  // fit what is on the board into the window, once
  useEffect(() => {
    const c = canvasRef.current!, w = c.clientWidth, h = c.clientHeight;
    if (!initial.length) return;
    const x1 = Math.min(...initial.map((e) => e.x)), y1 = Math.min(...initial.map((e) => e.y));
    const x2 = Math.max(...initial.map((e) => e.x + e.w)), y2 = Math.max(...initial.map((e) => e.y + e.h));
    const side = w > 1000 ? 260 : 0, z = Math.min(1.5, (w - side - 60) / (x2 - x1 || 1), (h - 180) / (y2 - y1 || 1)); // room for the panel only on wide screens
    setView({ z, x: (x1 + x2) / 2 - (w + side) / 2 / z, y: (y1 + y2) / 2 - (h + 20) / 2 / z });
  }, [initial]);

  useEffect(() => { (document.activeElement as HTMLElement | null)?.blur?.(); }, []);
  useEffect(() => { if (tool !== "select") setSel([]); }, [tool]); // picking another tool lets go of the selection (and its panel) // keys belong to the board now, not a control left focused behind it
  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify(els)); } catch {} }, [els, storageKey]); // keep the work across reloads and reopenings

  // draw the board
  useEffect(() => {
    const c = canvasRef.current!, dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h);
    let gap = 20 * view.z; while (gap < 12) gap *= 2; // dotted paper, never denser than 12px
    ctx.fillStyle = "#d0d4da";
    for (let x = (-view.x * view.z) % gap; x < w; x += gap) for (let y = (-view.y * view.z) % gap; y < h; y += gap) ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
    ctx.setTransform(dpr * view.z, 0, 0, dpr * view.z, -view.x * view.z * dpr, -view.y * view.z * dpr);
    for (const e of els) if (!(editing?.id === e.id && !editing.cell && e.type === "text")) drawEl(ctx, e, fonts);
    ctx.setLineDash([]); ctx.strokeStyle = "#6965db"; ctx.lineWidth = 1 / view.z;
    for (const e of selected) ctx.strokeRect(Math.min(e.x, e.x + e.w) - 4 / view.z, Math.min(e.y, e.y + e.h) - 4 / view.z, Math.abs(e.w) + 8 / view.z, Math.abs(e.h) + 8 / view.z);
    if (selected.length === 1) for (const [hx, hy] of corners(selected[0])) { ctx.fillStyle = "#fff"; ctx.fillRect(hx - 4 / view.z, hy - 4 / view.z, 8 / view.z, 8 / view.z); ctx.strokeRect(hx - 4 / view.z, hy - 4 / view.z, 8 / view.z, 8 / view.z); }
    if (marquee) { const [[ax, ay], [bx, by]] = marquee; ctx.fillStyle = "rgba(105,101,219,0.08)"; ctx.fillRect(ax, ay, bx - ax, by - ay); ctx.strokeRect(ax, ay, bx - ax, by - ay); }
  });

  const corners = (e: El): Pt[] => { const x1 = Math.min(e.x, e.x + e.w) - 4 / view.z, y1 = Math.min(e.y, e.y + e.h) - 4 / view.z, x2 = Math.max(e.x, e.x + e.w) + 4 / view.z, y2 = Math.max(e.y, e.y + e.h) + 4 / view.z; return [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]; };

  const startEditing = (e: El, cell?: [number, number]) => { setEditing({ id: e.id, cell }); setDraft(cell ? e.cells![cell[0]][cell[1]] : e.text ?? ""); setSel([e.id]); };
  const finishEditing = () => {
    if (!editing) return;
    const { id, cell } = editing;
    setEls((all) => all.flatMap((e) => {
      if (e.id !== id) return [e];
      if (cell) return [{ ...e, cells: e.cells!.map((row, r) => row.map((v, c) => (r === cell[0] && c === cell[1] ? draft : v))) }];
      if (e.type === "text") return draft.trim() ? [measureText(canvasRef.current!.getContext("2d")!, { ...e, text: draft }, fonts)] : []; // empty text disappears
      return [{ ...e, text: draft }];
    }));
    setEditing(undefined);
  };

  function down(ev: React.PointerEvent) {
    ev.preventDefault(); // keep focus where it is: a text box opened by this click must keep it
    if (editing) finishEditing();
    (ev.target as Element).setPointerCapture(ev.pointerId);
    const p = toWorld(ev.nativeEvent.offsetX, ev.nativeEvent.offsetY);
    if (tool === "hand" || ev.button === 1) { drag.current = { kind: "pan", sx: ev.clientX, sy: ev.clientY, view }; return; }
    if (tool === "eraser") { remember(); drag.current = { kind: "erase" }; erase(p); return; }
    if (tool === "select") {
      const one = selected.length === 1 ? selected[0] : undefined, corner = one ? corners(one).findIndex(([hx, hy]) => Math.abs(hx - p[0]) < 8 / view.z && Math.abs(hy - p[1]) < 8 / view.z) : -1;
      if (one && corner >= 0) { remember(); drag.current = { kind: "resize", corner, orig: one }; return; }
      const under = pick(els, p, 6 / view.z);
      if (!under) { if (!ev.shiftKey) setSel([]); drag.current = { kind: "marquee", start: p, now: p }; return; }
      const ids = withGroup(under), next = ev.shiftKey ? (sel.includes(under.id) ? sel.filter((i) => !ids.includes(i)) : [...sel, ...ids]) : sel.includes(under.id) ? sel : ids;
      setSel(next); remember();
      drag.current = { kind: "move", start: p, orig: els.filter((e) => next.includes(e.id)), tied: els.filter((e) => !next.includes(e.id) && ((e.start && next.includes(e.start)) || (e.end && next.includes(e.end)))) };
      return;
    }
    // a drawing tool: make the element now, size it while dragging
    remember();
    const id = newId(), base: El = { ...style, id, type: tool as Kind, x: p[0], y: p[1], w: 0, h: 0, seed: Math.floor(Math.random() * 1e6) + 1 };
    if (tool === "text") { const e = { ...base, w: 10, h: 34, size: 28, font: "hand" as Font, text: "" }; setEls([...els, e]); startEditing(e); afterCreate(); return; }
    if (tool === "note") { const e = { ...base, x: p[0] - 100, y: p[1] - 80, w: 200, h: 160, fill: style.fill === "transparent" ? "#fff3a8" : style.fill, size: 22, font: "hand" as Font, text: "" }; setEls([...els, e]); startEditing(e); afterCreate(); return; }
    if (tool === "table") { const e = { ...base, w: 330, h: 150, cells: [["", "", ""], ["", "", ""], ["", "", ""]] }; setEls([...els, e]); setSel([id]); afterCreate(); return; }
    setEls([...els, { ...base, ...(isLine(base) && { points: [[0, 0], [0, 0]] as Pt[] }), ...(tool === "draw" && { points: [[0, 0]] as Pt[] }) }]);
    drag.current = { kind: "create", id, start: p };
  }

  function moveTo(ev: React.PointerEvent) {
    const d = drag.current; if (!d) return;
    const p = toWorld(ev.nativeEvent.offsetX, ev.nativeEvent.offsetY);
    if (d.kind === "pan") { setView({ ...d.view, x: d.view.x - (ev.clientX - d.sx) / view.z, y: d.view.y - (ev.clientY - d.sy) / view.z }); return; }
    if (d.kind === "erase") { erase(p); return; }
    if (d.kind === "marquee") { d.now = p; setMarquee([d.start, p]); return; }
    if (d.kind === "move") {
      const dx = p[0] - d.start[0], dy = p[1] - d.start[1], ids = d.orig.map((o) => o.id);
      setEls((all) => all.map((e) => {
        const o = d.orig.find((x) => x.id === e.id); if (o) return move(o, dx, dy);
        const t = d.tied.find((x) => x.id === e.id); return t ? shiftEnds(t, ids.includes(t.start ?? ""), ids.includes(t.end ?? ""), dx, dy) : e; // arrows follow their shapes
      }));
      return;
    }
    if (d.kind === "resize") {
      const o = d.orig, fixed: Pt = [d.corner === 1 || d.corner === 2 ? o.x : o.x + o.w, d.corner >= 2 ? o.y : o.y + o.h];
      const x = Math.min(fixed[0], p[0]), y = Math.min(fixed[1], p[1]);
      setEls((all) => all.map((e) => (e.id === o.id ? resize(o, x, y, Math.max(8, Math.abs(p[0] - fixed[0])), Math.max(8, Math.abs(p[1] - fixed[1]))) : e)));
      return;
    }
    const { id, start } = d;
    setEls((all) => all.map((e) => {
      if (e.id !== id) return e;
      if (e.type === "draw") return { ...e, points: [...e.points!, [p[0] - e.x, p[1] - e.y]] };
      if (isLine(e)) return { ...e, points: [[0, 0], [p[0] - start[0], p[1] - start[1]]] };
      let w = p[0] - start[0], h = p[1] - start[1];
      if (ev.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; } // square / circle
      return { ...e, x: Math.min(start[0], start[0] + w), y: Math.min(start[1], start[1] + h), w: Math.abs(w), h: Math.abs(h) };
    }));
  }

  function up() {
    const d = drag.current; drag.current = undefined;
    if (d?.kind === "marquee") {
      const [ax, ay] = d.start, [bx, by] = d.now, x1 = Math.min(ax, bx), x2 = Math.max(ax, bx), y1 = Math.min(ay, by), y2 = Math.max(ay, by);
      if (x2 - x1 > 3 || y2 - y1 > 3) setSel(els.filter((e) => e.x >= x1 && e.y >= y1 && e.x + e.w <= x2 && e.y + e.h <= y2).flatMap(withGroup));
      setMarquee(undefined);
    }
    if (d?.kind !== "create") return;
    setEls((all) => all.flatMap((e) => {
      if (e.id !== d.id) return [e];
      if (isLine(e)) { // a click with a line tool draws nothing; arrow and line ends tie to the shapes they touch
        const f = fitPoints(e), abs = e.points!.map(([px, py]) => [e.x + px, e.y + py] as Pt);
        return f.w + f.h < 4 ? [] : [e.type === "draw" ? f : { ...f, start: tieAt(all, abs[0], e.id)?.id, end: tieAt(all, abs[abs.length - 1], e.id)?.id }];
      }
      return e.w < 4 && e.h < 4 ? [{ ...e, x: e.x - 80, y: e.y - 50, w: 160, h: 100 }] : [e]; // a click makes a default-size shape
    }));
    setSel([d.id]); afterCreate();
  }

  const afterCreate = () => { if (!locked) setTool("select"); };
  const erase = (p: Pt) => setEls((all) => { const gone = pick(all, p, 8 / view.z); return gone ? all.filter((e) => !(gone.group ? e.group === gone.group : e.id === gone.id)) : all; });

  function doubleClick(ev: React.MouseEvent) {
    const p = toWorld(ev.nativeEvent.offsetX, ev.nativeEvent.offsetY), e = pick(els, p, 6 / view.z);
    if (!e) { const t: El = { ...style, id: newId(), type: "text", x: p[0], y: p[1] - 17, w: 10, h: 34, size: 28, font: "hand", text: "", seed: 1 }; remember(); setEls([...els, t]); startEditing(t); return; }
    if (e.type === "table") { const r = Math.min(e.cells!.length - 1, Math.floor(((p[1] - e.y) / e.h) * e.cells!.length)), c = Math.min(e.cells![0].length - 1, Math.floor(((p[0] - e.x) / e.w) * e.cells![0].length)); remember(); startEditing(e, [r, c]); return; }
    if (e.type === "text" || e.type === "note" || e.type === "rect" || e.type === "diamond" || e.type === "ellipse") { remember(); startEditing(e); }
  }

  // style changes go to the selection and become the default for new shapes
  const restyle = (patch: Partial<Style>) => { setStyle((s) => ({ ...s, ...patch })); if (sel.length) { remember(); setEls((all) => all.map((e) => (sel.includes(e.id) ? { ...e, ...patch } : e))); } };
  const layer = (how: "back" | "down" | "up" | "front") => {
    if (!sel.length) return; remember();
    setEls((all) => {
      const mine = all.filter((e) => sel.includes(e.id)), rest = all.filter((e) => !sel.includes(e.id));
      if (how === "back") return [...mine, ...rest];
      if (how === "front") return [...rest, ...mine];
      const first = all.findIndex((e) => sel.includes(e.id)), at = Math.max(0, Math.min(rest.length, first + (how === "up" ? 1 : -1)));
      return [...rest.slice(0, at), ...mine, ...rest.slice(at)];
    });
  };

  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.tagName === "SELECT") return;
      const mod = ev.metaKey || ev.ctrlKey, k = ev.key.toLowerCase();
      if (mod && k === "z") { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); return; }
      if (mod && k === "y") { ev.preventDefault(); redo(); return; }
      if (mod && k === "a") { ev.preventDefault(); setSel(elsRef.current.map((e) => e.id)); return; }
      if (mod && k === "d" && sel.length) { ev.preventDefault(); remember(); const copies = elsRef.current.filter((e) => sel.includes(e.id)).map((e) => ({ ...move(e, 20, 20), id: newId(), group: e.group && `${e.group}c` })); setEls([...elsRef.current, ...copies]); setSel(copies.map((c) => c.id)); return; }
      if ((k === "delete" || k === "backspace") && sel.length) { remember(); setEls(elsRef.current.filter((e) => !sel.includes(e.id))); setSel([]); return; }
      if (k === "escape") { setSel([]); setTool("select"); return; }
      if (mod) return;
      if (k === "q") { setLocked((l) => !l); return; }
      const found = TOOLS.find((x) => x.key === k); if (found) setTool(found.id);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  function wheel(ev: React.WheelEvent) {
    if (ev.ctrlKey || ev.metaKey) { // zoom around the pointer
      const [wx, wy] = toWorld(ev.nativeEvent.offsetX, ev.nativeEvent.offsetY), z = Math.min(5, Math.max(0.2, view.z * Math.exp(-ev.deltaY * 0.0015)));
      setView({ z, x: wx - ev.nativeEvent.offsetX / z, y: wy - ev.nativeEvent.offsetY / z });
    } else setView({ ...view, x: view.x + ev.deltaX / view.z, y: view.y + ev.deltaY / view.z });
  }

  // the panel shows what applies to the selection, or to the tool about to draw
  const kinds = new Set<string>(selected.length ? selected.map((e) => e.type) : SHAPES.has(tool) ? [tool] : []);
  const current: Style = selected[0] ?? style;
  const has = (...k: string[]) => k.some((x) => kinds.has(x));
  const editingEl = editing && els.find((e) => e.id === editing.id);

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 20, background: "#fff", fontFamily: "system-ui, sans-serif", color: "#1e1e1e" }}>
      <canvas ref={canvasRef} onPointerDown={down} onPointerMove={moveTo} onPointerUp={up} onDoubleClick={doubleClick} onWheel={wheel}
        aria-label="Whiteboard" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none", cursor: tool === "hand" ? "grab" : tool === "select" ? "default" : tool === "eraser" ? "cell" : "crosshair" }} />

      <div role="toolbar" aria-label="Drawing tools" style={{ position: "absolute", top: 16, left: "50%", transform: "translateX(-50%)", maxWidth: "calc(100% - 24px)", overflowX: "auto", boxSizing: "border-box", display: "flex", alignItems: "center", gap: 4, padding: 6, background: "#fff", borderRadius: 14, boxShadow: "0 1px 6px rgba(0,0,0,0.12)" }}>
        <ToolButton title={locked ? "Keep tool after drawing: on (Q)" : "Keep tool after drawing: off (Q)"} active={false} onClick={() => setLocked(!locked)} d={locked ? "M7 11V8a5 5 0 0 1 10 0v3 M5 11h14v10H5z M12 15v2" : "M7 11V8a5 5 0 0 1 9.6-2 M5 11h14v10H5z M12 15v2"} />
        <span style={{ width: 1, height: 28, background: "#e5e5e5", margin: "0 4px" }} />
        {TOOLS.map((t) => <ToolButton key={t.id} title={`${t.title}${t.key ? ` (${t.key.toUpperCase()})` : ""}`} hint={t.key && t.key !== "h" ? t.key.toUpperCase() : undefined} active={tool === t.id} onClick={() => setTool(t.id)} d={t.d} />)}
        <span style={{ width: 1, height: 28, background: "#e5e5e5", margin: "0 4px" }} />
        <ToolButton title="Ask the tutor to draw a lesson" active={false} onClick={onAsk} color={RED} d="M5 19L15 9 M14 3v3 M20 9h-3 M18.5 4.5l-2 2 M11 5.5l1 1 M18.5 11.5l-1-1" />
      </div>

      <div style={{ position: "absolute", bottom: 16, left: 16, display: "flex", gap: 4 }}>
        <button onClick={() => { finishEditing(); onClose(); }} style={{ height: 36, padding: "0 14px", border: "none", borderRadius: 8, background: "#f1f0ff", color: "#4a47b1", fontWeight: 600, cursor: "pointer", marginRight: 8 }}>← Back to lesson</button>
        <SmallButton label="−" title="Zoom out" onClick={() => setView({ ...view, z: Math.max(0.2, view.z / 1.2) })} />
        <SmallButton label={`${Math.round(view.z * 100)}%`} title="Reset zoom" onClick={() => setView({ ...view, z: 1 })} />
        <SmallButton label="+" title="Zoom in" onClick={() => setView({ ...view, z: Math.min(5, view.z * 1.2) })} />
        <SmallButton label="↶" title="Undo (Ctrl+Z)" onClick={undo} />
        <SmallButton label="↷" title="Redo (Ctrl+Shift+Z)" onClick={redo} />
      </div>

      {kinds.size > 0 && (
        <div aria-label="Shape properties" style={{ position: "absolute", top: 90, left: 16, width: 220, padding: "8px 16px 16px", background: "#fff", borderRadius: 12, boxShadow: "0 1px 6px rgba(0,0,0,0.12)", fontSize: 14, maxHeight: "calc(100vh - 160px)", overflowY: "auto" }}>
          <Section title="STROKE"><Swatches colors={STROKES} value={current.stroke} onPick={(stroke) => restyle({ stroke })} /></Section>
          {has("rect", "diamond", "ellipse", "note", "table") && <Section title="BACKGROUND"><Swatches colors={FILLS} value={current.fill} onPick={(fill) => restyle({ fill })} /></Section>}
          {!has("text") && <Section title="Stroke width"><Choice value={current.width} options={[[1, "M4 12h16", "Thin", 1], [2, "M4 12h16", "Bold", 2.5], [4, "M4 12h16", "Extra bold", 4]]} onPick={(width) => restyle({ width })} /></Section>}
          {has("rect", "diamond", "ellipse", "arrow", "line", "table") && <>
            <Section title="Stroke style"><Choice value={current.dash} options={[["solid", "M4 12h16", "Solid"], ["dashed", "M4 12h4 M10 12h4 M16 12h4", "Dashed"], ["dotted", "M4 12h.5 M8 12h.5 M12 12h.5 M16 12h.5 M20 12h.5", "Dotted"]]} onPick={(dash) => restyle({ dash })} /></Section>
            <Section title="Sloppiness"><Choice value={current.rough} options={[[0, "M4 15c4-5 6 2 9-2s5-2 7-3", "Architect"], [1, "M4 15c3-6 6 3 9-2s4-3 7-3 M5 16c3-5 6 2 9-2", "Artist"], [2, "M4 14c3-6 6 3 9-2s4-3 7-3 M4 17c3-6 6 3 9-2s4-3 7-3 M6 15c2-4 5 1 8-1", "Cartoonist"]]} onPick={(rough) => restyle({ rough })} /></Section>
          </>}
          {has("rect", "diamond") && <Section title="Edges"><Choice value={current.round} options={[[false, "M6 18V6h12", "Sharp"], [true, "M6 18v-8a4 4 0 0 1 4-4h8", "Round"]]} onPick={(round) => restyle({ round })} /></Section>}
          <Section title="Opacity">
            <input type="range" min={0} max={100} value={current.opacity} onChange={(ev) => restyle({ opacity: Number(ev.target.value) })} aria-label="Opacity" style={{ width: "100%", accentColor: "#6965db" }} />
            <div style={{ display: "flex", justifyContent: "space-between", color: "#555" }}><span>0</span><span>{current.opacity}</span></div>
          </Section>
          {sel.length > 0 && <Section title="Layers"><div style={{ display: "flex", gap: 6 }}>
            <IconButton title="Send to back" onClick={() => layer("back")} d="M12 4v10 M8 10l4 4 4-4 M6 19h12" />
            <IconButton title="Send backward" onClick={() => layer("down")} d="M12 5v14 M7 14l5 5 5-5" />
            <IconButton title="Bring forward" onClick={() => layer("up")} d="M12 19V5 M7 10l5-5 5 5" />
            <IconButton title="Bring to front" onClick={() => layer("front")} d="M12 20V10 M8 14l4-4 4 4 M6 5h12" />
          </div></Section>}
        </div>
      )}

      {editingEl && <TextBox el={editingEl} cell={editing!.cell} view={view} fonts={fonts} value={draft} onChange={setDraft} onDone={finishEditing} />}
    </div>
  );
}

// the text being typed, laid over the element it belongs to
function TextBox({ el, cell, view, fonts, value, onChange, onDone }: { el: El; cell?: [number, number]; view: View; fonts: Record<Font, string>; value: string; onChange: (v: string) => void; onDone: () => void }) {
  const rows = el.cells?.length ?? 1, cols = el.cells?.[0].length ?? 1;
  const box = cell ? { x: el.x + (el.w * cell[1]) / cols, y: el.y + (el.h * cell[0]) / rows, w: el.w / cols, h: el.h / rows }
    : el.type === "text" ? { x: el.x, y: el.y, w: Math.max(200, el.w + 40), h: Math.max(el.h, 40) } : { x: el.x + 10, y: el.y + 10, w: el.w - 20, h: el.h - 20 };
  const size = (cell ? 20 : el.size ?? 22) * view.z;
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const t = setTimeout(() => ref.current?.focus(), 0); return () => clearTimeout(t); }, []);
  return <textarea ref={ref} autoFocus value={value} onChange={(e) => onChange(e.target.value)} onBlur={onDone} aria-label="Edit text"
    onKeyDown={(e) => { if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey || cell))) { e.preventDefault(); onDone(); } }}
    style={{ position: "absolute", left: (box.x - view.x) * view.z, top: (box.y - view.y) * view.z, width: box.w * view.z, height: box.h * view.z, font: `${el.font === "sans" ? 700 : 500} ${size}px ${fonts[el.font ?? "hand"]}`,
      lineHeight: 1.2, color: el.stroke, background: "transparent", border: "1px dashed #6965db", outline: "none", resize: "none", padding: 0, overflow: "hidden", textAlign: el.type === "text" && !el.center ? "left" : "center" }} />;
}

function ToolButton({ title, active, onClick, d, hint, color }: { title: string; active: boolean; onClick: () => void; d: string; hint?: string; color?: string }) {
  return (
    <button title={title} aria-label={title} aria-pressed={active} onClick={onClick} style={{ position: "relative", flex: "0 0 40px", width: 40, height: 40, border: "none", borderRadius: 10, cursor: "pointer", background: active ? RED : "transparent", color: active ? "#fff" : color ?? "#1e1e1e", display: "grid", placeItems: "center" }}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
      {hint && <span style={{ position: "absolute", right: 3, bottom: 1, fontSize: 10, color: active ? "#fff" : "#999" }}>{hint}</span>}
    </button>
  );
}
const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div style={{ marginTop: 12 }}><div style={{ fontSize: title === title.toUpperCase() ? 12 : 14, fontWeight: title === title.toUpperCase() ? 700 : 400, letterSpacing: title === title.toUpperCase() ? 1 : 0, color: title === title.toUpperCase() ? "#5c6680" : "#1e1e1e", marginBottom: 8 }}>{title}</div>{children}</div>
);
function Swatches({ colors, value, onPick }: { colors: string[]; value: string; onPick: (c: string) => void }) {
  const custom = !colors.includes(value);
  const chip = (c: string, label: string) => (
    <button key={c} title={label} aria-label={label} aria-pressed={value === c} onClick={() => onPick(c)} style={{ width: 26, height: 26, padding: 0, borderRadius: 6, cursor: "pointer", border: value === c ? `2px solid ${RED}` : "1px solid #ddd", outline: value === c ? "1px solid #fff" : "none", outlineOffset: -3,
      background: c === "transparent" ? "repeating-conic-gradient(#e5e5e5 0 25%, #fff 0 50%) 0 0 / 10px 10px" : c }} />
  );
  return (
    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
      {colors.map((c) => chip(c, c === "transparent" ? "Transparent" : c))}
      <span style={{ width: 1, height: 22, background: "#e5e5e5", margin: "0 2px" }} />
      <label title="Custom colour" style={{ position: "relative", width: 26, height: 26, borderRadius: 6, border: custom ? `2px solid ${RED}` : "1px solid #ddd", background: value === "transparent" ? "#fff" : value, cursor: "pointer" }}>
        <input type="color" aria-label="Custom colour" value={value.startsWith("#") && value.length === 7 ? value : "#000000"} onChange={(e) => onPick(e.target.value)} style={{ opacity: 0, position: "absolute", inset: 0, width: "100%", height: "100%", cursor: "pointer" }} />
      </label>
    </div>
  );
}
function Choice<T extends string | number | boolean>({ value, options, onPick }: { value: T; options: [T, string, string, number?][]; onPick: (v: T) => void }) {
  return <div style={{ display: "flex", gap: 6 }}>{options.map(([v, d, label, w]) => (
    <button key={String(v)} aria-label={label} title={label} aria-pressed={value === v} onClick={() => onPick(v)} style={{ width: 40, height: 32, border: "none", borderRadius: 8, cursor: "pointer", background: value === v ? RED : "#f1f1f4", color: value === v ? "#fff" : RED, display: "grid", placeItems: "center" }}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w ?? 1.8} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
    </button>))}</div>;
}
const IconButton = ({ title, onClick, d }: { title: string; onClick: () => void; d: string }) => (
  <button title={title} aria-label={title} onClick={onClick} style={{ width: 40, height: 32, border: "none", borderRadius: 8, cursor: "pointer", background: "#f1f1f4", color: RED, display: "grid", placeItems: "center" }}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  </button>
);
const SmallButton = ({ label, title, onClick }: { label: string; title: string; onClick: () => void }) => (
  <button title={title} aria-label={title} onClick={onClick} style={{ minWidth: 36, height: 36, padding: "0 8px", border: "none", borderRadius: 8, background: "#f1f1f4", cursor: "pointer", fontSize: 15 }}>{label}</button>
);
