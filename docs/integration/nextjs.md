# Next.js integration

Goal: the tutor runs inside an existing Next.js App Router app, and nothing that already works changes. Written for the
`nx-learning` monorepo (`apps/next-app`, Next 16, React 19, TypeScript 6, Clerk, Nx 24) but every step applies to a
plain Next.js app too (skip the Nx parts).

Read first in the host: `AGENTS.md`, `docs/context/architecture.md`, `docs/context/code-standards.md`,
`docs/context/ai-workflow-rules.md`, and the UI contract `docs/context/ui-design-v2/contracts/UI-14-V02.md`.
Work on the branch the user names (they said `dev`); do not commit, push or deploy without their approval.

## 0. Decide with the user (ask once, before code)

1. **Where the tutor appears.** Its own route (e.g. `/tutor`) is fully additive. Inside the editor as the UI-14 tutor
   panel (380 px, tablet overlay, mobile tabs) touches `editor.tsx`; that needs the approved mock/contract (the V02 handoff
   says "BLOCKED pending visual approval").
2. **Where the lesson endpoint runs.** Recommended: a Next route handler (below). Alternative: Express (`apps/express-api`)
   if they want all private APIs there and the shared Redis limiter; see "Option B".
3. **LLM key.** They put `LLM_API_KEY` in `apps/next-app/.env.local` themselves.

No new npm packages are needed for web.

## 1. Add the code as one Nx library (additive)

```
libs/tutor/
  project.json            { "name": "tutor", "sourceRoot": "libs/tutor/src", "projectType": "library" }
  src/
    core/   server/   web/  <- copied from rive-svg-demo/libs/*/src
    index.ts                 <- core only (safe for React Native and server)
    server.ts                <- server handlers
    web.ts                   <- React DOM component
  SOURCE.md                  <- "copied from rive-svg-demo commit <sha> on <date>"
```

```bash
SRC=~/Desktop/rive-svg-demo/libs
DEST=libs/tutor/src
mkdir -p $DEST && cp -R $SRC/core/src $DEST/core && cp -R $SRC/react/src $DEST/react && cp -R $SRC/server/src $DEST/server && cp -R $SRC/ui-web/src $DEST/web
# the source libs import each other as @tutor/<lib>/...; inside one host lib they become relative
find $DEST -name '*.ts*' -exec sed -i '' -E 's#"@tutor/core/#"../core/#; s#"@tutor/react/#"../react/#' {} +
# the source uses ".ts" import endings (so node can run its checks); the host's tsconfig does not allow them
find $DEST -name '*.ts*' -exec sed -i '' -E 's#(from "\.{1,2}/[^"]+)\.tsx?"#\1"#' {} +
grep -rn 'from "\.[^"]*\.tsx\?"' $DEST   # must print nothing
```

Entry files (write these; they only re-export):

```ts
// libs/tutor/src/index.ts  (core: no DOM, no Node, no React)
export { Session, readTime, type Options, type Msg, type Scene, type Rect } from "./core/session";
export { drawEl, drawFlow, hit, pick, resize, move, newId, FONTS, type El, type Font, type Surface, type Pen } from "./core/elements";
export { drawAnim } from "./core/anim";
export { W, H } from "./core/shapes";
export type { Store, Memory } from "./core/memory";
```
```ts
// libs/tutor/src/server.ts  (server only: reads LLM_API_KEY)
import "server-only"; // only if the host already has the `server-only` package; otherwise drop this line
export { handleLesson } from "./server/lesson";
export { handleTranscribe } from "./server/transcribe";
```
```ts
// libs/tutor/src/web.ts  (React DOM, client)
export { default as Tutor } from "./web/Tutor";
```

The one edit to an existing file: add paths to `tsconfig.base.json` `compilerOptions.paths` (keep everything else):

```json
"@nx-learning/tutor": ["./libs/tutor/src/index.ts"],
"@nx-learning/tutor/server": ["./libs/tutor/src/server.ts"],
"@nx-learning/tutor/web": ["./libs/tutor/src/web.ts"]
```

Code-standards notes: the copied files keep their names (`Tutor.tsx`, `Whiteboard.tsx`) because they are vendored
source; say so in `SOURCE.md` and ask the user whether they want them renamed to kebab-case (renaming means changing
imports inside the copy, nothing outside it). `apps/next-app` is `strict: true`; the source passes `tsc --strict`
with 0 errors, re-check after copying (step 5).

## 2. API routes (new files only)

```ts
// apps/next-app/src/app/api/tutor/lesson/route.ts
import { auth } from "@clerk/nextjs/server";
import { handleLesson } from "@nx-learning/tutor/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { userId } = await auth();               // proxy.ts already protects /api; check again here (defence in depth)
  if (!userId) return Response.json({ error: "Sign in first." }, { status: 401 });
  // ponytail: add a per-user limit before anyone outside the team can reach this (each call costs LLM tokens)
  return handleLesson(req);
}
```
```ts
// apps/next-app/src/app/api/tutor/transcribe/route.ts
import { auth } from "@clerk/nextjs/server";
import { handleTranscribe } from "@nx-learning/tutor/server";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Sign in first." }, { status: 401 });
  return handleTranscribe(req);
}
```

