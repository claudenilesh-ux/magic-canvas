---
name: tutor-board
description: How the whiteboard tutor in this repo works and how to improve it - lesson styles, the animation engine, camera direction, the self-review learning loop, checks, and the learnings log. Use before changing anything under libs/, scripts/ or apps/web/, and add a learnings entry after every improvement.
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
| core (no DOM) | `libs/core/src/board.ts` | styles (slot layouts), item checking, drawing pieces, `startBoard().add(step)`, camera focus per step |
| | `libs/core/src/anim.ts` | animation engine: 19 looping recipes, `cleanAnim`, `drawAnim`, `ANIM_GUIDE` (prompt text) |
| | `libs/core/src/elements.ts` | El model (editable shapes incl. `anim`), `fromShot`, renderer `drawEl(ctx, e, pen, appear, sec)` |
| | `libs/core/src/review.ts` | measures each finished lesson, finding kinds + `ADVICE` |
| | `libs/core/src/memory.ts` | learner prefs + review notes, `promptNotes` |
| | `libs/core/src/session.ts` | chat session, stream consumer, scene layout, camera focus, edits, save/load |
| server | `libs/server/src/lesson.ts` | prompt (TEACH, FORMAT, ANIMATIONS, EDIT, PICTURE), model call, retries |
| | `libs/server/src/transcribe.ts` | voice to text (Whisper) |
| web | `libs/ui-web/src/Whiteboard.tsx` | canvas render loop, camera glide, pan/zoom, editing tools after a lesson |
| | `libs/ui-web/src/Tutor.tsx`, `Chat.tsx`, `Tools.tsx`, `platform.ts` | drop-in component, chat, toolbar, browser adapters |
| shared react | `libs/react/src/useSession.ts` | `useSession()`: Session lifecycle hook, React only (web + React Native) |
| app | `apps/web/app/` | thin Next.js shell |

Nx monorepo (npm workspaces): `apps/web` (Next.js), `libs/core` = `@tutor/core`, `libs/react` = `@tutor/react`,
`libs/server` = `@tutor/server`, `libs/ui-web` = `@tutor/ui-web`. Libs import each other by package name with deep paths
(`@tutor/core/session.ts`); inside a lib, relative `./x.ts`. `scripts/check-boundaries.ts` enforces who may import what.
Run: `npm run dev` (`nx dev web`), `npm run build`, `npm run typecheck`, `npm run check`, `npm run graph`.

React Native / Expo: reuse `libs/core/src` and `libs/react/src` as is; wrap a Skia canvas in the `Surface` calls; swap `platform.ts` (AsyncStorage, audio).

## Animation engine (`libs/core/src/anim.ts`)
- A recipe is `(pen, params, t) => draws` in a 228 x 164 design box, scaled into the card. A frame depends only on `t`
  (seconds since the card appeared), so live playback and future MP4 export (render frame by frame offscreen) match.
- Recipes: stack, cluster, retrieve, call, hub, loop, gate, grid, trace, and the widget pack: graph, bars, progress,
  wave, flow, cube, carousel, focus, prompt, keys (`ANIM_KINDS`). Each is a kind of motion, not a topic, so it
  fits many subjects (e.g. `loop` = any repeating cycle).
- Add a recipe: add its type to `Anim`, a `case` in `cleanAnim` (clip every word, clamp every number), a function in
  `RECIPES`, a line in `ANIM_GUIDE`; use it in `libs/server/src/samples.ts` (`MOTION` holds the widget pack); `npm run check`
  (check-anim: every recipe is in a sample and in the guide, draws without error, moves, and stays in its box).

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
`npm run check` (board, camera, layout for every style, draw, session, lesson route, anim, design, film, pdf, export,
creative), `npx tsc --noEmit -p .`,
`npm run build`, then a live browser test on http://localhost:3123 with the question the change is about.

## Integration into other apps
Host apps (Next.js, React Native, the nx-learning monorepo) follow `docs/integration/`. Keep `interfaces.md` true
when you change a public type, prop, endpoint field or env var.

## Rules
- Never print or write API keys; `.env.local` holds them. No commits, deploys or new dependencies without asking.
- Fewest files, shortest diff; root-cause fixes; one runnable check per piece of logic.

## Learnings log
- 2026-12-07 Nx monorepo: src/ split into libs (core, react, server, ui-web) + apps/web. Node runs the checks on
  workspace packages (symlinks resolve to libs/, so type stripping still works). Nx's TUI hangs the preview runner:
  launch.json runs `npm run dev -w @tutor/web`. Lit was not used: web components need a DOM, React Native has none.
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
- 2026-12-05 Editing UX (from user feedback): the pen stays active stroke after stroke (other tools still return to
  select); pen ink is a filled, tapered outline sized `inkSize(width)` (about 4.5 x width), thinner at speed; 7 fonts
  (`FONTS` in elements.ts; extras are system font stacks set in Tutor.tsx, no downloads) with a "More fonts" list;
  typing in a shape is centred with no frame, and Enter on a selected shape starts typing.
- 2026-12-05 Integration docs in `docs/integration/`: core is platform-free; hosts copy `src/` into a lib and strip the
  `.ts` import endings (host tsconfigs reject them); React Native needs a Skia `Surface` adapter (spec, not built yet).
- 2026-12-05 Design references: chat attach takes a picture or video (3 frames max, Groq vision limit) -> `/api/reference`
  -> `cleanDesign` -> theme in memory. Memory is per user and "Forget all" wipes it, so good learnings get baked into code.
- 2026-12-05 Baked in (no memory needed): short card text + full pages + key-idea footer in the prompt; Concepts must fill
  6 or 9 cards; Deep Dive's built-in look is cream paper, crisp cards, teal accent (from the 6:16 PM reference video);
  small-card subs shrink (down to 13 px) before being cut; arrow labels stay inside the page; a missing footer is drawn
  from the last step's recap sentence (session.ts). Prompt rules alone were not reliable: enforce in code where possible.
- 2026-12-05 Fresh-user test: AI picks Concepts/Versus for attention questions, rarely Deep Dive; one run stopped after
  1 card (direct route call was fine: flaky provider). Browser pane typing did not reach the chat textarea; use the
  native value setter + `requestSubmit()` in JS for tests.
- 2026-12-05 Style choice: one example per style in the prompt (`EXAMPLES` in lesson.ts: question, line 1, first step;
  check-lesson runs each through startBoard) + sharper picks (deepdive = how/why ONE mechanism works; concepts only for
  a whole-field overview). "How does attention work" moved from Concepts to Deep Dive. Cost: ~1.2k more prompt tokens
  per call, so Groq's free-tier tokens-per-minute limit is hit sooner (3 quick calls in a row got "Too many questions").
