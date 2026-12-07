# Public interfaces

Everything a host app touches. If it is not listed here, treat it as internal. Source files are the truth; when this
page and the code disagree, the code wins and this page must be fixed.

## Session (`libs/core/src/session.ts`) — the one object a UI talks to

```ts
new Session(opts: Options)

type Options = {
  endpoint: string;                                    // URL of the lesson endpoint, e.g. "/api/lesson" or "https://host/api/lesson"
  store?: Store;                                       // persistence (web: localStorage, RN: AsyncStorage). Omit: nothing saved
  storeKey?: string;                                   // key prefix; also writes `${storeKey}.memory`
  speak?: (text: string) => Promise<void> | undefined; // read a step aloud; the next step waits for the promise. undefined: silent
  fetch?: typeof fetch;                                // inject a fetch (auth headers, RN base URL, tests)
};
```

| Member | Use |
|--------|-----|
| `messages: Msg[]` | chat to render. `Msg = { role: "user" \| "tutor" \| "note"; text; title?; image?; pic?; error? }` |
| `memory: Memory` | learned prefs and review notes |
| `busy: boolean` | a lesson is streaming/drawing; disable send |
| `subscribe(fn) => unsubscribe`, `getVersion()` | change feed. React and React Native: `useSyncExternalStore(s.subscribe, s.getVersion, s.getVersion)` |
| `scene(): Scene` | what to draw, in world units: `{ pages: (Rect & {title; paper?})[]; els: El[]; focus?: Rect }`. `focus` is where the camera should glide |
| `edit(els: El[])` | after the learner edits the canvas, pass the full new element list; stored as edits on top of the AI's drawing |
| `ask(text, image?)` | send a question (image: `data:image/...;base64,` string, limits below) |
| `load()` | restore chat, canvas, edits and memory from `store`. Call once after mount |
| `stop()` | cancel the running lesson (call on unmount) |
| `replay()` | redraw the last lesson step by step |
| `clear()` | empty chat and canvas (memory kept) |
| `forget()` | drop learned memory |

World units: one page is `W × H` = 900 × 680 (`libs/core/src/shapes.ts`); pages of one lesson run right, lessons run down.
Each canvas maps world → screen with its own camera (web camera: `Whiteboard.tsx`: fit, follow `focus`, show all).

## Drawing (`libs/core/src/elements.ts`, `libs/core/src/anim.ts`)

```ts
type Surface = {        // the subset of CanvasRenderingContext2D the core draws with
  save(); restore(); translate(x, y); scale(x, y);
  beginPath(); closePath(); moveTo(x, y); lineTo(x, y); quadraticCurveTo(cx, cy, x, y); arc(x, y, r, a0, a1);
  stroke(path?); fill(path?); setLineDash(d: number[]);
  fillText(text, x, y, maxWidth?); measureText(text): { width: number };
  globalAlpha; lineWidth; font; strokeStyle; fillStyle; lineCap; lineJoin; textAlign; textBaseline;
  shadowColor; shadowBlur; shadowOffsetY;
};
type Pen = { fonts: Record<Font, string>; path: (d: string) => unknown }; // path: SVG path string -> what stroke/fill take

drawEl(ctx: Surface, e: El, pen: Pen, t = 1, sec = 0)   // t: appear progress 0..1; sec: seconds since it appeared (animations)
drawFlow(ctx: Surface, e: El, sec: number)               // moving dots along arrows
drawAnim(ctx, anim, rect, t, fonts, alpha?)              // one animation-recipe frame (drawEl calls it for type "anim")
hit(e, p, tol?), pick(els, p, tol?), resize(...), move(e, dx, dy), newId()   // editing helpers
type Font = "hand" | "sans" | "code" | "serif" | "rounded" | "marker" | "display"
```

On web, `CanvasRenderingContext2D` is a `Surface` as is, and `pen.path = (d) => new Path2D(d)`. On React Native you
write an adapter (`react-native.md`). Frames are pure functions of time, so the same calls can render video frames.

