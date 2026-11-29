import { requireCurrentUser } from "@/lib/auth";
import {
  ReassessmentError,
  reassessmentService,
} from "@/services/reassessment-service";

export const runtime = "nodejs";

/** 阶段复评状态：手动资格、自动触发、7 天提醒、最近一次结果。 */
export async function GET(): Promise<Response> {
  let user;
  try {
    user = await requireCurrentUser();
  } catch {
    return Response.json(
      { error: "登录后才能查看阶段复评状态。", code: "LOGIN_REQUIRED" },
      { status: 401 },
    );
  }

  try {
    return Response.json(await reassessmentService.getStatus(user.id));
  } catch (error) {
    if (error instanceof ReassessmentError) {
      return Response.json(
        { error: error.message, code: error.code, ...error.details },
        { status: error.code === "NO_WORKSPACE" ? 404 : 409 },
      );
    }
    console.error("[ReassessmentStatus] failed", error);
    return Response.json({ error: "读取复评状态失败。" }, { status: 500 });
  }
}
