import { requireCurrentUser } from "@/lib/auth";
import { parseDailyTaskGenerationRequest } from "@/lib/daily-task-contract";
import { deepSeekDailyTaskService } from "@/services/deepseek-daily-task-service";
import { mockDailyTaskService } from "@/services/daily-task-service";
import { aiGateway } from "@/services/ai-gateway";
import { AIUsageError } from "@/services/ai-usage-service";
import { resolveAIUsagePrincipal } from "@/services/ai-usage-identity";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  try {
    await requireCurrentUser();
  } catch {
    return Response.json({ error: "请先登录。" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = (await request.json()) as unknown;
  } catch {
    return Response.json({ error: "请求体必须是有效 JSON。" }, { status: 400 });
  }

  const input = parseDailyTaskGenerationRequest(body);
  if (!input) {
    return Response.json({ error: "Daily Task 输入数据不完整。" }, { status: 400 });
  }

  try {
    const principal = await resolveAIUsagePrincipal();
    const result = await aiGateway.execute(principal, "daily_task", () =>
      deepSeekDailyTaskService.generateDailyTasks(input.context, input.options),
    );
    return Response.json(result);
  } catch (error) {
    if (error instanceof AIUsageError) {
      return Response.json(
        { success: false, error: error.code, message: error.message },
        { status: 429 },
      );
    }
    console.error("[DailyTasks] fallback to mock:", error);
    try {
      const result = await mockDailyTaskService.generateDailyTasks(
        input.context,
        input.options,
      );
      return Response.json(result);
    } catch {
      return Response.json(
        { error: "无法根据当前数据生成今日任务。" },
        { status: 422 },
      );
    }
  }
}
