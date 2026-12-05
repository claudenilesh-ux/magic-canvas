// Voice instructions: a recorded clip (multipart field "audio") becomes text via an OpenAI-compatible speech-to-text
// endpoint (Groq Whisper by default, same key as lessons). Works for any client that can record audio: browser
// MediaRecorder, or expo-audio on React Native.
const BASE_URL = process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1";
const STT_MODEL = process.env.LLM_STT_MODEL || "whisper-large-v3-turbo";
const MAX_BYTES = 10_000_000;

export async function handleTranscribe(req: Request): Promise<Response> {
  const key = process.env.LLM_API_KEY;
  if (!key) return Response.json({ error: "The AI is not connected. Add your API key to .env.local and restart." }, { status: 503 });
  const form = await req.formData().catch(() => null), audio = form?.get("audio");
  if (!(audio instanceof Blob) || !audio.size || audio.size > MAX_BYTES || !/^(audio|video)\//.test(audio.type))
    return Response.json({ error: "Send a voice clip of up to 10 MB." }, { status: 400 });
  const out = new FormData();
  out.set("file", audio, `voice.${audio.type.includes("mp4") ? "mp4" : audio.type.includes("wav") ? "wav" : "webm"}`);
  out.set("model", STT_MODEL);
  out.set("response_format", "json");
  const res = await fetch(`${BASE_URL}/audio/transcriptions`, { method: "POST", headers: { authorization: `Bearer ${key}` }, body: out, signal: req.signal }).catch(() => null);
  if (!res?.ok) {
    console.error("transcribe failed: status", res?.status);
    return Response.json({ error: res?.status === 429 ? "Too many requests right now. Try again shortly." : "I could not hear that. Try again or type it." }, { status: 502 });
  }
  const text = String((await res.json().catch(() => null))?.text ?? "").trim().slice(0, 500);
  return Response.json({ text });
}