- 2026-12-05 Video export (Export button in chat header): `core/timeline.ts` turns a lesson's saved steps into a film
  (sentence clips, shape birth times, camera shots); `web/frame.ts` paints any moment (live canvas shares `paint`);
  `web/video.ts` encodes every frame with WebCodecs via Mediabunny (approved dep) -> MP4, AAC voice track mixed with
  OfflineAudioContext. Layout is 1080 px on the short side at every resolution, so 720p and 4K frame the same.
  1080p 71 s lesson: exported in ~49 s, 7.5 MB; 4K portrait ~5 min. Voice: `/api/speech` -> Groq Orpheus (200 chars
  max per request, wav only, voices hannah/diana/autumn/austin/daniel/troy) needs the org admin to accept the model's
  terms first (`model_terms_required` -> 403 with a plain message). React dev runs effects twice: never let one
  effect run's abort signal into a shared cache. Auto-footer narration must not repeat the last sentence.
- 2026-12-05 Footer lost its last word ("…deployed" without "intelligence"): `cleanItem` clipped footers at 90 chars,
  though the footer already shrinks to fit. Cap is now 140 (check-board). Text also gets `fillText` maxWidth = its box
  (check-draw), so a font wider than `P.em` guessed squeezes instead of running off the page.
- 2026-12-05 PNG and PDF export (Export dialog): `drawPage` paints each finished page at its own shape (2 px per unit, no
  empty space), watermark in a strip under the page so it never covers the title. PDF is hand-written (`core/pdf.ts`, one
  JPEG per page, no dependency; check-film verifies xref offsets). Every export file name ends in a time stamp.
- 2026-12-05 Export lives in the chat, no dialog: `core/exportAsk.ts` reads "export as MP4 16:9 720p / 4K 60fps / PDF / PNG",
  and after one export a tweak ("add subtitles", "make it 4K", "remove the watermark") makes it again from the last
  settings (Session.lastExport). An explicit ratio beats "reels". The reply is a file card (preview, details, Download),
  never an automatic download. 4K 60 fps of a 33 s lesson takes ~2 min. Wide video: styles without their own `landscape`
  layout are spread sideways ×1.6 (`wide()`); wide cards use 30/16/14 px text and the picture fills the right side.
- 2026-12-05 Portrait video: every page is stretched below the heading to 1360 tall (`tall()`), so it fills a 9:16 frame
  (99%) and cards grow taller, and box text grows with box height. Tall numbered cards scale their text by h/264 (up to
  1.3). Lanes and branches in portrait are ordered so linked neighbours sit side by side (Pipeline: down the left lane, up
  the right; Mind Map: clockwise round the centre); otherwise the hand-off arrow cuts across cards.
- 2026-12-05 Readable small text in video: anim labels of size ≤10 draw ×1.4 (`LABEL`); chips size themselves to that,
  and labels inside circles or fixed boxes pass a max width so long words squeeze instead of spilling. A long footer
  wraps to a second line UNDER the first and the page grows 36 (going up runs into the last row of cards).
- 2026-12-05 Layout follows the card count, not only the frame: a film knows the whole lesson, so `film()` passes
  `slotsUsed()` to `startBoard`, and a style's `few` layouts take over when it uses ≤ `upTo` slots (Concepts with 6:
  page 2×3 rows, portrait 2 groups side by side × 3 cards down, landscape 2 rows of 3 wide cards). The live board keeps
  the 9-slot page while drawing (the count is not known yet). check-layout fails if > 130 units sit empty under the cards.
- 2026-12-05 BUILT 2026-12-06 (see below): "Code Reel" style from the 11.34.11 PM screen recording (dev reel, @techwith.ram
  look). Off-white paper, monospace everywhere, one scene per step (like Spotlight). Each scene: a small spaced-caps kicker
  ("THIS GITHUB REPO HAS"), a big mono headline with one green word, and one widget: terminal bar ("$ git clone …"),
  folder tree, big number + caps label, agent status list (dot face, name, status, check), flow chart
  (task → orchestrator → agents → report), progress-bar card (eval suite %), checklist card, link/repo card, "● live · url"
  pill. Captions in mono with the key words green. Pick it for developer topics: repos, tools, projects, how to build or
  ship something. Needs new Item types plus validation in cleanItem, a STYLES entry, an example in lesson.ts EXAMPLES, and
  layout and draw checks.
- 2026-12-06 Preview, then Play: a new lesson or a change is built as a silent preview (300 ms a step, no speech, camera
  follows), then the reply gets `ready` + `asks`: a "Play lesson" button (runs `replay()`, the words and voice at
  reading pace) and up to 3 change chips (review findings first, never the change just asked for). Only the latest
  ready reply shows them. The narration still lands in the reply as the lesson's script (check-session).
- 2026-12-06 Lessons from the learner's own material: a message over 500 characters, or an attached PDF/TXT/MD, is sent
  as `source` (12k chars max; PDF text read in the browser with pdfjs-dist, a scanned PDF goes as a picture of page 1).
  The server wraps it in `<material>` (tags inside are stripped) and adds the SOURCE rules: use their words and order,
  add no facts, hooks or analogies, pick the style by the material's shape. Pictures are read the same way: the vision
  model now copies every text verbatim, then the layout. No half-empty-page follow-up for material or pictures (they decide
  the card count; it also cost a 429). The tutor learns: `offSource` (review.ts) flags a lesson whose card words come < 60% from
  the material -> "off-source" note in the next prompts. A learner's own ask ("for kids") still adds a hook: fine.

