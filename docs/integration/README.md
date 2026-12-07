# Integration guide (read this first)

For any AI agent asked to put the whiteboard tutor into another app: a Next.js app, a React Native / Expo app, or both
inside one monorepo. Read every file in this folder before you write code. They are short.

| File | What it answers |
|------|-----------------|
| `README.md` (this) | What the tutor is, how it is layered, the rules that keep host apps unbroken |
| [`interfaces.md`](interfaces.md) | Every public type and function a host uses, and the HTTP contract of the two endpoints |
| [`nextjs.md`](nextjs.md) | Step by step: add the tutor to a Next.js app (incl. the `nx-learning` monorepo's `apps/next-app`) |
| [`react-native.md`](react-native.md) | Step by step: add the tutor to React Native / Expo (Skia canvas adapter, storage, voice) |
| [`archloom-handoff-prompt.md`](archloom-handoff-prompt.md) | Paste-ready prompt: connect the tutor to Archloom's existing canvas + tutor panel |
| [`checklist.md`](checklist.md) | What to run and check before you say an integration is done |

For changing the tutor itself (styles, animations, prompts) read `.claude/skills/tutor-board/SKILL.md` instead.

## What the tutor is

One canvas plus a chat. The learner types, speaks or attaches a picture. The server asks an LLM for a lesson as JSON
lines; the client draws it step by step on the canvas (with a camera that follows the drawing and short looping
animations), optionally reads each step aloud, then the learner can edit the drawing (select, move, pen, shapes, text,
fonts). After each diagram the client reviews its own layout and remembers notes plus the learner's stated preferences;
both are sent with the next question so lessons improve. The AI picks styles, slots and animations; the learner never
picks tools to get a lesson.

## Layers (the only thing you must understand)

```
libs/core/src/    @tutor/core, platform-free TypeScript. No DOM, no React, no Node APIs. Runs on web, React Native, Node.
  shapes.ts    page size (W=900, H=680) and the drawing primitives
  board.ts     lesson styles and layout: AI JSON -> pages of shapes ("Board", "Item", STYLES)
  elements.ts  editable element model "El", hit-test, resize, drawEl(): draws one El on a "Surface"
  anim.ts      9 deterministic looping animation recipes (frame = pure function of time)
  session.ts   "Session": the chat, the canvas scene, the camera focus, replay, persistence, learning loop
  memory.ts    "Store" (key-value) and the learning memory
  review.ts    self-review of a drawn diagram -> notes for the next prompt

libs/react/src/   @tutor/react, React-only hooks (no DOM, no react-native): useSession(). Shared by web and React Native.

libs/server/src/  @tutor/server, runs where secrets live. Standard Web Request -> Response, no framework.
  lesson.ts      handleLesson(req): prompts + LLM call, streams the lesson back
  transcribe.ts  handleTranscribe(req): voice clip -> text (Whisper on an OpenAI-compatible API)

libs/ui-web/src/  @tutor/ui-web, React DOM only ("use client"). The ready-made web UI.
  Tutor.tsx       drop-in component: <Tutor fonts={...} />  (contains its CSS, themed by CSS variables)
  Whiteboard.tsx  <canvas> render loop, camera, editing tools
  Tools.tsx       toolbar and properties panel
  Chat.tsx        chat panel (text, picture, mic)
  platform.ts     web-only helpers: localStorage store, image shrink, mic recording, speech

apps/web/app/     this repo's own Next.js shell (page + two API routes). Hosts do not copy it; they mirror it.
scripts/          node checks (`npm run check`, incl. check-boundaries.ts for the import rules). Not shipped.
```

Dependency direction is one way: `ui-web -> react -> core`, `server -> core`, `core -> nothing` (the server imports `board.ts` and `anim.ts` to build the prompt and clean the AI's
output, so ship `core` wherever the server runs). A React Native app replaces `libs/ui-web/src/` with its own screens and reuses
`libs/core/src/` unchanged. Never import `libs/ui-web/src/` or `libs/server/src/` from `libs/core/src/`.

## How a host app uses it

| Host | Reuses as is | Writes itself |
|------|--------------|---------------|
| Next.js (web) | `core`, `server`, `web` | two API route files, one page or panel that renders `<Tutor/>`, auth check |
| React Native / Expo | `core` only | a Skia `Surface` adapter, a canvas screen, a chat screen, AsyncStorage store, mic + speech |
| Any other web canvas site | `core`, `web` | an endpoint that calls `handleLesson` (any server that speaks `Request`/`Response`) |
| Desktop (Electron/Tauri) | same as Next.js web; the server part runs in the main process or a remote API | |

The server must never run in the client bundle: it reads `LLM_API_KEY`.

## Rules that keep host apps unbroken

These are hard rules. If a step below seems to need breaking one, stop and ask the user.

1. **Additive only.** Add new files/folders (a lib, a route, a page). Do not edit existing components, shared
   libraries, global styles, the root `tsconfig.base.json` compiler options, lint configs or package versions. The only
   allowed edits to existing files are: one new entry in `tsconfig.base.json` `paths`, and one link/route to the new
   page if the user asks for it.
2. **No new dependency without the user's approval.** Web needs none (only `react`, `react-dom`, `next`). React Native
   needs some (listed in `react-native.md`); ask first, list name + version + why.
3. **Host repo rules win.** Read the host's `AGENTS.md`/`CLAUDE.md`/`docs/context/*` first. For `nx-learning` that
   means: no commits, pushes or deploys without approval; UI work needs an approved mock ID and contract
   (`docs/context/ui-design-v2/contracts/UI-14-V02.md` is the tutor panel; the V02 handoff is marked "BLOCKED pending
   visual approval", so confirm with the user before building UI against it); kebab-case file names; tokens only in
   `libs/design-tokens`.
4. **Secrets stay server-side.** `LLM_API_KEY` goes in the host's `.env.local` (never committed, never printed). Copy
   `.env.local.example` keys, not values.
5. **Protect the endpoints before anyone else can reach them.** The lesson endpoint spends LLM tokens. Put it behind the
   host's login (Clerk in `nx-learning`) and add a rate limit before exposing it publicly.
6. **Copy, don't fork.** Copy `libs/core/src`, `libs/server/src`, `libs/ui-web/src` byte for byte. If a host needs a change in them, make
   the change here first (with `npm run check` green), then copy again. Keep a note of the source commit you copied.
7. **Prove it works.** Follow `checklist.md`: the host's own typecheck, lint, tests and build must still pass, plus one
   real lesson drawn in the host.

## Known limits (tell the user, do not silently "fix")

- Not an npm package yet: integration is by copying the folders into a host lib.
- No auth or rate limit inside `handleLesson`; the host provides them.
- React Native: built as `apps/mobile` (see `react-native.md`); PDF/video attachments and export are web-only.
- MP4 export is a future goal; nothing to integrate yet.
