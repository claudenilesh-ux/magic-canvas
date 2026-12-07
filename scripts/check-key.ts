// Own-key self-check: the learner's key (x-llm-key) for any provider wins over the app's, junk is ignored, the provider
// comes from the pick or the key's prefix and is only ever a fixed host, needs a provider lacks fall back to the app,
// the right host gets the right key, the key is never logged, and refusals say which limit and how long to wait.
// Run: npm run check
import assert from "node:assert/strict";
import { errorOf, extras, llm, refusal } from "../libs/server/src/key.ts";
import { PROVIDERS } from "../libs/core/src/providers.ts";
import { handleLesson } from "../libs/server/src/lesson.ts";

process.env.LLM_API_KEY = "app-key-0123456789abcdefghij";
const mine = "gsk_learner0123456789abcdefghijkl";
const req = (key?: string, more: Record<string, string> = {}) => new Request("http://x/api/lesson", { method: "POST", headers: { "content-type": "application/json", ...(key !== undefined && { "x-llm-key": key }), ...more }, body: JSON.stringify({ question: "What is ReLU?" }) });
assert.deepEqual({ ...llm(req(mine)) }, { key: mine, own: true, base: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-120b", provider: "groq", tokens: "max_completion_tokens" }, "the learner's key wins");
assert.deepEqual([llm(req()).key, llm(req()).own], [process.env.LLM_API_KEY, false], "no key sent: the app's");
assert.equal(llm(req("short")).own, false, "junk is ignored");
assert.equal(llm(req("has spaces in it 0123456789")).own, false, "junk is ignored");
// any provider: picked, or read from the key's prefix; never a host outside the list
const ant = "sk-ant-api03-0123456789abcdefghij", oai = "sk-proj-0123456789abcdefghijkl", gem = "AIzaSy0123456789abcdefghijklmn", plain = "0123456789abcdefghijklmnopqrstuv";
assert.equal(llm(req(ant)).provider, "anthropic"); assert.equal(llm(req(ant)).base, "https://api.anthropic.com/v1"); assert.equal(llm(req(ant)).tokens, "max_tokens");
assert.equal(llm(req(oai)).provider, "openai"); assert.equal(llm(req(gem)).provider, "gemini"); assert.equal(llm(req("sk-or-v1-0123456789abcdefghij")).provider, "openrouter");
assert.equal(llm(req(plain, { "x-llm-provider": "deepseek" })).base, "https://api.deepseek.com/v1", "picked provider");
assert.equal(llm(req(plain)).own, false, "an unknown key with no provider picked: the app's");
assert.equal(llm(req(plain, { "x-llm-provider": "https://evil.example" })).own, false, "a URL is not a provider");
assert.ok(PROVIDERS.every((p) => p.base.startsWith("https://")), "providers are fixed https hosts");
assert.equal(llm(req(oai, { "x-llm-model": "gpt-5-mini" })).model, "gpt-5-mini", "the learner's model");
assert.equal(llm(req(oai, { "x-llm-model": "bad model;" })).model, "gpt-4.1-mini", "junk model ignored");
assert.equal(llm(req(oai, { "x-llm-model": "gpt-5-mini" }), "vision").model, "gpt-4.1-mini", "the model swap is for lessons only");
assert.deepEqual([llm(req(ant), "tts").own, llm(req(ant), "tts").base], [false, "https://api.groq.com/openai/v1"], "no voice at Anthropic: the app's");
assert.deepEqual([llm(req(oai), "stt").own, llm(req(oai), "stt").model], [true, "whisper-1"], "OpenAI hears voice clips itself");

// the provider gets the learner's key; a 429 is explained; nothing logged holds the key
const auth: string[] = [], hosts: string[] = [], logs: string[] = [];
console.error = (...a: unknown[]) => { logs.push(a.join(" ")); };
globalThis.fetch = (async (u: unknown, o: { headers: Record<string, string>; body: string }) => {
  auth.push(o.headers.authorization); hosts.push(`${new URL(String(u)).host} ${Object.keys(JSON.parse(o.body)).filter((k) => k.startsWith("max") || k.startsWith("reasoning")).join(",")}`);
  return Response.json({ error: { type: "tokens", message: "Rate limit reached on tokens per day (TPD): Limit 200000, Used 199000. Please try again in 7m40.51s." } }, { status: 429 });
}) as typeof fetch;
const out = await (await handleLesson(req(mine))).text(), out2 = await (await handleLesson(req())).text();
const out3 = await (await handleLesson(req(ant))).text();
assert.deepEqual(auth, [`Bearer ${mine}`, `Bearer ${process.env.LLM_API_KEY}`, `Bearer ${ant}`], "each call uses the right key");
assert.deepEqual(hosts, ["api.groq.com max_completion_tokens,reasoning_effort", "api.groq.com max_completion_tokens,reasoning_effort", "api.anthropic.com max_tokens"], "each key goes to its own provider, with fields it takes");
assert.ok(out3.includes("Today's AI limit on your key is used up."), out3);
assert.deepEqual(extras(llm(req(gem))), { reasoning_effort: "low" }, "Gemini thinks little, so the lesson is not cut short");
assert.deepEqual(extras(llm(req(oai))), {}, "OpenAI gets no Groq-only fields");
assert.ok(out.includes("Today's AI limit on your key is used up. Try again in 8 minutes."), out);
assert.ok(out2.includes("Try again in 8 minutes, or add your own API key in Settings."), out2);
assert.ok(![mine, ant, "app-key"].some((k) => logs.join(" ").includes(k)), "keys are never logged");
assert.equal(refusal(401, "", true), "Your API key was refused. Check it (and its provider) in Settings, or forget it to use the app's key.");
assert.equal(refusal(500, "", false), undefined, "other failures keep their own message");
const big = refusal(413, "Request too large for model `x` in organization `org_123` on tokens per minute (TPM): Limit 8000", false)!;
assert.ok(big.startsWith("This question is too big") && !big.includes("org_"), "a 413 says what to do, without the provider's ids");
assert.ok(refusal(400, "Please pass a valid API key", true)?.startsWith("Your API key was refused"), "Gemini's bad-key 400");
assert.equal(errorOf([{ error: { message: "x" } }])?.message, "x", "Gemini's error array");
// an overloaded provider (503) is asked again, then the learner sees the provider's own words
process.env.LLM_RETRY_MS = "0,0"; let calls = 0;
globalThis.fetch = (async () => { calls++; return Response.json({ error: { message: "This model is currently experiencing high demand." } }, { status: 503 }); }) as typeof fetch;
const busy = await (await handleLesson(req(gem))).text();
assert.equal(calls, 3, "one call and two retries");
assert.ok(busy.includes("503") && busy.includes("high demand"), busy);
calls = 0;
globalThis.fetch = (async () => (++calls < 3 ? Response.json({ error: {} }, { status: 503 }) : new Response('data: {"choices":[{"delta":{"content":"{\\"board\\":{\\"style\\":\\"whiteboard\\",\\"title\\":\\"T\\"}}\\n"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'))) as typeof fetch;
const ok = await (await handleLesson(req(gem))).text();
assert.ok(ok.includes('"board"') && !ok.includes("error"), "the third try succeeds: " + ok.slice(0, 120));
console.log("key checks passed");
