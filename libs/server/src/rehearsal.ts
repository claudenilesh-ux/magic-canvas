// Rehearsal: with the Settings "Rehearse" switch on (development builds only) /api/lesson skips the AI and plays back a canned reply, one JSON line
// at a time, through the real pipeline (cleaning, layout brain, review, drawing, playing). It trains and tests the app
// when no provider is reachable (quota used up), and it carries the replies that went wrong live, as a model sends them:
// ordinary boxes in Creative mode, a long hyphenated word, eight parts for a six-card page.
// Ask "versus", "mindmap" ... (any style id) for that style's sample lesson, "instagram" for the messy one; anything else plays the whiteboard sample.
import { SAMPLES } from "./samples.ts"; // samples live in this lib so the server never imports scripts/
import { isStyle } from "@tutor/core/board.ts";

// a reply as the model writes it: loose JSON, checked later by the real pipeline
type Reply = { style: string; title: string; subtitle: string; steps: { say: string; add: unknown[] }[] };

export const rehearsing = () => process.env.NODE_ENV !== "production"; // never in a production build

const box = (id: string, at: number, title: string, sub: string, icon?: string) => ({ id, type: "box", at, title, sub, ...(icon && { icon }) });
// "System design of Instagram" as Gemini answered it: 8 parts, an arrow label that is one long word, wordy cards
const INSTAGRAM: Reply = { style: "whiteboard", title: "Instagram System Design", subtitle: "Sharing photos and videos with millions instantly", steps: [
  { say: "You open the app and it talks to the API gateway, which is the front door for every request your phone makes.", add: [box("client", 0, "Client App", "Uploads and views the feed", "phone"), box("gw", 1, "API Gateway", "Routes requests safely", "server"), { type: "link", from: "client", to: "gw", label: "HTTPS" }] },
  { say: "A new photo goes to the upload service, which processes it and stores the file in object storage.", add: [box("up", 2, "Upload Service", "Processes new media", "gear"), box("obj", 5, "Object Storage", "Stores photos and clips", "cloud"), { type: "link", from: "gw", to: "up", label: "post photo" }, { type: "link", from: "up", to: "obj", label: "store file" }] },
  { say: "Details like captions and likes go to the metadata database.", add: [box("meta", 4, "Metadata DB", "Saves captions and likes", "database"), { type: "link", from: "up", to: "meta", label: "save info" }] },
  { say: "The feed service pre-computes each follower's timeline so your feed opens instantly.", add: [box("feed", 3, "Feed Service", "Precomputes user feeds", "robot"), { type: "link", from: "gw", to: "feed", label: "fetch feed" }, { type: "link", from: "feed", to: "meta", label: "fan-out" }] },
  { say: "A global CDN keeps popular pictures close to every user, so they download quickly.", add: [box("cdn", 6, "Global CDN", "Caches media near users", "globe"), { type: "link", from: "obj", to: "cdn", label: "replicate" }] },
  { say: "Hot timelines live in a Redis cache so the database is not asked again and again.", add: [box("redis", 7, "Redis Feed Cache", "Delivers the feed in under 10ms", "database"), { type: "link", from: "feed", to: "redis", label: "cache" }] },
  { say: "That is the whole idea.", add: [{ type: "footer", text: "Precomputed feeds and edge caching deliver instant social media." }] },
] };
// the same topic in Creative mode, the way a model that ignores "scene" answers: ordinary boxes and arrows
const INSTAGRAM_CREATIVE: Reply = { style: "creative", title: "Instagram System Design", subtitle: "How photos reach billions", steps: [
  { say: "Every photo starts on your phone and travels through a front door called the API gateway.", add: [box("client", 0, "Client App", "Mobile and web"), box("gw", 1, "API Gateway", "Front door")] },
  { say: "Photos are stored in object storage, and a CDN copies them close to viewers.", add: [box("obj", 2, "Object Storage", "Stores the files"), box("cdn", 3, "Global CDN", "Fast delivery"), { type: "link", from: "obj", to: "cdn" }] },
  { say: "Instagram serves two billion people every month.", add: [{ id: "users", type: "stat", at: 4, value: "2B", label: "monthly users" }] },
  { say: "Feeds are built ahead of time, so opening the app feels instant.", add: [{ id: "tips", type: "list", at: 5, title: "Why it is fast", points: ["Precomputed feeds", "Redis cache", "CDN edges"] }, { type: "footer", text: "Build the feed before it is asked for." }] },
] };

