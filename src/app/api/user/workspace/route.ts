import { userDataRepository } from "@/data/repository";
import { requireCurrentUser } from "@/lib/auth";
import { validateCareerGoalTransition } from "@/lib/career-goal-guard";
import { mergeServerOwnedWorkspaceFields } from "@/lib/workspace-server-fields";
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

function readRevision(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

export async function GET(): Promise<Response> {
  try {
    const user = await requireCurrentUser();
    const record = await userDataRepository.loadWorkspaceRecord(user.id);
    return Response.json({
      workspace: record?.workspace ?? null,
      revision: record?.revision ?? 0,
    });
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

    // 岗位模型校验放在 API 层：只修 UI 无法阻止直接调用接口创建不支持岗位的正式目标。
    const previous = await userDataRepository.loadWorkspaceRecord(user.id);
    const goalGuard = validateCareerGoalTransition(
      previous?.workspace ?? null,
      body.workspace,
    );
    if (!goalGuard.ok) {
      return Response.json(
        { error: goalGuard.message, code: goalGuard.code },
        { status: 422 },
      );
    }

    // 复评状态/校准等级/Gap 是服务端算出来的：客户端整份快照可能早于自动复评，
    // 直接覆盖会丢 lastAutoRunStageId 并让等级回退或连跳（BUG-E2E-01）。
    const mergedWorkspace = mergeServerOwnedWorkspaceFields(
      previous?.workspace ?? null,
      body.workspace,
    );

    const expectedRevision = readRevision(body.revision);
    const result = await userDataRepository.saveWorkspace(
      user.id,
      mergedWorkspace,
      expectedRevision,
    );
    if (result.status === "conflict") {
      // 客户端基于旧版本号提交：拒绝覆盖，把服务端最新版本号带回去让客户端重新同步。
      return Response.json(
        {
          error: "其他页面已更新职业成长档案，已拒绝用旧进度覆盖。",
          code: "WORKSPACE_REVISION_CONFLICT",
          revision: result.revision,
        },
        { status: 409 },
      );
    }
    return Response.json({ success: true, revision: result.revision });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return Response.json({ error: "请先登录。" }, { status: 401 });
    }
    return Response.json({ error: "职业成长档案保存失败。" }, { status: 500 });
  }
}
