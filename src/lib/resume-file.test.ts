import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type ResumeModule = typeof import("@/lib/resume-file");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { validateResumeFile, checkResumeSignature, checkResumeText } =
  (await jiti.import("@/lib/resume-file.ts")) as ResumeModule;

function pdfBuffer(): Buffer {
  return Buffer.from("%PDF-1.7\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF", "binary");
}

function docxBuffer(): Buffer {
  return Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
}

test("简历支持 .docx 与 .pdf", () => {
  assert.deepEqual(
    validateResumeFile({ fileName: "简历.docx", mimeType: "application/octet-stream", size: 1024 }),
    { ok: true, kind: "docx" },
  );
  assert.deepEqual(
    validateResumeFile({ fileName: "简历.pdf", mimeType: "application/pdf", size: 1024 }),
    { ok: true, kind: "pdf" },
  );
});

test("老 .doc 与图片简历明确拒绝（用户已改为只收 .docx/.pdf）", () => {
  for (const fileName of ["简历.doc", "简历.png", "简历.txt"]) {
    const result = validateResumeFile({
      fileName,
      mimeType: "application/octet-stream",
      size: 1024,
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.code, "UNSUPPORTED_TYPE");
      assert.match(result.message, /\.docx|\.pdf/);
    }
  }
});

test("超过 10MB 拒绝，空文件拒绝", () => {
  const big = validateResumeFile({
    fileName: "简历.pdf",
    mimeType: "application/pdf",
    size: 10 * 1024 * 1024 + 1,
  });
  assert.equal(big.ok, false);
  if (!big.ok) assert.equal(big.code, "TOO_LARGE");

  const empty = validateResumeFile({ fileName: "简历.pdf", mimeType: "application/pdf", size: 0 });
  assert.equal(empty.ok, false);
  if (!empty.ok) assert.equal(empty.code, "EMPTY_FILE");
});

test("魔数校验：改名成 .pdf/.docx 的内容会被拦", () => {
  assert.equal(checkResumeSignature("pdf", Buffer.from("MZ\x90\x00exe")).ok, false);
  assert.equal(checkResumeSignature("docx", Buffer.from("<html>x</html>")).ok, false);
  assert.equal(checkResumeSignature("pdf", pdfBuffer()).ok, true);
  assert.equal(checkResumeSignature("docx", docxBuffer()).ok, true);
});

test("扫描件 PDF 的无文字层给出专门提示，而不是“内容太少”", () => {
  const scanned = checkResumeText("", "pdf");
  assert.equal(scanned.ok, false);
  if (!scanned.ok) {
    assert.equal(scanned.code, "PDF_NO_TEXT_LAYER");
    assert.match(scanned.message, /扫描件|可复制文字/);
  }
  const shortDocx = checkResumeText("张三", "docx");
  assert.equal(shortDocx.ok, false);
  if (!shortDocx.ok) assert.equal(shortDocx.code, "TEXT_TOO_SHORT");
});

test("足够长的文本通过（>=40 字）", () => {
  assert.equal(checkResumeText("三年运营经验，负责用户增长".repeat(5), "pdf").ok, true);
});
