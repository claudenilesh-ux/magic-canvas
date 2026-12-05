// Lesson handler: a standard Request -> Response function, so it mounts in a Next route, Expo Router API route,
// Express (via a fetch adapter) or any edge runtime. Streams JSON Lines from an OpenAI-compatible model.
import { ANIM_GUIDE } from "../core/anim.ts";
import { ICON_NAMES, STYLES, cleanItems, isStyle, liner, type Item, type StyleId } from "../core/board.ts";

// any OpenAI-compatible service works; the default is Groq, which has a free tier
const BASE_URL = process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1";
const MODEL = process.env.LLM_MODEL || "openai/gpt-oss-120b";
const VISION_MODEL = process.env.LLM_VISION_MODEL || "qwen/qwen3.8-27b"; // used when a picture is attached (reads images on Groq)
const MAX_TOKENS = 7000; // nine animated cards need room

const TEACH = `You are a tutor who teaches by drawing on a whiteboard while talking.
Teach like a great tutor: open with a hook (a question or a surprising fact), connect each new idea to something familiar, say why it matters and not only what it is, put one quick check question in the middle ("Quick check: ...?") and answer it in the next sentence, and end with a one-line recap.
Unless the learner's preferences say otherwise: the learner could be any age, so use plain words, explain any technical word the first time, and use one everyday analogy. Pick the length that fits: 4 steps for a quick question, up to 9 for a big topic.
Be accurate. Keep everything age-appropriate. If a question is unsafe or unsuitable, give a one-step lesson that gently declines and suggests a learning topic.
Output JSON Lines: one complete JSON object per line, nothing else, no code fences. Each line is drawn as soon as you finish it.`;

const FORMAT = `FORMAT
Line 1: {"board":{"style":"<style>","title":"<= 40 characters","subtitle":"<= 70 characters, a simple analogy","labels":["<= 20 chars","<= 20 chars"]}}   labels only for styles that use them
Then the steps: {"say":"the first sentence says what is being drawn; the next ones explain why it matters or give an example","add":[<1 to 3 items>]}
Every line after line 1 is a step with "say" and "add"; a step without items draws nothing. Never send an item on its own line. Never stop after line 1.
Choose the style whose purpose fits the question best (whiteboard is only for system architecture). Styles, what each is for, and its slots ("at" is the slot number; one item per slot; when a page is full the next item starts a new page):
${Object.entries(STYLES).map(([id, s]) => `- ${id}: for ${s.pick}. ${s.guide}.`).join("\n")}
Items (replace every <placeholder> with real words):
{"id":"<word>","type":"box","at":0,"title":"<= 20 chars","sub":"<= 60 chars","icon":"<picture>","tag":"<= 20 chars","tone":"blue"}   icon, tag and tone are optional; tone is blue, amber, green or red
{"id":"<word>","type":"log","at":1,"title":"<= 16 chars","cells":["0","1","2"]}   an ordered log or queue, up to 6 cells of <= 4 chars
{"id":"<word>","type":"icon","name":"<picture>","at":3,"caption":"<= 22 chars"}
{"id":"<word>","type":"note","at":5,"lines":["<= 22 chars"]}   a handwritten tip, up to 3 lines
{"id":"<word>","type":"list","at":4,"title":"<= 24 chars","points":["<= 40 chars"],"mark":"num"}   up to 6 points; mark is num, roman, check, cross or dot
{"id":"<word>","type":"stat","at":0,"value":"<= 8 chars","label":"<= 22 chars"}   a big number
{"type":"link","from":"<id>","to":"<id>","label":"<= 12 chars"}   an arrow between two items on the same page; neighbours look best
{"type":"footer","text":"<= 60 chars, the key idea"}   once, in the last step
Pictures: ${ICON_NAMES.join(", ")}.
Use the style's slots: a page with most slots filled teaches best. Ids are short lowercase words and unique. Never write "..." or placeholder text.
ANIMATIONS (concepts style): give each box an "anim", a small looping diagram that shows the idea moving. Pick the recipe whose motion matches the concept, fill its words from the topic, and use each recipe at most once per page when you can:
${ANIM_GUIDE}
Example box: {"id":"rag","type":"box","at":2,"title":"RAG","sub":"look it up, then answer","tag":"retrieve / inject","anim":{"kind":"retrieve","to":"prompt","out":"answer"}}
Concepts header example: {"board":{"style":"concepts","title":"AI Engineering in 9 concepts","accent":"9 concepts","subtitle":"<= 70 chars","labels":["Knowledge · what it can draw on","Action · what it can do","Reliability · can you trust it"]}}`;

