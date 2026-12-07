import { handleIcons } from "@tutor/server/studio.ts";

export async function POST(req: Request) { return handleIcons(req); }
