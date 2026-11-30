import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type BaselineModule = typeof import("@/lib/reassessment-baseline");
type PolicyModule = typeof import("@/lib/reassessment-policy");
type GapModule = typeof import("@/lib/career-gap-deterministic");
type MergeModule = typeof import("@/lib/workspace-server-fields");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { computeReassessmentBaseline, resolveExplicitBaselineOrigin } =
  (await jiti.import("@/lib/reassessment-baseline.ts")) as BaselineModule;
const { evaluateStageReassessment } = (await jiti.import(
  "@/lib/reassessment-policy.ts",
)) as PolicyModule;
const { buildDeterministicCareerGapAnalysis } = (await jiti.import(
  "@/lib/career-gap-deterministic.ts",
)) as GapModule;
const { mergeServerOwnedWorkspaceFields } = (await jiti.import(
  "@/lib/workspace-server-fields.ts",
)) as MergeModule;

const NOW = "2026-12-01T10:00:00.000Z";
const STAGE_COMPETENCIES = [
  "product-planning",
  "agent-design",
  "ai-interaction-design",
  "ai-effect-evaluation",
];
const NAMES: Record<string, string> = {
  "product-planning": "产品规划能力",
  "agent-design": "Agent设计能力",
  "ai-interaction-design": "AI交互设计能力",
  "ai-effect-evaluation": "AI效果评估能力",
};

function tag(
  competencyId: string | null,
  level: number,
  source: "assessment" | "ai-inferred" | "self-reported",
  confidence = 0.5,
) {
  return {
    id: `ability-${competencyId ?? "x"}-${source}`,
    competencyId,
    name: competencyId ? NAMES[competencyId] ?? competencyId : "需求分析",
    category: "domain",
    level,
    source,
    confidence,
    evidence: ["来自简历中的项目经历"],
  } as never;
}

/** 复刻真实账号：校准为空、4 项能力只有画像标签。 */
function legacyProfile() {
  return {
    id: "p1",
    careerState: "exploring",
    status: "analyzed",
    headline: "AI 产品经理",
    summary: "",
    currentRole: null,
    yearsOfExperience: 3,
    experienceLevel: "mid",
    industryExperience: [],
    abilityTags: [
      tag("product-planning", 1, "ai-inferred", 0.35),
      tag("agent-design", 1, "assessment", 0.4),
      tag("ai-interaction-design", 1, "assessment", 0.35),
      tag("ai-effect-evaluation", 1, "ai-inferred", 0.5),
    ],
    strengths: [],
    weaknesses: [],
    careerPreference: {
      interestDirections: [],
      avoidedDirections: [],
      incomeExpectation: null,
      targetPeriod: null,
      constraints: [],
    },
    confidence: 0.6,
    interests: [],
    careerValues: [],
    constraints: [],
    sourceAnswerIds: [],
    createdAt: NOW,
    updatedAt: "2026-11-30T08:00:00.000Z",
  } as never;
}

function goal() {
  return {
    goalId: "g1",
    profileId: "p1",
    roleName: "AI产品经理",
    motivation: "",
    constraints: [],
    status: "active",
    createdAt: NOW,
    updatedAt: NOW,
  } as never;
}

function roadmap() {
  return {
    goalId: "g1",
    roadmapStatus: "executing",
    currentStage: "stage-1",
    currentDay: 10,
    stages: [
      {
        stageId: "stage-1",
        title: "阶段 1",
        startDay: 1,
        endDay: 30,
        relatedCompetencies: [...STAGE_COMPETENCIES],
        status: "active",
      },
      {
        stageId: "stage-2",
        title: "阶段 2",
        startDay: 31,
        endDay: 60,
        relatedCompetencies: [...STAGE_COMPETENCIES],
        status: "pending",
      },
    ],
  } as never;
}

function completedTasks(count = 3) {
  return Array.from({ length: count }, (_, index) => ({
    taskId: `task-${index + 1}`,
    stageId: "stage-1",
    status: "completed",
    relatedAbilities: ["产品规划能力"],
    feedback: { submittedAt: `2026-11-30T10:0${index}:00.000Z`, artifacts: [] },
  })) as never;
}

function targetProfile() {
  return {
    id: "jd1",
    profileId: "p1",
    goalId: "g1",
    source: "jd",
    isActive: true,
    targetRoleName: "AI产品经理",
    companyName: null,
    jdText: "",
    analysis: {
      competencies: [
        {
          competencyId: "product-planning",
          competencyName: "产品规划能力",
          requiredLevel: "Lv2",
          requirementType: "required",
          evidenceCriteria: ["能独立完成版本规划"],
          reasoning: "岗位要求",
        },
      ],
      overallSummary: "",
      keyResponsibilities: [],
      candidateProfile: "",
    },
    createdAt: NOW,
    updatedAt: NOW,
  } as never;
}

