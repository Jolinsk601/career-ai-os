/**
 * 简历上传文件的规则（前后端共享）。
 *
 * 用户已拍板：简历只收 .docx 和 .pdf，不再支持老 .doc；任务产出附件仍只收
 * 文本 / 图片 / .docx，两套规则不要混用。
 *
 * PDF 的坑：扫描件没有文字层，抽取结果会是空串。这种情况不能当成“简历内容太少”
 * 混过去，必须明确告诉用户换文件或改粘贴文字。
 */
export const RESUME_FILE_LIMITS = {
  maxBytes: 10 * 1024 * 1024,
  maxTextChars: 60_000,
  /** 少于这个长度视为“没有可用文字”（扫描件 PDF 常见）。 */
  minUsableTextChars: 40,
  acceptedExtensions: [".docx", ".pdf"] as const,
} as const;

export type ResumeFileKind = "docx" | "pdf";

export interface ResumeFileCandidate {
  fileName: string;
  mimeType: string;
  size: number;
}

export type ResumeFileValidation =
  | { ok: true; kind: ResumeFileKind }
  | {
      ok: false;
      code: "EMPTY_FILE" | "UNSUPPORTED_TYPE" | "TOO_LARGE";
      message: string;
    };

function extensionOf(fileName: string): string {
  return fileName.toLocaleLowerCase().match(/\.[^.]+$/)?.[0] ?? "";
}

export function validateResumeFile(
  candidate: ResumeFileCandidate,
): ResumeFileValidation {
  const extension = extensionOf(candidate.fileName);
  const mime = candidate.mimeType.toLocaleLowerCase();

  if (!candidate.fileName.trim() || candidate.size <= 0) {
    return {
      ok: false,
      code: "EMPTY_FILE",
      message: "文件为空，请重新选择，或改为粘贴文本简历。",
    };
  }

  if (extension === ".docx" || mime.includes("wordprocessingml")) {
    if (extension !== ".docx") {
      return {
        ok: false,
        code: "UNSUPPORTED_TYPE",
        message: "Word 简历请用 .docx 格式（老版 .doc 已不支持，请另存为 .docx）。",
      };
    }
    if (candidate.size > RESUME_FILE_LIMITS.maxBytes) {
      return {
        ok: false,
        code: "TOO_LARGE",
        message: "文件过大：简历不能超过 10MB。",
      };
    }
    return { ok: true, kind: "docx" };
  }

  if (extension === ".pdf" || mime === "application/pdf") {
    if (candidate.size > RESUME_FILE_LIMITS.maxBytes) {
      return {
        ok: false,
        code: "TOO_LARGE",
        message: "文件过大：简历不能超过 10MB。",
      };
    }
    return { ok: true, kind: "pdf" };
  }

  return {
    ok: false,
    code: "UNSUPPORTED_TYPE",
    message: "简历仅支持 .docx 和 .pdf；也可以直接粘贴简历文字。",
  };
}

/** PDF 头 %PDF-，DOCX 是 ZIP 容器（PK\x03\x04）。 */
export function checkResumeSignature(
  kind: ResumeFileKind,
  buffer: Buffer,
): { ok: true } | { ok: false; message: string } {
  if (kind === "pdf") {
    const header = buffer.subarray(0, 5).toString("ascii");
    if (header === "%PDF-") return { ok: true };
    return {
      ok: false,
      message:
        "这个文件不是有效的 PDF，请重新导出后再上传，或一键切换为粘贴文本简历。",
    };
  }
  const isZip =
    buffer.length > 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;
  if (isZip) return { ok: true };
  return {
    ok: false,
    message: "这个 .docx 文件内容不是有效的 Word 文档，请用 Word 另存为 .docx 后再上传。",
  };
}

export type ResumeTextCheck =
  | { ok: true }
  | {
      ok: false;
      code: "PDF_NO_TEXT_LAYER" | "TEXT_TOO_SHORT";
      message: string;
    };

/** 抽取结果判定：区分“扫描件 PDF 无文字层”和“内容确实太少”。 */
export function checkResumeText(
  text: string,
  kind: ResumeFileKind | "text",
): ResumeTextCheck {
  const length = Array.from(text.trim()).length;
  if (length >= RESUME_FILE_LIMITS.minUsableTextChars) return { ok: true };
  if (kind === "pdf") {
    return {
      ok: false,
      code: "PDF_NO_TEXT_LAYER",
      message:
        "这份 PDF 是纯图片扫描件，无法提取文字。请改用可复制文字的 PDF，或一键切换为粘贴文本简历。",
    };
  }
  return {
    ok: false,
    code: "TEXT_TOO_SHORT",
    message: "未能从简历中提取足够的可分析文本，请检查文件内容或直接粘贴简历文字。",
  };
}
