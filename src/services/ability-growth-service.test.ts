import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";
import type { AbilityTag } from "@/types/ability";
import type { AbilityProgress } from "@/types/ability-progress";
import type {
  DailyTask,
  TaskFeedback,
  TaskFeedbackAnalysis,
} from "@/types/daily-task";
import type { UserProfile } from "@/types/user-profile";

type AbilityGrowthModule = typeof import("./ability-growth-service");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const {
  MockAbilityGrowthService,
  applyAbilityProgressToProfile,
} = (await jiti.import(
  "../services/ability-growth-service.ts",
)) as AbilityGrowthModule;

const baseFeedback: TaskFeedback = {
  artifacts: [
    {
      artifactId: "artifact-1",
      artifactType: "text",
      name: "学习总结",
      mimeType: "text/plain",
      size: 10,
      content: "我完成了任务并提交了实践总结。",
    },
  ],
  submittedAt: "2026-08-17T10:00:00.000Z",
};

function makeAnalysis(
  overrides: Partial<TaskFeedbackAnalysis> = {},
): TaskFeedbackAnalysis {
  return {
    summary: "完成任务反馈",
    completionAssessment: "completed",
    completionEvaluation: "已提交可检查成果。",
    difficulties: [],
    understandingAssessment: "能够解释任务内容。",
    masteryStatus: "mastered",
    knowledgeSupplement: [],
    abilityEvidence: ["提交了可追溯的任务实践成果。"],
    abilityChangeAssessment: "继续积累证据。",
    strategyAdjustment: "保持实践节奏。",
    nextTaskSuggestion: "继续完成下一项实践。",
    stageReady: false,
    recommendedLearningMode: "hands-on",
    source: "mock",
    analyzedAt: "2026-08-17T10:00:00.000Z",
    ...overrides,
  };
}

function makeAbility(
  name: string,
  overrides: Partial<AbilityTag> = {},
): AbilityTag {
  return {
    id: `ability-${name}`,
    competencyId: null,
    name,
    category: "domain",
    level: 1,
    source: "assessment",
    confidence: 0.3,
    evidence: [],
    ...overrides,
  };
}

function makeProfile(abilityTags: AbilityTag[]): UserProfile {
  return {
    id: "profile-1",
    careerState: "career-growth",
    status: "analyzed",
    headline: "AI产品经理",
    summary: "职业成长测试画像",
    currentRole: "产品经理",
    yearsOfExperience: 3,
    experienceLevel: "mid",
    industryExperience: ["互联网"],
    abilityTags,
    strengths: [],
    weaknesses: [],
    careerPreference: {
      interestDirections: ["AI产品"],
      avoidedDirections: [],
      incomeExpectation: null,
      targetPeriod: "90天",
      constraints: [],
    },
    confidence: 0.6,
    interests: ["AI产品"],
    careerValues: [],
    constraints: [],
    sourceAnswerIds: [],
    createdAt: "2026-08-17T10:00:00.000Z",
    updatedAt: "2026-08-17T10:00:00.000Z",
  };
}

function makeTask(
  taskId: string,
  relatedAbilities: string[],
  status: DailyTask["status"] = "completed",
): DailyTask {
  return {
    agentVersion: "v0.2.2-product-sequence",
    taskId,
    profileId: "profile-1",
    goalId: "goal-1",
    stageId: "stage-1",
    title: `任务 ${taskId}`,
    description: "完成一项能力实践。",
    learningLevel: 1,
    objective: "形成可验证的实践成果。",
    learningContent: ["完成实践"],
    practiceOutput: "实践总结",
    taskType: "practice",
    learningMode: "hands-on",
    relatedAbilities,
    relatedGaps: relatedAbilities,
    recommendationReason: "用于积累能力证据。",
    estimatedTime: "30分钟",
    status,
    verification: "提交实践总结。",
    generationSource: "mock",
    generationMode: "initial",
    createdAt: "2026-08-17T10:00:00.000Z",
    feedback: null,
    feedbackAnalysis: null,
    completionNote: null,
  };
}