const REMEMBER = `MEMORY: when the question states how the learner likes to be taught or shown (for example "I prefer short lessons", "use mind maps", "explain like I am 10", "less text", "I like this layout"), add "remember" to line 1: {"board":{...},"remember":"<= 90 chars, the preference in plain words"}. Then follow that preference and write the whole lesson as usual. Remember only such preferences, never personal details.`;

const EDIT = `If the message includes "Current board" and the question asks to change or extend it, keep the same style and add "keep" to line 1:
{"board":{"style":"...","title":"...","subtitle":"..."},"keep":["<id>","<id>"]}   ids of current items that stay unchanged in their slots
Then 1 to 4 steps that add only the new or changed items; always write at least one step. A changed item reuses its id and is left out of keep.
Every new item needs a free slot. When "Free slots" is too short, leave the least important items (notes, analogies) out of keep and use their slots.
If the question is about something else, ignore the current board and draw a new one without "keep".`;

const PICTURE = `The learner attached a picture; its description is in the message. If it shows a diagram, sketch, notes or a screenshot, read it and teach its ideas as a clean board (say in the first step what you saw). If the learner says they like its design, match its layout with the closest style and remember that preference.`;

// the picture in words: every label, box, arrow, group and how they are laid out
async function describe(key: string, image: string, question: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST", signal,
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model: VISION_MODEL, max_completion_tokens: 700, ...(VISION_MODEL.includes("qwen") && { reasoning_format: "hidden" }), messages: [{ role: "user", content: [
      { type: "text", text: `The learner asks: "${question}". Describe this picture for a tutor who cannot see it, in under 200 words: every piece of text, box, arrow and group, and how they are laid out (rows, columns, flow direction). Plain text, no preamble.` },
      { type: "image_url", image_url: { url: image } }] }] }),
  }).catch(() => null);
  if (!res?.ok) { console.error("picture failed: status", res?.status, VISION_MODEL); return ""; }
  return String((await res.json().catch(() => null))?.choices?.[0]?.message?.content ?? "").trim().slice(0, 2000);
}

const free = (items: Item[], style: StyleId) => STYLES[style].slots.map((_, i) => i).filter((i) => !items.some((it) => "at" in it && it.at === i));
const strings = (v: unknown, count: number, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(-count).map((x) => x.replace(/\s+/g, " ").slice(0, max)) : []);
const IMAGE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const NOT_CONNECTED = "The AI is not connected. Add your API key to .env.local and restart.";

