import { handleLesson } from "../../../src/server/lesson";

export async function POST(req: Request) { return handleLesson(req); }