async function evaluateAndApply(
  service: InstanceType<AbilityGrowthModule["MockAbilityGrowthService"]>,
  profile: UserProfile,
  taskId: string,
  analysis: TaskFeedbackAnalysis,
  relatedAbilities = ["Prompt设计能力"],
  status: DailyTask["status"] = "completed",
): Promise<{ profile: UserProfile; progresses: AbilityProgress[] }> {
  const progresses = await service.evaluateTaskCompletion(
    makeTask(taskId, relatedAbilities, status),
    baseFeedback,
    analysis,
    profile,
    "goal-1",
  );
  return {
    profile: applyAbilityProgressToProfile(profile, progresses),
    progresses,
  };
}

test("连续两个不同任务的 mastered 证据只累计，不直接升级", async () => {
  const service = new MockAbilityGrowthService();
  const initialProfile = makeProfile([makeAbility("Prompt设计能力")]);
  const first = await evaluateAndApply(
    service,
    initialProfile,
    "task-1",
    makeAnalysis(),
  );
  assert.equal(first.profile.abilityTags[0].level, 1);
  assert.equal(first.profile.abilityTags[0].confidence, 0.4);
  assert.equal(first.profile.abilityTags[0].lastLevelUpAt, null);
  assert.equal(first.profile.abilityTags[0].evidenceRecords?.length, 1);
  assert.equal(first.progresses[0].levelChangeApplied, false);

  const second = await evaluateAndApply(
    service,
    first.profile,
    "task-2",
    makeAnalysis(),
  );
  const ability = second.profile.abilityTags[0];
  // P0-3：日常任务不直接改等级，等级留给阶段复评。
  assert.equal(ability.level, 1);
  assert.equal(ability.confidence, 0.5);
  assert.equal(ability.lastLevelUpAt, null);
  assert.equal(ability.evidenceRecords?.length, 2);
  assert.equal(second.progresses[0].currentLevel, 1);
  assert.equal(second.progresses[0].levelChangeApplied, false);
  assert.ok((second.progresses[0].evidenceWeight ?? 0) > 0);
});

test("mastered 加 developing 的累计权重不足 2 时不升级", async () => {
  const service = new MockAbilityGrowthService();
  const first = await evaluateAndApply(
    service,
    makeProfile([makeAbility("Prompt设计能力")]),
    "task-1",
    makeAnalysis(),
  );
  const second = await evaluateAndApply(
    service,
    first.profile,
    "task-2",
    makeAnalysis({ masteryStatus: "developing" }),
  );
  assert.equal(second.profile.abilityTags[0].level, 1);
  assert.equal(second.profile.abilityTags[0].confidence, 0.45);
});

test("同一个 taskId 的多条 evidence 不能满足不同任务门槛", async () => {
  const service = new MockAbilityGrowthService();
  const first = await evaluateAndApply(
    service,
    makeProfile([makeAbility("Prompt设计能力")]),
    "same-task",
    makeAnalysis(),
  );
  const second = await evaluateAndApply(
    service,
    first.profile,
    "same-task",
    makeAnalysis(),
  );
  assert.equal(second.profile.abilityTags[0].level, 1);
  assert.equal(second.profile.abilityTags[0].confidence, 0.5);
  assert.equal(second.profile.abilityTags[0].evidenceRecords?.length, 2);
});

test("not-completed 会把 mastered 证据权重置为 0", async () => {
  const service = new MockAbilityGrowthService();
  const result = await evaluateAndApply(
    service,
    makeProfile([makeAbility("Prompt设计能力")]),
    "task-not-completed",
    makeAnalysis({ completionAssessment: "not-completed" }),
    ["Prompt设计能力"],
    "pending",
  );
  assert.equal(result.profile.abilityTags[0].level, 1);
  assert.equal(result.profile.abilityTags[0].confidence, 0.3);
  assert.equal(result.profile.abilityTags[0].evidenceRecords?.[0].weight, 0);
});

test("Lv4 能力提交任务后仍保持 Lv4 且不记录升级时间", async () => {
  const service = new MockAbilityGrowthService();
  const first = await evaluateAndApply(
    service,
    makeProfile([makeAbility("Prompt设计能力", { level: 4 })]),
    "task-1",
    makeAnalysis(),
  );
  const second = await evaluateAndApply(
    service,
    first.profile,
    "task-2",
    makeAnalysis(),
  );
  assert.equal(second.profile.abilityTags[0].level, 4);
  assert.equal(second.profile.abilityTags[0].lastLevelUpAt, null);
});

