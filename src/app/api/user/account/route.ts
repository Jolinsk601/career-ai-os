import { rmSync } from "node:fs";
import { join } from "node:path";

import { userDataRepository } from "@/data/repository";
import { deleteCurrentSession, requireCurrentUser } from "@/lib/auth";
import { deleteStoredAttachmentQuietly, getUploadRoot } from "@/services/task-attachment-store";

export const runtime = "nodejs";

export async function DELETE(): Promise<Response> {
  let user;
  try {
    user = await requireCurrentUser();
  } catch {
    return Response.json({ error: "请先登录。" }, { status: 401 });
  }

  const attachments = await userDataRepository.listTaskAttachments(user.id);
  for (const attachment of attachments) {
    deleteStoredAttachmentQuietly(attachment.storagePath);
  }
  rmSync(join(getUploadRoot(), user.id), { recursive: true, force: true });
  await userDataRepository.deleteUserAccount(user.id);
  await deleteCurrentSession();
  return Response.json({ success: true });
}
