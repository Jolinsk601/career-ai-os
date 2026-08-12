import { parseTaskFeedbackAnalysisRequest } from "@/lib/task-feedback-contract";
import { deepSeekTaskFeedbackService } from "@/services/deepseek-task-feedback-service";
import { mockTaskFeedbackService } from "@/services/task-feedback-service";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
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
    const analysis = await deepSeekTaskFeedbackService.analyzeTaskFeedback(
      input.context,
      input.task,
      input.feedback,
    );
    return Response.json({ analysis });
  } catch {
    const analysis = await mockTaskFeedbackService.analyzeTaskFeedback(
      input.context,
      input.task,
      input.feedback,
    );
    return Response.json({ analysis });
  }
}