- 2026-12-06 Spotlight is a stage: `glow: true` on the style puts `glow` (the page's accent, so a theme recolours it) on
  every shot -> scene and film pages. `backdrop()` in frame.ts paints it in code (no image files, same every frame):
  paper deepening toward the floor, a light cone from the top centre, a white pool behind the card, a dot pattern
  thinning toward the light, 8 fixed sparkles. Live: clipped to the page; video: the whole frame; PNG/PDF: the page.
  Dev server HMR left the open tab on old code: reload before judging a canvas change.
- 2026-12-06 Two drawing skills. `code`: a macOS editor window (dark panel, three lights, file name) with coloured
  code; `tokens()` colours keywords / Types / strings / numbers / calls / tags / comments (`#` only for py, sh, rb,
  yaml), words between JSX tags stay plain; indentation kept, 16 lines x 60 chars; when a file does not fit at 10 px
  the window shows what fits plus "⋯ N more lines" (seen: 23 lines spilling out of a whiteboard slot). Prompt: teach
  code in spotlight, one window per step with only that step's part. `art`: the AI writes up to 12 SVG paths in a
  100 x 100 box with named colours (ink, muted, accent, blue, red, green, amber, white) and an optional code-drawn
  pattern (dots, grid, lines, waves, stars); `artPath` lets only path commands and points inside the box through,
  and the drawing's own bounds are fitted to the slot (models draw small, in a corner). Models skip art unless told:
  the prompt now asks for art when the learner says "draw" or the topic is a physical thing.
- 2026-12-06 Code Reel built (`codereel`, `libs/core/src/reel.ts`): a bare style (no page heading, up to 12 scene pages), one
  `scene` item per step = kicker (spaced caps) + mono headline whose `green` phrase is bold green (not found: last
  word) + one widget: number, terminal, tree, agents, flow, progress, checklist, link, live, words, code (reuses the
  code window). Each widget is laid out at natural size around (0,0) and scaled (max 2x) into the room under the
  headline, so page, tall and wide video all fit (check-board runs all 12 sample scenes in 3 layouts, no collisions).
  Flow connectors are `flow` arrows (diagonal plain lines tripped picture-spills in the wide layout). The headline's
  green words go on the shot as `keys`: video captions on such pages are mono on the paper (no band, no grid) with
  those words bold green. Footer is centred mono. New font `codebold` (weight 700, not in the picker). Live test:
  "How do I build and ship a multi-agent AI app with LangGraph?" picked codereel by itself (6 scenes: number,
  terminal, code). Seen: the model wrote "Hook: ..." literally in the narration (TEACH says "open with a hook").

- 2026-12-06 Auto key-idea line (open item 2): a long last sentence was cut with "…" at the bottom of a RAG video.
  `keyLine()` (session.ts) keeps a sentence <= 80 chars whole; a longer one becomes its longest leading clause <= 80
  (cut at , ; : — or before and/but/so/which/because/while/where/that), else whole words with no dangling joiner.
  Never an ellipsis (check-session).
- 2026-12-06 Open item 3 (Whiteboard 4 of 6 slots, no footer): models send items on their own line (no say/add). The
  board drew them, but the session saved the raw line, so (a) a bare footer line was reviewed as "no footer" (seen
  on many lessons) and (b) a bare last item left the auto-footer with no sentence, so no footer. Now `asStep()`
  (board.ts) normalises every line once, the session saves that step (`bare: true` when it was not narrated), and the
  auto-footer uses the last sentence the tutor really said (check-session "bare lines"). The 4 of 6 page itself: the
  half-empty follow-up fires, but on Groq's free tier it often gets 429 and the page stays as it was.
- 2026-12-06 Open item 4 (exports not seen yet), checked frame by frame from real MP4s made in the app (lesson
  injected by stubbing fetch for /api/lesson, frames read back through a <video> into a canvas): 6-card Concepts
  16:9 (3x2, footer shows), the Training `loop` labels (epoch/loss/update stay put through the whole loop, "done"
  pill clear), Pipeline 9:16 ("ship" label sits clean between lanes): all fine. Mind Map 9:16 was wrong: the
  model's link Supervised->Semi-supervised ran straight down x=240, the same line the hub's spokes use, so it read
  as one arrow. `arrow()` avoided cards and labels but not other arrows. Now each page keeps every link's segments
  (`wires`, keyed by link so a redraw replaces its own); a route clear of other arrows wins, else the old choice.
  Arrows out of the same card ignore each other (spokes share a trunk). New candidate: a bracket round the outside
  (out of a's side, along, into b's side). The footer line's band is an obstacle for routes and labels too.
  check-layout: no two arrows share >30px of line (failed on mindmap portrait and whiteboard before the fix).
- 2026-12-06 Creative mode, phase 1 (look). The user called the Spotlight stage "a 90s gradient"; the reference
  (a motion-design short) uses big soft light, no hard shapes. `backdrop()` (frame.ts) no longer draws the hard cone
  of light, sparkles or dots: a pale wash (near-white top, pastel of the accent at the floor), three soft blobs in
  hues within 40 degrees of the accent (`stageColors()`: saturation <= 70, lightness 82-97, checked in check-board),
  a white haze behind the card, two faint dashed doodle loops near the edges, and a fixed 128px film-grain tile
  (stops banding in video). New font: Instrument Serif (OFL, apps/web/app/fonts), regular as `serif`, italic as font
  `italic` (lesson text only, part flag `serif`, SERIF_EM 0.42). Spotlight subtitles are serif italic: the
  editorial mix of the reference. Seen in the app and a 1080x1920 export. Next phases: motion tracks per element
  and scene transitions, kinetic type, widget pack, the Creative switch in the chat.
- 2026-12-06 Creative mode, phase 2 (motion). Elements get `enter` (elements.ts): rise, pop (spring with one soft
  overshoot, about 1.15), blur (ctx.filter where the surface has it, else a plain fade), count (the number rolls up
  in its own format: commas, decimals, unit; only values >= 10 or with decimals). Each has its own length (`ENTER`)
  and ends exactly at rest, so pictures and the last frame match. fromShot gives them on scene pages only
  (Spotlight `glow`, Code Reel `keys`): cards pop, big numbers count, italic words blur in, the rest rises; other
  styles keep the calm fade. Alpha in drawEl/drawAnim/drawFlow now multiplies the canvas's alpha, so a whole page
  can fade. Scene pages no longer slide: `sceneAt()` (timeline.ts) gives from/to/k over CUT 0.8 s and drawFilm
  melts one stage into the next while the old page drifts forward and is gone in the first 40% (a full-length
  cross-fade read muddy: two big numbers on top of each other). Each scene mirrors the stage's blobs its own way and
  tints the floor warmer or cooler; the blobs drift slowly in video. The live board loop keeps painting for the
  longest entrance (a count stopped mid-roll when it used APPEAR). Checks in check-film. Seen: stat values are cut to
  8 characters ("29.5 days" -> "29.5 day"), older than this work.
- 2026-12-06 Creative mode, phase 3 (moving type). Spotlight titles are editorial headlines (`headline()`,
  board.ts): small words (the, a, how, to, of ...) in serif italic at 0.8 size, the rest in heavy sans (part flag
  `heavy`, HEAVY_EM 0.62), the last key word in the accent; one part per word on one baseline, shrunk together to
  fit. Each word is its own element, so the header now comes in word by word (film: header shapes on scene pages are
  staggered too, even with no opening sentence). New entrance `type` for mono left-aligned lines on scene pages
  (code windows, terminals): letter by letter behind a caret, about 28 letters a second (0.3-1.5 s), and `after()`
  makes each typed line finish before the next starts, in the film and on the live board. The AI cannot pick the
  accent word yet (titles also show in chat and file names: markup there waits for the Creative switch). Gotcha: an
  export right after editing core modules can run the old module; reload the page before checking a video.
- 2026-12-06 Creative mode, phase 4 (widget pack). Ten new anim recipes: graph (line draws on, a dot rides the tip
  with the value), bars (spring up, values count), progress (fill + shine, percent, stages tick), wave (playhead,
  played bars light), flow (light packets along a chain, nodes ring on arrival), cube (wireframe 3D turning over its
  shadow, back edges dashed), carousel (cards slide, neighbours peek), focus (a ring hops tiles, settles, rest dim),
  prompt (typed question, dots, reply writes), keys (playhead over keyframe tracks). Sample `MOTION` in samples.ts.
  New check: everything a recipe draws stays in the 228 x 164 box (it caught the carousel's far cards sliding out;
  past the peek they now fade in place). Gotcha: check the box with structured calls, not the log string (a drawn
  number like "5,663" has a comma). Gotcha (browser): the pane may be narrower than it looks; an overlay canvas wider
  than innerWidth is cropped, which looks like a cropped video. Widgets show in concepts cards only; spotlight scenes
  get them with the Creative switch (phase 5).
- 2026-12-06 Creative mode, phase 5 (the switch). Chat header "Creative" checkbox -> `session.creative` -> request
  `creative: true` -> lesson.ts adds `CREATIVE` (storyboard rules + one example; the creative style and example are
  hidden from the normal prompt) and the session forces style `creative` on new lessons (not edits), whatever the
  model wrote. Style `creative` (board.ts, `motion: true`, bare + glow, build look): one `scene` per page, drawn by
  `creativeScene`: kicker, `headline()` with the AI's accent phrase (`green`; falls back to the last key word; two
  lines when one would be small), and one widget: any anim recipe on a card, or a number that rolls up. `bg` picks a
  stage from `BACKGROUNDS` (reel.ts): lilac, peach, mint, sky, rose, lemon, and dark navy, charcoal (dark paper: light
  words, `isDark()`; frame.ts `backdrop` paints a night stage). No bg: lilac and peach alternate. Review kinds
  still-scene, scene-repeats (same recipe twice in a row), too-many-colours (> 2 stages), storyboard-length (4-10).
  A Creative lesson exports at 60 fps unless the message names a rate (`parseExport(text, smooth)`). Check:
  scripts/check-creative.ts. Gotcha: a big number's label must sit below vs * 0.22 (its descent), else they touch
  in landscape. Not yet tried with the real model (rate limit); 9:16 widgets sit mid-frame with some air below.
