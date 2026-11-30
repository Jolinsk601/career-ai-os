import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 这些包依赖原生模块或运行时子进程/worker 脚本，不能交给 bundler 打包：
  // tesseract.js 的 worker 脚本路径会变成 /ROOT/... 导致图片 OCR 直接失败；
  // better-sqlite3 需要原生 .node；mammoth/word-extractor 需要真实文件路径解析。
  serverExternalPackages: [
    "pdf-parse",
    "pdfjs-dist",
    "better-sqlite3",
    "mammoth",
    "word-extractor",
    "tesseract.js",
  ],
};

export default nextConfig;
