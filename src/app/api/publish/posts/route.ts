import { createPosts } from "@/lib/publishing/server/handlers";

export const POST = (req: Request) => createPosts(req);
