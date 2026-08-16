import { deleteCurrentSession } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(): Promise<Response> {
  await deleteCurrentSession();
  return Response.json({ success: true });
}
