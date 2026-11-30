import "server-only";

import mammoth from "mammoth";
import { createWorker } from "tesseract.js";
import WordExtractor from "word-extractor";

import { truncateExtractedText } from "@/lib/task-attachment";
import {
  OcrLanguageMissingError,
  assertOcrLanguages,
} from "@/lib/ocr-language";

export interface TaskAttachmentExtractionInput {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

async function extractDocxText(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer });
  return result.value;
}

async function extractDocText(buffer: Buffer): Promise<string> {
  const document = await new WordExtractor().extract(buffer);
  return [document.getBody(), document.getHeaders(), document.getFooters()]
    .filter(Boolean)
    .join("\n");
}

async function extractImageText(buffer: Buffer): Promise<string> {
  // 语言包必须本地就绪：缺失时立刻抛错，不能交给 tesseract 去联网下载
  // （下载失败会一直挂到超时，实测 45 秒，BUG-INT-02）。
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

const EXTRACTION_TIMEOUT_MS = Number(
  process.env.CAREER_OS_ATTACHMENT_PARSE_TIMEOUT_MS ?? 45_000,
);

function withExtractionTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("附件解析超时"));
    }, EXTRACTION_TIMEOUT_MS);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * 把任务产出转成可供 LLM 评审的文本。
 * 抽取失败时返回空串而不是抛错：任务评估可以退化为“只有文件名和类型”，
 * 不能因为一个附件解析失败让整次提交失败。
 */
export async function extractTaskAttachmentText(
  input: TaskAttachmentExtractionInput,
): Promise<{ text: string; parseStatus: "parsed" | "empty" | "failed" }> {
  const fileName = input.fileName.toLocaleLowerCase();
  const mime = input.mimeType.toLocaleLowerCase();
  try {
    let text = "";
    if (fileName.endsWith(".docx")) {
      text = await extractDocxText(input.buffer);
    } else if (fileName.endsWith(".doc")) {
      text = await extractDocText(input.buffer);
    } else if (mime.startsWith("image/") || /\.(png|jpe?g|webp|bmp)$/.test(fileName)) {
      text = await withExtractionTimeout(extractImageText(input.buffer));
    } else {
      text = input.buffer.toString("utf8");
    }
    const truncated = truncateExtractedText(text);
    return {
      text: truncated,
      parseStatus: truncated.length > 0 ? "parsed" : "empty",
    };
  } catch (error) {
    if (error instanceof OcrLanguageMissingError) throw error;
    console.warn("[TaskAttachment] 附件解析失败", input.fileName, error);
    return { text: "", parseStatus: "failed" };
  }
}