- 2026-12-06 Beginner scripts. TEACH now gives the narration an 8-part method (situation + problem, name + short
  form + plain definition, one analogy, say the plan, First/Next/Then/Finally, explain each word, a concrete example,
  benefit + limit, "In simple terms" close), 3-5 sentences and 35+ words a step, 400-650 words a lesson; `SCRIPT` in
  lesson.ts is the learner's own RAG script as the tone model ("copy its tone, never its words"). Limits raised to fit:
  say clip 900 chars, up to 8 caption sentences a step. Pace slowed everywhere from one constant: `WORD_SECONDS` 0.43
  (~140 wpm) in timeline.ts drives the video and the live Play (`readTime`, no 6 s cap any more), 0.5 s between
  sentences, browser voice rate 0.85. Seen on the real model (first try): the right shape but short (~250 words) with
  the hook, name and analogy as three one-line steps, so the rule now says what the first two steps hold.
- 2026-12-06 Own Groq key. Chat "Key" button: the learner pastes their own key; `ownKey` (platform.ts) keeps it in
  localStorage only, `keyedFetch` adds it as `x-llm-key` to same-origin calls only (lesson, reference, transcribe,
  speech). Server `libs/server/src/key.ts`: `apiKey(req)` takes a well-formed sent key over LLM_API_KEY (never logged);
  `refusal()` turns the provider's 401/429 text into plain words with the wait in minutes, and says whether it is
  the daily limit ("Today's AI limit is used up. Try again in 8 minutes, or add your own free Groq key"). Why: the
  free tier is 200k tokens a day for gpt-oss-120b and one lesson costs ~5.5k prompt tokens plus the answer, so a
  shared key runs dry after ~25 lessons. Check: scripts/check-key.ts. Limit: the key works only with LLM_BASE_URL's
  provider (Groq by default); a key in localStorage is readable by any script on the page, so keep the page free of
  third-party scripts.
- 2026-12-06 UI tidy + any-provider key. Layout is now rail | canvas | chat. `Sidebar.tsx`: icon rail (new board,
  replay, settings); settings open in an overlay drawer (Creative, Voice, own AI key, what I learned; Esc closes).
  The chat has no header any more. Whiteboard: one tool icon (`.tutor-dock`) folds the toolbar, properties panel and
  zoom bar; a tool shortcut key opens it. Own key works for any provider in `libs/core/src/providers.ts` (Groq, OpenAI,
  Anthropic, Gemini, OpenRouter, Mistral, DeepSeek, xAI, Together): provider from `x-llm-provider` or the key's
  prefix, optional `x-llm-model` (lessons only). `llm(req, need)` in key.ts picks base/model; needs a provider lacks
  (vision, stt, tts) fall back to the app's key. Only fixed https hosts are called (no learner URLs: SSRF). OpenAI and
  Groq take `max_completion_tokens`, the rest `max_tokens`; Groq-only fields via `extras()`. Gemini returns errors as
  an array and a bad key as 400 "API key": `errorOf()` and `refusal()` handle it. Check: scripts/check-key.ts.
  Verified live with fake keys: Anthropic, OpenAI, Gemini, DeepSeek all show "Your API key was refused".
  Limit: default model names (gpt-4.1-mini, claude-sonnet-5-5, gemini-flash-latest, grok-4…) not tried with real keys. Gemini: named models get retired for new keys (gemini-2.5-flash gave 404 "no longer available to new users"), so use the -latest alias; refusal() now shows the provider message on a 404.
- 2026-12-06 Longer narration for Gemini. FORMAT still said "2 to 4 short spoken sentences" while TEACH said 3 to 5 and
  35+ words, and the model followed the shorter one (~40 words a step). Both now say 4 or 5 sentences, 50 to 80 words,
  a whole lesson 450 to 700 words, and EXAMPLE_GUIDE agrees. Live (Gemini, "Explain RAG system in details."): steps
  went 40 -> 56-64 words; the total is still ~300 because the model drew 5 steps (deepdive style) not 6 to 9. Limit:
  steps per lesson follow the style's slot count; a "add more steps when short" second pass is not built.
  Lesson: keep one length rule in the prompt; two different numbers mean the smaller one wins.
