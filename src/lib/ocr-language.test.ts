import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createJiti } from "jiti";

type OcrModule = typeof import("@/lib/ocr-language");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { inspectOcrLanguages, assertOcrLanguages, OcrLanguageMissingError } =
  (await jiti.import("@/lib/ocr-language.ts")) as OcrModule;

function makeDir(files: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), "tessdata-"));
  for (const file of files) writeFileSync(join(dir, file), "x");
  return dir;
}

test("语言包齐全时可用（.traineddata 与 .gz 都认）", () => {
  const plain = makeDir(["chi_sim.traineddata", "eng.traineddata"]);
  try {
    const state = inspectOcrLanguages(plain);
    assert.equal(state.available, true);
    assert.deepEqual(state.missing, []);
    assert.equal(state.gzip, false);
    assert.equal(assertOcrLanguages(plain).available, true);
  } finally {
    rmSync(plain, { recursive: true, force: true });
  }

  const gz = makeDir(["chi_sim.traineddata.gz", "eng.traineddata.gz"]);
  try {
    assert.equal(inspectOcrLanguages(gz).gzip, true);
  } finally {
    rmSync(gz, { recursive: true, force: true });
  }
});

test("缺语言包时立刻报错并列出缺失项（不联网等待）", () => {
  const dir = makeDir(["chi_sim.traineddata"]);
  try {
    const startedAt = Date.now();
    assert.throws(
      () => assertOcrLanguages(dir),
      (error: unknown) => {
        assert.ok(error instanceof OcrLanguageMissingError);
        assert.deepEqual(error.missing, ["eng"]);
        assert.match(error.message, /npm run ocr:lang/);
        return true;
      },
    );
    assert.ok(Date.now() - startedAt < 1000, "缺包检查必须是毫秒级");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("目录不存在时按缺失处理", () => {
  const state = inspectOcrLanguages(join(tmpdir(), "definitely-not-here-xyz"));
  assert.equal(state.available, false);
  assert.deepEqual(state.missing, ["chi_sim", "eng"]);
});
