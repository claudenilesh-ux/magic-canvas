import { handleTranscribe } from "@tutor/server/transcribe.ts";

export async function POST(req: Request) { return handleTranscribe(req); }