- 2026-12-06 Creative widgets cut words mid-text. Gemini wrote "Prompt + Docs" / "Accurate Reply" for 8-char slots and
  `str()` sliced them to "Prompt +" / "Accurate". `fit()` in anim.ts now drops whole words (and any dangling "+", "&",
  "-") and only cuts a single over-long word; retrieve's slots hold 14 chars and shrink to the box (`write` max width).
  Check: check-anim (cleanAnim keeps "Prompt + Docs", drops a dangling "+"). Verified live: replayed Gemini's real
  storyboard, scene 4 reads in full. Lesson: models ignore character limits, so clip by words, never by character.
  Note: each new question adds a row to the canvas (older lessons stay above); exports use the latest one only.
- 2026-12-06 Engaging wait. `Waiting.tsx`: `Steps` (chat: five steps tick off every 2.6 s, spinner on the current one,
  glide bar; last step reads "Almost there" until the lesson lands) and `Sketching` (empty canvas while the first
  reply is awaited: three storyboard cards float and shimmer, a one-line current step; Creative gets a navy card and
  "Directing your video…"). CSS only, off under prefers-reduced-motion; the steps are a story, not real progress.
  Also: lesson calls retry 500/502/503/504 twice (2 s, 5 s; LLM_RETRY_MS overrides) because Gemini answered
  "503 high demand"; the fallback error now quotes the provider's words. Check: check-key (3 calls, then success).
- 2026-12-06 Layout brain + studio look. `plan.ts` `planLesson`: after the lesson is drawn it plans what goes where per
  style (cards, arrows, slots), measures with `review.ts`, repairs in this lesson (trim only the items the finding
  names, never the whole lesson) and posts a "Layout plan" note in chat (cards, arrows, overlaps checked, what was
  fixed). Whiteboard now has a warm paper, four saturated card tones cycled by `CYCLE[item.at % CYCLE.length]`, tabs,
  soft shadows, serif headline (`studio` flag in board.ts). Decorations carry `deco: true` so review skips them
  (otherwise every shadow was a "cards-overlap"). `clip()` never ends on a filler word ("…application for").
  Checks: check-plan (crowded lesson: label-dropped before, none after), check-layout (12 styles), check-board tones.
  Verified live: Facebook 8-step lesson, 6 cards + 6 arrows, no overlaps, "Query graph" shortened to "Query".
  Lesson: a visual check needs the dev pane at desktop width; the Send button was hidden under the Next dev badge, so
  type then press Enter (waits for the stream to land, screenshot only after ~10 s).
- 2026-12-06 Creative came out as tiny cards ("Instagram"): Gemini ignored `type:"scene"` and sent boxes/stats/links,
  and the creative stage drew each as a 12px card in a strip. Root cause is the model, so code now owns it:
  `cleanItem` (board.ts) takes `ctx.motion` and turns box/stat/list/code/note into scenes (`asScene`: title -> head, stat
  -> number widget, list -> checklist widget, code -> code widget) and drops links. CREATIVE prompt opens with "EVERY
  item is type scene", lists the widgets, and asks for >= 4 different recipes/widgets in 6 scenes. Check: check-creative
  ("boxy" lesson). Lesson: never rely on the model to follow a type list; map what it sends to what the style draws.
- 2026-12-06 Layout brain fixes found live. (1) `shorten` cut one long word ("fan-out" -> "fan-ou"): now it returns the word
  whole and a later round drops an arrow label. (2) 8 whiteboard parts made page 1 with 6 cards and page 2 with 2 (mostly
  empty): `Style.more` gives 7-9 parts a three-row page (h 890) when the whole lesson is known (`build` in session.ts now
  passes `slotsUsed`; videos keep their own pages). Checks: check-plan (shorten), check-board (8 parts, one page),
  check-film (11 cards -> 2 pages). Icons: tick/close/play are SVG, not the "✓ ✕ ▶" glyphs (they sat off-centre).
- 2026-12-06 Rehearsal + token diet. Settings has a "Rehearse" checkbox (development builds only): with it on, /api/lesson
  answers from `libs/server/src/rehearsal.ts` with no AI call (zero tokens, works with the quota used up). Type a style id
  (versus, mindmap ...) for its sample, "instagram" for the messy replies Gemini sent (8 parts, a long hyphenated arrow
  label, boxes in Creative); anything else plays the whiteboard sample. Add a new failing live reply there
  first, then fix the code and keep the case. Prompt size: Creative sent ~5.4k tokens; `CREATIVE_FORMAT` drops the other
  styles' items, slots and examples, so it is ~2.3k (-58%). Check: check-creative asserts the Creative prompt is under
  60% of the normal one. A converted box gets a motion by name (`motionFor`); review counts any widget as motion.
  Normal prompt is still ~4.8k tokens (TEACH + SCRIPT + FORMAT + examples): next cut is to send only the examples for the
  styles the question could pick.
- 2026-12-06 Rehearsed all 12 styles in the browser (Settings > Rehearse). Layout: whiteboard, pipeline, deepdive, spotlight,
  mindmap, roadmap, toolbox, versus, concepts, cheatsheet, creative: no overlaps, plan note present. The cheatsheet sample
  had 6 boxes in one step but a step takes at most 4 items (the rest were dropped, review said "items-dropped 2 of 6"):
  sample split in two steps. Open polish: mindmap's explicit skip arrow ("mixes", first branch to fourth) runs under the
  middle cards with its label half hidden by a card edge, and review does not flag it; codereel strips pan while drawing.
- 2026-12-06 Skins: every style used the same hand-lettered look, so notes all felt alike. `SKINS[id]` in board.ts gives a style
  its own fonts (card title face, bold/UPPER, body face), tone palette, card radius/shadow/tab, arrow colour and lane panels;
  `startBoard` sets `sk` and `crisp`, and swaps `P.em` for `FACE_EM[face]` so words fit the real letter width (a wider skin
  font without it made footers spill: check-design caught it). Look: whiteboard = sans titles + serif headline, mindmap =
  rounded pill bubbles, pipeline = mono blueprint with blue/amber lanes, versus = italic serif editorial coral vs teal,
  toolbox = condensed CAPITALS catalogue. Spotlight, concepts, codereel, creative keep their own looks. Merged styles
  (deepdive->versus, roadmap->pipeline, cheatsheet->whiteboard) go through `MERGED`; tests and samples must use the
  surviving id. To add a skin: add an entry, check in the browser with Rehearse on (type the style id), run `npm run check`.
