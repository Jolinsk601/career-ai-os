import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type OutputModule = typeof import("@/lib/task-feedback-output");
type ErrorsModule = typeof import("@/services/ai-errors");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { parseTaskFeedbackOutput, TASK_FEEDBACK_FIELD_LIMITS } = (await jiti.import(
  "@/lib/task-feedback-output.ts",
)) as OutputModule;
const { AIOutputInvalidError } = (await jiti.import(
  "@/services/ai-errors.ts",
)) as ErrorsModule;

function validOutput(overrides: Record<string, unknown> = {}) {
  return {
    summary: "提交了竞品拆解表。",
    completionAssessment: "completed",
    completionEvaluation: "覆盖了版本迭代路径，结论可核查。",
    difficulties: ["数据来源有限"],
    understandingAssessment: "能解释关键取舍。",
    masteryStatus: "mastered",
    knowledgeSupplement: ["竞品定价策略"],
    abilityEvidence: ["拆解表含 3 个版本的对比"],
    abilityChangeAssessment: "具备初步竞品分析能力。",
    strategyAdjustment: "下一步补充定量数据。",
    nextTaskSuggestion: "做一个定价对比任务。",
    stageReady: true,
    recommendedLearningMode: "hands-on",
    ...overrides,
  };
}

test("缺少 completionEvaluation 时按完成情况补齐，不判失败", () => {
  const { analysis, repairs } = parseTaskFeedbackOutput(
    validOutput({ completionEvaluation: undefined }),
    "拆解竞品",
  );
  assert.equal(analysis.completionAssessment, "completed");
  assert.match(analysis.completionEvaluation, /已完成/);
  assert.ok(repairs.includes("completionEvaluation:missing"));
});

test("completionEvaluation 超长时截断而不是整份判失败", () => {
  const long = "评".repeat(TASK_FEEDBACK_FIELD_LIMITS.completionEvaluation + 120);
  const { analysis, repairs } = parseTaskFeedbackOutput(
    validOutput({ completionEvaluation: long }),
    "拆解竞品",
  );
  assert.ok(
    Array.from(analysis.completionEvaluation).length <=
      TASK_FEEDBACK_FIELD_LIMITS.completionEvaluation,
  );
  assert.ok(repairs.includes("completionEvaluation:clipped"));
});

test("中文/大小写/下划线枚举归一化为英文契约值", () => {
  const chinese = parseTaskFeedbackOutput(
    validOutput({ completionAssessment: "部分完成", masteryStatus: "初步掌握" }),
    "任务",
  );
  assert.equal(chinese.analysis.completionAssessment, "partial");
  assert.equal(chinese.analysis.masteryStatus, "developing");

  const messy = parseTaskFeedbackOutput(
    validOutput({
      completionAssessment: " Completed ",
      masteryStatus: "NEEDS_SUPPORT",
      recommendedLearningMode: "Case Study",
    }),
    "任务",
  );
  assert.equal(messy.analysis.completionAssessment, "completed");
  assert.equal(messy.analysis.masteryStatus, "needs-support");
  assert.equal(messy.analysis.recommendedLearningMode, "case-study");
});

test("完成情况无法识别时抛可重试错误，不猜通过", () => {
  assert.throws(
    () => parseTaskFeedbackOutput(validOutput({ completionAssessment: "看情况" }), "任务"),
    (error: unknown) =>
      error instanceof AIOutputInvalidError && error.reason === "invalid_structure",
  );
});

test("未完成时即使模型写了 stageReady=true 也强制为 false", () => {
  const { analysis, repairs } = parseTaskFeedbackOutput(
    validOutput({ completionAssessment: "not-completed", stageReady: true }),
    "任务",
  );
  assert.equal(analysis.stageReady, false);
  assert.ok(repairs.includes("stageReady:forced-false"));
});

test("缺失 stageReady 时默认 false；缺失枚举时用安全默认值", () => {
  const { analysis, repairs } = parseTaskFeedbackOutput(
    validOutput({ stageReady: undefined, masteryStatus: undefined }),
    "任务",
  );
  assert.equal(analysis.stageReady, false);
  assert.equal(analysis.masteryStatus, "developing");
  assert.ok(repairs.includes("stageReady:default-false"));
  assert.ok(repairs.includes("masteryStatus:default-developing"));
});

test("包一层对象或中文键也能解出核心字段", () => {
  const wrapped = parseTaskFeedbackOutput(
    { 评审结果: validOutput() },
    "任务",
  );
  assert.equal(wrapped.analysis.completionAssessment, "completed");

  const aliased = parseTaskFeedbackOutput(
    {
      任务总结: "摘要",
      完成情况: "已完成",
      完成评价: "结论可核查",
      理解程度: "能解释",
      掌握程度: "掌握",
      能力证据: ["证据一"],
      阶段就绪: "是",
    },
    "任务",
  );
  assert.equal(aliased.analysis.completionAssessment, "completed");
  assert.equal(aliased.analysis.completionEvaluation, "结论可核查");
  assert.deepEqual(aliased.analysis.abilityEvidence, ["证据一"]);
});

test("数组写成字符串时按单项处理", () => {
  const { analysis } = parseTaskFeedbackOutput(
    validOutput({ difficulties: "数据来源有限" }),
    "任务",
  );
  assert.deepEqual(analysis.difficulties, ["数据来源有限"]);
});
