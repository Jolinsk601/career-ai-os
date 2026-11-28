/**
 * 文件真实类型检查（魔数），防止把 exe/html 改名成 .png/.docx 落盘。
 *
 * 只做“是否像声明的类型”这一件事：DOCX 是 zip 包，所以只要是 ZIP 头就放行，
 * 具体是不是 Word 由 mammoth 解析阶段决定；TXT/MD 没有魔数，改为拒绝二进制内容。
 */
export interface FileSignatureCheck {
  ok: boolean;
  reason?: string;
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const ZIP_EMPTY = Buffer.from([0x50, 0x4b, 0x05, 0x06]);

function startsWith(buffer: Buffer, signature: Buffer): boolean {
  return (
    buffer.length >= signature.length &&
    buffer.subarray(0, signature.length).equals(signature)
  );
}

export function isPng(buffer: Buffer): boolean {
  return startsWith(buffer, PNG);
}

export function isJpeg(buffer: Buffer): boolean {
  return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}

export function isWebp(buffer: Buffer): boolean {
  return (
    buffer.length > 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  );
}

export function isBmp(buffer: Buffer): boolean {
  return buffer.length > 2 && buffer.toString("ascii", 0, 2) === "BM";
}

export function isZipContainer(buffer: Buffer): boolean {
  return startsWith(buffer, ZIP) || startsWith(buffer, ZIP_EMPTY);
}

/** 文本文件不允许出现 NUL 字节；出现即视为二进制，避免伪装成 .txt 的可执行内容落盘。 */
export function looksLikeUtf8Text(buffer: Buffer): boolean {
  if (buffer.length === 0) return false;
  const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
  return !sample.includes(0x00);
}

export function checkFileSignature(
  kind: "image" | "document" | "text",
  fileName: string,
  buffer: Buffer,
): FileSignatureCheck {
  const extension = fileName.toLocaleLowerCase().match(/\.[^.]+$/)?.[0] ?? "";
  if (kind === "image") {
    if (extension === ".png" && isPng(buffer)) return { ok: true };
    if (/\.jpe?g$/.test(extension) && isJpeg(buffer)) return { ok: true };
    if (extension === ".webp" && isWebp(buffer)) return { ok: true };
    if (extension === ".bmp" && isBmp(buffer)) return { ok: true };
    return { ok: false, reason: "文件内容与图片格式不符，请重新导出后再上传。" };
  }
  if (kind === "document") {
    if (isZipContainer(buffer)) return { ok: true };
    return {
      ok: false,
      reason: "这个 .docx 文件内容不是有效的 Word 文档，请用 Word 另存为 .docx 后再上传。",
    };
  }
  if (!looksLikeUtf8Text(buffer)) {
    return { ok: false, reason: "文本文件包含二进制内容，请直接粘贴文字。" };
  }
  return { ok: true };
}