- 2026-12-06 Arrow labels now also avoid the two cards the arrow joins (they were left out of the obstacles, so Mind Map's
  "mixes" label sat on the first card's edge). Browser: label now beside the arrowhead, clear of all cards. Pipeline's "ship" label
  straddled two lane panels: `arrow` now takes the panels and first tries labels wholly inside or outside every panel (falls
  back to any clear spot). Browser: "ship" sits inside the Delivery panel under the hand-off line. Rehearse is not saved: tick it again
  after every page reload (a stale tick after a hot reload can mislead).
- 2026-12-06 Headline gap: headline words and the Concepts heading were placed with an average letter width (HEAVY_EM 0.62 /
  P.em 0.56) that is wider than the real bold sans (about 0.45), so a 40px gap opened before the accent word. They now use
  `advance()` with `BOLD_W` / `ITALIC_W` (per-letter advances measured in the browser from the shipped fonts, board.ts), and
  fromShot sizes heavy and serif text boxes by the same table. Re-measure the tables if a font file changes.
- 2026-12-06 Concepts as the model for the other styles (the user liked its animation, fonts, colours and icons, and asked for
  a consistent theme and NEW animations and icons, not copies):
  * Whiteboard skin `cards: true`: every box is a Concepts-style card (hairline, number, mono tagline, coloured tab, bold title)
    with a moving picture or its icon, so colours, fonts and scale match across the lesson. Slots are tall (262) because the
    picture needs room; a box with neither icon nor anim gets `motionFor(title)`. 7-9 parts keep the small 3-row layout.
  * Six new animation recipes in anim.ts (the "studio" family: solid tones, a spring `pop`, one idea each): orbit, balance,
    belt, bloom, gauge, layers. The AI is told about them in ANIM_GUIDE; check-anim covers them through the Whiteboard sample.
  * New flat icon family `libs/core/src/icons.ts` (STUDIO_ICONS), drawn by any skinned style (`pics()`), plus 8 new names:
    rocket, shield, bolt, key, bell, target, book, chip. The sketch look keeps its hand-drawn pictures.
  * Arrows: a flat arrow blocked by a card between its ends now hops level, out of one card's side and into the other's, above
    or below the blocker (no detour through the gap between rows); routes keep 11px off other arrows. Labels stay 8px off their
    own two cards and may drop to size 15 on a short arrow.
- 2026-12-06 "Not old school": a style without `look: "build"` drew in the sketch look (wobbly outlines, hand font) even with a
  skin. Skinned styles now always draw crisp (`look = SKINS[id] ? "build" : style.look`), the Whiteboard skin has `face: "sans"`
  (notes, arrow labels and footers were still hand-lettered), the footer is a soft pill, and rules are straight (`flat`).
  Mind Map: hub in the middle, three tall tinted cards above and two below (`cards`, `cardsFrom: 1`, `tinted`), its own wide
  layout; `card()` keeps a skin's lettering for the small words (`mono = !sk.face`). Sketch-look styles (Spotlight glow aside)
  stay hand-drawn only when no skin exists, so new styles should get a skin first.
- 2026-12-06 Gradient wash: a skinned style's page carries `wash` (its accent), painted by `backdrop(..., calm)` in frame.ts: the
  Spotlight light drifting behind the cards, no doodles or haze. Live canvas repaints ~30fps while a wash is on screen; video
  frames and page pictures use it too. It is not `glow` (glow marks a scene for the film timeline). Tests that compare a film
  page with a lookAt rect must drop `wash` as they drop `paper`.
- 2026-12-06 Toolbox, Versus, Pipeline joined the card family (`cards`, `tinted`): their base pages are taller (860-940) so each
  option/step is a real card (wide variant: words left, moving picture right) and each has its own landscape layout (a
  derived `wide()` layout drops h/foot, so any style with a tall base page needs an explicit `landscape`). Card width is
  `sideRoom - 110` (distance to the nearest slot beside it, minus the room arrow labels need), so portrait video cards use
  their full 300-340 instead of a fixed 200: that was the empty-sides problem in the mobile export. A card with no icon or anim
  gets `autoAnim(title, sub)`: a recipe picked by title from bloom/orbit/layers/belt/flow, made of the sub's own words.
  Measure the fill of every layout with a probe: portrait pages now fill 80-90% of width and height; Spotlight landscape
  (72% x 59%) and Code Reel landscape (42% wide) still leave space.
- **Icons are designed, not picked (idea -> studio -> composer).** The lesson model only writes `idea` on a box ("a rolling pin on
  dough"; `DRAW`/PICTURES in lesson.ts, last in the system prompt, overriding the examples). After the lesson is drawn,
  `Session.paint` (session.ts) sends 3 cards at a time to `/api/icons` (`handleIcons`, studio.ts) while the learner reads the
  preview; each answer patches the saved steps (`pic`, `anim`/`icon` dropped) and rebuilds the board with `changed()` (NOT
  `changed(false)`: the cached drawing is only rebuilt on a redraw, the canvas stayed blank until reload). A failed card is asked
  once, never again; a new question or Clear aborts. The studio is a second, dedicated prompt (`STUDIO`) on a SECOND model
  (`LLM_STUDIO_MODEL`, Groq default gpt-oss-20b: the free tier is 8k tokens/min per model and the lesson eats its own model's
  bucket; a 429 "try again in Ns" is waited out up to 65 s). Quality lesson: a small model cannot place coordinates (grey
  blobs, a coffee mug copied from the example for "sauce"), but it can decompose. So it writes `plan` + `parts` ("base circle,
  sauce disc in:base, 6 pepperoni scatter:cheese") and `compose.ts` does the geometry (in/on/under/left/right/scatter/ring/row,
  shapes circle/ellipse/rect/tri/wedge/leaf/drop/star/ring/line); `cleanPic` composes, then validates (>= 2 shapes, in the
  box, >= 25 wide and tall, hex colours). `fitted()` scales the bounds to the card; `drawn()` is the one place that prefers pic
  over icon. Review counts a card with an `idea` as having a picture (it used to learn "add an anim" for pizza). Look at the
  result with `node --env-file=.env.local scripts/icon-sheet.ts "idea" ... > public/__sheet.html` (delete it after).
  Checks: `check-studio` (composer, validation, retry only for thin cards, session patch + redraw), `check-board`.
- **New recipes from the reference reel** (a transformer explainer): one bespoke moving diagram per idea. `links` (one chip looks
  at all the others with weighted arcs) and `slider` (two readings, a dial slides to the likelier). Their look to copy: kicker
  pill, white cards with a soft shadow and 1px tinted border, colour-coded word chips, dashed connectors with "?" badges,
  isometric layer stacks, a closing call to action. Teach the brain by adding a recipe + guide line, not by describing a look.
- **Canvas culling.** `paint` skips pages and shapes outside the camera (`viewOf`/`seen`, frame.ts) and the frame loop only
  keeps repainting for animations/washes that are on screen. Measure only on an idle machine (a loaded one gave 2 fps).
- **Studio failed silently for every card (two causes).** (1) The prompt asks for `{"id","plan","parts"}` but `ask()` read only
  `pic`, so each answer was dropped: read `o.parts ?? o.pic` (check-studio now feeds a `parts` answer). (2) gpt-oss reasons before
  it answers: at `reasoning_effort: "medium"` the thinking ate the whole `max_tokens` and `content` came back empty; `"low"` answers
  in ~400 tokens. Look at the RAW completion (`finish_reason`, `content`) before blaming the prompt. Model choice matters more than
  wording: gpt-oss-20b draws abstract blobs, gpt-oss-120b draws recognisable pizza/oven/pan, so 120b is the Groq default and 20b is
  only the fallback when 120b is rate limited. Groq's free tier also has a DAILY cap (200k tokens/model): a retry loop and sheets
  burn it; a 429 with "try again in 14m" is not waited out (MAX_WAIT 65 s) and the card just keeps its idea text.
- 2026-12-07 React Native app (`apps/mobile`, Expo SDK 58, RN 0.88, Skia 2.14): core ran unchanged. Skia 2.x builds paths
  with `Skia.PathBuilder` (`build()`), not mutable `SkPath`; text width = sum of `getGlyphWidths(getGlyphIDs(t))`. Canvas2D
  `arc` with a full turn must become `addOval` (an arc sweep of 360 draws nothing). Core sets `ctx.filter` only when it is
  defined, so the adapter starts it at `"none"` to get the blur entrance. RN 0.88 needs react 19.3.0 exactly while the web
  keeps 19.3.1: npm nests 19.3.0 in `apps/mobile/node_modules` and `metro.config.js` resolves every `react` from there
  (check the bundle's sourcemap: one `react/index.js`). Touch uses RN's PanResponder, so no gesture-handler dependency.
  `scripts/check-native.ts` runs the adapter in Node against a recording stand-in for Skia over every sample style.
- 2026-12-07 Replay picks and Pause. `session.pick(keys)` / `session.lessons` / `session.picked`: Play and export use the
  picked lessons in board order (none picked: the latest); export makes one file per lesson. `session.pause()` holds the
  current step: `tick()` counts only unpaused time (reading time, the 30 s speech cap, the closing zoom-out) and
  `pauseSpeech` (option) pauses the voice (web speechSynthesis, iOS expo-speech; Android stops the sentence). The chat's
  "Play lesson" passes `replay([])` so it always plays the lesson it belongs to. Check: "pick + pause" in check-session.
- 2026-12-07 Mobile drag lag: `session.edit` per touch move bumped the version and re-rendered the whole app. The board
  now keeps a `ghost` map the render loop draws, and commits one `session.edit` on release. Fast Refresh keeps the old
  Session instance after a core change (new getters are undefined): reload the app, do not guard every call.
- 2026-12-07 Font weight: `bold` may be a number (100-900). Excalifont has one weight and system faces stop at bold, so the
  Skia adapter draws the missing weight as a round-joined outline of the glyphs (check-native covers it).
- 2026-12-07 Provider 413 (Groq "Request too large … TPM") now goes through `refusal()` (libs/server/src/key.ts) as a
  plain "too big, start a new board" message, without the provider's org ids (check-key). Mobile: switching tabs calls
  `Keyboard.dismiss()` first (a focused input on a hidden screen kept the keyboard padding and glitched); the tab bar is
  draggable (PanResponder capture after 6 px sideways, so taps stay taps); New board / Replay / Lesson-Creative / voice
  live in the chat's top bar, Settings keeps the key, learning and dev switches.
- 2026-12-07 Lessons as whole items: scene pages carry `key` (their lesson); `session.removeLessons(keys)` deletes pages and
  the AI's shapes (ids start `${key}p`), the learner's shapes stay (check-session). Mobile canvas: a tap on a page (Select
  tool) or a box round whole pages picks the lesson, drawn as one outline + check, not per-shape boxes; the gallery
  sheet shows Skia thumbnails of each lesson. Mobile layout: canvas is full-bleed, the tab bar floats over it, and
  screens lay out round the keyboard height (Keyboard events + LayoutAnimation "keyboard"), no KeyboardAvoidingView.
- 2026-12-07 Mobile light/dark: `C` (apps/mobile/src/theme.ts) is one object whose values swap (`applyTheme`), and every
  stylesheet is `themed(() => StyleSheet.create(...))`, rebuilt on first read after a switch, so the tree re-renders
  without remounting (the Session and a drawing lesson survive). Picked buttons use `C.inverse` (stays dark enough for
  white icons in both sets), never `C.text`. The whiteboard stays light like paper; only the app chrome goes dark.
- 2026-12-07 Dark board: the mobile canvas (and gallery thumbnails) draws inside a saveLayer with an invert(0.93) +
  hue-rotate(180°) colour matrix (`NIGHT` in board.tsx), Excalidraw's trick: white paper goes dark, black ink goes
  light, hues stay. Glass tints are kept low (0.14-0.34 alpha) so panels read as frosted glass, not solid grey.
- 2026-12-07 Dark board, revised: only the board background and the learner's own shapes go through `NIGHT`; lesson
  pages and the AI's shapes (ids `${key}p…`) draw untouched, so a lesson looks the same in light and dark. Mobile
  shell is now ChatGPT-like: Chat or Board full screen, a left sidebar (lessons as recents, New board, Settings), no
  tab bar; the voice always reads a playing lesson (pause/stop live on the board).
- 2026-12-07 Mobile gestures: chat and board are two pages driven by one Animated value (`page`), the sidebar by
  another (`open`); the board's own PanResponder refuses termination, so the swipe back to the chat starts on a
  28px left-edge strip laid over the board. Settings is a native `Modal presentationStyle="pageSheet"` (rounded
  sheet, swipe down to close, free). The composer floats over the messages so its glass blurs them.
- 2026-12-07 Missing card: a live Concepts lesson closed a step line as `}]}}` instead of `}}]}`; the client dropped
  any line JSON.parse refused, so a whole card vanished (a gap in row 2). Now `repairLine` (session.ts) drops the closers
  a line ended with and closes what is open, in order; every broken line is counted and the review adds `broken-line`
  advice. Card draw test: `picturesWell` (board.ts) draws each card's anim on a counting surface at three moments (a
  pic needs a non-white part); a blank card gets `autoAnim` in `card()` (Concepts cards skip `box()`), review adds
  `blank-picture`. Replies: one paragraph per step, `## ` headings per page, `blocks()` splits old long replies.
- 2026-12-07 Mobile mic: Expo SDK 58 makes the global `fetch` expo/fetch, which throws "Unsupported FormDataPart
  implementation" for an RN `{ uri, name, type }` file part; `transcribe` now uploads with RN's XMLHttpRequest (no new
  dependency). Hold-to-talk uses expo-audio metering (`isMeteringEnabled`, `useAudioRecorderState`) for the waveform;
  the page pager is locked while a finger is on the mic. Glass: `default`/`dark` blur tints at low intensity and light
  edge fades; the `*Material*` tints read as white fog.
- 2026-12-07 handover camera + page shape: a told lesson (and a replay) now ends on its first page (`focus page: 0`),
  not the whole lesson; all nine Concepts pages at once fit at ~15% zoom and read as specks. Learners pick the page
  shape (Settings: square 1:1 default, portrait 9:16, landscape 16:9) → `Session.shape` → `startBoard(..., pageShape)`,
  which starts from the style's own / video portrait / video landscape layout and re-stretches it under the heading
  to the exact ratio with `tall(style, to)` (width kept, so words keep their size). Stored per lesson (`Source.shape`),
  so old lessons keep their look; a video `layout` wins. `scene()` lays pages out by each shot's own width.
  `check-layout` runs every style on all three shapes. Mobile `Tap` also fires from `onPressOut` (always follows an
  "in"), so presses the native pager/sheet took over still count; a miss logs held ms and moved pt.
- 2026-12-07 answer first, draw on request: a new lesson is built out of sight (`Source.held`, kept in the save) while
  the reply streams into the chat (no camera moves, no preview pauses); `scene()` leaves held lessons out. The reply
  carries `lesson` (its key); "Draw it on the board" (web + mobile) or typing "draw it" (`DRAW_IT`, no AI call) calls
  `draw(key)`; Play and the sidebar unhold too. An edit to a drawn lesson still redraws in place. Mobile goes to the
  board only when a lesson becomes drawn, not when a question starts. iOS 26's native Switch draws wider than its
  laid-out frame (sat off-centre): settings use a drawn `Toggle` instead.
- 2026-12-07 shape from the question: `shapeAsked(text)` (board.ts) reads format wording only ("in portrait", "as a
  reel", "16:9", "… landscape", "square format"); it wins over the Settings shape for that lesson, edits included.
  Plain topic words ("square root", "landscape painter", "portrait of…") are not shapes (check-board). Each question in
  the chat has Copy / Edit (back into the box) / Retry under it; mobile Copy uses the share sheet until a clipboard
  module is approved. Sidebar recents have no icon.
- 2026-12-07 mobile chat/board switch: the "Back to the chat" button inside the paged ScrollView never got a touch
  (no `[tap] in` in any log), so the switch is now one app-level button above the pager (top right, same place on both
  screens; headers leave 76pt for it). Sidebar items called onGo/onLesson and then onClose, which scrolled back to the
  stale screen (log: "to board → to chat"); navigating closes the sidebar by itself. The jump to the board fires only
  when a waiting (held) lesson becomes drawn, never on load or a hot reload.
- 2026-12-07 attend recipe (word attention, from a Transformers explainer video): no recipe could show one word
  weighing the others, so `links` was used and the lesson read as a network. New `attend` {words, focus, to:[{at,pct}]}:
  sentence chips, the focus word drops below as the query, curves rise to its matches, then weight bars fill (top match
  teal). `cleanAnim` drops bad indexes, the focus itself and repeats, and scales weights to a total of at most 100. A live
  creative lesson on self-attention still picked wave/loop/stack, so the guide line now says attention lessons MUST use
  attend once. Rehearse "attention" (Creative) plays an offline lesson with it.
- **2026-12-07 Pictures that act (motion verbs).** The user: "it always uses the same diagrams and animations". Root cause: a card
  had a designed picture (`pic`, still) OR a recipe (`anim`, moving, but the same drawing every time); the studio's answer dropped
  the anim. Now a picture part can say what it DOES: `"move"` on a part in compose.ts, one of 10 verbs (pop, pulse, spin, swing,
  bob, blink, fill, drain, grow, flow from:A to:B). The model names the behaviour, code does the motion: `compose` ties the move
  to every shape the part became (n copies take turns; blades on `ring:` turn round the hub; flow resolves A and B to a vector),
  `cleanPic`/`cleanMove` (board.ts) re-measure bounds and clamp everything (max 12 moving shapes, a flow needs a target), and
  `pose(move, sec)` gives the frame: a pure function of seconds since the card appeared (live = video export), loops every 3 s,
  and sec 0 is mid-motion, so PNG/PDF stills read. fill/drain/grow CLIP to a level instead of squashing (a squashed sand
  triangle became a full-width sliver): `Surface` gained `rotate` and `clip` (Skia: degrees about 0,0; `clipPath` Intersect).
  Frame loops (web Whiteboard, mobile board) keep repainting while a moving part is on screen. Prompts: the studio teaches the
  verbs, asks that the MAIN motion carry the meaning (pop/pulse/blink only for extras) and gives abstract ideas a concrete
  metaphor; a third example (a jug pouring into a glass: flow + fill) was needed, because with only decorative examples (steam
  bob, flame pulse) the model copied decoration. A picture with no move counts as thin and is asked for once more. The lesson
  prompt now lets about half the boxes of a software topic carry an `idea` (metaphor) next to their `anim`, which stays as the
  fallback. Real replies broke the grammar in four ways, all now read in code (check-studio keeps each case): placement syntax
  in targets ("from:in:belt1"), a part flowing to itself (slides across the part it sits in), sides ("to:in:glass bottom"),
  own verbs (drip, scroll, rotate, flicker -> ALIAS). Look at frames with a recorder Surface that writes SVG (transform matrix,
  clipPath) at t = 0, 0.75, 1.5, 2.25; a 4-blade spin looks still at quarter-turn samples. Groq free tier: the studio's
  big model 429s after a few batches and the 20b fallback draws blobs, so judge drawing quality on a fresh minute.
