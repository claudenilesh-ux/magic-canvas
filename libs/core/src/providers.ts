// AI providers a learner can bring their own key for. All speak the OpenAI chat API at a fixed address, so the server
// only ever calls these hosts (a learner can pick a provider and model, never a URL). A provider without pictures or
// voice falls back to the app's own key for those.
export type Need = "chat" | "vision" | "stt" | "tts";
export type Provider = { id: string; name: string; base: string; chat: string; vision?: string; stt?: string; tts?: string; prefix?: RegExp; keys: string };

export const PROVIDERS: Provider[] = [
  { id: "groq", name: "Groq", base: "https://api.groq.com/openai/v1", chat: "openai/gpt-oss-120b", vision: "qwen/qwen3.8-27b", stt: "whisper-large-v3-turbo", tts: "canopylabs/orpheus-v1-english", prefix: /^gsk_/, keys: "console.groq.com/keys" },
  { id: "openai", name: "OpenAI", base: "https://api.openai.com/v1", chat: "gpt-4.1-mini", vision: "gpt-4.1-mini", stt: "whisper-1", prefix: /^sk-(?!ant-|or-)/, keys: "platform.openai.com/api-keys" },
  { id: "anthropic", name: "Anthropic (Claude)", base: "https://api.anthropic.com/v1", chat: "claude-sonnet-5-5", vision: "claude-sonnet-5-5", prefix: /^sk-ant-/, keys: "console.anthropic.com" },
  { id: "gemini", name: "Google Gemini", base: "https://generativelanguage.googleapis.com/v1beta/openai", chat: "gemini-flash-latest", vision: "gemini-flash-latest", prefix: /^AIza/ /* the -latest alias: Google retires named models for new keys */, keys: "aistudio.google.com/apikey" },
  { id: "openrouter", name: "OpenRouter (any model)", base: "https://openrouter.ai/api/v1", chat: "openai/gpt-oss-120b", vision: "google/gemini-flash-latest", prefix: /^sk-or-/, keys: "openrouter.ai/keys" },
  { id: "mistral", name: "Mistral", base: "https://api.mistral.ai/v1", chat: "mistral-medium-latest", vision: "mistral-medium-latest", keys: "console.mistral.ai" },
  { id: "deepseek", name: "DeepSeek", base: "https://api.deepseek.com/v1", chat: "deepseek-chat", keys: "platform.deepseek.com" },
  { id: "xai", name: "xAI (Grok)", base: "https://api.x.ai/v1", chat: "grok-4", vision: "grok-4", prefix: /^xai-/, keys: "console.x.ai" },
  { id: "together", name: "Together AI", base: "https://api.together.xyz/v1", chat: "openai/gpt-oss-120b", keys: "api.together.ai" },
];

export const KEY = /^[\x21-\x7e]{20,300}$/; // printable, no spaces
export const MODEL = /^[\w.:/@-]{1,100}$/;

// the chosen provider, else the one the key's prefix names (DeepSeek, Mistral and Together keys need picking)
export const providerFor = (key: string, picked?: string | null): Provider | undefined =>
  PROVIDERS.find((p) => p.id === picked) ?? PROVIDERS.find((p) => p.prefix?.test(key));
