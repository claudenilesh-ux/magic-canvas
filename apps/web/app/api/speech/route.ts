import { handleSpeech } from "@tutor/server/speech.ts";

export async function POST(req: Request) { return handleSpeech(req); }
