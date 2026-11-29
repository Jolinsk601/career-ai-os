import { userDataRepository } from "@/data/repository";
import { requireCurrentUser } from "@/lib/auth";
import { buildUserExport } from "@/lib/user-export";

export const runtime = "nodejs";

/**
 * 导出当前登录用户的画像、目标、能力、Gap、路线、任务、证据与附件清单。
 * 不含密码哈希、Session、任何 API Key（明文/密文/后 4 位）。
 * 数据量小，直接同步返回 JSON；未来数据变大再改成生成下载链接（PRD FR-40）。
 */
export async function GET(): Promise<Response> {
  let user;
  try {
    user = await requireCurrentUser();
  } catch {
    return Response.json(
      { error: "请先登录后导出数据。", code: "LOGIN_REQUIRED" },
      { status: 401 },
    );
  }

  try {
    const [workspace, attachments] = await Promise.all([
      userDataRepository.loadWorkspace(user.id),
      userDataRepository.listTaskAttachments(user.id),
    ]);
    const payload = buildUserExport({ user, workspace, attachments });
    const filename = `career-os-export-${payload.exportedAt.slice(0, 10)}.json`;
    return new Response(JSON.stringify(payload, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[UserExport] failed", error);
    return Response.json({ error: "导出失败，请稍后重试。" }, { status: 500 });
  }
}