test("一个任务关联两个能力时，两个能力都记录证据且次要能力权重减半", async () => {
  const service = new MockAbilityGrowthService();
  const result = await evaluateAndApply(
    service,
    makeProfile([
      makeAbility("Prompt设计能力"),
      makeAbility("AI产品设计能力"),
    ]),
    "task-multi",
    makeAnalysis(),
    ["Prompt设计能力", "AI产品设计能力"],
  );
  assert.equal(result.progresses.length, 2);
  assert.equal(result.profile.abilityTags[0].evidenceRecords?.[0].weight, 1);
  assert.equal(result.profile.abilityTags[1].evidenceRecords?.[0].weight, 0.5);
});

test("老数据缺少 lastLevelUpAt 时，历史证据计入累计但不触升级", async () => {
  const service = new MockAbilityGrowthService();
  const profile = makeProfile([
    makeAbility("Prompt设计能力", {
      evidenceRecords: [
        {
          taskId: "old-task",
          abilityId: "ability-Prompt设计能力",
          masteryStatus: "mastered",
          weight: 1,
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    }),
  ]);
  const result = await evaluateAndApply(
    service,
    profile,
    "new-task",
    makeAnalysis(),
  );
  assert.equal(result.profile.abilityTags[0].level, 1);
  assert.equal(result.profile.abilityTags[0].confidence, 0.5);
  assert.equal(result.profile.abilityTags[0].evidenceRecords?.length, 2);
  assert.equal(result.progresses[0].levelChangeApplied, false);
});

test("partial 任务也写入证据，但不要求任务状态为 completed", async () => {
  const service = new MockAbilityGrowthService();
  const result = await evaluateAndApply(
    service,
    makeProfile([makeAbility("Prompt设计能力")]),
    "partial-task",
    makeAnalysis({
      completionAssessment: "partial",
      masteryStatus: "developing",
    }),
    ["Prompt设计能力"],
    "in-progress",
  );
  assert.equal(result.progresses.length, 1);
  assert.equal(result.profile.abilityTags[0].evidenceRecords?.[0].weight, 0.5);
});

test("没有 relatedAbilities 时不再根据任务标题推断能力", async () => {
  const service = new MockAbilityGrowthService();
  const task = makeTask("legacy-title-task", []);
  task.title = "学习LLM基础概念";
  const progresses = await service.evaluateTaskCompletion(
    task,
    baseFeedback,
    makeAnalysis(),
    makeProfile([makeAbility("LLM基础理解")]),
    "goal-1",
  );
  assert.deepEqual(progresses, []);
});

test("confidence 上限为 0.95", async () => {
  const service = new MockAbilityGrowthService();
  const evidenceRecords = Array.from({ length: 10 }, (_, index) => ({
    taskId: `old-task-${index}`,
    abilityId: "ability-Prompt设计能力",
    masteryStatus: "mastered" as const,
    weight: 1,
    createdAt: `2026-01-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`,
  }));
  const result = await evaluateAndApply(
    service,
    makeProfile([makeAbility("Prompt设计能力", { evidenceRecords })]),
    "new-task",
    makeAnalysis(),
  );
  assert.equal(result.profile.abilityTags[0].confidence, 0.95);
});

test("置信度随累计证据持续上升且不触发等级变化", async () => {
  const service = new MockAbilityGrowthService();
  const first = await evaluateAndApply(
    service,
    makeProfile([makeAbility("Prompt设计能力")]),
    "task-1",
    makeAnalysis(),
  );
  const second = await evaluateAndApply(
    service,
    first.profile,
    "task-2",
    makeAnalysis(),
  );
  const third = await evaluateAndApply(
    service,
    second.profile,
    "task-3",
    makeAnalysis(),
  );
  assert.equal(second.profile.abilityTags[0].confidence, 0.5);
  assert.equal(third.profile.abilityTags[0].confidence, 0.6);
  assert.equal(third.profile.abilityTags[0].level, 1);
});
