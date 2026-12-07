import { handleLesson } from "@tutor/server/lesson.ts";

export async function POST(req: Request) { return handleLesson(req); }
