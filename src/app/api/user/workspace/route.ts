import { userDataRepository } from "@/data/sqlite-user-data-repository";
import { requireCurrentUser } from "@/lib/auth";
import type { CareerWorkspaceSnapshot } from "@/types/user-data";

export const runtime = "nodejs";

function isWorkspace(value: unknown): value is CareerWorkspaceSnapshot {
  return (
    typeof value === "object" &&
    value !== null &&
    "dailyTasks" in value &&
    Array.isArray(value.dailyTasks) &&
    "abilityProgress" in value &&
    Array.isArray(value.abilityProgress) &&
    "taskHistory" in value &&
    Array.isArray(value.taskHistory) &&
    "careerAssets" in value &&
    Array.isArray(value.careerAssets)
  );
}

export async function GET(): Promise<Response> {
  try {
    const user = await requireCurrentUser();
    return Response.json({ workspace: userDataRepository.loadWorkspace(user.id) });
  } catch {
    return Response.json({ error: "请先登录。" }, { status: 401 });
  }
}

export async function PUT(request: Request): Promise<Response> {
  try {
    const user = await requireCurrentUser();
    const body = (await request.json()) as Record<string, unknown>;
    if (!isWorkspace(body.workspace)) {
      return Response.json({ error: "Career OS 工作区数据无效。" }, { status: 400 });
    }
    userDataRepository.saveWorkspace(user.id, body.workspace);
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return Response.json({ error: "请先登录。" }, { status: 401 });
    }
    return Response.json({ error: "职业成长档案保存失败。" }, { status: 500 });
  }
}
