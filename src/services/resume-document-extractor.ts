import "server-only";

import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";

import {
  RESUME_FILE_LIMITS,
  type ResumeFileKind,
  checkResumeSignature,
  checkResumeText,
  validateResumeFile,
} from "@/lib/resume-file";

const MAX_RESUME_TEXT_LENGTH = RESUME_FILE_LIMITS.maxTextChars;

export interface ResumeDocumentInput {
  fileName: string | null;
  fileType: string | null;
  file: File | null;
  textContent: string | null;
}

export interface ExtractedResumeDocument {
  fileName: string | null;
  fileType: string | null;
  text: string;
}

function normalizeResumeText(text: string): string {
  return text
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim()
    .slice(0, MAX_RESUME_TEXT_LENGTH);
}

function assertPdfNotEncrypted(buffer: Buffer): void {
  const sample = buffer.subarray(0, Math.min(buffer.length, 256_000)).toString("latin1");
  if (/\/Encrypt\b/.test(sample)) {
    throw new Error("这份 PDF 已加密，无法提取文字。请取消密码保护后重新上传，或一键切换为粘贴文本简历。");
  }
}

async function extractPdfText(buffer: Buffer): Promise<string> {
  assertPdfNotEncrypted(buffer);
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    return (await parser.getText()).text;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/encrypt|password/i.test(message)) {
      throw new Error("这份 PDF 已加密，无法提取文字。请取消密码保护后重新上传，或一键切换为粘贴文本简历。");
    }
    throw error;
  } finally {
    await parser.destroy();
  }
}

async function extractFileText(file: File): Promise<string> {
  const validation = validateResumeFile({
    fileName: file.name,
    mimeType: file.type,
    size: file.size,
  });
  if (!validation.ok) throw new Error(validation.message);

  const buffer = Buffer.from(await file.arrayBuffer());
  const signature = checkResumeSignature(validation.kind, buffer);
  if (!signature.ok) throw new Error(signature.message);

  return validation.kind === "pdf"
    ? extractPdfText(buffer)
    : (await mammoth.extractRawText({ buffer })).value;
}

/** 只负责把上传材料转换为文本，不进行任何能力判断。 */
export async function extractResumeDocument(
  input: ResumeDocumentInput,
): Promise<ExtractedResumeDocument> {
  const validation = input.file
    ? validateResumeFile({
        fileName: input.file.name,
        mimeType: input.file.type,
        size: input.file.size,
      })
    : null;
  const kind: ResumeFileKind | "text" =
    validation && validation.ok ? validation.kind : "text";
  const text = input.file
    ? await extractFileText(input.file)
    : input.textContent ?? "";
  const normalizedText = normalizeResumeText(text);

  // 扫描件 PDF 没有文字层：给出明确提示，而不是“内容太少”糊过去。
  const textCheck = checkResumeText(normalizedText, kind);
  if (!textCheck.ok) {
    throw new Error(textCheck.message);
  }

  return {
    fileName: input.file?.name ?? input.fileName,
    fileType: input.file?.type || input.fileType,
    text: normalizedText,
  };
}
