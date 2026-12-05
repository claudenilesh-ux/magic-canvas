// Story data: SVG icons, camera shots and dialogue. The player in page.tsx only reads this.
export const W = 900, H = 680; // size of one shot in world units
export const INK = "#222";
const YELLOW = "#ffd84a", BROWN = "#d9a066", DARK = "#8a5a36", GREY = "#c9ced6", PINK = "#f2879b", GREEN = "#9ccf6a", BLUE = "#9fd3f5", RED = "#ef5b5b";

export type Who = "teller" | "bruno" | "mimi";
export type Part = { d: string; fill?: string; color?: string; text?: string; size?: number; left?: boolean; flow?: boolean }; // text: written along d; flow: data dots travel along it
// depth: <1 is far away, >1 is close to the lens (drives parallax). head: where a character's face is.
export type Icon = { parts: Part[]; x: number; y: number; s: number; depth: number; who?: Who; head?: [number, number] };
export type Line = { who: Who; text: string; draw?: Icon[]; shake?: boolean };
export type Shot = { chapter: number; title: string; angle: string; tilt: number; close: number; icons: Icon[]; lines: Line[]; board?: boolean; look?: "sketch" | "build" };

const circle = (x: number, y: number, r: number) => `M${x - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;

// icons are drawn around (0,0) = feet
const dog: Part[] = [
  { d: "M-35 -65 C-50 -30 -48 -5 -30 0 L30 0 C48 -5 50 -30 35 -65 Z", fill: BROWN },
  { d: "M35 -20 q35 -5 30 -40" },
  { d: circle(0, -98, 40), fill: BROWN },
  { d: "M-32 -122 C-70 -130 -68 -70 -45 -75 C-35 -80 -35 -100 -32 -122 Z", fill: DARK },
  { d: "M32 -122 C70 -130 68 -70 45 -75 C35 -80 35 -100 32 -122 Z", fill: DARK },
  { d: "M-14 -108 v8 M14 -108 v8" },
  { d: "M-7 -90 q7 -6 14 0 q-7 10 -14 0 Z", fill: INK },
  { d: "M0 -84 v6 M-15 -80 q15 14 30 0" },
  { d: "M-15 0 v-28 M15 0 v-28" },
];
const cat: Part[] = [
  { d: "M-28 -60 C-45 -30 -42 -3 -26 0 L26 0 C42 -3 45 -30 28 -60 Z", fill: GREY },
  { d: "M-30 -12 C-75 -5 -70 -65 -55 -70" },
  { d: "M-34 -112 L-36 -152 L-10 -128 M34 -112 L36 -152 L10 -128", fill: GREY },
  { d: circle(0, -95, 36), fill: GREY },
  { d: "M-13 -102 v8 M13 -102 v8" },
  { d: "M-5 -86 h10 l-5 6 Z", fill: PINK, color: PINK },
  { d: "M0 -80 q-6 10 -13 2 M0 -80 q6 10 13 2" },
  { d: "M-22 -86 l-32 -6 M-22 -78 l-32 6 M22 -86 l32 -6 M22 -78 l32 6" },
  { d: "M-12 0 v-24 M12 0 v-24" },
];
// seen from behind (over-the-shoulder shots)
const dogBack: Part[] = [
  { d: "M-45 -75 C-65 -40 -60 -5 -38 0 L38 0 C60 -5 65 -40 45 -75 Z", fill: BROWN },
  { d: "M0 -16 q30 -6 34 -34" },
  { d: circle(0, -105, 42), fill: BROWN },
  { d: "M-34 -130 C-74 -138 -72 -76 -48 -80 C-36 -86 -36 -108 -34 -130 Z", fill: DARK },
  { d: "M34 -130 C74 -138 72 -76 48 -80 C36 -86 36 -108 34 -130 Z", fill: DARK },
  { d: "M-8 -146 q8 -14 16 0 M0 -58 v20" },
];
const catBack: Part[] = [
  { d: "M-34 -68 C-52 -35 -48 -4 -30 0 L30 0 C48 -4 52 -35 34 -68 Z", fill: GREY },
  { d: "M-34 -115 L-36 -156 L-10 -132 M34 -115 L36 -156 L10 -132", fill: GREY },
  { d: circle(0, -100, 38), fill: GREY },
  { d: "M-14 -134 l6 12 M0 -137 v14 M14 -134 l-6 12 M-18 -46 q18 10 36 0 M-20 -28 q20 10 40 0" },
  { d: "M0 -6 C48 -6 76 -40 56 -84" },
];
// seen from above (bird's-eye shot)
const dogTop: Part[] = [
  { d: "M-110 0 C-110 -48 -10 -48 0 0 C-10 48 -110 48 -110 0 Z", fill: BROWN },
  { d: "M-110 0 q-30 -5 -40 -30 M-20 -36 h26 M-20 36 h26" },
  { d: circle(30, 0, 42), fill: BROWN },
  { d: "M8 -34 C-4 -82 62 -76 52 -34 Z", fill: DARK },
  { d: "M8 34 C-4 82 62 76 52 34 Z", fill: DARK },
  { d: "M48 -14 h8 M48 14 h8" },
  { d: circle(74, 0, 7), fill: INK },
];
const catTop: Part[] = [
  { d: "M110 0 C110 -42 10 -42 0 0 C10 42 110 42 110 0 Z", fill: GREY },
  { d: "M110 0 q44 8 46 -40" },
  { d: "M-24 -28 L-16 -62 L4 -32 M-24 28 L-16 62 L4 32", fill: GREY },
  { d: circle(-30, 0, 36), fill: GREY },
  { d: "M-46 -13 h-8 M-46 13 h-8 M-60 -9 l-26 -16 M-60 9 l-26 16" },
  { d: "M-66 -5 l-8 5 l8 5 Z", fill: PINK, color: PINK },
];
const sun: Part[] = [
  { d: circle(0, 0, 30), fill: YELLOW },
  { d: "M0 -42 v-18 M0 42 v18 M-42 0 h-18 M42 0 h18 M-30 -30 l-13 -13 M30 -30 l13 -13 M-30 30 l-13 13 M30 30 l13 13", color: "#e0a800" },
];
const tree: Part[] = [
  { d: "M-12 0 L-9 -80 L9 -80 L12 0 Z", fill: BROWN },
  { d: "M-20 -75 C-75 -70 -80 -135 -35 -140 C-45 -190 45 -195 38 -145 C85 -140 75 -70 20 -75 Z", fill: GREEN },
];
const hills: Part[] = [{ d: "M0 0 C80 -120 200 -120 280 -30 C360 -170 560 -170 640 -40 C700 -110 800 -100 860 0 Z", fill: "#e3efd8", color: "#a3bd92" }];
const stormHills: Part[] = [{ d: hills[0].d, fill: "#dde3ea", color: "#9aa8b8" }];
const grass: Part[] = [{ d: "M0 0 q-6 -28 -20 -42 M0 0 q0 -36 3 -54 M0 0 q8 -28 24 -40 M-12 0 q-10 -16 -24 -22 M12 0 q10 -18 26 -20", color: "#5e9c3f" }];
const flower: Part[] = [{ d: "M0 -9 v-9 M0 9 v9 M-9 0 h-9 M9 0 h9", color: PINK }, { d: circle(0, 0, 8), fill: YELLOW }];
const bush: Part[] = [{ d: "M-60 0 C-85 -30 -45 -60 -25 -42 C-15 -75 35 -70 30 -40 C70 -55 85 -10 55 0 Z", fill: GREEN }];
const cloud: Part[] = [{ d: "M-50 0 C-80 0 -75 -40 -42 -32 C-40 -65 15 -68 20 -38 C55 -52 75 0 40 0 Z", fill: "#fff" }];
const rain: Part[] = [{ d: "M-40 0 l-8 22 M-10 8 l-8 22 M20 0 l-8 22 M48 8 l-8 22 M-25 40 l-8 22 M10 44 l-8 22", color: "#3b8fd4" }];
const umbrella: Part[] = [
  { d: "M-105 0 C-95 -100 95 -100 105 0 q-26 -22 -52 0 q-26 -22 -53 0 q-26 -22 -52 0 q-24 -22 -48 0 Z", fill: RED },
  { d: "M0 -8 V120 q0 18 -18 12" },
];
const umbrellaUnder: Part[] = [
  { d: circle(0, 0, 200), fill: RED },
  { d: "M0 0 L0 -200 M0 0 L173 -100 M0 0 L173 100 M0 0 L0 200 M0 0 L-173 100 M0 0 L-173 -100", color: "#9c2f2f" },
  { d: circle(0, 0, 18), fill: BROWN },
];
const ball: Part[] = [{ d: circle(0, -22, 22), fill: BLUE }, { d: "M-22 -22 q22 -16 44 0 M-22 -22 q22 16 44 0" }];
const heart: Part[] = [{ d: "M0 30 C-60 -5 -45 -55 -18 -45 C-8 -42 0 -32 0 -24 C0 -32 8 -42 18 -45 C45 -55 60 -5 0 30 Z", fill: RED }];
const fish: Part[] = [{ d: "M-25 0 q25 -28 50 0 q-25 28 -50 0 Z M25 0 l20 -16 v32 Z", fill: BLUE }, { d: "M-12 -4 v2" }];
const ground: Part[] = [{ d: "M40 0 q100 -8 200 0 t200 0 t200 0 t220 0" }];
const path: Part[] = [{ d: "M250 170 C330 90 400 40 470 0 M860 170 C760 90 640 40 560 0", color: DARK }];
const throwArc: Part[] = [{ d: "M355 520 q12 -14 28 -22 M410 484 q16 -6 32 -6 M470 478 q16 2 30 10 M522 502 q12 10 20 22", color: "#3b8fd4" }];
const throwTop: Part[] = [{ d: "M330 410 l30 -18 M386 378 l32 -8 M446 368 h34 M506 376 l30 14", color: "#3b8fd4" }];

export const ICONS = { sun, tree, cloud, rain, ball, fish, heart, flower, bush, grass };

export const at = (parts: Part[], x: number, y: number, s = 1, depth = 1): Icon => ({ parts, x, y, s, depth });
export const Bruno = (x: number, y: number, s = 1): Icon => ({ ...at(dog, x, y, s), who: "bruno", head: [0, -98] });
export const Mimi = (x: number, y: number, s = 1): Icon => ({ ...at(cat, x, y, s), who: "mimi", head: [0, -95] });
const far = (parts: Part[], x: number, y: number, s = 1) => at(parts, x, y, s, 0.78);
const near = (parts: Part[], x: number, y: number, s = 1) => at(parts, x, y, s, 1.2);

const t = (text: string, extra: Partial<Line> = {}): Line => ({ who: "teller", text, ...extra });
const B = (text: string, extra: Partial<Line> = {}): Line => ({ who: "bruno", text, ...extra });
const M = (text: string, extra: Partial<Line> = {}): Line => ({ who: "mimi", text, ...extra });

const meadow = () => [far(hills, 20, 600), far(sun, 800, 440), at(ground, 0, 620)];
const tufts = () => [near(grass, 90, 672), near(grass, 760, 676, 1.2), near(flower, 640, 662)];

export const SHOTS: Shot[] = [
  { chapter: 1, title: "A lonely afternoon", angle: "wide shot", tilt: 0, close: 1,
    icons: [...meadow(), at(tree, 150, 620, 1.3), Bruno(330, 620), ...tufts()],
    lines: [t("One sunny day, a little dog named Bruno sat alone under a tree."), B("Hmm… I wish I had someone to play with.")] },

  { chapter: 2, title: "Hello there!", angle: "wide shot", tilt: 0, close: 1,
    icons: [...meadow(), at(tree, 150, 620, 1.3), Bruno(330, 620), ...tufts()],
    lines: [t("Then along came a shy cat named Mimi.", { draw: [Mimi(660, 620)] })] },
  { chapter: 2, title: "Hello there!", angle: "over Bruno's shoulder", tilt: 0.035, close: 0.35,
    icons: [far(hills, 20, 500, 0.95), far(sun, 130, 330, 0.8), at(path, 0, 500), far(tree, 800, 505, 0.8), Mimi(600, 590, 1.15), at(bush, 770, 600, 0.8), near(dogBack, 200, 678, 2.4)],
    lines: [M("Um… hello. Is this spot taken?")] },
  { chapter: 2, title: "Hello there!", angle: "reverse angle, over Mimi's shoulder", tilt: -0.035, close: 0.35,
    icons: [far(hills, 20, 500, 0.95), at(path, -210, 500), far(tree, 100, 505, 1.1), Bruno(310, 590, 1.15), at(bush, 480, 560, 0.5), near(catBack, 700, 678, 2.3)],
    lines: [B("Not at all! Come sit with me. I'm Bruno!")] },

  { chapter: 3, title: "Play time", angle: "wide shot", tilt: 0, close: 0.8,
    icons: [...meadow(), Bruno(270, 620), at(ball, 450, 620, 1.3), Mimi(630, 620), ...tufts()],
    lines: [t("Bruno rolled his favourite ball across the grass."), B("Catch, Mimi!", { draw: [at(throwArc, 0, 0)] })] },
  { chapter: 3, title: "Play time", angle: "bird's-eye view", tilt: 0.05, close: 0.6,
    icons: [far(bush, 120, 300, 1.2), far(flower, 780, 270), far(flower, 420, 610), far(flower, 160, 600, 0.8), far(flower, 760, 600, 1.1),
      { ...at(dogTop, 250, 440), who: "bruno", head: [30, 0] }, at(throwTop, 0, 0), at(ball, 565, 442, 1.2), { ...at(catTop, 660, 440), who: "mimi", head: [-30, 0] }],
    lines: [M("Got it! This is so much fun!")] },

  { chapter: 4, title: "The rain", angle: "tilted shot", tilt: -0.07, close: 0.8,
    icons: [far(stormHills, 20, 600), far(cloud, 120, 330, 1.1), far(rain, 120, 360), far(cloud, 790, 320), far(rain, 790, 350), at(ground, 0, 620), Bruno(390, 620), Mimi(510, 620), at(umbrella, 450, 410, 1.3), near(grass, 120, 674), near(grass, 780, 678, 1.2)],
    lines: [t("Suddenly, big raindrops began to fall.", { shake: true }), M("Oh no, I hate getting wet!")] },
  { chapter: 4, title: "The rain", angle: "looking up from below", tilt: 0.06, close: 0.4,
    icons: [far(rain, 110, 260), far(rain, 800, 280), far(rain, 100, 450), far(rain, 810, 480), at(umbrellaUnder, 450, 420),
      { ...near(dog.slice(2, 8), 300, 700, 1.25), who: "bruno", head: [0, -98] }, { ...near(cat.slice(2, 8), 600, 700, 1.25), who: "mimi", head: [0, -95] }],
    lines: [B("Stay close. My umbrella fits two.")] },

  { chapter: 5, title: "Best friends", angle: "close-ups", tilt: 0, close: 1,
    icons: [...meadow(), Bruno(340, 620), Mimi(570, 620), ...tufts()],
    lines: [t("When the sun came back, Mimi had a surprise."), M("My favourite snack… it's for you.", { draw: [at(fish, 455, 600)] }), B("Best friends?"), M("Best friends. Forever!", { draw: [at(heart, 455, 440, 1.2)] })] },
];
