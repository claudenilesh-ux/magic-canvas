# React Native / Expo integration

Goal: the same tutor (same lessons, same drawing, same learning memory) inside a React Native app, sharing code with
the web app through the monorepo. `libs/core/src/` runs unchanged on React Native; you write the platform layer that
`libs/ui-web/src/` is for the browser.

**Status:** built in this repo as `apps/mobile` (Expo SDK 58, React Native 0.88, Skia 2.14): `src/skia-surface.ts`
(Surface + Pen), `src/board.tsx` (render loop, camera, pan/pinch/follow/fit, editing tools), `src/chat.tsx` (text,
picture, voice), `src/settings.tsx`, `src/platform.ts` (AsyncStorage, expo/fetch streaming, expo-speech, expo-audio,
image picker). Run: `npm run dev:mobile`, then `i` for the iOS Simulator (needs Xcode). Not on mobile yet: PDF/video
attachments, MP4/PDF export, the Spotlight glow/wash backdrop (pages draw in their paper colour). The rest of this file
is the original spec; for another monorepo (`nx-learning`), copy `apps/mobile/src` and follow it.

## What is shared and what is new

| Piece | Web (exists) | React Native (to write) |
|-------|--------------|--------------------------|
| Lessons, layout, animations, review, memory, chat state | `libs/core/src/*` | same files, via `@nx-learning/tutor` |
| Lesson + voice endpoints | `libs/server/src/*` in Next/Express | same server; the app calls it over HTTPS |
| Canvas surface | `CanvasRenderingContext2D` + `Path2D` | **Skia adapter** implementing `Surface` and `Pen` |
| Canvas screen (render loop, camera, gestures, tools) | `Whiteboard.tsx`, `Tools.tsx` | `tutor-canvas.tsx` (Skia + gesture handler) |
| Chat UI | `Chat.tsx` | `tutor-chat.tsx` (FlatList + TextInput) |
| Storage | `localStorage` (`webStore`) | AsyncStorage (fits `Store` directly) |
| Picture | `<input type=file>` + `shrinkImage` | image picker + manipulator → base64 data URL |
| Voice in | `MediaRecorder` (`recordVoice`) | `expo-audio` recorder → multipart upload |
| Voice out | `speechSynthesis` (`speak`) | `expo-speech` |
| Theme | CSS variables | the same token values exported to a TS object (ask: design-tokens are SCSS today) |

Never import `@nx-learning/tutor/web` or `@nx-learning/tutor/server` in the app: `web` needs the DOM, `server` holds
the key. Import only `@nx-learning/tutor` (core).

## Libraries (each needs the user's approval before install)

| Package | Why | Install |
|---------|-----|---------|
| `@shopify/react-native-skia` | the canvas (paths, text, picture recording) | `npx expo install @shopify/react-native-skia` |
| `react-native-gesture-handler` | pan, pinch, tap, draw on the canvas | `npx expo install react-native-gesture-handler` |
| `@react-native-async-storage/async-storage` | `Store` for chat, board, memory | `npx expo install @react-native-async-storage/async-storage` |
| `expo-audio` | record a voice question | `npx expo install expo-audio` |
| `expo-speech` | read steps aloud | `npx expo install expo-speech` |
| `expo-image-picker`, `expo-image-manipulator` | attach and shrink a picture | `npx expo install expo-image-picker expo-image-manipulator` |

Use `npx expo install` so versions match the app's Expo SDK. Do not upgrade React/React Native/Expo to fit a package;
ask instead. `react-native-reanimated` is not required (the render loop below runs on the JS thread).

## Monorepo wiring

1. The tutor lib from `nextjs.md` step 1 (`libs/tutor`, path `@nx-learning/tutor` → `src/index.ts`). Same lib, no copy.
2. Metro must resolve the TS path and watch `libs/`. With `@nx/expo` use its `withNxMetro` config (it reads
   `tsconfig.base.json` paths). Without Nx's plugin: `watchFolders: [workspaceRoot]` and a resolver alias for
   `@nx-learning/tutor`. Edit only the RN app's `metro.config.js`.
3. Hermes: core uses `TextDecoder`, `AbortController`, `setTimeout`, `fetch` — all present in RN 0.74+.
4. Streaming: `Session` reads the lesson stream with `res.body.getReader()` and falls back to reading the whole reply
   when the runtime's fetch cannot stream. To keep steps appearing live, pass Expo's streaming fetch:
   `new Session({ ..., fetch: (u, i) => expoFetch(u as string, i as any) as any })` with
   `import { fetch as expoFetch } from "expo/fetch"` (Expo SDK 52+).

## Session setup

