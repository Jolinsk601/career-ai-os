import { readFile } from "node:fs/promises";

import { userDataRepository } from "@/data/sqlite-user-data-repository";
import { requireCurrentUser } from "@/lib/auth";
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
    return Response.json({ error: "请先登录。" }, { status: 401 });
  }

  const { attachmentId } = await context.params;
  const record = userDataRepository.findTaskAttachment(user.id, attachmentId);
  if (!record || !isOwnedStoragePath(user.id, record.storagePath)) {
    return Response.json({ error: "附件不存在。" }, { status: 404 });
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
