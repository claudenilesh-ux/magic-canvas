import { handleTranscribe } from "../../../src/server/transcribe";

export async function POST(req: Request) { return handleTranscribe(req); }
