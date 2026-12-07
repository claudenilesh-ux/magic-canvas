# Handoff prompt: connect the whiteboard tutor to Archloom's existing canvas and chat panel

Paste everything below the line into a Claude Code session opened in
`/Users/nilesh/Documents/Interview Learning/nx-monorepo-practice-with-github-aws/nx-learning`.

---

## Task

Archloom already has the V2 workspace UI: rail, sidebar, the board canvas card with its drawing toolbar, and the AI
tutor panel on the right ("New lesson", "Hello, there", suggestion chips, composer with `+`, speed select, Stop and
Send). Mock UI-03-V02-home-new-lesson is the reference screen. The tutor panel is a mock today ("Local lesson
preview · no real AI", "Mock responses only").

Connect the real tutor behaviour from the standalone project at `~/Desktop/rive-svg-demo` to **Archloom's own UI**.
Do not drop in that project's UI. When a learner asks a question in the tutor panel, the lesson streams from the AI and
is drawn step by step on the board canvas, with animations and a camera that follows the drawing. The chat shows the
narration. Afterwards the learner edits the drawing with Archloom's drawing toolbar. Chat, board and learned
preferences survive a reload, kept separately for each Clerk user.

## Read first, in this order

1. This repo: `AGENTS.md`, `CLAUDE.md`, `docs/context/architecture.md`, `docs/context/code-standards.md`,
   `docs/context/ai-workflow-rules.md`, `docs/context/progress-tracker.md` (current state of V2).
2. UI contracts for the screens you touch: `docs/context/ui-design-v2/contracts/UI-03-V02.md` (home/new lesson),
   `UI-12-V02.md` (lesson states: welcome, streaming, follow-up, cancelled, completed, unsupported question),
   `UI-14-V02.md` (tutor panel 380px, tablet overlay, mobile tabs), `UI-18-V02.md` (playback, paused, reduced motion),
   `UI-06-V02.md` (drawing toolbar, text selection). Open their PNG mocks and HTML previews.
3. Tutor project: `~/Desktop/rive-svg-demo/docs/integration/README.md`, `interfaces.md`, `nextjs.md`, `checklist.md`,
   then `~/Desktop/rive-svg-demo/.claude/skills/tutor-board/SKILL.md`. Those files are the contract for the tutor code.
4. Existing Archloom code you will connect to. Read it fully before you change anything:
   `apps/next-app/src/app/editor/editor.tsx`, `editor/project-canvas.tsx` (React Flow project diagrams),
   `ui-v2/workspace-shell.tsx`, `ui-v2/drawing-toolbar.tsx`, `ui-v2/v2.css`, `ui-v2/workspace.css`, and wherever the
   tutor panel and composer are rendered (search for "New lesson", "Hello", "Ask anything about system design").

## Authorization and its limits

The contracts say "No real AI, backend, export or persistence changes" and "no new dependency". For this task the user
authorizes **real AI lessons through a server-side endpoint** and **tutor-only browser storage**. Before you write
code, confirm this with the user in one message. Everything else stays forbidden unless the user approves it
separately:
- no commits, pushes, merges or deploys;
- no new npm dependencies (none are needed);
- no database or Prisma changes;
- no changes to project diagram persistence, sharing or React Flow behaviour;
- no edits to shared Lit libraries (`libs/shared-ui`, `libs/shared-sections`) or `libs/design-tokens`;
- no edits to `proxy.ts`.

The working tree has the user's uncommitted V2 changes (`editor.tsx`, `project-canvas.tsx`, `workspace-shell.tsx`,
`v2.css` and others). Build on top of them. Never revert, reformat or overwrite them. Run `git status` and
`git diff --stat` before and after your work, and report the difference.

## How to build it

### 1. Tutor library (additive)
Follow `rive-svg-demo/docs/integration/nextjs.md` step 1:
- Copy `libs/core/src`, `libs/server/src` and `libs/ui-web/src` into `libs/tutor/src/`.
- Strip the `.ts` import endings with the given `sed`, and check that the `grep` prints nothing.
- Add `index.ts` (core only), `server.ts` and `web.ts` entry files.
- Add `project.json` and `SOURCE.md` (the source commit and date).
- Add the three `@nx-learning/tutor*` paths to `tsconfig.base.json`. This is the only edit to a shared config.

