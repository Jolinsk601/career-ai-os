#!/usr/bin/env node
/**
 * 下载 OCR 语言包（chi_sim + eng）到本地目录，供离线识别使用。
 *
 * 用法：
 *   npm run ocr:lang                      # 默认 .data/tessdata
 *   CAREER_OS_TESSDATA_DIR=/opt/tessdata npm run ocr:lang
 *
 * 来源与许可：tesseract-ocr/tessdata_fast（Apache-2.0）。
 *   仓库： https://github.com/tesseract-ocr/tessdata_fast
 *   许可： https://github.com/tesseract-ocr/tessdata_fast/blob/main/LICENSE
 *   体积： chi_sim ≈ 2.4MB，eng ≈ 4.1MB（合计约 6.5MB），不提交进 Git。
 *
 * 幂等：已存在且大小合理时跳过，可安全重复执行；部署镜像构建时执行一次即可。
 */
import { createWriteStream, existsSync, mkdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";

const SOURCE_BASE =
  "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main";
const LANGUAGES = ["chi_sim", "eng"];
const MIN_BYTES = 500 * 1024;
const directory = resolve(process.env.CAREER_OS_TESSDATA_DIR || ".data/tessdata");

async function download(language) {
  const target = join(directory, `${language}.traineddata`);
  if (existsSync(target) && statSync(target).size >= MIN_BYTES) {
    console.log(`skip ${language}（已存在 ${Math.round(statSync(target).size / 1024)}KB）`);
    return false;
  }
  const url = `${SOURCE_BASE}/${language}.traineddata`;
  console.log(`download ${language} ← ${url}`);
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`下载 ${language} 失败：HTTP ${response.status}`);
  }
  await pipeline(response.body, createWriteStream(target));
  const size = statSync(target).size;
  if (size < MIN_BYTES) {
    throw new Error(`${language}.traineddata 只有 ${size} 字节，疑似下载不完整。`);
  }
  console.log(`done ${language}（${Math.round(size / 1024)}KB）`);
  return true;
}

async function main() {
  mkdirSync(directory, { recursive: true });
  let downloaded = 0;
  for (const language of LANGUAGES) {
    if (await download(language)) downloaded += 1;
  }
  console.log(
    `OCR 语言包就绪：${directory}（本次下载 ${downloaded} 个）。` +
      "记得在生产镜像/.env 里设置 CAREER_OS_TESSDATA_DIR 指向同一目录。",
  );
}

main().catch((error) => {
  console.error("OCR 语言包下载失败：", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
