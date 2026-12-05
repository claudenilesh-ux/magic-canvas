"use client";
// Drop-in tutor for any React web app: one canvas plus a chat. Mount it full-size in any container.
//   <Tutor endpoint="/api/lesson" transcribeUrl="/api/transcribe" fonts={{ hand: "Caveat", sans: "Inter" }} />
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Font } from "../core/elements.ts";
import { Session } from "../core/session.ts";
import Chat from "./Chat.tsx";
import { speak, webStore } from "./platform.ts";
import Whiteboard from "./Whiteboard.tsx";

type Props = { endpoint?: string; transcribeUrl?: string; storeKey?: string; fonts: Omit<Record<Font, string>, "code"> & { code?: string }; className?: string };
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

export default function Tutor({ endpoint = "/api/lesson", transcribeUrl = "/api/transcribe", storeKey = "tutor", fonts: given, className = "" }: Props) {
  const fonts = useMemo(() => ({ hand: given.hand, sans: given.sans, code: given.code ?? MONO }), [given.hand, given.sans, given.code]);
  const voiceRef = useRef(false);
  const [voice, setVoice] = useState(false);
  const [session] = useState(() => new Session({ endpoint, storeKey, store: webStore, speak: (t) => (voiceRef.current ? speak(t) : undefined) }));
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion);
  useEffect(() => { void session.load(); return () => session.stop(); }, [session]);
  useEffect(() => { voiceRef.current = voice; if (!voice && typeof speechSynthesis !== "undefined") speechSynthesis.cancel(); }, [voice]);

  return (
    <div className={`tutor ${className}`} style={{ "--font-sans": fonts.sans, "--font-hand": fonts.hand } as React.CSSProperties}>
      <style>{CSS}</style>
      <Whiteboard session={session} fonts={fonts} />
      <Chat session={session} transcribeUrl={transcribeUrl} voice={voice} onVoice={setVoice} />
    </div>
  );
}

