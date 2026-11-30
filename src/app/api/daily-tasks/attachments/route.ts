import { requireCurrentUser } from "@/lib/auth";
import { checkFileSignature } from "@/lib/file-signature";
import {
  exceedsImageLimits,
  readImageDimensions,
} from "@/lib/image-dimensions";
import {
  TASK_ATTACHMENT_LIMITS,
  toArtifactType,
  validateTaskAttachment,
} from "@/lib/task-attachment";
import { getAttachmentExpiry } from "@/lib/attachment-retention";
import { startOfDayInChina } from "@/lib/time-window";
import {
  OcrLanguageMissingError,
  inspectOcrLanguages,
} from "@/lib/ocr-language";
import { extractTaskAttachmentText } from "@/services/task-attachment-extractor";
import {
  deleteStoredAttachmentQuietly,
  storeTaskAttachment,
} from "@/services/task-attachment-store";
import { userDataRepository as repository } from "@/data/repository";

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
    // 游客（未登录）不能上传附件：给前端明确的错误码用于引导登录。
    return Response.json(
      {
        error: "登录后才能上传任务附件。游客模式的数据只存在本设备，无法保存文件。",
        code: "LOGIN_REQUIRED",
      },
      { status: 401 },
    );
  }

  // 每日配额：先查再解析，避免用户为超额的上传等到 OCR 跑完才被拒。
  const usage = await repository.summarizeTaskAttachmentsSince(
    user.id,
    startOfDayInChina(),
  );
  if (usage.count >= TASK_ATTACHMENT_LIMITS.dailyMaxFiles) {
    return Response.json(
      {
        error: `今天最多上传 ${TASK_ATTACHMENT_LIMITS.dailyMaxFiles} 个附件，请明天再试。`,
        code: "ATTACHMENT_DAILY_COUNT_EXCEEDED",
      },
      { status: 429 },
    );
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
  if (
    usage.bytes + file.size >
    TASK_ATTACHMENT_LIMITS.dailyMaxBytes
  ) {
    return Response.json(
      {
        error: "今天的附件总量已达到上限（100MB），请明天再试或删除旧附件。",
        code: "ATTACHMENT_DAILY_BYTES_EXCEEDED",
      },
      { status: 429 },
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

  // 扩展名与 MIME 都能伪造，落盘前必须核对真实文件头。
  const signature = checkFileSignature(validation.kind, file.name, buffer);
  if (!signature.ok) {
    return Response.json(
      { error: signature.reason, code: "FILE_SIGNATURE_MISMATCH" },
      { status: 415 },
    );
  }

  if (validation.kind === "image") {
    // 先查语言包再读图：缺失时立刻返回，别让用户等 45 秒超时。
    const ocr = inspectOcrLanguages();
    if (!ocr.available) {
      return Response.json(
        {
          error: `图片文字识别暂不可用：缺少 OCR 语言包（${ocr.missing.join("、")}）。请联系管理员运行 npm run ocr:lang 预置，或先改用文字提交。`,
          code: "OCR_LANG_MISSING",
        },
        { status: 503 },
      );
    }
    const dimensions = readImageDimensions(buffer);
    if (dimensions.status === "invalid") {
      return Response.json(
        { error: dimensions.reason, code: "IMAGE_INVALID" },
        { status: 415 },
      );
    }
    if (dimensions.status === "unsupported") {
      return Response.json(
        {
          error: "无法读取图片尺寸，请换一张图片或导出为 PNG 后再上传。",
          code: "IMAGE_DIMENSIONS_UNREADABLE",
        },
        { status: 415 },
      );
    }
    if (exceedsImageLimits(dimensions.dimensions)) {
      return Response.json(
        {
          error: "图片分辨率过大，请压缩到 8000 像素以内再上传。",
          code: "IMAGE_TOO_LARGE_PIXELS",
        },
        { status: 415 },
      );
    }
  }

  let extraction;
  try {
    extraction = await extractTaskAttachmentText({
      fileName: file.name,
      mimeType: file.type,
      buffer,
    });
  } catch (error) {
    if (error instanceof OcrLanguageMissingError) {
      return Response.json(
        { error: error.message, code: "OCR_LANG_MISSING" },
        { status: 503 },
      );
    }
    throw error;
  }

  const stored = storeTaskAttachment({
    userId: user.id,
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    buffer,
    extractedText: extraction.text,
    parseStatus: extraction.parseStatus,
  });
  try {
    await repository.insertTaskAttachment(stored.record);
  } catch (error) {
    // 入库失败要删掉刚写的文件，否则每次失败都留一份孤儿文件。
    deleteStoredAttachmentQuietly(stored.record.storagePath);
    console.error("[TaskAttachment] 附件入库失败", error);
    return Response.json(
      { error: "附件保存失败，请重试。" },
      { status: 500 },
    );
  }

  const expiry = getAttachmentExpiry(stored.record.createdAt);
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
      expiresAt: expiry.expiresAt,
      daysUntilExpiry: expiry.daysUntilExpiry,
      expiryStatus: expiry.status,
      expiryMessage: expiry.message,
    },
    { status: 201 },
  );
}
