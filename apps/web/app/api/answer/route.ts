import { handleAnswer } from "@tutor/server/answer.ts";

export async function POST(req: Request) { return handleAnswer(req); }