// one small stylesheet in the Archloom theme (tokens from its design system), scoped by the tutor- prefix;
// wide screens put the chat beside the canvas, narrow ones below it
const CSS = `
.tutor { --bg-base: #f7f7f8; --bg-surface: #fff; --bg-hover: #eef0f6; --accent-primary: #fc575b; --accent-hover: #ff777a; --text-primary: #172454;
  --text-muted: #5d6b82; --text-on-accent: #172454; --border-default: #e8eaec; --control-border: #7c879c; --state-error: #b91c1c; --learning: #2463eb;
  --focus-ring: #2463eb; --radius-panel: 14px; --radius-md: 8px; --radius-lg: 12px; --control-height: 36px; --shell-gap: 10px; --panel-width: 380px;
  --shadow: 0 1px 2px rgba(23,36,84,.06), 0 4px 16px rgba(23,36,84,.06);
  position: absolute; inset: 0; display: flex; gap: var(--shell-gap); padding: var(--shell-gap); box-sizing: border-box; background: var(--bg-base);
  font: 400 14px/21px var(--font-sans), system-ui, sans-serif; color: var(--text-primary); }
.tutor *, .tutor *::before, .tutor *::after { box-sizing: border-box; }
.tutor button { font: inherit; color: inherit; cursor: pointer; min-height: var(--control-height); padding: 0 12px; border: 1px solid var(--border-default); border-radius: var(--radius-md); background: var(--bg-surface); }
.tutor button:hover:not(:disabled) { background: var(--bg-hover); }
.tutor button:disabled { opacity: .45; cursor: default; }
.tutor button:focus-visible, .tutor textarea:focus-visible, .tutor input:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 1px; }
.tutor-sep { width: 1px; align-self: stretch; margin: 4px 3px; background: var(--border-default); }
.tutor-hand { font-family: var(--font-hand), cursive; }

.tutor-board { position: relative; flex: 1; min-width: 0; border: 1px solid var(--border-default); border-radius: var(--radius-panel); overflow: hidden; background: #fff; }
.tutor-board canvas { display: block; width: 100%; height: 100%; touch-action: none; }
.tutor-tools, .tutor-zoom, .tutor-props, .tutor-drawing { position: absolute; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-lg); box-shadow: var(--shadow); }
.tutor-tools { top: 12px; left: 50%; transform: translateX(-50%); display: flex; gap: 3px; max-width: calc(100% - 24px); overflow-x: auto; padding: 5px; }
.tutor-tools button { position: relative; flex: none; width: var(--control-height); padding: 0; border: 0; display: grid; place-items: center; }
.tutor-tools button[aria-pressed="true"] { background: var(--accent-primary); color: var(--text-on-accent); }
.tutor-tools small { position: absolute; right: 3px; bottom: 1px; font-size: 9px; line-height: 1; color: var(--text-muted); }
.tutor-tools button[aria-pressed="true"] small { color: var(--text-on-accent); }
.tutor-drawing { top: 12px; left: 50%; transform: translateX(-50%); padding: 7px 14px; color: var(--text-muted); white-space: nowrap; }
.tutor-zoom { left: 12px; bottom: 12px; display: flex; gap: 2px; padding: 4px; }
.tutor-zoom button { border: 0; min-width: var(--control-height); padding: 0 8px; font-variant-numeric: tabular-nums; }
.tutor-props { top: 64px; left: 12px; width: 212px; max-height: calc(100% - 140px); overflow-y: auto; padding: 4px 12px 12px; }
.tutor-section h4 { margin: 10px 0 6px; font-size: 12px; line-height: 18px; font-weight: 600; color: var(--text-muted); }
.tutor-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.tutor-row button { min-height: 32px; width: 38px; padding: 0; display: grid; place-items: center; border-color: transparent; background: var(--bg-base); }
.tutor-row .tutor-choice[aria-pressed="true"], .tutor-props .tutor-row button[aria-pressed="true"]:not(.tutor-swatch) { background: var(--bg-hover); border-color: var(--control-border); }
.tutor .tutor-swatch { position: relative; width: 24px; min-height: 24px; height: 24px; padding: 0; border: 1px solid var(--control-border); border-radius: 6px; cursor: pointer; }
.tutor .tutor-swatch[aria-pressed="true"] { outline: 2px solid var(--learning); outline-offset: 1px; }
.tutor-swatch input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.tutor-props input[type=range] { width: 100%; accent-color: var(--accent-primary); }
.tutor-textbox { position: absolute; padding: 0; line-height: 1.2; background: transparent; border: 1px dashed var(--learning); outline: none; resize: none; overflow: hidden; }

.tutor-chat { width: var(--panel-width); flex: none; display: flex; flex-direction: column; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-panel); overflow: hidden; }
.tutor-chat header { display: flex; align-items: center; gap: 8px; padding: 10px 12px 10px 16px; border-bottom: 1px solid var(--border-default); }
.tutor-chat header b { font-size: 16px; font-weight: 700; }
.tutor-chat header label { display: flex; align-items: center; gap: 6px; color: var(--text-muted); accent-color: var(--accent-primary); }
.tutor-spacer { flex: 1; }
.tutor-learned { padding: 8px 16px; border-bottom: 1px solid var(--border-default); font-size: 12px; line-height: 18px; color: var(--text-muted); }
.tutor-learned summary { cursor: pointer; }
.tutor-learned ul { margin: 6px 0; padding-left: 18px; }
.tutor-learned button { min-height: 28px; font-size: 12px; }
.tutor-messages { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
.tutor-hint { margin: auto 0; text-align: center; color: var(--text-muted); }
.tutor-msg { max-width: 92%; padding: 9px 12px; border-radius: var(--radius-lg); background: var(--bg-base); border: 1px solid var(--border-default); }
.tutor-msg p { margin: 0; white-space: pre-wrap; }
.tutor-msg b { display: block; margin-bottom: 2px; font-weight: 700; }
.tutor-msg img { display: block; max-width: 100%; max-height: 180px; border-radius: var(--radius-md); margin-bottom: 6px; }
.tutor-msg.from-user { align-self: flex-end; background: var(--bg-hover); border-color: transparent; }
.tutor-msg.from-note { align-self: center; max-width: 100%; padding: 0 6px; background: none; border: 0; font-size: 12px; line-height: 18px; color: var(--text-muted); text-align: center; }
.tutor-msg.error { color: var(--state-error); }
.tutor-typing { color: var(--text-muted); }
.tutor-chat form { padding: 10px 12px 12px; border-top: 1px solid var(--border-default); }
.tutor-status { margin: 0 0 6px; font-size: 12px; line-height: 18px; color: var(--text-muted); }
.tutor-attachment { position: relative; display: inline-block; margin-bottom: 6px; }
.tutor-attachment img { display: block; height: 64px; border-radius: var(--radius-md); border: 1px solid var(--border-default); }
.tutor-attachment button { position: absolute; top: -8px; right: -8px; min-height: 22px; padding: 0 6px; border-radius: 99px; font-size: 12px; }
.tutor-compose { display: flex; align-items: flex-end; gap: 6px; }
.tutor-compose textarea { flex: 1; min-width: 0; resize: none; font: inherit; color: inherit; padding: 7px 10px; border: 1px solid var(--control-border); border-radius: var(--radius-md); }
.tutor-compose textarea::placeholder { color: var(--text-muted); }
.tutor-compose button { width: var(--control-height); padding: 0; flex: none; border-color: transparent; }
.tutor-compose button.on { background: #fde8e8; color: var(--state-error); }
.tutor-compose button.primary { background: var(--accent-primary); color: var(--text-on-accent); }
.tutor-compose button.primary:hover:not(:disabled) { background: var(--accent-hover); }
.tutor-compose button.primary:disabled { background: #fdb9ba; opacity: 1; }
@media (max-width: 760px) {
  .tutor { flex-direction: column; }
  .tutor-chat { width: auto; height: 46%; }
  .tutor-props { width: 180px; }
}
`;
