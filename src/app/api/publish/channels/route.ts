import { listChannels } from "@/lib/publishing/server/handlers";

export const GET = (req: Request) => listChannels(req);
