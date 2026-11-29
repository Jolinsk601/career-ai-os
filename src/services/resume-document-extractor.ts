import "server-only";

import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import { createWorker } from "tesseract.js";
import WordExtractor from "word-extractor";

import { assertOcrLanguages } from "@/lib/ocr-language";

const MAX_RESUME_BYTES = 10 * 1024 * 1024;
const MAX_RESUME_TEXT_LENGTH = 60_000;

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

function getExtension(fileName: string | null): string {
  return fileName?.toLocaleLowerCase().match(/\.[^.]+$/)?.[0] ?? "";
}

async function extractPdfText(buffer: Buffer): Promise<string> {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    return (await parser.getText()).text;
  } finally {
    await parser.destroy();
  }
}

async function extractImageText(buffer: Buffer): Promise<string> {
  // 与任务产出附件共用同一份本地语言包；缺失时快速失败（不联网等超时）。
  const languageState = assertOcrLanguages();
  const cachePath = process.env.CAREER_OS_TESSERACT_CACHE ?? ".data/tesseract";
  const worker = await createWorker([...languageState.languages], undefined, {
    langPath: languageState.langPath,
    gzip: languageState.gzip,
    cachePath,
  });
  try {
    return (await worker.recognize(buffer)).data.text;
  } finally {
    await worker.terminate();
  }
}

async function extractFileText(file: File): Promise<string> {
  if (file.size > MAX_RESUME_BYTES) {
    throw new Error("简历文件不能超过 10MB。");
  }

  const fileName = file.name.toLocaleLowerCase();
  const fileType = file.type.toLocaleLowerCase();
  const extension = getExtension(file.name);
  const buffer = Buffer.from(await file.arrayBuffer());

  if (fileType === "text/plain" || extension === ".txt") {
    return buffer.toString("utf8");
  }
  if (fileType === "application/pdf" || extension === ".pdf") {
    return extractPdfText(buffer);
  }
  if (
    fileType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    extension === ".docx"
  ) {
    return (await mammoth.extractRawText({ buffer })).value;
  }
  if (fileType === "application/msword" || extension === ".doc") {
    const document = await new WordExtractor().extract(buffer);
    return [document.getBody(), document.getHeaders(), document.getFooters()]
      .filter(Boolean)
      .join("\n");
  }
  if (fileType.startsWith("image/") || /\.(png|jpe?g|webp|bmp|tiff?)$/.test(fileName)) {
    return extractImageText(buffer);
  }

  throw new Error("暂不支持该简历文件格式。");
}

/** 只负责把上传材料转换为文本，不进行任何能力判断。 */
export async function extractResumeDocument(
  input: ResumeDocumentInput,
): Promise<ExtractedResumeDocument> {
  const text = input.file
    ? await extractFileText(input.file)
    : input.textContent ?? "";
  const normalizedText = normalizeResumeText(text);

  if (normalizedText.length < 20) {
    throw new Error("未能从简历中提取足够的可分析文本。");
  }

  return {
    fileName: input.file?.name ?? input.fileName,
    fileType: input.file?.type || input.fileType,
    text: normalizedText,
  };
}
