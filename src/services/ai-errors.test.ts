import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type ErrorsModule = typeof import("@/services/ai-errors");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { AIOutputInvalidError } = (await jiti.import(
  "@/services/ai-errors.ts",
)) as ErrorsModule;

test("AI 输出截断/解析失败是可重试错误，而不是兜底结果", () => {
  const truncated = new AIOutputInvalidError("被截断", "truncated");
  assert.equal(truncated.name, "AIOutputInvalidError");
  assert.equal(truncated.retryable, true);
  assert.equal(truncated.reason, "truncated");

  const unparseable = new AIOutputInvalidError("不是 JSON", "unparseable");
  assert.equal(unparseable.retryable, true);
});
