import { requireCurrentUser } from "@/lib/auth";
import { parseTaskFeedbackAnalysisRequest } from "@/lib/task-feedback-contract";
import { deepSeekTaskFeedbackService } from "@/services/deepseek-task-feedback-service";

import { aiGateway } from "@/services/ai-gateway";
import { AIUsageError } from "@/services/ai-usage-service";
import { AIOutputInvalidError } from "@/services/ai-errors";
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
    if (error instanceof AIOutputInvalidError) {
      // 截断/解析失败：可重试失败，不再降级成看起来像真的兜底评审（BUG-REAL-01）。
      return Response.json(
        {
          success: false,
          error: "AI_OUTPUT_INVALID",
          code: "AI_OUTPUT_INVALID",
          retryable: true,
          reason: error.reason,
          message: error.message,
        },
        { status: 502 },
      );
    }
    // 其它异常同样不静默兜底：让用户看到失败，而不是收到一份“像 AI 评审”的结果。
    console.error("[TaskFeedback] unexpected failure", error);
    return Response.json(
      {
        success: false,
        error: "AI_REVIEW_FAILED",
        code: "AI_REVIEW_FAILED",
        retryable: true,
        message: "AI 评审暂时不可用，本次不计为评审通过，请稍后重试。",
      },
      { status: 502 },
    );
  }
}
