// React Native versions of libs/ui-web/src/platform.ts: storage, speech, the server address, the learner's own key,
// streaming fetch, voice recording upload and picture shrinking.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as Speech from "expo-speech";
import { fetch as expoFetch } from "expo/fetch";
import { Platform } from "react-native";
import type { Store } from "@tutor/core/memory.ts";

// the web app's API (it holds the LLM key; the app never does). The iOS Simulator reaches the Mac at localhost,
// an Android emulator at 10.0.2.2. A phone needs EXPO_PUBLIC_API_URL=http://<mac-lan-ip>:3123/api
export const API = process.env.EXPO_PUBLIC_API_URL ?? `http://${Platform.OS === "android" ? "10.0.2.2" : "localhost"}:3123/api`;

export const store: Store = AsyncStorage; // fits Store as it is

// the learner's own AI key: kept on this device only, sent only to API (same rule as the web: never another host)
const OWN = { key: "tutor-llm-key", provider: "tutor-llm-provider", model: "tutor-llm-model" } as const;
export type Own = { key: string; provider: string; model: string };
let own: Own = { key: "", provider: "", model: "" };
export const ownKey = {
  load: async () => { const [k, p, m] = await Promise.all([OWN.key, OWN.provider, OWN.model].map((k) => AsyncStorage.getItem(k))); own = { key: k ?? "", provider: p ?? "", model: m ?? "" }; return own; },
  get: () => own,
  set: async (o: Own) => { own = o; await Promise.all((["key", "provider", "model"] as const).map((k) => (o[k] ? AsyncStorage.setItem(OWN[k], o[k]) : AsyncStorage.removeItem(OWN[k])))); },
  clear: () => ownKey.set({ key: "", provider: "", model: "" }),
};
const headersFor = (url: string, given?: HeadersInit) => {
  const h = new Headers(given);
  if (own.key && url.startsWith(API)) { h.set("x-llm-key", own.key); if (own.provider) h.set("x-llm-provider", own.provider); if (own.model) h.set("x-llm-model", own.model); }
  return h;
};
// Expo's fetch streams the body (res.body.getReader()), so lesson steps draw as they arrive
export const keyedFetch = ((input: RequestInfo | URL, init: RequestInit = {}) => {
  const url = String(input instanceof Request ? input.url : input);
  return expoFetch(url, { ...init, headers: headersFor(url, init.headers) } as never);
}) as unknown as typeof fetch;

export function speak(text: string): Promise<void> {
  return new Promise((done) => Speech.speak(text, { rate: 0.85, onDone: () => done(), onStopped: () => done(), onError: () => done() }));
}
export const stopSpeaking = () => void Speech.stop();
// iOS pauses speech mid-sentence; expo-speech cannot on Android, so there a pause ends the sentence
export const pauseSpeech = (on: boolean) => void (Platform.OS === "ios" ? (on ? Speech.pause() : Speech.resume()) : on && Speech.stop());

// a recorded clip -> words, through the server's Whisper endpoint. The global fetch here is expo/fetch, which cannot send
// a file by uri in FormData ("Unsupported FormDataPart implementation"); React Native's own XMLHttpRequest can
export function transcribe(uri: string): Promise<string> {
  const form = new FormData(), url = `${API}/transcribe`;
  form.append("audio", { uri, name: "clip.m4a", type: "audio/m4a" } as unknown as Blob);
  return new Promise((done, fail) => {
    const x = new XMLHttpRequest();
    x.open("POST", url);
    headersFor(url).forEach((v, k) => x.setRequestHeader(k, v));
    x.onload = () => {
      let data: { text?: string; error?: string } = {};
      try { data = JSON.parse(x.responseText); } catch { /* not JSON */ }
      if (x.status >= 200 && x.status < 300) done(data.text ?? ""); else fail(new Error(data.error ?? "I could not hear that."));
    };
    x.onerror = () => fail(new Error("The tutor's server could not be reached."));
    x.send(form);
  });
}

// pick a picture and shrink it to at most 1280px, JPEG, as a data URL (the server takes up to 4,000,000 characters)
export async function pickPicture(max = 1280): Promise<string | undefined> {
  const got = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
  const a = got.canceled ? undefined : got.assets[0];
  if (!a) return undefined;
  const k = Math.min(1, max / Math.max(a.width || max, a.height || max));
  const out = await manipulateAsync(a.uri, k < 1 ? [{ resize: { width: Math.round(a.width * k), height: Math.round(a.height * k) } }] : [], { compress: 0.85, format: SaveFormat.JPEG, base64: true });
  return out.base64 ? `data:image/jpeg;base64,${out.base64}` : undefined;
}