```ts
// apps/<rn-app>/src/tutor/use-tutor.ts
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Speech from "expo-speech";
import { fetch as expoFetch } from "expo/fetch";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Session } from "@nx-learning/tutor";
import { API_URL } from "../config";            // e.g. https://<host>/api/tutor ; never an LLM key

export function useTutor(userId: string, getToken: () => Promise<string | null>, voice: boolean) {
  const [session] = useState(() => new Session({
    endpoint: `${API_URL}/lesson`,
    store: AsyncStorage,
    storeKey: `tutor:${userId}`,
    speak: (text) => voice ? new Promise<void>((done) => Speech.speak(text, { onDone: done, onStopped: done, onError: () => done() })) : undefined,
    fetch: (async (url, init) => expoFetch(String(url), { ...(init as object), headers: { ...(init?.headers as object), authorization: `Bearer ${await getToken()}` } } as any)) as typeof fetch,
  }));
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion);
  useEffect(() => { void session.load(); return () => session.stop(); }, [session]);
  return session;
}
```

Auth: with Clerk Expo, `getToken` comes from `useAuth()`. The Next route's `auth()` (or the Express Bearer middleware)
must accept that session token; confirm with one signed-in and one signed-out request. Note: `speak` above captures
`voice` once; keep it in a ref like `Tutor.tsx` does (`voiceRef`) so toggling works.

## The Skia adapter (`Surface` + `Pen`)

Core draws with a small Canvas2D-style API (`Surface` in `libs/core/src/elements.ts`). Skia is retained-paint, so the
adapter keeps Canvas2D state (current path, styles) and turns each `stroke()/fill()/fillText()` into a Skia call.
Write it as one file, `skia-surface.ts`, with a unit check that draws a sample lesson without throwing.

```ts
import { Skia, PaintStyle, StrokeCap, StrokeJoin, type SkCanvas, type SkPath, type SkFont, type SkTypeface } from "@shopify/react-native-skia";
import type { Surface, Pen, Font } from "@nx-learning/tutor";

// fonts: the adapter receives the Font keys as "families" (pen.fonts maps Font -> key) and looks up loaded typefaces
export function skiaSurface(c: SkCanvas, faces: Record<string, SkTypeface>): Surface {
  let path: SkPath = Skia.Path.Make();
  const stack: any[] = [];
  const s: any = {
    globalAlpha: 1, lineWidth: 1, font: "400 16px sans", strokeStyle: "#000", fillStyle: "#000",
    lineCap: "butt", lineJoin: "miter", textAlign: "start", textBaseline: "alphabetic",
    shadowColor: "transparent", shadowBlur: 0, shadowOffsetY: 0, dash: [] as number[],
  };
  const keys = Object.keys(s);
  const paint = (style: "fill" | "stroke") => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setColor(Skia.Color(String(style === "fill" ? s.fillStyle : s.strokeStyle)));
    p.setAlphaf(p.getAlphaf() * s.globalAlpha);
    if (style === "stroke") {
      p.setStyle(PaintStyle.Stroke); p.setStrokeWidth(s.lineWidth);
      p.setStrokeCap(s.lineCap === "round" ? StrokeCap.Round : s.lineCap === "square" ? StrokeCap.Square : StrokeCap.Butt);
      p.setStrokeJoin(s.lineJoin === "round" ? StrokeJoin.Round : s.lineJoin === "bevel" ? StrokeJoin.Bevel : StrokeJoin.Miter);
      if (s.dash.length) p.setPathEffect(Skia.PathEffect.MakeDash(s.dash, 0));
    }
    if (s.shadowBlur > 0 && s.shadowColor !== "transparent")
      p.setImageFilter(Skia.ImageFilter.MakeDropShadow(0, s.shadowOffsetY, s.shadowBlur / 2, s.shadowBlur / 2, Skia.Color(String(s.shadowColor)), null));
    return p;
  };
  // "700 24px <key>" -> SkFont
  const font = (): SkFont => {
    const m = /(\d+)?\s*([\d.]+)px\s+(.+)/.exec(s.font) ?? [];
    return Skia.Font(faces[(m[3] ?? "sans").trim()] ?? faces.sans, Number(m[2] ?? 16));
  };
  return Object.assign(s, {
    save() { c.save(); stack.push(keys.map((k) => s[k])); },
    restore() { c.restore(); const v = stack.pop(); if (v) keys.forEach((k, i) => (s[k] = v[i])); },
    translate: (x: number, y: number) => c.translate(x, y),
    scale: (x: number, y: number) => c.scale(x, y),
    beginPath() { path = Skia.Path.Make(); },
    closePath() { path.close(); },
    moveTo: (x: number, y: number) => path.moveTo(x, y),
    lineTo: (x: number, y: number) => path.lineTo(x, y),
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) => path.quadTo(cx, cy, x, y),
    arc(x: number, y: number, r: number, a0: number, a1: number) {
      path.arcToOval(Skia.XYWHRect(x - r, y - r, 2 * r, 2 * r), (a0 * 180) / Math.PI, ((a1 - a0) * 180) / Math.PI, false);
    },
    stroke(p?: unknown) { c.drawPath((p as SkPath) ?? path, paint("stroke")); },
    fill(p?: unknown) { c.drawPath((p as SkPath) ?? path, paint("fill")); },
    setLineDash(d: number[]) { s.dash = d; },
    measureText: (text: string) => ({ width: font().getTextWidth(text) }),
    fillText(text: string, x: number, y: number) {
      const f = font(), w = f.getTextWidth(text), m = f.getMetrics(); // ascent < 0 in Skia
      const dx = s.textAlign === "center" ? -w / 2 : s.textAlign === "right" || s.textAlign === "end" ? -w : 0;
      const dy = s.textBaseline === "middle" ? -(m.ascent + m.descent) / 2 : s.textBaseline === "top" ? -m.ascent : s.textBaseline === "bottom" ? -m.descent : 0;
      c.drawText(text, x + dx, y + dy, paint("fill"), f);
    },
  }) as Surface;
}

const paths = new Map<string, SkPath>();
export const skiaPen = (fonts: Record<Font, string>): Pen => ({
  fonts, // Font -> typeface key, e.g. { hand: "hand", sans: "sans", code: "code", ... }
  path: (d) => { let p = paths.get(d); if (!p) paths.set(d, (p = Skia.Path.MakeFromSVGString(d) ?? Skia.Path.Make())); return p; },
});
```

