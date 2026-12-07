"use client";
// The sidebar: a thin rail of icons (new board, replay, settings). Settings open in a drawer beside it: lesson
// switches, the learner's own AI key (any provider), and what the tutor has learned. Keeps the chat and canvas uncluttered.
import { useEffect, useState } from "react";
import { promptNotes } from "@tutor/core/memory.ts";
import type { Session } from "@tutor/core/session.ts";
import { PAGE_SHAPES, type PageShape } from "@tutor/core/board.ts";
import { KEY, MODEL, PROVIDERS, providerFor } from "@tutor/core/providers.ts";
import { ownKey, webStore } from "./platform.ts";

const SHAPES: Record<PageShape, [string, string]> = { square: ["Square", "1:1"], portrait: ["Portrait", "9:16"], landscape: ["Landscape", "16:9"] };

const Icon = ({ d }: { d: string }) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
const NEW = "M12 5v14 M5 12h14";
const REPLAY = "M4 12a8 8 0 1 0 2.4-5.7 M4 4v4h4";
const GEAR = "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z";

type Props = { session: Session; voice: boolean; onVoice: (on: boolean) => void };

export default function Sidebar({ session, voice, onVoice }: Props) {
  const [open, setOpen] = useState(false);
  useEffect(() => { const v = webStore.getItem("tutor.shape") as PageShape; if (PAGE_SHAPES.includes(v)) session.setShape(v); }, [session]); // the page shape, kept in this browser
  const shapeTo = (v: PageShape) => { session.setShape(v); webStore.setItem("tutor.shape", v); };
  // the learner's own AI key, any provider (their own limit): set here, kept in this browser only
  const [saved, setSaved] = useState(""), [pick, setPick] = useState(""), [keyNote, setKeyNote] = useState("");
  useEffect(() => { const o = ownKey.get(); if (o.key) { setSaved(o.provider); setPick(o.provider); } }, []);
  const chosen = PROVIDERS.find((p) => p.id === pick);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  const saveKey = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget), typed = String(form.get("key") ?? "").trim(), model = String(form.get("model") ?? "").trim();
    const key = typed || (saved ? ownKey.get().key : ""); // a saved key can keep its key and change provider or model
    if (!KEY.test(key)) return setKeyNote("That does not look like an API key.");
    if (model && !MODEL.test(model)) return setKeyNote("A model name has only letters, numbers and . : / @ - _");
    const p = providerFor(key, pick);
    if (!p) return setKeyNote("Which provider is this key from? Pick it above.");
    ownKey.set({ key, provider: p.id, model }); setSaved(p.id); setPick(p.id); setKeyNote(`Saved. Lessons now use your ${p.name} key.`);
    (e.currentTarget.elements.namedItem("key") as HTMLInputElement).value = "";
  };
  const forgetKey = () => { ownKey.clear(); setSaved(""); setPick(""); setKeyNote("Forgotten. Lessons use the app's key again."); };
  const { memory, busy } = session;
  const learned = [...(memory.design ? [`Design: ${memory.design.summary}`] : []), ...memory.prefs, ...promptNotes(memory)];

  return (
    <>
      <nav className="tutor-rail" aria-label="Tutor menu">
        <b className="tutor-logo" aria-hidden>T</b>
        <button onClick={() => session.clear()} disabled={busy} aria-label="New board" title="New board: clear the canvas and chat (what I learned stays)"><Icon d={NEW} /></button>
        <button onClick={() => void session.replay()} disabled={!session.canReplay} aria-label="Replay" title={session.picked.length ? "Play the picked lessons again (Settings: Lessons on the board)" : "Play the latest lesson again"}><Icon d={REPLAY} /></button>
        <span className="tutor-spacer" />
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="tutor-settings" aria-label="Settings" title="Settings" className={open ? "on" : ""}><Icon d={GEAR} /></button>
      </nav>
      {open && (
        <aside id="tutor-settings" className="tutor-drawer" aria-label="Settings">
          <header><b>Settings</b><button onClick={() => setOpen(false)} aria-label="Close settings"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg></button></header>
          {session.lessons.length > 0 && (
            <section>
              <h4>Lessons on the board</h4>
              <div className="tutor-lessons">
                {session.lessons.map((l, i) => (
                  <label key={l.key}>
                    <input type="checkbox" checked={session.picked.includes(l.key)} disabled={busy}
                      onChange={(e) => session.pick(e.target.checked ? [...session.picked, l.key] : session.picked.filter((k) => k !== l.key))} />
                    {i + 1}. {l.title}
                  </label>
                ))}
              </div>
              <div className="tutor-lesson-go">
                <button onClick={() => void session.replay()} disabled={busy}>Play</button>
                <button onClick={() => void session.ask("export it as MP4")} disabled={busy}>Export MP4</button>
                <button onClick={() => void session.ask("export it as PDF")} disabled={busy}>Export PDF</button>
              </div>
              <small className="tutor-note">None ticked: the latest. Each ticked lesson becomes its own file.</small>
            </section>
          )}
          <section>
            <h4>Lessons</h4>
            <div className="tutor-shape" role="radiogroup" aria-label="Page shape">
              {PAGE_SHAPES.map((v) => <button key={v} role="radio" aria-checked={session.shape === v} className={session.shape === v ? "on" : ""} onClick={() => shapeTo(v)}>{SHAPES[v][0]} <small>{SHAPES[v][1]}</small></button>)}
            </div>
            <small className="tutor-note">The page new lessons are drawn on.</small>
            <label className="tutor-switch" title="Make new lessons as motion-graphics videos: scenes, moving widgets, changing backgrounds">
              <input type="checkbox" checked={session.creative} onChange={(e) => session.setCreative(e.target.checked)} /> Creative mode
              <small>Motion-graphics videos with moving widgets</small>
            </label>
            {process.env.NODE_ENV !== "production" && (
              <label className="tutor-switch" title="Development only: answer from built-in practice lessons, no AI call and no tokens. Type instagram, or a style name like versus or mindmap">
                <input type="checkbox" checked={session.rehearse} onChange={(e) => session.setRehearse(e.target.checked)} /> Rehearse
                <small>Practice lessons, no AI (development)</small>
              </label>
            )}
            <label className="tutor-switch" title="Read each step aloud">
              <input type="checkbox" checked={voice} onChange={(e) => onVoice(e.target.checked)} /> Voice
              <small>Read each step aloud</small>
            </label>
          </section>
          <section>
            <h4>Your own AI key {saved && <span className="tutor-ok">{<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ marginRight: 4 }}><path d="M2.5 6.4 5 8.9 9.6 3.4" /></svg>}{PROVIDERS.find((p) => p.id === saved)?.name}</span>}</h4>
            <form className="tutor-key" onSubmit={saveKey}>
              <select name="provider" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="AI provider">
                <option value="">Provider: detect from key</option>
                {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <input name="key" type="password" autoComplete="off" spellCheck={false} placeholder={saved ? "Saved. Paste a new key to replace it" : "Paste your API key"} aria-label="Your API key" />
              <input key={saved} name="model" autoComplete="off" spellCheck={false} defaultValue={ownKey.get().model} placeholder={`Model (optional)${chosen ? `: ${chosen.chat}` : ""}`} aria-label="Model (optional)" />
              <div>
                <button type="submit">Save</button>
                {saved && <button type="button" onClick={forgetKey}>Forget</button>}
              </div>
              <small>Groq, OpenAI, Claude, Gemini, OpenRouter, Mistral, DeepSeek, xAI or Together.{chosen && ` Get a key at ${chosen.keys}.`} It stays in this browser and goes only to this app&apos;s server for your own lessons. Voice and pictures use the app&apos;s key when your provider has none.</small>
              {keyNote && <small role="status">{keyNote}</small>}
            </form>
          </section>
          {learned.length > 0 && (
            <section className="tutor-learned">
              <h4>What I have learned ({learned.length})</h4>
              <ul>{learned.map((l) => <li key={l}>{l}</li>)}</ul>
              <button onClick={() => session.forget()}>Forget all</button>
            </section>
          )}
        </aside>
      )}
    </>
  );
}