### 2. Endpoints
Add `apps/next-app/src/app/api/tutor/lesson/route.ts` and `.../api/tutor/transcribe/route.ts`, exactly as in
`nextjs.md` step 2:
- `runtime = "nodejs"`;
- a Clerk `auth()` check that returns 401 when signed out;
- `handleLesson` / `handleTranscribe`.

Then:
- Add placeholder `LLM_*` lines to the app's tracked `.env.example`. The user puts the real `LLM_API_KEY` in
  `apps/next-app/.env.local`. Never read it aloud, print it or commit it.
- Add a per-user limit on the lesson route (each call costs money): an in-memory per-`userId` sliding window is
  enough locally. Mark it `ponytail:` with a note that the shared Redis limiter is the upgrade path. Ask before you
  wire it to Redis.

### 3. Connect Archloom's tutor panel to `Session` (do not use `<Tutor>` or `Chat.tsx`)
Create one client hook, for example `apps/next-app/src/app/editor/use-tutor-session.ts`, that does this:
- Creates one `Session` from `@nx-learning/tutor` per signed-in user:
  `new Session({ endpoint: "/api/tutor/lesson", store: localStorage, storeKey: \`archloom-tutor:${userId}\`, speak })`.
- Subscribes with `useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion)`.
- Calls `session.load()` on mount and `session.stop()` on unmount or when the user changes. Keep the editor's
  existing rule that identity-scoped state is cleared when the user changes.

Map the existing panel controls to the session:

| Archloom control | Connect to |
|------------------|------------|
| Composer Send button and Enter | `session.ask(text)`. Disable while `session.busy` |
| Stop | `session.stop()` |
| Suggestion chips ("Consumer groups", "Show an example", "Quiz me") | `session.ask(chipText)` |
| `+` (attach) | file input → reuse `shrinkImage` from the tutor's `web/platform.ts` (export it from `web.ts`) → `session.ask(text, dataUrl)` |
| Mic (if the panel has one; otherwise ask the user where it goes) | `recordVoice` + `transcribe("/api/tutor/transcribe", blob)` from `platform.ts` |
| Speed select (0.5s …) | Pacing between steps. `Session` has no speed option today; see "Changes to the tutor source" |
| Message list | `session.messages` (`role` user/tutor/note, `text`, `error`), styled with the existing panel styles. Empty: keep the "Hello, there" welcome |
| "New lesson" header and the `×` button | keep the existing behaviour; "New lesson" may call `session.clear()` (ask the user) |
| Mock badge, "Local lesson preview" notice, "Mock responses only" footer | hide them when the real endpoint is configured. Keep them when the endpoint returns "The AI is not connected…" |

Map the lesson states from UI-12 to session state: `busy` means streaming; an `error` message means the recoverable
failure or the unsupported question; `stop()` means cancelled; the last tutor message when not busy means completed.

### 4. Connect the board canvas
The editor canvas today is React Flow and holds the **project diagram**. A lesson is a **separate whiteboard**. Never
write lesson shapes into React Flow nodes, the project snapshot or the project API.

Render the lesson on its own `<canvas>` layer inside the existing canvas card (same 14px radius and 24px dot grid).
Show it when the board is a lesson board ("Temporary board" / "AI Tutor" mode). React Flow stays mounted and
unchanged for project boards. If it is not clear from the code or mocks which mode shows which layer, ask the user
before building.

Reuse the tutor's `web/Whiteboard.tsx` for rendering, the camera (fit, follow `scene().focus`, show-all), appear
animations, and editing (select, move, resize, pen, shapes, text, eraser, undo and redo). **Do not re-implement
them.** It currently draws its own toolbar. To use **Archloom's `DrawingToolbar`** instead, Whiteboard needs a small
change (next section). Map the toolbar items:

