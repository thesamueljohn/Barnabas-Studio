import { listCalendar } from "@/lib/publishing/server/handlers";

export const GET = (req: Request) => listCalendar(req);
