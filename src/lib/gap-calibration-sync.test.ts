import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type ContextModule = typeof import("@/lib/career-gap-context");
type BaselineModule = typeof import("@/lib/reassessment-baseline");
type GapModule = typeof import("@/lib/career-gap-deterministic");
type MergeModule = typeof import("@/lib/workspace-server-fields");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const {
  isCareerGapAnalysisCurrent,
  rebindCareerGapAnalysisContext,
  createCareerGapAnalysisContext,
} = (await jiti.import("@/lib/career-gap-context.ts")) as ContextModule;
const { computeReassessmentBaseline } = (await jiti.import(
  "@/lib/reassessment-baseline.ts",
)) as BaselineModule;
const { buildDeterministicCareerGapAnalysis } = (await jiti.import(
  "@/lib/career-gap-deterministic.ts",
)) as GapModule;
const { mergeServerOwnedWorkspaceFields } = (await jiti.import(
  "@/lib/workspace-server-fields.ts",
)) as MergeModule;

const NOW = "2026-12-01T10:00:00.000Z";

function tag(competencyId: string, level: number, source: "assessment" | "ai-inferred") {
  return {
    id: `ability-${competencyId}`,
    competencyId,
    name: competencyId,
    category: "domain",
    level,
    source,
    confidence: 0.5,
    evidence: ["来自简历中的项目经历"],
  };
}

function profile() {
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
      tag("product-planning", 1, "ai-inferred"),
      tag("agent-design", 1, "assessment"),
      tag("ai-interaction-design", 1, "assessment"),
      tag("ai-effect-evaluation", 1, "ai-inferred"),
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
        relatedCompetencies: [
          "product-planning",
          "agent-design",
          "ai-interaction-design",
          "ai-effect-evaluation",
        ],
        status: "active",
      },
    ],
  } as never;
}

/** 真实账号形态：校准为空、已有 Gap（calibrationVersion="none"）。 */
function legacyGap() {
  return buildDeterministicCareerGapAnalysis({
    userProfile: profile(),
    selectedCareerGoal: goal(),
    targetRoleProfile: targetProfile(),
    calibration: null,
  });
}

function backfilled(now = NOW) {
  return computeReassessmentBaseline({
    profile: profile(),
    goal: goal(),
    calibration: null,
    roadmap: roadmap(),
    now,
  });
}

test("补基线刷新校准时间后，重绑版本引用让任务中心仍认为有 Gap", () => {
  const gap = legacyGap();
  const calibration = backfilled().calibration;
  assert.equal(
    isCareerGapAnalysisCurrent(gap, "g1", targetProfile(), null),
    true,
  );
  assert.equal(
    isCareerGapAnalysisCurrent(gap, "g1", targetProfile(), calibration),
    false,
  );
  const rebound = rebindCareerGapAnalysisContext(
    gap,
    "g1",
    targetProfile(),
    calibration,
  );
  assert.equal(
    isCareerGapAnalysisCurrent(rebound, "g1", targetProfile(), calibration),
    true,
  );
  // 只换版本引用，数值不变。
  assert.equal(rebound.overallGapScore, gap.overallGapScore);
  assert.deepEqual(rebound.abilityGaps, gap.abilityGaps);
});

test("旧账号补基线（工作区级）后 Gap 仍就绪；重复执行幂等", () => {
  const calibration = backfilled().calibration;
  const gap = legacyGap();
  const first = rebindCareerGapAnalysisContext(gap, "g1", targetProfile(), calibration);
  const secondRun = computeReassessmentBaseline({
    profile: profile(),
    goal: goal(),
    calibration,
    roadmap: roadmap(),
    now: "2026-12-02T10:00:00.000Z",
  });
  assert.equal(secondRun.changed, false);
  const second = rebindCareerGapAnalysisContext(
    first,
    "g1",
    targetProfile(),
    secondRun.calibration,
  );
  assert.equal(second, first);
  assert.equal(
    isCareerGapAnalysisCurrent(second, "g1", targetProfile(), secondRun.calibration),
    true,
  );
});

test("复评写校准并重算 Gap 后，任务中心判断同样为有 Gap", () => {
  const calibration = backfilled().calibration as {
    abilityAssessments: Array<{ competencyId: string; level: string }>;
  };
  for (const item of calibration.abilityAssessments) {
    if (item.competencyId === "product-planning") item.level = "Lv2";
  }
  const recalculated = buildDeterministicCareerGapAnalysis({
    userProfile: profile(),
    selectedCareerGoal: goal(),
    targetRoleProfile: targetProfile(),
    calibration: calibration as never,
  });
  assert.equal(
    isCareerGapAnalysisCurrent(
      recalculated,
      "g1",
      targetProfile(),
      calibration as never,
    ),
    true,
  );
  assert.equal(
    recalculated.abilityGaps.find((item) => item.competencyId === "product-planning")
      ?.currentLevel,
    "Lv2",
  );
});

test("旧页面保存过期 Gap 时，服务端重绑版本而不是让任务中心判无 Gap", () => {
  const calibration = backfilled().calibration;
  const rebound = rebindCareerGapAnalysisContext(
    legacyGap(),
    "g1",
    targetProfile(),
    calibration,
  );
  const server = {
    userProfile: profile(),
    selectedCareerGoal: goal(),
    resumeProfileDraft: null,
    careerProfileCalibration: calibration,
    careerGapAnalysis: rebound,
    growthRoadmap: roadmap(),
    completedCapabilities: [],
    dailyTasks: [],
    abilityProgress: [],
    taskHistory: [],
    learningPreference: null,
    growthRecord: null,
    careerAssets: [],
    careerCoachConversation: null,
    targetRoleProfiles: [targetProfile()],
    reassessment: undefined,
  };
  const staleClient = {
    ...server,
    careerProfileCalibration: null,
    careerGapAnalysis: legacyGap(),
  };
  const merged = mergeServerOwnedWorkspaceFields(
    server as never,
    staleClient as never,
  ) as { careerGapAnalysis: ReturnType<typeof legacyGap> };
  assert.equal(
    isCareerGapAnalysisCurrent(
      merged.careerGapAnalysis,
      "g1",
      targetProfile(),
      calibration,
    ),
    true,
  );
  assert.equal(merged.careerGapAnalysis.overallGapScore, legacyGap().overallGapScore);
});

test("重新绑定使用同一份校准输入生成 context", () => {
  const calibration = backfilled().calibration;
  const context = createCareerGapAnalysisContext(targetProfile(), calibration);
  const rebound = rebindCareerGapAnalysisContext(
    legacyGap(),
    "g1",
    targetProfile(),
    calibration,
  );
  assert.deepEqual(rebound.analysisContext, context);
});
