import { handleReference } from "@tutor/server/reference.ts";

export async function POST(req: Request) { return handleReference(req); }
