import { sessionStatus, signIn, signOut } from "@/lib/publishing/server/handlers";

export const GET = (req: Request) => sessionStatus(req);
export const POST = (req: Request) => signIn(req);
export const DELETE = (req: Request) => signOut(req);
