import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type PromptModule = typeof import("@/lib/task-feedback-prompt");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { buildTaskFeedbackPromptPayload, TASK_FEEDBACK_PROMPT_LIMITS } =
  (await jiti.import("@/lib/task-feedback-prompt.ts")) as PromptModule;

function bloatedContext() {
  const gap = (index: number) => ({
    competencyId: `c${index}`,
    competencyName: `能力${index}`,
    requirementType: "required",
    targetLevel: "Lv3",
    currentLevel: "Lv1",
    levelDiff: 2,
    gapLevel: "medium",
    priority: "P1",
    priorityScore: 5,
    reasoning: "x".repeat(500),
    evidenceSummary: "y".repeat(500),
    improvementStrategy: "z".repeat(500),
    evidenceText: ["e".repeat(500)],
    jdEvidenceCriteria: ["c".repeat(200)],
    evidence: [],
    assessmentStatus: "assessed",
  });
  return {
    userProfile: {
      id: "p1",
      abilityTags: Array.from({ length: 20 }, (_, i) => ({
        id: `a${i}`,
        competencyId: `c${i}`,
        name: `能力${i}`,
        level: "Lv1",
        evidence: ["e1".repeat(100), "e2".repeat(100), "e3".repeat(100)],
      })),
    },
    careerGoal: { goalId: "g1", roleName: "AI产品经理" },
    careerGapAnalysis: {
      overallGapScore: 42,
      abilityGaps: Array.from({ length: 30 }, (_, i) => gap(i)),
    },
    growthRoadmap: { goalId: "g1", currentStage: "s1", stages: [] },
    currentStage: {
      stageId: "s1",
      title: "阶段 1",
      objective: "目标".repeat(300),
      relatedCompetencies: ["c0", "c1"],
      completionCriteria: ["标准".repeat(200)],
    },
    task: {
      taskId: "t1",
      title: "任务",
      description: "描述".repeat(300),
      objective: "目标".repeat(300),
      practiceOutput: "产出".repeat(300),
      verification: "验收".repeat(300),
      relatedAbilities: ["能力0"],
    },
    taskHistory: Array.from({ length: 40 }, (_, i) => ({
      event: "completed",
      task: { title: `历史任务 ${i}`, description: "x".repeat(500) },
      recordedAt: "2026-11-28T00:00:00.000Z",
    })),
    growthRecord: {
      abilityChanges: Array.from({ length: 30 }, (_, i) => ({
        abilityName: `能力${i}`,
        previousLevel: "Lv1",
        currentLevel: "Lv2",
        changeReason: "r".repeat(200),
      })),
      stageTransitions: [],
      lastStrategyAdjustment: null,
    },
    learningPreference: null,
  } as never;
}

function hugeFeedback() {
  return {
    submittedAt: "2026-11-29T00:00:00.000Z",
    artifacts: Array.from({ length: 5 }, (_, i) => ({
      artifactId: `a${i}`,
      artifactType: "document",
      name: `产出${i}.docx`,
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      size: 1000,
      // 每个附件 20k 字（服务端截断上限），模拟真实大附件
      content: "内".repeat(20_000),
    })),
  } as never;
}

test("裁剪后附件最多 3 个、内容截到 4k、总文案 ≤8k", () => {
  const payload = buildTaskFeedbackPromptPayload(
    bloatedContext(),
    (bloatedContext() as { task: never }).task,
    hugeFeedback(),
  ) as { feedback: { artifacts: Array<{ content: string | null }> } };
  assert.equal(payload.feedback.artifacts.length, TASK_FEEDBACK_PROMPT_LIMITS.maxArtifacts);
  const total = payload.feedback.artifacts.reduce(
    (sum, item) => sum + (item.content?.length ?? 0),
    0,
  );
  assert.ok(total <= TASK_FEEDBACK_PROMPT_LIMITS.maxTotalFeedbackChars);
  for (const artifact of payload.feedback.artifacts) {
    assert.ok((artifact.content?.length ?? 0) <= TASK_FEEDBACK_PROMPT_LIMITS.maxArtifactChars + 10);
  }
});

test("Gap 只带前 8 条且去掉解释长文", () => {
  const payload = buildTaskFeedbackPromptPayload(
    bloatedContext(),
    (bloatedContext() as { task: never }).task,
    hugeFeedback(),
  ) as {
    gapSummary: { topGaps: Array<Record<string, unknown>>; totalGaps: number };
  };
  assert.equal(payload.gapSummary.topGaps.length, TASK_FEEDBACK_PROMPT_LIMITS.maxGaps);
  assert.equal(payload.gapSummary.totalGaps, 30);
  assert.equal("reasoning" in payload.gapSummary.topGaps[0], false);
  assert.equal("improvementStrategy" in payload.gapSummary.topGaps[0], false);
});

test("能力证据只保留本阶段相关能力与更少条数", () => {
  const payload = buildTaskFeedbackPromptPayload(
    bloatedContext(),
    (bloatedContext() as { task: never }).task,
    hugeFeedback(),
  ) as { currentAbilityEvidence: Array<{ name: string; evidence: string[] }> };
  assert.ok(payload.currentAbilityEvidence.length <= 2);
  for (const ability of payload.currentAbilityEvidence) {
    assert.ok(ability.evidence.length <= TASK_FEEDBACK_PROMPT_LIMITS.maxEvidencePerAbility);
  }
});

test("整份提示词体积显著下降（从约 19k token 降到合理范围）", () => {
  const payload = buildTaskFeedbackPromptPayload(
    bloatedContext(),
    (bloatedContext() as { task: never }).task,
    hugeFeedback(),
  );
  const size = JSON.stringify(payload).length;
  // 中文约 1 字 ≈ 1 token，控制在 ~8k 字符 + 结构开销内，远低于原来 19k token 的输入
  assert.ok(size < 20_000, `payload size ${size}`);
});
