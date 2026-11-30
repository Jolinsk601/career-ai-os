import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type MergeModule = typeof import("@/lib/workspace-server-fields");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { mergeServerOwnedWorkspaceFields, mergeCalibrationLevels } = (await jiti.import(
  "@/lib/workspace-server-fields.ts",
)) as MergeModule;

const NOW = "2026-11-30T12:00:00.000Z";

function profile(level: number) {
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
      {
        id: "a1",
        competencyId: "product-planning",
        name: "产品规划能力",
        category: "domain",
        level,
        source: "assessment",
        confidence: 0.6,
        evidence: [],
      },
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
    updatedAt: NOW,
  } as never;
}

function calibration(level: string, analyzedAt = NOW) {
  return {
    calculationVersion: "v1.0-competency-engine",
    profileId: "p1",
    goalId: "g1",
    capabilityAssessmentVersion: 1,
    calibratedProfile: profile(1),
    currentAbilityTags: [],
    experienceFacts: [],
    abilityAssessments: [
      {
        competencyId: "product-planning",
        competency: "产品规划能力",
        assessmentStatus: "assessed",
        level,
        confidence: 0.7,
        reasoning: "证据",
        dimensionAssessments: [],
        evidence: [{ statement: "拆解了竞品版本", source: "resume" }],
      },
    ],
    strengths: [],
    abilityGaps: [],
    targetMatchScore: 0.5,
    matchReasons: [],
    source: "text",
    sourceLabel: "文本",
    rawResumeText: "",
    resumeSavedAt: NOW,
    analyzedAt,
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

function runWithEvidence(evidenceRefs: string[]) {
  return {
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
        rationale: "两个任务形成证据",
        confidence: 0.8,
        evidenceRefs,
      },
    ],
    insufficientReasons: [],
    gapRecalculated: true,
  };
}

function workspace(overrides: Record<string, unknown> = {}) {
  return {
    userProfile: profile(2),
    selectedCareerGoal: goal(),
    resumeProfileDraft: null,
    careerProfileCalibration: calibration("Lv2"),
    careerGapAnalysis: {
      goalId: "g1",
      abilityGaps: [
        {
          competencyId: "product-planning",
          currentLevel: "Lv2",
          targetLevel: "Lv2",
          gapLevel: "none",
          assessmentStatus: "assessed",
        },
      ],
      overallGapScore: 0,
      analyzedAt: NOW,
    },
    growthRoadmap: null,
    completedCapabilities: [],
    dailyTasks: [],
    abilityProgress: [],
    taskHistory: [],
    learningPreference: null,
    growthRecord: null,
    careerAssets: [],
    careerCoachConversation: null,
    targetRoleProfiles: [targetProfile()],
    reassessment: {
      runs: [runWithEvidence(["t1", "t2"])],
      lastManualAt: null,
      lastAutoRunAt: NOW,
      lastAutoRunStageId: "stage-1",
      reminderDismissedStageId: null,
      reminderDismissedAt: null,
      running: null,
    },
    ...overrides,
  } as never;
}

/** 客户端在自动复评之前缓存的旧快照：Lv1、没有 reassessment。 */
function staleClientSnapshot() {
  return workspace({
    userProfile: profile(1),
    careerProfileCalibration: calibration("Lv1", "2026-11-01T00:00:00.000Z"),
    careerGapAnalysis: {
      goalId: "g1",
      abilityGaps: [
        {
          competencyId: "product-planning",
          currentLevel: "Lv1",
          targetLevel: "Lv2",
          gapLevel: "small",
          assessmentStatus: "assessed",
        },
      ],
      overallGapScore: 0.5,
      analyzedAt: "2026-11-01T00:00:00.000Z",
    },
    reassessment: undefined,
  });
}

test("旧快照整份 PUT 不会回退等级，也不会丢掉复评状态", () => {
  const server = workspace();
  const merged = mergeServerOwnedWorkspaceFields(server, staleClientSnapshot());

  assert.equal(
    (merged.careerProfileCalibration as { abilityAssessments: Array<{ level: string }> })
      .abilityAssessments[0]!.level,
    "Lv2",
  );
  const state = merged.reassessment as {
    runs: unknown[];
    lastAutoRunStageId: string | null;
  };
  assert.equal(state.runs.length, 1);
  assert.equal(state.lastAutoRunStageId, "stage-1");
  const tags = (merged.userProfile as { abilityTags: Array<{ level: number }> })
    .abilityTags;
  assert.equal(tags[0]!.level, 2);
});

test("旧快照 PUT 后 Gap 按服务端等级重算，不保留旧数值", () => {
  const server = workspace();
  const merged = mergeServerOwnedWorkspaceFields(server, staleClientSnapshot());
  const gap = merged.careerGapAnalysis as {
    abilityGaps: Array<{ currentLevel: string | null }>;
    overallGapScore: number;
  };
  assert.equal(gap.abilityGaps[0]!.currentLevel, "Lv2");
  assert.equal(gap.overallGapScore, 0);
});

test("客户端不能伪造 reassessment：服务端没有记录时提交的记录被丢弃", () => {
  const server = workspace({ reassessment: undefined });
  const incoming = staleClientSnapshot();
  (incoming as { reassessment?: unknown }).reassessment = {
    runs: [runWithEvidence(["t9"])],
    lastAutoRunStageId: "stage-9",
  };
  const merged = mergeServerOwnedWorkspaceFields(server, incoming);
  const state = merged.reassessment as { runs: unknown[]; lastAutoRunStageId: string | null };
  assert.equal(state.runs.length, 0);
  assert.equal(state.lastAutoRunStageId, null);
});

test("没有历史工作区时按原样保存，只把 reassessment 归一化", () => {
  const incoming = staleClientSnapshot();
  const merged = mergeServerOwnedWorkspaceFields(null, incoming);
  assert.equal(
    (merged.careerProfileCalibration as { abilityAssessments: Array<{ level: string }> })
      .abilityAssessments[0]!.level,
    "Lv1",
  );
  assert.deepEqual((merged.reassessment as { runs: unknown[] }).runs, []);
});

test("校准等级只升不降；客户端缺的已评估能力用服务端补回", () => {
  const server = calibration("Lv3");
  const client = calibration("Lv2");
  (client as { abilityAssessments: unknown[] }).abilityAssessments.push({
    competencyId: "data-analysis",
    competency: "数据分析能力",
    assessmentStatus: "assessed",
    level: "Lv2",
    confidence: 0.5,
    reasoning: "",
    dimensionAssessments: [],
    evidence: [],
  });
  const { calibration: merged, levelChanged } = mergeCalibrationLevels(server, client);
  const levels = new Map(
    (merged as { abilityAssessments: Array<{ competencyId: string; level: string }> })
      .abilityAssessments.map((item) => [item.competencyId, item.level]),
  );
  assert.equal(levels.get("product-planning"), "Lv3");
  assert.equal(levels.get("data-analysis"), "Lv2");
  assert.equal(levelChanged, true);
});
