import { userDataRepository } from "@/data/repository";
import { requireCurrentUser } from "@/lib/auth";
import { getAttachmentExpiry } from "@/lib/attachment-retention";

export const runtime = "nodejs";

/**
 * 当前用户的附件清单（含到期时间与“即将到期”标记）。
 * 只返回元数据，不含文件内容与抽取文本。
 */
export async function GET(): Promise<Response> {
  let user;
  try {
    user = await requireCurrentUser();
  } catch {
    return Response.json(
      { error: "登录后才能查看附件。", code: "LOGIN_REQUIRED" },
      { status: 401 },
    );
  }

  try {
    const attachments = await userDataRepository.listTaskAttachments(user.id);
    const now = new Date();
    return Response.json({
      attachments: attachments.map((attachment) => {
        const expiry = getAttachmentExpiry(attachment.createdAt, now);
        return {
          attachmentId: attachment.id,
          fileName: attachment.fileName,
          mimeType: attachment.mimeType,
          sizeBytes: attachment.sizeBytes,
          parseStatus: attachment.parseStatus,
          createdAt: attachment.createdAt,
          expiresAt: expiry.expiresAt,
          daysUntilExpiry: expiry.daysUntilExpiry,
          expiryStatus: expiry.status,
          expiryMessage: expiry.message,
          downloadUrl: `/api/daily-tasks/attachments/${attachment.id}`,
        };
      }),
      expiryWarningDays: 7,
      generatedAt: now.toISOString(),
    });
  } catch (error) {
    console.error("[UserAttachments] failed", error);
    return Response.json({ error: "读取附件清单失败。" }, { status: 500 });
  }
}
