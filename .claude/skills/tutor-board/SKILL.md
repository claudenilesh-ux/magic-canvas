---
name: tutor-board
description: How the whiteboard tutor in this repo works and how to improve it - lesson styles, the animation engine, camera direction, the self-review learning loop, checks, and the learnings log. Use before changing anything under src/, scripts/ or app/, and add a learnings entry after every improvement.
---

# Whiteboard tutor: architecture and how to improve it

One canvas plus a chat. The learner asks (text, picture or voice); an AI streams a lesson; code draws it, animates it,
directs the camera, reviews the result and remembers what to do better next time.

## Core rule: the AI picks, code draws
The AI only writes words and choices: a style, slots, item types, an animation recipe and its words. Code owns every
coordinate, size, colour, moment and camera move. Everything the AI sends is clipped and checked before drawing
(`cleanItem` in board.ts, `cleanAnim` in anim.ts). Never let model output set positions or timings directly.

## Map
| Layer | File | What it does |
|---|---|---|
| core (no DOM) | `src/core/board.ts` | styles (slot layouts), item checking, drawing pieces, `startBoard().add(step)`, camera focus per step |
| | `src/core/anim.ts` | animation engine: 9 looping recipes, `cleanAnim`, `drawAnim`, `ANIM_GUIDE` (prompt text) |
| | `src/core/elements.ts` | El model (editable shapes incl. `anim`), `fromShot`, renderer `drawEl(ctx, e, pen, appear, sec)` |
| | `src/core/review.ts` | measures each finished lesson, finding kinds + `ADVICE` |
| | `src/core/memory.ts` | learner prefs + review notes, `promptNotes` |
| | `src/core/session.ts` | chat session, stream consumer, scene layout, camera focus, edits, save/load |
| server | `src/server/lesson.ts` | prompt (TEACH, FORMAT, ANIMATIONS, EDIT, PICTURE), model call, retries |
| | `src/server/transcribe.ts` | voice to text (Whisper) |
| web | `src/web/Whiteboard.tsx` | canvas render loop, camera glide, pan/zoom, editing tools after a lesson |
| | `src/web/Tutor.tsx`, `Chat.tsx`, `Tools.tsx`, `platform.ts` | drop-in component, chat, toolbar, browser adapters |
| app | `app/` | thin Next.js shell |

React Native / Expo: reuse `src/core` as is; wrap a Skia canvas in the `Surface` calls; swap `platform.ts` (AsyncStorage, audio).

## Animation engine (`src/core/anim.ts`)
- A recipe is `(pen, params, t) => draws` in a 228 x 164 design box, scaled into the card. A frame depends only on `t`
  (seconds since the card appeared), so live playback and future MP4 export (render frame by frame offscreen) match.
- Recipes: stack, cluster, retrieve, call, hub, loop, gate, grid, trace. Each is a kind of motion, not a topic, so it
  fits many subjects (e.g. `loop` = any repeating cycle).
- Add a recipe: add its type to `Anim`, a `case` in `cleanAnim` (clip every word, clamp every number), a function in
  `RECIPES`, a line in `ANIM_GUIDE`; use it in `scripts/samples.ts`; `npm run check` (check-anim tests every recipe).

## Camera direction
- `startBoard().focus` = box of what the latest drawing step added; the footer step resets it to the whole page.
- `Session` turns it into `scene.focus`; at the end of a lesson focus becomes the whole lesson (zoom out).
- `Whiteboard` glides toward `scene.focus` while following (eased, `dt * 2.5`); manual pan/zoom stops following.
- So styles that teach one idea per card should ask for one box per step (Concepts does).

## Self-improvement loop
1. Runtime (every lesson): `reviewLesson` -> findings -> `learn()` stores notes -> `promptNotes` adds `ADVICE` to the next
   prompt. Learner preferences come from `"remember"` lines. To teach the tutor a new rule, add a finding kind + ADVICE
   + its detection in review.ts, and a check that triggers it.
2. Development (every change): add a dated entry to the learnings log below: what failed, the root cause, the rule now
   in code. Prefer turning a learning into code (prompt line, clean-up rule, review finding, check) over prose.

## Checks (run after every change)
`npm run check` (board, camera, layout for every style, draw, session, lesson route, anim), `npx tsc --noEmit -p .`,
`npm run build`, then a live browser test on http://localhost:3123 with the question the change is about.

## Rules
- Never print or write API keys; `.env.local` holds them. No commits, deploys or new dependencies without asking.
- Fewest files, shortest diff; root-cause fixes; one runnable check per piece of logic.

## Learnings log
- 2026-12-05 Empty board: the prompt allowed "0 to 3 items", so models sent words-only steps. Now 1 to 3, and the server
  asks once more when a lesson has steps but no items (check-lesson).
- 2026-12-05 Repeated "Noted for next time": only announce a preference that is new.
- 2026-12-05 Reference reel "AI Engineering in 9 concepts" -> Concepts style: 3 labelled rows x 3 numbered cards,
  warm paper (#f1efe9), typewriter taglines in row colour, "• TAG / TAG ↗" card foot, coloured title accent, taller page (h 1100).
- 2026-12-05 Long taglines shrank to unreadable size: wrap to 2 lines at a fixed size instead of shrinking.
- 2026-12-05 Lesson stopped at 5 of 9 cards: words-only steps used up the 12-step cap. Talk steps now have their own budget.
- 2026-12-05 Models paraphrase the title accent ("9 concepts" vs "9 AI Engineering Concepts"): fall back to its last word.
- 2026-12-05 Animation engine + camera direction (zoom to each card, glide to the next, zoom out at the end). Review now
  flags still cards (`no-motion`) and repeated recipes (`motion-repeats`).
- 2026-12-05 Replay (chat header): plays the latest lesson's saved steps again under a fresh key, so cards re-appear and
  the camera re-tours them; edits come back after; nothing is saved during it (check-session).
- 2026-12-05 The 30 s speech cap timer was never cleared (kept Node alive 30 s, leaked timers): `hold()` now clears it.
- 2026-12-05 A reload mid-answer saved an empty tutor bubble: on load it now reads "Interrupted. Please ask again."