| Archloom tool | Tutor tool |
|---------------|------------|
| Select | `select` |
| Pan | `hand` |
| Rectangle | `rect` |
| Square | `rect` with the aspect locked |
| Circle | `ellipse` with the aspect locked |
| Ellipse | `ellipse` |
| Diamond | `diamond` |
| Line | `line` |
| Arrow | `arrow` |
| Pen | `draw` |
| Text | `text` |
| Eraser | `eraser` |
| Undo / Redo | Whiteboard's `undo`/`redo` |

Marker has no tutor equivalent yet: use `draw` with a wide, translucent style, or leave it disabled and report it.
"Insert image" stays disabled, as the mock says. The zoom control ("- 100% +") binds to the Whiteboard camera.

Fonts: Archloom already ships Plus Jakarta Sans and Excalifont. Pass their families as
`fonts={{ hand: <Excalifont family>, sans: <Plus Jakarta Sans family> }}`. Do not add font files twice.

### Changes to the tutor source (make them upstream first)
Whiteboard needs these:
- optional controlled props `tool`, `onTool`, `toolbar={false}`, a camera zoom API, and `undo`/`redo` reachable from
  outside (a ref or callbacks);
- a pacing option on `Session` for the speed select.

Make every change in `~/Desktop/rive-svg-demo` first:
- keep the current standalone behaviour as the default;
- run `npm run check` and `npx tsc --noEmit -p .`;
- update `docs/integration/interfaces.md`;
- add a learnings-log line to its skill.

Then copy the files into `libs/tutor` again. Never patch the copy alone.

### 5. Theme and layout
Use the V2 tokens. Do not hard-code colours. The tutor's own CSS is not used (you are not rendering `<Tutor>`). Lesson
pages keep their paper colours from the core palettes.

Responsive behaviour follows UI-14:
- 380px panel on desktop;
- overlay on tablet;
- canvas and tutor tabs on mobile;
- 44px touch targets, Escape closes overlays, and focus is restored;
- reduced motion (UI-18): when `prefers-reduced-motion` is set, skip camera glides and loop animations.

## Definition of done (report every row as PASS / FAIL / BLOCKED / NOT RUN, with evidence)

| ID | Requirement | Evidence |
|----|-------------|----------|
| D1 | `npx nx typecheck next-app`, `npx nx lint next-app`, `npx nx build next-app` match the results you recorded before your change | command output |
| D2 | Existing next-app tests and the shared-library tests you touched still pass | counts |
| D3 | Signed in at `https://localhost:3443` (start with `npm run dev:archloom`), "Explain 9 AI Engineering Concepts" in the panel draws all 9 cards on the board, step by step, with looping animations; the camera follows, then shows the whole lesson | Chrome DevTools screenshots |
| D4 | Narration appears in the existing chat panel; Stop cancels; the chips and the picture attachment work | screenshots |
| D5 | Archloom's toolbar edits the lesson drawing (select, move, pen, shape, text, eraser, undo, redo) | screenshots |
| D6 | Reload restores the chat and the board; a second Clerk account in the same browser sees its own lesson only | screenshots |
| D7 | Signed-out `POST /api/tutor/lesson` returns 401; a 600-character question returns 400; over the limit returns 429 | curl output |
| D8 | Project boards still use React Flow unchanged: open a project, move a node, share dialog | screenshot |
| D9 | Desktop 1440×900, tablet and mobile 390×844 match the UI-03, UI-12 and UI-14 mocks | side-by-side screenshots |
| D10 | `git diff`: only new files, the `tsconfig.base.json` paths entry, and edits to the tutor panel, canvas and editor files listed in your report; no secrets | diff stat |

Update `docs/context/progress-tracker.md` with one concise entry. Do not create a new report file. End with the
final report format from `CLAUDE.md`: status, working functionality, DoD matrix, changed files, verification,
blockers, deferred work and next action.

## Deferred (do not build now; list them in the report)

- Saving lessons to the database (V2.06A);
- Redis rate limiting;
- MP4 export;
- the React Native app (`rive-svg-demo/docs/integration/react-native.md`);
- the Marker tool, if not mapped;
- spoken replies, if the panel has no voice toggle in the mocks.
