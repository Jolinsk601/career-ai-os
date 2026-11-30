import { requireCurrentUser } from "@/lib/auth";
import {
  ReassessmentError,
  reassessmentService,
} from "@/services/reassessment-service";

export const runtime = "nodejs";

/** 关闭当前阶段的“该复评了”提醒；同一阶段不再重复提醒。 */
export async function POST(): Promise<Response> {
  let user;
  try {
    user = await requireCurrentUser();
  } catch {
    return Response.json(
      { error: "登录后才能操作提醒。", code: "LOGIN_REQUIRED" },
      { status: 401 },
    );
  }

  try {
    return Response.json(await reassessmentService.dismissReminder(user.id));
  } catch (error) {
    if (error instanceof ReassessmentError) {
      return Response.json(
        { error: error.message, code: error.code },
        { status: error.code === "NO_WORKSPACE" ? 404 : 409 },
      );
    }
    console.error("[ReassessmentReminder] failed", error);
    return Response.json({ error: "关闭提醒失败，请稍后重试。" }, { status: 500 });
  }
}
