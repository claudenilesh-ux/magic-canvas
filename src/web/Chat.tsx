"use client";
// The chat: type, speak (recorded, then turned into text on the server) or attach a picture. Replies stream in while
// the canvas draws; notes show what the tutor learned and how it reviewed its diagram.
import { useEffect, useRef, useState } from "react";
import { promptNotes } from "../core/memory.ts";
import type { Session } from "../core/session.ts";
import { recordVoice, shrinkImage, transcribe } from "./platform.ts";

const Icon = ({ d }: { d: string }) => <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
const CLIP = "M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9";
const MIC = "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z M19 11a7 7 0 0 1-14 0 M12 18v3 M8 21h8";
const SEND = "M5 12h13 M13 6l6 6-6 6";
const STOP = "M7 7h10v10H7z";

type Props = { session: Session; transcribeUrl: string; voice: boolean; onVoice: (on: boolean) => void };

export default function Chat({ session, transcribeUrl, voice, onVoice }: Props) {
  const [text, setText] = useState("");
  const [image, setImage] = useState<string>();
  const [status, setStatus] = useState("");
  const [recording, setRecording] = useState<() => Promise<Blob>>();
  const list = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null);
  const { messages, busy, memory } = session;

  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }); }, [messages.length, messages.at(-1)?.text]);

  const send = (words = text) => {
    if (busy || (!words.trim() && !image)) return;
    void session.ask(words, image);
    setText(""); setImage(undefined); setStatus("");
  };
  const attach = async (blob?: Blob | null) => {
    if (!blob?.type.startsWith("image/")) return;
    try { setImage(await shrinkImage(blob)); } catch { setStatus("That picture could not be opened."); }
  };
  const mic = async () => {
    if (recording) { // second press: stop, turn the clip into words, and send them
      setRecording(undefined); setStatus("Listening to your clip…");
      try {
        const words = await transcribe(transcribeUrl, await recording());
        if (words) send(words); else setStatus("I did not catch any words. Try again.");
      } catch (e) { setStatus(e instanceof Error ? e.message : "I could not hear that."); }
      return;
    }
    try { const stop = await recordVoice(); setRecording(() => stop); setStatus("Recording… press the mic again to send."); }
    catch { setStatus("The microphone is not available. Allow it in the browser, or type instead."); }
  };
  const learned = [...memory.prefs, ...promptNotes(memory)];

  return (
    <section className="tutor-chat" aria-label="Chat with the tutor">
      <header>
        <b>Tutor</b>
        <span className="tutor-spacer" />
        <label title="Read each step aloud"><input type="checkbox" checked={voice} onChange={(e) => onVoice(e.target.checked)} /> Voice</label>
        <button onClick={() => void session.replay()} disabled={!session.canReplay} title="Play the latest lesson again">Replay</button>
        <button onClick={() => session.clear()} disabled={busy} title="Clear the canvas and chat (what I learned stays)">New board</button>
      </header>
      {learned.length > 0 && (
        <details className="tutor-learned">
          <summary>What I have learned ({learned.length})</summary>
          <ul>{learned.map((l) => <li key={l}>{l}</li>)}</ul>
          <button onClick={() => session.forget()}>Forget all</button>
        </details>
      )}
      <div className="tutor-messages" ref={list} aria-live="polite">
        {!messages.length && <p className="tutor-hint">Ask anything and I will draw it: &ldquo;How does a CDN work?&rdquo;, &ldquo;Explain photosynthesis for kids&rdquo;, or attach a photo of your notes.</p>}
        {messages.map((m, i) => (
          <div key={i} className={`tutor-msg from-${m.role}${m.error ? " error" : ""}`}>
            {m.image ? <img src={m.image} alt="Picture you sent" /> : m.pic ? <i>🖼 picture</i> : null}
            {m.title && <b>{m.title}</b>}
            {m.text ? <p>{m.text}</p> : m.role === "tutor" && busy && i === messages.length - 1 ? <p className="tutor-typing">Drawing…</p> : null}
          </div>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(); }}>
        {image && <div className="tutor-attachment"><img src={image} alt="Picture to send" /><button type="button" onClick={() => setImage(undefined)} aria-label="Remove picture">✕</button></div>}
        {status && <p className="tutor-status" role="status">{status}</p>}
        <div className="tutor-compose">
          <textarea aria-label="Message" rows={2} maxLength={500} value={text} placeholder="Ask, or describe a change…" onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            onPaste={(e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); void attach(f); } }} />
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" onClick={() => file.current?.click()} aria-label="Attach a picture" title="Attach a picture"><Icon d={CLIP} /></button>
          <button type="button" onClick={mic} aria-label={recording ? "Stop and send voice" : "Speak"} aria-pressed={!!recording} className={recording ? "on" : ""} title="Speak"><Icon d={MIC} /></button>
          {busy
            ? <button type="button" onClick={() => { session.stop(); if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel(); }} aria-label="Stop" className="primary"><Icon d={STOP} /></button>
            : <button type="submit" aria-label="Send" className="primary" disabled={!text.trim() && !image}><Icon d={SEND} /></button>}
        </div>
      </form>
    </section>
  );
}
