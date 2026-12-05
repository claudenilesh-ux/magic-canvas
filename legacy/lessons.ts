// Teaching stories: same characters and camera as story.ts, plus labelled diagram shapes.
import { KAFKA, playBoard, type Item } from "./board";
import { Bruno, Mimi, at, type Icon, type Line, type Shot, SHOTS } from "./story";

const BLUE = "#cfe8fb", YELLOW = "#ffe58a", GREEN = "#cdeab6", RED = "#f6b8b8", GREY = "#e2e2e2", PURPLE = "#e0d4f7";

export const label = (text: string, x: number, y: number, size = 28, color?: string): Icon =>
  at([{ d: `M${-text.length * size * 0.2} 0 h${Math.max(1, text.length * size * 0.4)}`, text, size, color }], x, y);
export const code = (text: string, x: number, y: number): Icon => at([{ d: `M0 0 h${text.length * 12}`, text, size: 30, left: true }], x, y);
// box centred on (x, y) with a caption inside
export const box = (x: number, y: number, w: number, h: number, text: string, fill = BLUE, size = 28): Icon[] => [
  at([{ d: `M${-w / 2} ${-h / 2} h${w} v${h} h${-w} Z`, fill }], x, y),
  label(text, x, y + size * 0.32, size),
];
export const db = (x: number, y: number, text: string, fill = PURPLE): Icon[] => [
  at([{ d: "M-62 -30 C-62 -52 62 -52 62 -30 L62 34 C62 56 -62 56 -62 34 Z", fill }, { d: "M-62 -30 C-62 -8 62 -8 62 -30" }], x, y),
  label(text, x, y + 22, 24),
];
export const arrow = (x1: number, y1: number, x2: number, y2: number, color = "#555"): Icon => {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const tip = (d: number) => `L${x2 - 14 * Math.cos(a + d)} ${y2 - 14 * Math.sin(a + d)}`;
  return at([{ d: `M${x1} ${y1} L${x2} ${y2} M${x2} ${y2} ${tip(0.45)} M${x2} ${y2} ${tip(-0.45)}`, color }], 0, 0);
};

const hosts = () => [Bruno(75, 660, 0.8), Mimi(830, 660, 0.8)];
export const say = (who: Line["who"]) => (text: string, draw?: Icon[]): Line => ({ who, text, draw });
const t = say("teller"), B = say("bruno"), M = say("mimi");
export const shot = (chapter: number, title: string, angle: string, icons: Icon[], lines: Line[], tilt = 0): Shot =>
  ({ chapter, title, angle, tilt, close: 0.15, icons: [...icons, ...hosts()], lines });

/* ---------- Binary search ---------- */
const NUMS = [3, 8, 12, 17, 23, 31, 42, 56, 64];
const cx = (i: number) => 106 + i * 86;
const array = (fill: (i: number) => string): Icon[] =>
  NUMS.flatMap((n, i) => [...box(cx(i), 420, 78, 70, String(n), fill(i), 34), label(String(i), cx(i), 483, 22, "#888")]);
const pointer = (i: number, text: string) => [arrow(cx(i), 560, cx(i), 498, "#c2552d"), label(text, cx(i), 590, 28, "#c2552d")];
const range = (lo: number, hi: number) => (i: number) => (i < lo || i > hi ? GREY : BLUE);

const BINARY: Shot[] = [
  shot(1, "Finding a number", "wide shot", array(() => BLUE), [
    t("Here is a sorted list. We want to find the number 56."),
    M("Can't we just check every box one by one?"),
    B("We can, but there is a faster way: binary search!")]),
  shot(2, "Look in the middle", "step 1", [...array(range(0, 8)), label("low = 0, high = 8", 450, 640)], [
    t("Step 1: mid = (0 + 8) / 2 = 4.", pointer(4, "mid")),
    B("The middle value is 23. Our target 56 is bigger.")]),
  shot(3, "Throw away half", "step 2", [...array(range(5, 8)), label("low = 5, high = 8", 450, 640)], [
    M("So 56 cannot be on the left side?"),
    B("Right! The list is sorted, so we drop that half."),
    t("Step 2: mid = (5 + 8) / 2 = 6, rounded down.", pointer(6, "mid"))], 0.025),
  shot(4, "Found it", "step 3", [...array((i) => (i < 7 ? GREY : BLUE)), label("low = 7, high = 8", 450, 640)], [
    B("42 is still too small, so we go right again."),
    t("Step 3: mid = 7.", pointer(7, "mid")),
    M("56! We found it in only 3 steps!", box(cx(7), 420, 78, 70, "56", GREEN, 34))], -0.025),
  shot(5, "Why it is fast", "big picture", [...box(180, 400, 190, 60, "1,000,000", YELLOW), arrow(285, 400, 335, 400), ...box(430, 400, 180, 60, "500,000", YELLOW), arrow(525, 400, 575, 400), ...box(670, 400, 180, 60, "250,000", YELLOW)], [
    t("Every step cuts the search space in half."),
    M("What if there are a million numbers?"),
    B("About 20 steps. We call that O(log n).", [arrow(670, 435, 560, 520), ...box(450, 550, 200, 70, "≈ 20 steps", GREEN, 34)])]),
  shot(6, "The code", "notebook", [], [
    t("In code, we move low and high until they meet.", [
      ...box(450, 470, 530, 280, "", "#fff"),
      ...["while low <= high:", "mid = (low + high) // 2", "if a[mid] == target: return mid", "if a[mid] < target: low = mid + 1", "else: high = mid - 1"]
        .map((line, i) => code(line, i ? 260 : 220, 382 + i * 46)),
    ]),
    M("Remember: the list must be sorted!")]),
];