`apps/next-app/src/proxy.ts` already matches `/(api|trpc)(.*)` and calls `auth.protect()` on every non-public route,
so do not edit it. Add `LLM_API_KEY=your-key-here` (and the optional `LLM_*` lines) to the app's tracked
`.env.example`, placeholders only; the user fills `.env.local`.

## 3. The page (new files only)

```tsx
// apps/next-app/src/app/tutor/page.tsx
import { auth } from "@clerk/nextjs/server";
import localFont from "next/font/local";
import { TutorPanel } from "./tutor-panel";

const hand = localFont({ src: "./fonts/Excalifont-Latin.woff2", weight: "400", display: "swap" });
const sans = localFont({ src: "./fonts/PlusJakartaSans-wght.ttf", weight: "200 800", display: "swap" });

export default async function TutorPage() {
  const { userId } = await auth();
  return <TutorPanel userId={userId ?? "anon"} hand={hand.style.fontFamily} sans={sans.style.fontFamily} />;
}
```
```tsx
// apps/next-app/src/app/tutor/tutor-panel.tsx
"use client";
import { Tutor } from "@nx-learning/tutor/web";
import "./tutor-panel.css";

export function TutorPanel({ userId, hand, sans }: { userId: string; hand: string; sans: string }) {
  return (
    <main className="tutor-page">
      <Tutor className="tutor-host" endpoint="/api/tutor/lesson" transcribeUrl="/api/tutor/transcribe"
        storeKey={`tutor:${userId}`} fonts={{ hand, sans }} />
    </main>
  );
}
```
```css
/* apps/next-app/src/app/tutor/tutor-panel.css */
.tutor-page { position: relative; height: 100dvh; }
/* use the Archloom tokens from libs/design-tokens instead of the tutor's built-in light values (see interfaces.md) */
.tutor.tutor-host {
  --bg-base: inherit; --bg-surface: inherit; --bg-hover: inherit;
  --accent-primary: inherit; --accent-hover: inherit; --focus-ring: inherit;
  --text-primary: inherit; --text-muted: inherit; --text-on-accent: inherit;
  --border-default: inherit; --state-error: inherit;
}
```

Fonts: copy `apps/web/app/fonts/*` (both OFL, keep the two licence texts) to `apps/next-app/src/app/tutor/fonts/`. If the
design system wants its own `--font-sans`, pass that family as `sans` instead.

`storeKey` per Clerk user keeps two accounts in one browser apart, the same rule the editor follows for local data.

**Inside the editor (UI-14 panel), only after the contract is approved:** render `<TutorPanel/>` inside the panel
container the contract defines. The panel must be `position: relative` with a fixed size, because `.tutor` fills its
parent (`position: absolute; inset: 0`). At under 720 px wide the tutor stacks canvas over chat by itself.

## Option B: endpoint in Express instead

Use when the user wants the tutor API next to the project API (Clerk Bearer verification, shared Redis sliding-window
limiter in `apps/express-api/src/app/redis/sliding-window-limiter.ts`). Express 5 does not hand out a Web `Request`,
so convert at the edge:

```ts
// apps/express-api/src/app/tutor/tutor.routes.ts  (new)
import { Router, raw } from "express";
import { Readable } from "node:stream";
import { handleLesson, handleTranscribe } from "@nx-learning/tutor/server";

const toRequest = (req) => new Request(`http://local${req.originalUrl}`, { method: "POST", headers: req.headers as HeadersInit, body: req.body });
const send = async (res, out: Response) => {
  res.status(out.status); out.headers.forEach((v, k) => res.setHeader(k, v));
  if (out.body) Readable.fromWeb(out.body as any).pipe(res); else res.end();
};

export function tutorRouter() {
  const r = Router();
  // reuse the existing Clerk Bearer middleware and limiter from projects.routes.ts here (same order: auth, validate, limit)
  r.post("/lesson", raw({ type: "*/*", limit: "5mb" }), async (req, res) => send(res, await handleLesson(toRequest(req))));
  r.post("/transcribe", raw({ type: "*/*", limit: "11mb" }), async (req, res) => send(res, await handleTranscribe(toRequest(req))));
  return r;
}
```

Mount with `app.use("/api/tutor", tutorRouter())` in `main.ts` (that one line is an edit to an existing file: ask), and
point the web component at it: `endpoint="http://localhost:3001/api/tutor/lesson"`. Because the session must then send
the Clerk token, render your own wrapper that creates the `Session` with `fetch: (u, i) => fetch(u, { ...i, headers:
{ ...i?.headers, authorization: \`Bearer ${await getToken()}\` } })` — `Tutor` does not take a `fetch` prop today; adding
one is a change to the tutor source (do it here in rive-svg-demo first, then copy). CORS must allow the Next origin.

## 4. Verify (see checklist.md for the full list)

```bash
npx nx typecheck next-app        # or: npx tsc -p apps/next-app/tsconfig.json --noEmit
npx nx lint next-app
npx nx build next-app
npx nx test next-app             # if the app has tests
```

Then start the app the way the repo says (`npm run dev:archloom` or `npx nx dev next-app`), sign in, open `/tutor`,
ask "Explain 9 AI Engineering Concepts", and confirm: steps draw one by one, the camera follows and zooms out at the
end, the chat shows the reply, a reload restores the board, and signed-out `POST /api/tutor/lesson` is rejected.
Also open `/editor` and confirm it behaves as before.
