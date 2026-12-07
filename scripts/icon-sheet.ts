// Dev tool: draw icons for some ideas with the live icon studio and write an HTML contact sheet to look at.
// Run: node --env-file=.env.local scripts/icon-sheet.ts "a ball of dough" "a pizza cutter" ... > public/__sheet.html
import { drawIcons } from "../libs/server/src/studio.ts";
import { llm } from "../libs/server/src/key.ts";

const ideas = process.argv.slice(2), ai = llm(new Request("http://x"));
const cards = ideas.map((idea, i) => ({ id: `c${i}`, title: idea, idea }));
const got = new Map<string, Awaited<ReturnType<typeof drawIcons>> extends Map<string, infer P> ? P : never>();
for (let i = 0; i < cards.length; i += 3) for (const [id, pic] of await drawIcons(ai, "Icon sheet", cards.slice(i, i + 3), new AbortController().signal)) got.set(id, pic);
const cell = (c: (typeof cards)[number]) => {
  const pic = got.get(c.id);
  return `<figure><svg viewBox="-5 -5 110 110" width="190" height="190" style="background:#fbfaf7;border:1px solid #ddd;border-radius:12px">${(pic ?? []).map((p) => `<path d="${p.d}" fill="${p.fill ?? "none"}" stroke="${p.color}" stroke-width="${p.fill ? 1 : 2.4}" stroke-linecap="round" stroke-linejoin="round"/>`).join("")}</svg><figcaption>${c.idea} · ${pic?.length ?? "failed"}</figcaption></figure>`;
};
console.log(`<!doctype html><meta charset=utf-8><body style="font:13px system-ui;display:flex;flex-wrap:wrap;gap:14px;padding:16px;background:#fff">${cards.map(cell).join("")}`);
