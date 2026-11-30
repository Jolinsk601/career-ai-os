import { requireCurrentUser } from "@/lib/auth";
import {
  ReassessmentError,
  reassessmentService,
} from "@/services/reassessment-service";
import { AIUsageError } from "@/services/ai-usage-service";

export const runtime = "nodejs";
export const maxDuration = 60;

/** 手动申请一次阶段复评（自动触发由 GET status 检测后执行）。 */
export async function POST(request: Request): Promise<Response> {
  let user;
  try {
    user = await requireCurrentUser();
  } catch {
    return Response.json(
      { error: "登录后才能进行阶段复评。", code: "LOGIN_REQUIRED" },
      { status: 401 },
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  if (body.trigger !== undefined && body.trigger !== "manual") {
    return Response.json(
      {
        error: "自动复评由服务端在阶段任务全部通过后触发，无需客户端发起。",
        code: "INVALID_TRIGGER",
      },
      { status: 400 },
    );
  }

  try {
    const result = await reassessmentService.runManual(user.id);
    return Response.json(result);
  } catch (error) {
    if (error instanceof ReassessmentError) {
      const status =
        error.code === "REASSESSMENT_DAILY_LIMIT"
          ? 429
          : error.code === "NO_WORKSPACE"
            ? 404
            : 409;
      return Response.json(
        { error: error.message, code: error.code, ...error.details },
        { status },
      );
    }
    if (error instanceof AIUsageError) {
      return Response.json(
        { error: error.message, code: error.code },
        { status: 429 },
      );
    }
    console.error("[Reassessment] failed", error);
    return Response.json({ error: "阶段复评失败，请稍后重试。" }, { status: 500 });
  }
}