## Store (`libs/core/src/memory.ts`)

```ts
type Store = { getItem(key): string | null | Promise<string | null>; setItem(key, value): void | Promise<void> };
```
`window.localStorage` and `@react-native-async-storage/async-storage` both fit without a wrapper.

## Server handlers (`libs/server/src/`)

Both take a standard `Request` and return a `Response`. They run anywhere with `fetch`, `ReadableStream` and
`TextDecoderStream`: Next.js route handlers (Node runtime), Expo Router API routes, Node 18+, Bun, Deno, workers.

### `POST` lesson → `handleLesson(req)`

Request JSON (every field is validated and clipped server-side):

| Field | Type | Limit |
|-------|------|-------|
| `question` | string | 1–500 chars (may be empty when `image` is set) |
| `image` | `data:image/(png\|jpeg\|webp\|gif);base64,...` | ≤ 4,000,000 chars |
| `history` | string[] | last 3, 300 chars each |
| `prefs` | string[] | last 8, 100 chars each |
| `notes` | string[] | last 6, 160 chars each |
| `boardStyle` | style id | unknown → `whiteboard` |
| `board` | items of the current board | cleaned by `cleanItems` |

Response: `200`, `application/x-ndjson` stream: a header line, step lines `{say, add:[...]}`, optional
`{"remember": "..."}`, optional `{"error": "..."}`. Bad input: `400` JSON `{error}`. `Session` builds the body and
parses the stream; hosts never do it by hand.

### `POST` transcribe → `handleTranscribe(req)`

Request: `multipart/form-data`, field `audio` (≤ 10 MB). Response JSON `{ text }` or `{ error }`.
Web client helper: `transcribe(url, blob)` in `libs/ui-web/src/platform.ts`.

### Environment (server only, host's `.env.local`)

| Var | Default |
|-----|---------|
| `LLM_API_KEY` | required; missing → the stream reports "The AI is not connected…" |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` (any OpenAI-compatible API) |
| `LLM_MODEL` | `openai/gpt-oss-120b` |
| `LLM_VISION_MODEL` | `qwen/qwen3.8-27b` (used when a picture is attached) |
| `LLM_STT_MODEL` | `whisper-large-v3-turbo` |

## Web component (`libs/ui-web/src/Tutor.tsx`)

```tsx
<Tutor
  fonts={{ hand: "<css family>", sans: "<css family>" }}  // required; other Font keys optional (system stacks by default)
  endpoint="/api/lesson"            // default
  transcribeUrl="/api/transcribe"   // default
  storeKey="tutor"                  // default; use one key per signed-in user, e.g. `tutor:${userId}`
  className=""                      // extra class on the root; the root is `position:absolute; inset:0`,
/>                                  // so the parent must be `position:relative` with a real size
```

### Theme

`.tutor` sets its own Archloom **light** values for the same variable names the `nx-learning` design tokens use
(`--bg-base`, `--bg-surface`, `--bg-hover`, `--accent-primary`, `--accent-hover`, `--focus-ring`, `--text-primary`,
`--text-muted`, `--text-on-accent`, `--border-default`, `--state-error`), plus local layout variables (`--panel-width`,
`--radius-*`, `--shadow`, `--control-*`, `--shell-gap`, `--learning`).

To use the host's tokens instead, without copying any values, pass a class and let it inherit from `:root`:

```css
/* host stylesheet, e.g. tutor-panel.css */
.tutor.tutor-host {
  --bg-base: inherit; --bg-surface: inherit; --bg-hover: inherit;
  --accent-primary: inherit; --accent-hover: inherit; --focus-ring: inherit;
  --text-primary: inherit; --text-muted: inherit; --text-on-accent: inherit;
  --border-default: inherit; --state-error: inherit;
}
```
```tsx
<Tutor className="tutor-host" fonts={...} />
```
(`inherit` on a custom property takes the parent's value, i.e. the host token.) Lesson pages keep their own paper
colours from `libs/core/src/board.ts` palettes so diagrams stay readable on a dark shell.
