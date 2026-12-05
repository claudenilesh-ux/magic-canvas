// Page model shared by every layer: a page (Shot) is pictures (Icon) built from SVG path parts, plus the lines
// the tutor says, each able to draw more pictures. Plain data, no DOM: runs on web, React Native and Node.
import type { Anim } from "./anim.ts";
export const W = 900, H = 680; // size of one page in world units

export type Part = { d: string; fill?: string; color?: string; text?: string; size?: number; left?: boolean; flow?: boolean; mono?: boolean; anim?: Anim }; // text: written along d; mono: typewriter font; flow: data dots travel along it
export type Icon = { parts: Part[]; x: number; y: number; s: number; depth: number };
export type Line = { who: string; text: string; draw?: Icon[] };
export type Shot = { chapter: number; title: string; angle: string; tilt: number; close: number; icons: Icon[]; lines: Line[]; board?: boolean; look?: "sketch" | "build"; h?: number; paper?: string }; // h: page height when not H; paper: page colour

export const at = (parts: Part[], x: number, y: number, s = 1, depth = 1): Icon => ({ parts, x, y, s, depth });
