import { createIntakePostHandler } from "@/lib/server/intake-handler";

export const runtime = "nodejs";
export const POST = createIntakePostHandler();
