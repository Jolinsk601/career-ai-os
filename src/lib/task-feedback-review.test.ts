import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type ReviewModule = typeof import("@/lib/task-feedback-review");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { runTaskFeedbackReview, sanitizeOutputPreview, MAX_TASK_FEEDBACK_ATTEMPTS } =
  (await jiti.import("@/lib/task-feedback-review.ts")) as ReviewModule;

function output(overrides: Record<string, unknown> = {}) {
  return {
    summary: "摘要",
    completionAssessment: "partial",
    completionEvaluation: "只写了概述，缺可核查细节。",
    understandingAssessment: "理解一般。",
    masteryStatus: "developing",
    abilityChangeAssessment: "证据不足。",
    strategyAdjustment: "补充细节。",
    nextTaskSuggestion: "再做一个小组件任务。",
    stageReady: false,
    recommendedLearningMode: "hands-on",
    ...overrides,
  };
}

test("第一次缺 completionEvaluation 仍能成功，且不算失败", async () => {
  let calls = 0;
  const result = await runTaskFeedbackReview({
    taskTitle: "任务",
    systemPrompt: "system",
    userPrompt: "user",
    generate: async () => {
      calls += 1;
      return output({ completionEvaluation: undefined });
    },
  });
  assert.equal(calls, 1);
  assert.match(result.analysis.completionEvaluation, /部分完成/);
});

test("缺少完成情况时带纠正提示重试，第二次成功", async () => {
  const prompts: string[] = [];
  const invalidLogs: number[] = [];
  const result = await runTaskFeedbackReview({
    taskTitle: "任务",
    systemPrompt: "system",
    userPrompt: "原始输入",
    generate: async (request) => {
      prompts.push(request.userPrompt);
      return prompts.length === 1
        ? output({ completionAssessment: undefined })
        : output();
    },
    onInvalidOutput: (info) => invalidLogs.push(info.attempt),
  });
  assert.equal(result.analysis.completionAssessment, "partial");
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /格式纠正 · 第 2 次/);
  assert.match(prompts[1], /完成情况/);
  assert.deepEqual(invalidLogs, [1]);
});

test("连续失败时抛可重试错误，且尝试次数有上限", async () => {
  let calls = 0;
  await assert.rejects(
    () =>
      runTaskFeedbackReview({
        taskTitle: "任务",
        systemPrompt: "system",
        userPrompt: "user",
        generate: async () => {
          calls += 1;
          return { summary: "只有摘要" };
        },
      }),
    (error: unknown) =>
      error instanceof Error &&
      "retryable" in error &&
      (error as { retryable: boolean }).retryable === true,
  );
  assert.equal(calls, MAX_TASK_FEEDBACK_ATTEMPTS);
});

test("非输出类错误不重试，直接抛出", async () => {
  let calls = 0;
  await assert.rejects(
    () =>
      runTaskFeedbackReview({
        taskTitle: "任务",
        systemPrompt: "system",
        userPrompt: "user",
        generate: async () => {
          calls += 1;
          throw new Error("network down");
        },
      }),
    /network down/,
  );
  assert.equal(calls, 1);
});

test("日志预览去掉密钥、邮箱、手机号并截断", () => {
  const preview = sanitizeOutputPreview(
    `key=sk${"-"}abcdefgh12345678 email=a@b.com phone=13800138000 ${"长".repeat(300)}`,
  );
  assert.ok(!preview.includes(`sk${"-"}abcdefgh12345678`));
  assert.ok(!preview.includes("a@b.com"));
  assert.ok(!preview.includes("13800138000"));
  assert.ok(Array.from(preview).length <= 200);
});
