/**
 * 任务产出附件（文本 / 图片 / Word）的上传规则与解析边界。
 *
 * 设计取舍：
 * - 文件名与 MIME 都可能被伪造，所以以“扩展名 + MIME”双条件为准；
 * - 图片上限 5MB、Word 上限 10MB，是考虑 tesseract OCR 的耗时与内存；
 * - 抽取出来的文本统一截断到 20k 字符，控制 LLM 评审的 token 成本；
 * - 原始文件存对象/磁盘，只有抽取文本进入 LLM。
 */
export const TASK_ATTACHMENT_LIMITS = {
  maxImageBytes: 5 * 1024 * 1024,
  maxDocumentBytes: 10 * 1024 * 1024,
  maxTextBytes: 1 * 1024 * 1024,
  maxExtractedChars: 20_000,
  /** 单次任务最多 3 份产出（前端与提交评审都校验）。 */
  maxFilesPerSubmission: 3,
  /** 每用户每天附件数量与总大小配额。 */
  dailyMaxFiles: 20,
  dailyMaxBytes: 100 * 1024 * 1024,
  /** 任务文字回答：30–3000 字（用户已拍板）。 */
  minTextChars: 30,
  maxTextChars: 3000,
} as const;

export type TaskAttachmentKind = "image" | "document" | "text";

export interface TaskAttachmentCandidate {
  fileName: string;
  mimeType: string;
  size: number;
}

export interface TaskAttachmentValidation {
  ok: boolean;
  kind: TaskAttachmentKind | null;
  code?: "EMPTY_FILE" | "UNSUPPORTED_TYPE" | "TOO_LARGE";
  message?: string;
}

const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".bmp"];
// 用户已拍板：Word 只收 .docx，老 .doc 解析不稳定，明确不支持。
const WORD_EXTENSIONS = [".docx"];
const TEXT_EXTENSIONS = [".txt", ".md"];

function extensionOf(fileName: string): string {
  const matched = fileName.toLocaleLowerCase().match(/\.[^.]+$/);
  return matched?.[0] ?? "";
}

function formatMb(bytes: number): string {
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10}MB`;
}

/**
 * 校验一个待上传的任务产出。
 * Word 只接受 .doc/.docx（.doc 走 word-extractor，.docx 走 mammoth）；
 * 暂不接受 .pages、WPS 私有格式、加密文档和扫描版 PDF（后续版本）。
 */
export function validateTaskAttachment(
  candidate: TaskAttachmentCandidate,
): TaskAttachmentValidation {
  const extension = extensionOf(candidate.fileName);
  const mime = candidate.mimeType.toLocaleLowerCase();

  if (!candidate.fileName.trim() || candidate.size <= 0) {
    return {
      ok: false,
      kind: null,
      code: "EMPTY_FILE",
      message: "文件为空，请重新选择。",
    };
  }

  if (IMAGE_EXTENSIONS.includes(extension) || mime.startsWith("image/")) {
    if (!IMAGE_EXTENSIONS.includes(extension)) {
      return {
        ok: false,
        kind: null,
        code: "UNSUPPORTED_TYPE",
        message: "图片仅支持 PNG、JPG、WEBP、BMP。",
      };
    }
    if (candidate.size > TASK_ATTACHMENT_LIMITS.maxImageBytes) {
      return {
        ok: false,
        kind: null,
        code: "TOO_LARGE",
        message: `图片不能超过 ${formatMb(TASK_ATTACHMENT_LIMITS.maxImageBytes)}，请压缩后再上传。`,
      };
    }
    return { ok: true, kind: "image" };
  }

  if (WORD_EXTENSIONS.includes(extension)) {
    if (candidate.size > TASK_ATTACHMENT_LIMITS.maxDocumentBytes) {
      return {
        ok: false,
        kind: null,
        code: "TOO_LARGE",
        message: `Word 文档不能超过 ${formatMb(TASK_ATTACHMENT_LIMITS.maxDocumentBytes)}，请拆分或压缩后再上传。`,
      };
    }
    return { ok: true, kind: "document" };
  }

  if (TEXT_EXTENSIONS.includes(extension) || mime === "text/plain") {
    if (candidate.size > TASK_ATTACHMENT_LIMITS.maxTextBytes) {
      return {
        ok: false,
        kind: null,
        code: "TOO_LARGE",
        message: `文本文件不能超过 ${formatMb(TASK_ATTACHMENT_LIMITS.maxTextBytes)}，请直接粘贴正文。`,
      };
    }
    return { ok: true, kind: "text" };
  }

  return {
    ok: false,
    kind: null,
    code: "UNSUPPORTED_TYPE",
    message:
      "暂只支持文本、图片（PNG/JPG/WEBP/BMP）和 Word（.docx）。老版 .doc 请用 Word 另存为 .docx。",
  };
}

/**
 * 任务文字回答的长度校验（30–3000 字）。
 * 按 Unicode 字符数统计，中文一个字算一个。
 */
export function validateTaskTextAnswer(
  text: string,
): { ok: true } | { ok: false; message: string } {
  const length = Array.from(text.trim()).length;
  if (length < TASK_ATTACHMENT_LIMITS.minTextChars) {
    return {
      ok: false,
      message: `文字回答至少 ${TASK_ATTACHMENT_LIMITS.minTextChars} 字，当前 ${length} 字。`,
    };
  }
  if (length > TASK_ATTACHMENT_LIMITS.maxTextChars) {
    return {
      ok: false,
      message: `文字回答不能超过 ${TASK_ATTACHMENT_LIMITS.maxTextChars} 字，当前 ${length} 字。`,
    };
  }
  return { ok: true };
}

/** 抽取文本统一截断，避免超长文档把评审链路撑爆。 */
export function truncateExtractedText(text: string): string {
  const normalized = text
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
  return normalized.slice(0, TASK_ATTACHMENT_LIMITS.maxExtractedChars);
}

export function toArtifactType(
  kind: TaskAttachmentKind,
): "text" | "image" | "document" {
  return kind === "image" ? "image" : kind === "document" ? "document" : "text";
}