test("明确等级只认能力校准与简历分域评估", () => {
  assert.equal(resolveExplicitBaselineOrigin(tag("product-planning", 1, "assessment")), "capability_assessment");
  assert.equal(resolveExplicitBaselineOrigin(tag("product-planning", 1, "ai-inferred")), "resume_domain_assessment");
  assert.equal(resolveExplicitBaselineOrigin(tag("product-planning", 1, "self-reported")), null);
  assert.equal(resolveExplicitBaselineOrigin(tag(null, 2, "ai-inferred")), null);
});

test("旧账号有等级、缺校准状态：自动补成 assessed 基线并标来源", () => {
  const result = computeReassessmentBaseline({
    profile: legacyProfile(),
    goal: goal(),
    calibration: null,
    roadmap: roadmap(),
    tasks: completedTasks(),
    now: NOW,
  });
  assert.equal(result.changed, true);
  assert.equal(result.backfilled.length, 4);
  assert.equal(result.needsCalibration.length, 0);
  const assessments = (result.calibration as {
    abilityAssessments: Array<{
      competencyId: string;
      assessmentStatus: string;
      level: string;
      baselineSource?: string;
      baselineOrigin?: string;
    }>;
  }).abilityAssessments;
  const planning = assessments.find((item) => item.competencyId === "product-planning")!;
  assert.equal(planning.assessmentStatus, "assessed");
  assert.equal(planning.level, "Lv1");
  assert.equal(planning.baselineSource, "profile_backfill");
  assert.equal(planning.baselineOrigin, "resume_domain_assessment");
  assert.equal(result.backfilled[0]!.candidateTaskCount, 3);
});

test("补基线幂等：重复执行不改等级、不重复加记录", () => {
  const first = computeReassessmentBaseline({
    profile: legacyProfile(),
    goal: goal(),
    calibration: null,
    roadmap: roadmap(),
    now: NOW,
  });
  const second = computeReassessmentBaseline({
    profile: legacyProfile(),
    goal: goal(),
    calibration: first.calibration,
    roadmap: roadmap(),
    now: "2026-12-02T10:00:00.000Z",
  });
  assert.equal(second.changed, false);
  assert.equal(second.backfilled.length, 0);
  assert.equal(
    (second.calibration as { abilityAssessments: unknown[] }).abilityAssessments.length,
    4,
  );
  assert.equal(
    (second.calibration as { analyzedAt: string }).analyzedAt,
    (first.calibration as { analyzedAt: string }).analyzedAt,
  );
});

test("完全没等级，或只有问卷自述 Lv1 / 无 competencyId 的猜测：不补，返回 needsCalibration", () => {
  const profile = legacyProfile() as { abilityTags: unknown[] };
  profile.abilityTags = [
    tag("product-planning", 1, "self-reported"),
    tag(null, 2, "ai-inferred"),
  ];
  const result = computeReassessmentBaseline({
    profile: profile as never,
    goal: goal(),
    calibration: null,
    roadmap: roadmap(),
    now: NOW,
  });
  assert.equal(result.changed, false);
  assert.equal(result.backfilled.length, 0);
  assert.deepEqual(
    result.needsCalibration.map((item) => item.competencyId),
    STAGE_COMPETENCIES,
  );
  assert.match(result.needsCalibration[0]!.reason, /问卷自述|还没有明确等级/);
});

test("补完基线后，3 个已完成任务算证据，复评只升一级", () => {
  const baseline = computeReassessmentBaseline({
    profile: legacyProfile(),
    goal: goal(),
    calibration: null,
    roadmap: roadmap(),
    tasks: completedTasks(),
    now: NOW,
  });
  const evaluation = evaluateStageReassessment({
    roadmap: roadmap(),
    tasks: completedTasks(),
    calibration: baseline.calibration,
    now: new Date(NOW),
  });
  assert.equal(evaluation.levelUpdates.length, 1);
  assert.deepEqual(evaluation.levelUpdates[0], {
    competencyId: "product-planning",
    level: "Lv2",
  });
  const run = evaluation.results.find((item) => item.competencyId === "product-planning")!;
  assert.deepEqual(run.evidenceRefs, ["task-1", "task-2", "task-3"]);
  // 其他能力即使补了基线，没有任务证据也不升级。
  assert.equal(
    evaluation.results.filter((item) => item.delta > 0).length,
    1,
  );
});

