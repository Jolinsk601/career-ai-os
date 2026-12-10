import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type ErrorModule = typeof import("@/lib/ai-client-error");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { describeAiError, messageFromAiPayload, AiClientError } = (await jiti.import(
  "@/lib/ai-client-error.ts",
)) as ErrorModule;

test("额度用尽和缺平台 Key 不再被笼统文案盖住", () => {
  const quota = describeAiError(
    new AiClientError("今日免费 AI 额度（30次）已用完，将于明日 00:00 自动恢复", {
      code: "DAILY_LIMIT_REACHED",
      status: 429,
    }),
  );
  assert.match(quota.message, /30次/);
  assert.equal(quota.message.includes("暂时不可用"), false);
  assert.equal(quota.message.includes("请稍后再试"), false);

  const missingKey = messageFromAiPayload(
    {
      error: "PROVIDER_KEY_MISSING",
      message: "平台模型暂时不可用，请稍后再试。",
    },
    503,
  );
  assert.match(missingKey, /未配置 DeepSeek API Key/);
  assert.equal(missingKey.includes("暂时不可用"), false);

  const auth = messageFromAiPayload(
    { error: "DeepSeek 鉴权失败（HTTP 401）。平台 API Key 被拒绝。", message: "DeepSeek 鉴权失败（HTTP 401）。平台 API Key 被拒绝。" },
    422,
  );
  assert.match(auth, /鉴权失败（HTTP 401）/);
});
