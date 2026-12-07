// Whose AI a request uses: the learner's own key (x-llm-key, kept only in their browser) for any provider in
// PROVIDERS wins over the app's (LLM_API_KEY at LLM_BASE_URL). Never logged, never stored here. The provider comes
// from x-llm-provider or the key's prefix; x-llm-model swaps the lesson model. Only fixed provider hosts are called.
import { KEY, MODEL, providerFor, type Need } from "@tutor/core/providers.ts";

export const KEY_HEADER = "x-llm-key", PROVIDER_HEADER = "x-llm-provider", MODEL_HEADER = "x-llm-model";
export type Llm = { key?: string; own: boolean; base: string; model: string; provider: string; tokens: "max_tokens" | "max_completion_tokens" };

const app = (need: Need): Llm => {
  const base = process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1";
  const model = { chat: process.env.LLM_MODEL || "openai/gpt-oss-120b", vision: process.env.LLM_VISION_MODEL || "qwen/qwen3.8-27b",
    stt: process.env.LLM_STT_MODEL || "whisper-large-v3-turbo", tts: process.env.LLM_TTS_MODEL || "canopylabs/orpheus-v1-english" }[need];
  return { key: process.env.LLM_API_KEY || undefined, own: false, base, model, provider: base.includes("groq.com") ? "groq" : "app", tokens: "max_completion_tokens" };
};

// the AI to call for one need: the learner's provider when it has that need (pictures, voice), else the app's
export function llm(req: Request, need: Need = "chat"): Llm {
  const key = req.headers.get(KEY_HEADER)?.trim() ?? "";
  if (!KEY.test(key)) return app(need); // junk is ignored
  const p = providerFor(key, req.headers.get(PROVIDER_HEADER));
  const picked = req.headers.get(MODEL_HEADER)?.trim() ?? "";
  const model = need === "chat" && MODEL.test(picked) ? picked : p?.[need];
  if (!p || !model) return app(need);
  return { key, own: true, base: p.base, model, provider: p.id, tokens: p.id === "groq" || p.id === "openai" ? "max_completion_tokens" : "max_tokens" };
}

// request fields that depend on the model: Groq's gpt-oss reasoning effort and qwen hidden thinking; Gemini's thinking
// (on by default, and its tokens count against the limit, so long lessons were cut short) kept low
export const extras = (ai: Llm) => (ai.provider === "app" || ai.provider === "groq"
  ? { ...(ai.model.includes("gpt-oss") && { reasoning_effort: "low" }), ...(ai.model.includes("qwen") && { reasoning_format: "hidden" }) }
  : ai.provider === "gemini" ? { reasoning_effort: "low" } : {});

// a provider's error object (Gemini wraps it in an array)
export const errorOf = (json: unknown): { type?: string; code?: string | number; message?: string } | undefined =>
  ((Array.isArray(json) ? json[0] : json) as { error?: { type?: string; code?: string | number; message?: string } } | null)?.error;

export const NO_KEY = "The AI is not connected. Add your own API key in Settings, or add LLM_API_KEY to .env.local and restart.";

// a refused call in the learner's words. message: the provider's own error text (says which limit and how long to wait)
export function refusal(status: number | undefined, message: string, own: boolean, busy = "Too many requests right now. Try again shortly."): string | undefined {
  if (status === 401 || (own && (status === 403 || (status === 400 && /api.?key/i.test(message))))) return own ? "Your API key was refused. Check it (and its provider) in Settings, or forget it to use the app's key." : NO_KEY;
  if (status === 404 && own) return `Your provider does not have that model${message ? ` (${message.replace(/\s+/g, " ").slice(0, 140)})` : ""}. Check the model name in Settings, or leave it empty.`;
  // too big for the plan's per-minute token budget (Groq answers 413): the chat and board so far are sent with each question
  if (status === 413 || /request too large|context.?length|maximum context/i.test(message)) return `This question is too big for ${own ? "your key's plan" : "the free AI plan"} right now. Start a new board (the chat so far goes with every question) or ask something shorter${own ? "." : ", or add your own AI key in Settings."}`;
  if (status !== 429) return undefined;
  const wait = message.match(/try again in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i), mins = wait ? Math.max(1, Math.ceil((Number(wait[1] ?? 0) * 3600 + Number(wait[2] ?? 0) * 60 + Number(wait[3] ?? 0)) / 60)) : 0;
  const when = mins ? ` Try again in ${mins} minute${mins > 1 ? "s" : ""}` : " Try again later";
  const fix = own ? "." : ", or add your own API key in Settings.";
  if (/per day|\bTPD\b|\bRPD\b/i.test(message)) return `Today's AI limit${own ? " on your key" : ""} is used up.${when}${fix}`;
  return mins > 1 ? `The AI is busy (per-minute limit).${when}${fix}` : busy + (own ? (message ? ` Your provider says: ${message.replace(/\s+/g, " ").slice(0, 140)}` : "") : " Or add your own API key in Settings.");
}
