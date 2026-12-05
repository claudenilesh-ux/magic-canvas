// Browser pieces the core leaves to each platform: storage, picture shrinking, voice recording and reading aloud.
// (React Native equivalents: AsyncStorage, expo-image-manipulator, expo-audio, expo-speech.)
import type { Store } from "../core/memory.ts";

export const webStore: Store = {
  getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); } catch { /* full or blocked: keep working without saving */ } },
};

// a picture as a JPEG data URL, longest side at most `max` px, so uploads stay small
export async function shrinkImage(file: Blob, max = 1280): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * k); canvas.height = Math.round(bitmap.height * k);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); // transparent PNGs get a white page, not black
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

// start recording from the microphone; the returned function stops and gives the clip
export async function recordVoice(): Promise<() => Promise<Blob>> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ["audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined), chunks: Blob[] = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  rec.start();
  return () => new Promise((done) => {
    rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); done(new Blob(chunks, { type: rec.mimeType || "audio/webm" })); };
    rec.stop();
  });
}

export async function transcribe(url: string, clip: Blob): Promise<string> {
  const form = new FormData();
  form.set("audio", clip);
  const res = await fetch(url, { method: "POST", body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "I could not hear that.");
  return data.text ?? "";
}

export function speak(text: string): Promise<void> | undefined {
  if (typeof speechSynthesis === "undefined") return undefined;
  return new Promise((done) => {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95;
    u.onend = u.onerror = () => done();
    speechSynthesis.speak(u);
  });
}