/* ---------- Netflix system design ---------- */
const NETFLIX: Shot[] = [
  shot(1, "The challenge", "wide shot", [...box(180, 450, 130, 80, "Phone"), ...box(180, 560, 130, 80, "TV"), ...box(700, 500, 190, 110, "NETFLIX", RED, 40), arrow(255, 450, 595, 485), arrow(255, 560, 595, 515)], [
    t("Millions of people press play at the same time."),
    M("How does Netflix not crash?"),
    B("Good system design. Let's build it step by step!")]),
  shot(2, "The front door", "request path", [...box(150, 440, 130, 70, "App"), arrow(220, 440, 300, 440), ...box(420, 440, 230, 70, "Load balancer", YELLOW), arrow(540, 440, 610, 440), ...box(720, 440, 210, 70, "API gateway", GREEN)], [
    t("Your app sends a request to Netflix servers in the cloud (AWS)."),
    B("A load balancer spreads requests across many servers."),
    M("And the gateway sends each one to the right service.")]),
  shot(3, "Microservices and data", "inside the cloud", [...box(450, 400, 210, 50, "API gateway", GREEN), ...[["Accounts", 230], ["Catalog", 450], ["Recommend", 670]].flatMap(([n, x]) => [arrow(450, 427, x as number, 458), ...box(x as number, 488, 180, 56, n as string)])], [
    t("Many small services each do one job."),
    B("Hot data sits in a cache called EVCache.", [arrow(450, 517, 330, 548), ...db(330, 595, "EVCache", YELLOW)]),
    M("And big data lives in databases like Cassandra.", [arrow(450, 517, 570, 548), ...db(570, 595, "Cassandra")])], 0.02),
  shot(4, "Preparing the video", "video pipeline", [...box(140, 440, 150, 70, "Movie file", YELLOW), arrow(218, 440, 285, 440), ...box(380, 440, 180, 70, "Encoder", GREEN)], [
    t("Before you watch, each movie is encoded into many versions."),
    B("4K, HD, and small ones for slow internet.", [arrow(472, 440, 540, 365), arrow(472, 440, 540, 440), arrow(472, 440, 540, 515), ...box(605, 355, 120, 56, "4K"), ...box(605, 440, 120, 56, "HD"), ...box(605, 525, 120, 56, "SD")]),
    M("They are all kept in cloud storage.", [arrow(668, 440, 710, 440), ...db(780, 440, "S3")])], -0.02),
  shot(5, "Close to home", "map view", [...db(450, 390, "S3"), ...[200, 450, 700].flatMap((x, i) => [arrow(450, 445, x, 500), ...box(x, 530, 170, 56, `CDN ${["India", "Europe", "USA"][i]}`, RED, 26)])], [
    t("Netflix copies videos to its own CDN, called Open Connect."),
    M("So my movie comes from a server near me?"),
    B("Yes! That means less buffering.", box(450, 625, 150, 46, "You ▶", GREEN, 26))]),
  shot(6, "When things break", "failure drill", [...box(450, 370, 230, 60, "Load balancer", YELLOW), ...[230, 450, 670].flatMap((x, i) => [arrow(450, 402, x, 462), ...box(x, 498, 160, 64, `Server ${i + 1}`, GREEN)])], [
    t("Servers can fail. The system must keep running.", [...box(450, 498, 160, 64, "DOWN ✕", RED)]),
    B("Traffic simply moves to the healthy ones.", [arrow(340, 400, 220, 462, "#2f9e44"), arrow(560, 400, 680, 462, "#2f9e44")]),
    M("Netflix even breaks servers on purpose, with Chaos Monkey!")]),
];

const kafka = playBoard(KAFKA);
export const STORIES: { id: string; name: string; shots: Shot[]; board?: Item[] }[] = [
  { id: "friends", name: "Bruno & Mimi (friendship)", shots: SHOTS },
  { id: "binary", name: "DSA: Binary search", shots: BINARY },
  { id: "netflix", name: "System design: Netflix", shots: NETFLIX },
  { id: "kafka", name: "Whiteboard: Kafka", shots: kafka.shots, board: kafka.items },
];