Check each Skia call against the installed version's docs before relying on it (method names have moved between
major versions). Things to verify by eye: dashed strokes, round caps on pen ink, centred text in shapes, icon paths,
and the 9 animation recipes (`stack … trace`), comparing one screenshot per recipe with the web app.

Fonts: load Excalifont and Plus Jakarta Sans (copy `apps/web/app/fonts/*` with their OFL texts into the app's assets) with
Skia's `useFont`/`Skia.Typeface.MakeFreeTypeFaceFromData`, and map the other `Font` keys (`code`, `serif`, `rounded`,
`marker`, `display`) to platform faces via `Skia.FontMgr.System().matchFamilyStyle(...)`, or to `sans` until designed.

## The canvas screen

Same logic as `libs/ui-web/src/Whiteboard.tsx`, read it first and mirror it (camera maths, `born` appear-times, follow focus):

```tsx
// render loop: one SkPicture per frame, recorded with the adapter
const [pic, setPic] = useState<SkPicture | null>(null);
useEffect(() => {
  let raf = 0;
  const frame = (now: number) => {
    const rec = Skia.PictureRecorder();
    const c = rec.beginRecording(Skia.XYWHRect(0, 0, width, height));
    const ctx = skiaSurface(c, faces);
    ctx.save(); ctx.translate(cam.x, cam.y); ctx.scale(cam.k, cam.k);
    const scene = session.scene();
    // pages: draw each page frame (paper colour), then elements:
    for (const e of scene.els) drawEl(ctx, e, pen, appear(e, now), (now - born(e)) / 1000);
    ctx.restore();
    setPic(rec.finishRecordingAsPicture());
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}, [width, height]);
return <Canvas style={{ flex: 1 }}><Picture picture={pic} /></Canvas>;
```

ponytail: JS-thread render loop with a new picture per frame; fine for a lesson's few hundred shapes. Move to
Reanimated worklets or render only while something animates (`busy`, camera gliding, `anim` elements on screen) if it
drops frames on low-end Android.

Gestures (gesture-handler): pan + pinch = camera; with a tool selected, tap/drag = select, move, draw, using core's
`pick`, `hit`, `move`, `resize`, `newId`, then `session.edit(nextEls)`. Start with view-only (pan, pinch, follow,
"show all") and add editing tools in a second step; tell the user which step is done.

## Chat, picture, voice

- Chat: render `session.messages` (`role`, `text`, `error`), a TextInput and send → `session.ask(text)`. Disable
  send while `session.busy`. Mobile layout follows the UI contract's mobile tabs (canvas / chat), 44 px touch targets.
- Picture: `ImagePicker.launchImageLibraryAsync({ base64: false })` → `ImageManipulator` resize to max 1280 px, JPEG,
  `base64: true` → `session.ask(text, "data:image/jpeg;base64," + b64)` (server limit: 4,000,000 chars).
- Voice in: `expo-audio` recording (ask mic permission) → upload the file as multipart field `audio` to
  `${API_URL}/transcribe` (`FormData.append("audio", { uri, name: "clip.m4a", type: "audio/m4a" } as any)`), read
  `{ text }`, put it in the input or ask directly. Limit 10 MB.
- Voice out: `expo-speech` via the `speak` option above; stop with `Speech.stop()` when voice is turned off.

## Option B: WebView (fastest, not native)

If the user wants the tutor on mobile now and native later: show the Next.js `/tutor` page in `react-native-webview`
(new dependency: approval). Zero adapter code; costs native feel, offline storage per WebView, and mic permission
plumbing. Say which option you used.

## Verify

Typecheck/lint/test of the RN app (and of `next-app`, which shares the lib), run on the iOS Simulator and an Android
emulator, ask "Explain 9 AI Engineering Concepts", and compare against the web app: all 9 cards, animations loop, the
camera follows and zooms out, reload restores the board (AsyncStorage), signed-out calls are rejected.
