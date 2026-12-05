// Lesson route self-check with a fake model: steps with no items make the route ask once more for drawn steps.
// Run: npm run check
import assert from "node:assert/strict";
import { handleLesson } from "../src/server/lesson.ts";

const sse = (text: string) => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`);
const asked: { messages: { role: string; content: string }[] }[] = [];
const replies = [
  '{"board":{"style":"whiteboard","title":"Empty"}}\n{"say":"Only words here."}\n',
  '{"say":"Now with a card.","add":[{"id":"a","type":"box","at":0,"title":"Card"}]}\n',
];
globalThis.fetch = (async (_url: string, init: { body: string }) => { asked.push(JSON.parse(init.body)); return sse(replies.shift()!); }) as unknown as typeof fetch;
process.env.LLM_API_KEY = "test";

const res = await handleLesson(new Request("http://x/api/lesson", { method: "POST", body: JSON.stringify({ question: "Explain caching" }) }));
const out = await res.text();
assert.equal(asked.length, 2, "asks again when no step drew anything");
assert.match(asked[1].messages.at(-1)!.content, /None of your steps had items/);
assert.match(out, /"type":"box"/);
assert.doesNotMatch(out, /"error"/);
console.log("lesson checks passed");
