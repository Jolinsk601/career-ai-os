import { userDataRepository } from "@/data/sqlite-user-data-repository";
import { requireCurrentUser } from "@/lib/auth";
import {
  TASK_ATTACHMENT_LIMITS,
  toArtifactType,
  validateTaskAttachment,
} from "@/lib/task-attachment";
import { extractTaskAttachmentText } from "@/services/task-attachment-extractor";
import { storeTaskAttachment } from "@/services/task-attachment-store";

export const runtime = "nodejs";
/** OCR 与 Word 解析都在这里同步完成，给足执行时间。 */
export const maxDuration = 60;

const MAX_UPLOAD_BYTES =
  TASK_ATTACHMENT_LIMITS.maxDocumentBytes + 1024 * 1024;

export async function POST(request: Request): Promise<Response> {
  let user;
  try {
    user = await requireCurrentUser();
  } catch {
    return Response.json({ error: "请先登录。" }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json(
      { error: "请使用 multipart/form-data 上传文件。" },
      { status: 400 },
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "缺少上传文件。" }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return Response.json(
      { error: "文件超过服务端允许的上限。" },
      { status: 413 },
    );
  }

  const validation = validateTaskAttachment({
    fileName: file.name,
    mimeType: file.type,
    size: file.size,
  });
  if (!validation.ok || !validation.kind) {
    return Response.json(
      { error: validation.message, code: validation.code },
      { status: 415 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const extraction = await extractTaskAttachmentText({
    fileName: file.name,
    mimeType: file.type,
    buffer,
  });

  const stored = storeTaskAttachment({
    userId: user.id,
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    buffer,
    extractedText: extraction.text,
    parseStatus: extraction.parseStatus,
  });
  userDataRepository.insertTaskAttachment(stored.record);

  return Response.json(
    {
      artifact: {
        artifactId: stored.attachmentId,
        artifactType: toArtifactType(validation.kind),
        name: file.name,
        mimeType: file.type || null,
        size: file.size,
        content: extraction.text || null,
      },
      parseStatus: extraction.parseStatus,
      downloadUrl: `/api/daily-tasks/attachments/${stored.attachmentId}`,
    },
    { status: 201 },
  );
}
