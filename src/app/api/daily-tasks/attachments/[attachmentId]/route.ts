import { readFile } from "node:fs/promises";

import { userDataRepository } from "@/data/repository";
import { requireCurrentUser } from "@/lib/auth";
import {
  getAttachmentRetentionDays,
  isAttachmentExpired,
} from "@/lib/attachment-retention";
import { isOwnedStoragePath } from "@/services/task-attachment-store";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ attachmentId: string }> },
): Promise<Response> {
  let user;
  try {
    user = await requireCurrentUser();
  } catch {
    return Response.json(
      { error: "登录后才能下载任务附件。", code: "LOGIN_REQUIRED" },
      { status: 401 },
    );
  }

  const { attachmentId } = await context.params;
  const record = await userDataRepository.findTaskAttachment(user.id, attachmentId);
  if (!record || !isOwnedStoragePath(user.id, record.storagePath)) {
    return Response.json({ error: "附件不存在。" }, { status: 404 });
  }
  // 保留期到期后即使还没被清理也不允许下载，避免“过期仍可访问”。
  if (isAttachmentExpired(record.createdAt)) {
    return Response.json(
      {
        error: `附件已超过 ${getAttachmentRetentionDays()} 天保留期，无法下载。任务记录与评审结果仍然保留。`,
        code: "ATTACHMENT_EXPIRED",
      },
      { status: 410 },
    );
  }

  try {
    const file = await readFile(record.storagePath);
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": record.mimeType || "application/octet-stream",
        "Content-Length": String(record.sizeBytes),
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(record.fileName)}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return Response.json({ error: "附件文件已丢失。" }, { status: 410 });
  }
}