export function rehearsal(question: string, creative: boolean, asked: boolean): string[] | undefined {
  if (!asked || !rehearsing()) return undefined; // asked: the Settings "Rehearse" switch is on
  const q = question.toLowerCase(), style = Object.keys(SAMPLES).find((id) => q.includes(id) && isStyle(id));
  const board = (q.includes("instagram") ? (creative ? INSTAGRAM_CREATIVE : INSTAGRAM) : creative ? SAMPLES.creative : style ? SAMPLES[style as keyof typeof SAMPLES] : SAMPLES.whiteboard) as Reply;
  const { steps, ...head } = board, [first, ...rest] = steps;
  return [JSON.stringify({ board: { ...head, style: board.style ?? style ?? "whiteboard" }, say: first.say, add: first.add }), ...rest.map((s) => JSON.stringify(s))];
}

// the chat answer (/api/answer) as rehearsal plays it: a "how does a CDN work" lesson that uses every kind of part
export const ANSWER: unknown[] = [
  { h: "Lesson — How does a CDN work?" },
  { h: "1. Understanding the problem" },
  { p: "Imagine your web app runs on one server in the **United States**, and your users live in India, Japan and the UK." },
  { p: "Every visit downloads files from that one server:" },
  { list: ["HTML pages", "CSS styles", "JavaScript bundles", "Images, videos and fonts"] },
  { flow: { title: "Architecture without a CDN", rows: [{ nodes: [{ t: "India", icon: "🖥️" }, { t: "Japan", icon: "🖥️" }, { t: "UK", icon: "🖥️" }], via: "long-distance requests" }, { nodes: [{ t: "Origin server", s: "USA", icon: "🏢", tone: "amber" }] }] } },
  { note: { tone: "warn", title: "The problem", text: "Far-away users wait longer, and one server carries every request." } },
  { h: "2. What is a CDN?" },
  { p: "A **CDN** (Content Delivery Network) is a group of servers around the world that keep copies of your files close to your users." },
  { h: "3. An everyday analogy" },
  { table: { head: ["Real life", "CDN equivalent"], rows: [["Central warehouse", "Origin server"], ["Local warehouse", "Edge server"], ["Product", "Web resource"], ["Product in stock", "Cache HIT"], ["Product out of stock", "Cache MISS"], ["Customer", "Browser"]] } },
  { h: "4. How it works" },
  { flow: { title: "Architecture with a CDN", rows: [{ nodes: [{ t: "Browser", s: "India", icon: "🖥️" }], via: "nearest edge" }, { nodes: [{ t: "Edge server", s: "Mumbai", icon: "🗄️", tone: "green" }], via: "only on a cache miss" }, { nodes: [{ t: "Origin", s: "USA", icon: "🏢" }] }] } },
  { list: ["The browser asks for `main.js`.", "DNS sends it to the nearest edge server.", "The edge checks its cache.", "On a **miss** it fetches the file from the origin and keeps a copy.", "Every later request is a **hit**, served nearby."], ordered: true },
  { h: "5. How much faster?" },
  { bars: { title: "Without CDN vs with CDN", sub: "Round-trip time for a user in India", unit: "ms", rows: [{ label: "Without CDN", value: 250, tone: "amber" }, { label: "With CDN", value: 25, tone: "green" }], stats: [{ label: "Latency reduction", value: "90%" }, { label: "Saved per trip", value: "225 ms" }], note: "Illustrative numbers; real values depend on the network and the cache." } },
  { h: "6. Try it yourself" },
  { sim: { title: "CDN playground", intro: "The edge starts empty. Request the file a few times and watch the path change.", nodes: [{ t: "Browser", s: "India", icon: "🖥️" }, { t: "CDN", s: "Mumbai", icon: "🗄️" }, { t: "Origin", s: "USA", icon: "🏢" }], runs: [{ label: "Request main.js", path: [0, 1, 2, 1, 0], result: "Cache MISS: fetched from the USA, about 250 ms", tone: "amber" }, { label: "Request main.js again", path: [0, 1, 0], result: "Cache HIT: served from Mumbai, about 25 ms", tone: "green" }] } },
  { h: "7. Popular CDN providers" },
  { cards: [{ t: "Cloudflare", s: "CDN and web security", icon: "☁️" }, { t: "Amazon CloudFront", s: "AWS CDN", icon: "📦" }, { t: "Akamai", s: "Enterprise delivery", icon: "🌐" }, { t: "Fastly", s: "Programmable edge", icon: "⚡" }] },
  { note: { tone: "example", title: "Real example", text: "Netflix's Open Connect puts servers inside internet providers, so a show streams from a few kilometres away." } },
  { h: "8. Common mistakes" },
  { list: ["Caching private, per-user pages", "Forgetting to purge old files after a release", "Very long cache times on files that change"] },
  { quiz: { q: "A second user in India asks for the same `main.js`. Where does it come from?", options: ["The origin server in the USA", "The edge server in Mumbai", "The user's own computer"], answer: 1, why: "The edge kept a copy after the first request, so it is a cache hit." } },
  { note: { tone: "key", title: "In simple terms", text: "A CDN keeps copies of your files near your users, so pages load fast and your server does less work." } },
];
