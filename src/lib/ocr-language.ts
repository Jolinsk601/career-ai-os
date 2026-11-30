import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * OCR 语言包（traineddata）的位置与可用性。
 *
 * 背景（BUG-INT-02）：tesseract.js 默认会联网下载语言包，下载失败时不是报错，
 * 而是把整个识别过程挂到超时（实测 45 秒），用户只看到“解析失败”。
 * 因此这里在创建 worker 之前先检查本地文件，缺了立刻失败并给出可执行提示。
 *
 * 语言包来自 tesseract-ocr/tessdata_fast（Apache-2.0），由
 * `npm run ocr:lang` 下载到本地目录，不进仓库（chi_sim+eng 约 6MB）。
 */
export const OCR_LANGUAGES = ["chi_sim", "eng"] as const;

export class OcrLanguageMissingError extends Error {
  constructor(
    public readonly missing: string[],
    public readonly directory: string,
  ) {
    super(
      `缺少 OCR 语言包（${missing.join("、")}）。请运行 \`npm run ocr:lang\` 下载到 ${directory}，或在部署镜像里预置该目录。`,
    );
    this.name = "OcrLanguageMissingError";
  }
}

export interface OcrLanguageState {
  languages: readonly string[];
  directory: string;
  missing: string[];
  available: boolean;
  /** 实际使用的文件后缀：.traineddata.gz 还是 .traineddata。 */
  gzip: boolean;
  langPath: string;
}

export function getTessdataDirectory(): string {
  const configured =
    process.env.CAREER_OS_TESSDATA_DIR?.trim() ||
    process.env.CAREER_OS_TESSERACT_LANG_PATH?.trim();
  return resolve(configured || join(".data", "tessdata"));
}

function hasLanguage(directory: string, language: string): "gz" | "plain" | null {
  if (existsSync(join(directory, `${language}.traineddata.gz`))) return "gz";
  if (existsSync(join(directory, `${language}.traineddata`))) return "plain";
  return null;
}

/** 不做任何网络请求，只查本地文件，毫秒级返回。 */
export function inspectOcrLanguages(
  directory = getTessdataDirectory(),
  languages: readonly string[] = OCR_LANGUAGES,
): OcrLanguageState {
  const missing: string[] = [];
  let gzip = false;
  for (const language of languages) {
    const kind = hasLanguage(directory, language);
    if (!kind) missing.push(language);
    else if (kind === "gz") gzip = true;
  }
  return {
    languages,
    directory,
    missing,
    available: missing.length === 0,
    gzip,
    langPath: directory,
  };
}

/** 识别前调用；缺失时抛错，避免 worker 卡在下载上等超时。 */
export function assertOcrLanguages(directory = getTessdataDirectory()): OcrLanguageState {
  const state = inspectOcrLanguages(directory);
  if (!state.available) {
    throw new OcrLanguageMissingError(state.missing, state.directory);
  }
  return state;
}
