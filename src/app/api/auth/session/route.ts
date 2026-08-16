import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  return Response.json({ user: await getCurrentUser() });
}
