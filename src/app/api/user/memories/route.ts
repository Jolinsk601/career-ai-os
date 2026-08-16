import { userDataRepository } from "@/data/sqlite-user-data-repository";
import { requireCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";

/** 只提供未来 Memory Agent 的只读边界，本阶段不会自动创建记忆。 */
export async function GET(): Promise<Response> {
  try {
    const user = await requireCurrentUser();
    return Response.json({ memories: userDataRepository.listUserMemories(user.id) });
  } catch {
    return Response.json({ error: "请先登录。" }, { status: 401 });
  }
}