test("补完基线后 Gap 按基线等级计算，复评后随等级变化", () => {
  const baseline = computeReassessmentBaseline({
    profile: legacyProfile(),
    goal: goal(),
    calibration: null,
    roadmap: roadmap(),
    now: NOW,
  });
  const before = buildDeterministicCareerGapAnalysis({
    userProfile: legacyProfile(),
    selectedCareerGoal: goal(),
    targetRoleProfile: targetProfile(),
    calibration: baseline.calibration,
  });
  const planningBefore = before.abilityGaps.find(
    (gap) => gap.competencyId === "product-planning",
  )!;
  assert.equal(planningBefore.currentLevel, "Lv1");

  const upgraded = structuredClone(baseline.calibration) as {
    abilityAssessments: Array<{ competencyId: string; level: string }>;
  };
  for (const item of upgraded.abilityAssessments) {
    if (item.competencyId === "product-planning") item.level = "Lv2";
  }
  const after = buildDeterministicCareerGapAnalysis({
    userProfile: legacyProfile(),
    selectedCareerGoal: goal(),
    targetRoleProfile: targetProfile(),
    calibration: upgraded as never,
  });
  const planningAfter = after.abilityGaps.find(
    (gap) => gap.competencyId === "product-planning",
  )!;
  assert.equal(planningAfter.currentLevel, "Lv2");
  assert.equal(planningAfter.levelDiff, 0);
  assert.ok(after.overallGapScore < before.overallGapScore);
});

test("补基线后旧页面保存不会覆盖基线等级与复评状态", () => {
  const baseline = computeReassessmentBaseline({
    profile: legacyProfile(),
    goal: goal(),
    calibration: null,
    roadmap: roadmap(),
    now: NOW,
  });
  const server = {
    userProfile: legacyProfile(),
    selectedCareerGoal: goal(),
    resumeProfileDraft: null,
    careerProfileCalibration: baseline.calibration,
    careerGapAnalysis: null,
    growthRoadmap: roadmap(),
    completedCapabilities: [],
    dailyTasks: completedTasks(),
    abilityProgress: [],
    taskHistory: [],
    learningPreference: null,
    growthRecord: null,
    careerAssets: [],
    careerCoachConversation: null,
    targetRoleProfiles: [targetProfile()],
    reassessment: {
      runs: [
        {
          runId: "reassess_1",
          trigger: "auto",
          stageId: "stage-1",
          stageTitle: "阶段 1",
          status: "completed",
          startedAt: NOW,
          completedAt: NOW,
          results: [
            {
              competencyId: "product-planning",
              competencyName: "产品规划能力",
              beforeLevel: "Lv1",
              afterLevel: "Lv2",
              delta: 1,
              rationale: "3 个任务",
              confidence: 0.8,
              evidenceRefs: ["task-1", "task-2", "task-3"],
            },
          ],
          insufficientReasons: [],
          gapRecalculated: true,
        },
      ],
      lastManualAt: null,
      lastAutoRunAt: NOW,
      lastAutoRunStageId: "stage-1",
      reminderDismissedStageId: null,
      reminderDismissedAt: null,
      running: null,
    },
  };
  const staleClient = {
    ...server,
    careerProfileCalibration: null,
    reassessment: undefined,
  };
  const merged = mergeServerOwnedWorkspaceFields(
    server as never,
    staleClient as never,
  ) as {
    careerProfileCalibration: { abilityAssessments: Array<{ competencyId: string }> };
    reassessment: { runs: unknown[]; lastAutoRunStageId: string | null };
  };
  assert.equal(merged.careerProfileCalibration.abilityAssessments.length, 4);
  assert.equal(merged.reassessment.runs.length, 1);
  assert.equal(merged.reassessment.lastAutoRunStageId, "stage-1");
});

test("需要校准名单用中文能力名，不暴露英文编号；查不到名字时用白话兜底", () => {
  const profile = legacyProfile() as { abilityTags: unknown[] };
  profile.abilityTags = [];
  const result = computeReassessmentBaseline({
    profile: profile as never,
    goal: goal(),
    calibration: null,
    roadmap: {
      goalId: "g1",
      roadmapStatus: "executing",
      currentStage: "stage-1",
      currentDay: 1,
      stages: [
        {
          stageId: "stage-1",
          title: "阶段 1",
          startDay: 1,
          endDay: 30,
          relatedCompetencies: ["product-planning", "not-a-real-competency"],
          status: "active",
        },
      ],
    } as never,
    now: NOW,
  });
  const names = result.needsCalibration.map((item) => item.competencyName);
  assert.deepEqual(names, ["产品规划能力", "未命名能力"]);
  assert.ok(!names.includes("product-planning"));
  assert.ok(!names.includes("not-a-real-competency"));
});