export async function handleLesson(req: Request): Promise<Response> {
  const body = await req.json().catch(() => null);
  // client data: every field is checked and clipped before it reaches the prompt
  const image = typeof body?.image === "string" && body.image.length <= 4_000_000 && IMAGE.test(body.image) ? body.image : undefined;
  if (body?.image && !image) return Response.json({ error: "That picture could not be read. Try a PNG or JPEG under 3 MB." }, { status: 400 });
  const question = (typeof body?.question === "string" ? body.question.trim() : "") || (image ? "Teach me what this picture shows." : "");
  if (!question || question.length > 500) return Response.json({ error: "Ask a question of up to 500 characters." }, { status: 400 });
  const history = strings(body.history, 3, 300), prefs = strings(body.prefs, 8, 100), notes = strings(body.notes, 6, 160);
  const boardStyle: StyleId = isStyle(body.boardStyle) ? body.boardStyle : "whiteboard";
  const current = cleanItems(body.board);
  const content = [history.length && `Earlier questions: ${history.join(" | ")}`,
    current.length && `Current board (style ${boardStyle}): ${JSON.stringify(current)}\nFree slots: ${JSON.stringify(free(current, boardStyle))}`,
    `Question now: ${question}`].filter(Boolean).join("\n");
  const system = [TEACH, REMEMBER, FORMAT, current.length && EDIT, image && PICTURE,
    prefs.length && `The learner's preferences (follow them):\n${prefs.map((p) => `- ${p}`).join("\n")}`,
    notes.length && `Design notes from reviewing your earlier boards (follow them):\n${notes.map((n) => `- ${n}`).join("\n")}`].filter(Boolean).join("\n\n");
  const model = MODEL;

  const encoder = new TextEncoder();
  const abort = new AbortController();
  req.signal.addEventListener("abort", () => abort.abort());
  // ponytail: no login or rate limit, fine on localhost; add both before anyone else can reach this route (every call costs money)
  const out = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string) => controller.enqueue(encoder.encode(text));
      const close = () => { if (!abort.signal.aborted) controller.close(); };
      const fail = (error: string) => { send(`\n${JSON.stringify({ error })}\n`); close(); };
      try {
        const key = process.env.LLM_API_KEY;
        if (!key) return fail(NOT_CONNECTED);
        // one model call: streams its lines to the client and returns the whole text; false when it failed (already reported)
        const call = async (messages: unknown[]) => {
          const res = await fetch(`${BASE_URL}/chat/completions`, {
            method: "POST",
            headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
            body: JSON.stringify({ model, stream: true, max_completion_tokens: MAX_TOKENS, ...(model.includes("gpt-oss") && { reasoning_effort: "low" }), ...(model.includes("qwen") && { reasoning_format: "hidden" }), messages }),
            signal: abort.signal,
          });
          if (!res.ok || !res.body) {
            const type = (await res.json().catch(() => null))?.error?.type;
            console.error("lesson failed: AI status", res.status, type, model); // never log the whole response: it can echo parts of the key
            if (type === "insufficient_quota") fail("The AI account has no credit left. Add credit and ask again.");
            else fail(res.status === 401 ? NOT_CONNECTED : res.status === 429 ? "Too many questions right now. Try again shortly." : "The AI service had a problem. Try again.");
            return false;
          }
          // server-sent events: "data: {json}" lines, each carrying the next bit of text
          const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
          let buffer = "", text = "", refused = false, stopped = false;
          const lineUp = liner();
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            const lines = (buffer + value).split("\n");
            buffer = lines.pop()!;
            for (const line of lines) {
              if (!line.startsWith("data: ") || line.startsWith("data: [DONE]")) continue;
              const data = JSON.parse(line.slice(6)), choice = data.choices?.[0];
              if (data.error) { console.error("lesson failed: stream error", data.error.type ?? data.error.code); stopped = true; }
              if (choice?.finish_reason && choice.finish_reason !== "stop") console.error("lesson stopped:", choice.finish_reason);
              if (choice?.delta?.content) { text += choice.delta.content; send(lineUp(choice.delta.content)); }
              if (choice?.delta?.refusal || choice?.finish_reason === "content_filter") refused = true;
            }
          }
          if (stopped) send(`\n${JSON.stringify({ error: "The AI stopped early (busy). Ask again in a moment." })}\n`);
          if (refused) send(`\n${JSON.stringify({ error: "I can't teach that one. Try another topic." })}\n`);
          return stopped || refused ? false : text;
        };
        // a picture is read first by the vision model, as words; the lesson model, which follows FORMAT reliably, draws from them
        let user = content;
        if (image) {
          const seen = await describe(key, image, question, abort.signal);
          if (!seen) return fail("I could not read that picture. Try another one, or describe it.");
          user = `${content}\nAttached picture, as described by a vision model: ${seen}`;
        }
        const messages = [{ role: "system", content: system }, { role: "user", content: user }];
        const text = await call(messages);
        if (text === false) return;
        // models sometimes stop after the header line, or write steps with no items (an empty board): ask once more
        // (the client ignores a repeated header line)
        const again = !/"say"\s*:/.test(text) ? "Continue: write every step line now, one JSON object per line."
          : !/"type"\s*:/.test(text) ? 'None of your steps had items, so the board is empty. Write the steps again: every step needs "add" with 1 to 3 items from the list. Do not repeat line 1.'
          : "";
        if (/"board"\s*:/.test(text) && again) {
          send("\n");
          if ((await call([...messages, { role: "assistant", content: text.trim() }, { role: "user", content: again }])) === false) return;
        }
        close();
      } catch (error) {
        if (!abort.signal.aborted) {
          console.error("lesson failed:", error instanceof Error ? error.message : error);
          fail("The AI service had a problem. Try again.");
        }
      }
    },
    cancel() { abort.abort(); },
  });
  return new Response(out, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
