import { uploadImage } from "@/lib/publishing/server/handlers";

export const POST = (req: Request) => uploadImage(req);
