import { requireCurrentUser } from "@/lib/auth";
import { parseTaskFeedbackAnalysisRequest } from "@/lib/task-feedback-contract";
import { deepSeekTaskFeedbackService } from "@/services/deepseek-task-feedback-service";
import { mockTaskFeedbackService } from "@/services/task-feedback-service";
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

  const input = parseTaskFeedbackAnalysisRequest(body);
  if (!input) {
    return Response.json({ error: "任务反馈输入数据不完整。" }, { status: 400 });
  }

  try {
    const principal = await resolveAIUsagePrincipal();
    const analysis = await aiGateway.execute(principal, "task_feedback", () =>
      deepSeekTaskFeedbackService.analyzeTaskFeedback(
        input.context,
        input.task,
        input.feedback,
      ),
    );
    return Response.json({ analysis });
  } catch (error) {
    if (error instanceof AIUsageError) {
      return Response.json(
        { success: false, error: error.code, message: error.message },
        { status: 429 },
      );
    }
    const analysis = await mockTaskFeedbackService.analyzeTaskFeedback(
      input.context,
      input.task,
      input.feedback,
    );
    return Response.json({ analysis });
  }
}
