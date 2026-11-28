import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type DimensionModule = typeof import("@/lib/image-dimensions");
type SignatureModule = typeof import("@/lib/file-signature");
type TimeModule = typeof import("@/lib/time-window");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { readImageDimensions, exceedsImageLimits, MAX_IMAGE_PIXELS } =
  (await jiti.import("@/lib/image-dimensions.ts")) as DimensionModule;
const { checkFileSignature } = (await jiti.import(
  "@/lib/file-signature.ts",
)) as SignatureModule;
const { startOfDayInChina } = (await jiti.import(
  "@/lib/time-window.ts",
)) as TimeModule;

function png(width: number, height: number): Buffer {
  const buffer = Buffer.alloc(33);
  Buffer.from("89504e470d0a1a0a", "hex").copy(buffer, 0);
  buffer.write("IHDR", 12, "ascii");
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}

function jpeg(width: number, height: number): Buffer {
  const buffer = Buffer.alloc(32);
  buffer[0] = 0xff;
  buffer[1] = 0xd8;
  // APP0 段，长度 4
  buffer[2] = 0xff;
  buffer[3] = 0xe0;
  buffer.writeUInt16BE(4, 4);
  // SOF0
  buffer[8] = 0xff;
  buffer[9] = 0xc0;
  buffer.writeUInt16BE(17, 10);
  buffer[12] = 8;
  buffer.writeUInt16BE(height, 13);
  buffer.writeUInt16BE(width, 15);
  return buffer;
}

test("读取 PNG / JPEG 尺寸", () => {
  assert.deepEqual(readImageDimensions(png(800, 600)), {
    status: "ok",
    dimensions: { width: 800, height: 600 },
  });
  assert.deepEqual(readImageDimensions(jpeg(1200, 900)), {
    status: "ok",
    dimensions: { width: 1200, height: 900 },
  });
});

test("超大像素图片被判定超限（OCR 前拦截）", () => {
  const large = png(9000, 4000); // 36MP，且宽度 > 8000
  const result = readImageDimensions(large);
  assert.equal(result.status, "ok");
  if (result.status === "ok") {
    assert.equal(exceedsImageLimits(result.dimensions), true);
    assert.ok(result.dimensions.width * result.dimensions.height > MAX_IMAGE_PIXELS);
  }
});

test("无法识别的图片格式返回 unsupported（不猜测尺寸）", () => {
  assert.equal(readImageDimensions(Buffer.from("not an image at all")).status, "unsupported");
});

test("改名成 .png 的可执行内容会被魔数拦下", () => {
  const exe = Buffer.from("MZ\x90\x00this is a windows executable", "binary");
  const result = checkFileSignature("image", "photo.png", exe);
  assert.equal(result.ok, false);
  assert.match(result.reason ?? "", /图片格式不符/);
});

test("伪装的 .docx（非 ZIP 头）被拒绝，真实 docx 通过", () => {
  assert.equal(
    checkFileSignature("document", "a.docx", Buffer.from("<html>hi</html>")).ok,
    false,
  );
  const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
  assert.equal(checkFileSignature("document", "a.docx", zip).ok, true);
});

test("文本附件含 NUL 字节按二进制拒绝", () => {
  assert.equal(
    checkFileSignature("text", "a.txt", Buffer.from([0x61, 0x00, 0x62])).ok,
    false,
  );
  assert.equal(
    checkFileSignature("text", "a.txt", Buffer.from("正常文本", "utf8")).ok,
    true,
  );
});

test("每日配额以北京时间 00:00 为界", () => {
  // 2026-11-28T16:30Z = 北京时间 11-29 00:30
  assert.equal(
    startOfDayInChina(new Date("2026-11-28T16:30:00.000Z")),
    "2026-11-28T16:00:00.000Z",
  );
  // 2026-11-28T15:30Z = 北京时间 11-28 23:30，仍属同一天
  assert.equal(
    startOfDayInChina(new Date("2026-11-28T15:30:00.000Z")),
    "2026-11-27T16:00:00.000Z",
  );
});
