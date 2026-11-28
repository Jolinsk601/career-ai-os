/**
 * 从文件头读取图片尺寸（不依赖第三方库，先拦超大图再做 OCR）。
 *
 * OCR 的耗时和内存与像素数成正比，1x1 图片和 12000x12000 图片同样会被
 * tesseract 接住。这里只读头部，不解码像素，用于在上传入口快速拒绝。
 */
export const MAX_IMAGE_PIXELS = 24_000_000; // 约 24MP，4:3 下约 5657×4243
export const MAX_IMAGE_DIMENSION = 8000;

export interface ImageDimensions {
  width: number;
  height: number;
}

export type ImageDimensionResult =
  | { status: "ok"; dimensions: ImageDimensions }
  | { status: "unsupported" }
  | { status: "invalid"; reason: string };

function readPng(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < 24) return null;
  if (buffer.toString("hex", 0, 8) !== "89504e470d0a1a0a") return null;
  if (buffer.toString("ascii", 12, 16) !== "IHDR") return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function readBmp(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < 26) return null;
  if (buffer.toString("ascii", 0, 2) !== "BM") return null;
  const dibSize = buffer.readUInt32LE(14);
  if (dibSize === 12) {
    return { width: buffer.readUInt16LE(18), height: buffer.readUInt16LE(20) };
  }
  return {
    width: buffer.readInt32LE(18),
    height: Math.abs(buffer.readInt32LE(22)),
  };
}

function readWebp(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < 30) return null;
  if (buffer.toString("ascii", 0, 4) !== "RIFF") return null;
  if (buffer.toString("ascii", 8, 12) !== "WEBP") return null;
  const format = buffer.toString("ascii", 12, 16);
  if (format === "VP8X") {
    return {
      width: 1 + buffer.readUIntLE(24, 3),
      height: 1 + buffer.readUIntLE(27, 3),
    };
  }
  if (format === "VP8 ") {
    // 关键帧头之后 4 字节是宽高（14 bit 有效）
    const width = buffer.readUInt16LE(26) & 0x3fff;
    const height = buffer.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  if (format === "VP8L") {
    const bits = buffer.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
    };
  }
  return null;
}

function readJpeg(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < 4) return null;
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    // SOF0..SOF15，排除 DHT(C4)、JPG(C8)、DAC(CC)
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      return {
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
      };
    }
    const segmentLength = buffer.readUInt16BE(offset + 2);
    if (segmentLength <= 0) return null;
    offset += 2 + segmentLength;
  }
  return null;
}

export function readImageDimensions(buffer: Buffer): ImageDimensionResult {
  const dimensions =
    readPng(buffer) ?? readJpeg(buffer) ?? readWebp(buffer) ?? readBmp(buffer);
  if (!dimensions) {
    return { status: "unsupported" };
  }
  if (
    !Number.isFinite(dimensions.width) ||
    !Number.isFinite(dimensions.height) ||
    dimensions.width <= 0 ||
    dimensions.height <= 0
  ) {
    return { status: "invalid", reason: "图片尺寸无效。" };
  }
  return { status: "ok", dimensions };
}

export function exceedsImageLimits(dimensions: ImageDimensions): boolean {
  return (
    dimensions.width > MAX_IMAGE_DIMENSION ||
    dimensions.height > MAX_IMAGE_DIMENSION ||
    dimensions.width * dimensions.height > MAX_IMAGE_PIXELS
  );
}
