import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type AttachmentModule = typeof import("@/lib/task-attachment");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { validateTaskAttachment, truncateExtractedText, TASK_ATTACHMENT_LIMITS } =
  (await jiti.import("@/lib/task-attachment.ts")) as AttachmentModule;

test("任务文字限制为 30–3000 字（前后端共享常量）", () => {
  assert.equal(TASK_ATTACHMENT_LIMITS.textMinChars, 30);
  assert.equal(TASK_ATTACHMENT_LIMITS.textMaxChars, 3_000);
});

test("Word 文档在 10MB 内允许上传", () => {
  const result = validateTaskAttachment({
    fileName: "任务产出.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    size: 2 * 1024 * 1024,
  });
  assert.equal(result.ok, true);
  assert.equal(result.kind, "document");
});

test("旧版 .doc 明确不支持（用户已拍板只收 .docx）", () => {
  const result = validateTaskAttachment({
    fileName: "产出.doc",
    mimeType: "application/msword",
    size: 1024,
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, "UNSUPPORTED_TYPE");
  assert.match(result.message ?? "", /docx/);
});

test("超过 10MB 的 Word 被拒绝并给出可执行提示", () => {
  const result = validateTaskAttachment({
    fileName: "大文档.docx",
    mimeType: "application/octet-stream",
    size: TASK_ATTACHMENT_LIMITS.maxDocumentBytes + 1,
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, "TOO_LARGE");
  assert.match(result.message ?? "", /10MB/);
});

test("图片只接受 png/jpg/webp/bmp，且上限 5MB", () => {
  assert.equal(
    validateTaskAttachment({ fileName: "截图.png", mimeType: "image/png", size: 1024 })
      .kind,
    "image",
  );
  // 伪造 MIME：扩展名不在白名单内一律拒绝
  const spoofed = validateTaskAttachment({
    fileName: "payload.svg",
    mimeType: "image/svg+xml",
    size: 1024,
  });
  assert.equal(spoofed.ok, false);
  assert.equal(spoofed.code, "UNSUPPORTED_TYPE");

  const tooLarge = validateTaskAttachment({
    fileName: "big.jpg",
    mimeType: "image/jpeg",
    size: TASK_ATTACHMENT_LIMITS.maxImageBytes + 1,
  });
  assert.equal(tooLarge.code, "TOO_LARGE");
});

test("PDF、压缩包、可执行文件明确不支持（V1 范围之外）", () => {
  for (const fileName of ["a.pdf", "a.zip", "a.exe", "a.app"]) {
    const result = validateTaskAttachment({
      fileName,
      mimeType: "application/octet-stream",
      size: 1024,
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, "UNSUPPORTED_TYPE");
  }
});

test("空文件被拒绝", () => {
  const result = validateTaskAttachment({
    fileName: "empty.txt",
    mimeType: "text/plain",
    size: 0,
  });
  assert.equal(result.code, "EMPTY_FILE");
});

test("抽取文本统一截断到 20k 字符", () => {
  const long = "a".repeat(TASK_ATTACHMENT_LIMITS.maxExtractedChars + 500);
  assert.equal(truncateExtractedText(long).length, 20_000);
  assert.equal(truncateExtractedText("  a\r\n\r\nb  "), "a\n\nb");
});
