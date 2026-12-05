// What the tutor learns across chats: preferences the learner states (the AI sends them as {"remember": "..."}) and
// design notes from reviewing its own diagrams. Both ride along with every next question, so results improve over time.
import { ADVICE, type Finding, type Kind } from "./review.ts";

// key-value storage: window.localStorage fits as it is; on React Native pass AsyncStorage
export type Store = {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
};

export type Note = { kind: Kind; style: string; seen: number; last: number }; // seen: diagrams that had it; last: when
export type Memory = { prefs: string[]; notes: Note[]; clean: number }; // clean: diagrams that passed review
export const EMPTY: Memory = { prefs: [], notes: [], clean: 0 };

const MAX_PREFS = 8, MAX_NOTES = 20;

export function remember(m: Memory, pref: string): Memory {
  const p = pref.replace(/\s+/g, " ").trim().slice(0, 100);
  if (!p) return m;
  const prefs = [...m.prefs.filter((x) => x.toLowerCase() !== p.toLowerCase()), p]; // a restated preference moves to the end (newest wins)
  return { ...m, prefs: prefs.slice(-MAX_PREFS) };
}

// count each kind of problem once per diagram
export function learn(m: Memory, findings: Finding[], style: string, now = Date.now()): Memory {
  if (!findings.length) return { ...m, clean: m.clean + 1 };
  const notes = m.notes.map((n) => ({ ...n }));
  for (const kind of new Set(findings.map((f) => f.kind))) {
    const n = notes.find((x) => x.kind === kind && x.style === style);
    if (n) { n.seen++; n.last = now; } else notes.push({ kind, style, seen: 1, last: now });
  }
  return { ...m, notes: notes.sort((a, b) => b.seen - a.seen || b.last - a.last).slice(0, MAX_NOTES) };
}

// the notes worth a place in the prompt: most frequent first, one line each
export const promptNotes = (m: Memory, count = 6) =>
  m.notes.slice(0, count).map((n) => `${n.style}: ${ADVICE[n.kind]}`);

export async function loadMemory(store: Store, key: string): Promise<Memory> {
  try {
    const m = JSON.parse((await store.getItem(key)) ?? "null");
    return { prefs: Array.isArray(m?.prefs) ? m.prefs.filter((p: unknown) => typeof p === "string") : [],
      notes: Array.isArray(m?.notes) ? m.notes.filter((n: Note) => n && n.kind in ADVICE) : [], clean: Number(m?.clean) || 0 };
  } catch { return EMPTY; }
}
