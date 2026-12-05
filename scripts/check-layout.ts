// Overlap check: every style's sample lesson, page by page, through the same review the app runs after each diagram.
// Nothing may collide, and every arrow label must show. Run: npm run check
import assert from "node:assert/strict";
import { playBoard, STYLES, type StyleId } from "../src/core/board.ts";
import { reviewLesson } from "../src/core/review.ts";
import { SAMPLES } from "./samples.ts";

const GEOMETRY = new Set(["cards-overlap", "texts-overlap", "text-spills", "picture-spills", "arrow-crosses-card", "arrow-crosses-text", "label-dropped"]);
const problems = (Object.keys(SAMPLES) as StyleId[]).flatMap((id) => reviewLesson(playBoard(SAMPLES[id]), SAMPLES[id].steps, STYLES[id].name))
  .filter((f) => GEOMETRY.has(f.kind)).map((f) => `${f.where}: ${f.kind} ${f.detail}`);
assert.deepEqual(problems, [], `\n${problems.join("\n")}`);
// cutting over-long text is the designed fallback, not a collision; the review still notes it so the next lesson writes less
assert.ok(reviewLesson(playBoard(SAMPLES.whiteboard), []).some((f) => f.kind === "text-cut"), "cut text is noted");
console.log(`layout checks passed (${Object.keys(SAMPLES).length} styles)`);
