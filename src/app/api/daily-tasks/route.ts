import { parseDailyTaskGenerationRequest } from "@/lib/daily-task-contract";
import { deepSeekDailyTaskService } from "@/services/deepseek-daily-task-service";
import { mockDailyTaskService } from "@/services/daily-task-service";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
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
    const result = await deepSeekDailyTaskService.generateDailyTasks(
      input.context,
      input.options,
    );
    return Response.json(result);
  } catch {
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
