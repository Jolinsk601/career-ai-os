import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

import type { CareerWorkspaceSnapshot } from "@/types/user-data";

type ClientFieldsModule = typeof import("@/lib/workspace-client-fields");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const {
  workspacePayloadForPut,
  reassessmentWorkspaceSyncKey,
  resolveDisplayedAbilityTags,
  applyMergedAbilityLevels,
} = (await jiti.import(
  "@/lib/workspace-client-fields.ts",
)) as ClientFieldsModule;

const NOW = "2026-11-30T12:00:00.000Z";

function profileWithTag(level: number) {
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

function calibrationWithLevel(level: string) {
  return {
    calculationVersion: "v1.0-competency-engine",
    profileId: "p1",
    goalId: "g1",
    calibratedProfile: profileWithTag(1),
    currentAbilityTags: [],
    experienceFacts: [],
    abilityAssessments: [
      {
        competencyId: "product-planning",
        competency: "产品规划能力",
        assessmentStatus: "assessed",
        level,
        confidence: 0.7,
        reasoning: "复评",
        dimensionAssessments: [],
        evidence: [],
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
    analyzedAt: NOW,
  } as never;
}

function snapshot(
  overrides: Partial<CareerWorkspaceSnapshot> = {},
): CareerWorkspaceSnapshot {
  return {
    userProfile: null,
    selectedCareerGoal: null,
    resumeProfileDraft: null,
    careerProfileCalibration: null,
    careerGapAnalysis: { overallGapScore: 0.43 },
    growthRoadmap: null,
    completedCapabilities: [],
    dailyTasks: [],
    abilityProgress: [],
    taskHistory: [],
    learningPreference: null,
    growthRecord: null,
    careerAssets: [],
    careerCoachConversation: null,
    targetRoleProfiles: [],
    ...overrides,
  } as CareerWorkspaceSnapshot;
}

test("PUT 快照去掉 reassessment，其它字段保留", () => {
  const payload = workspacePayloadForPut(
    snapshot({
      reassessment: {
        runs: [
          {
            runId: "run-secret",
            trigger: "auto",
            stageId: "stage-1",
            stageTitle: "阶段 1",
            status: "completed",
            startedAt: "2026-11-30T00:00:00.000Z",
            completedAt: "2026-11-30T00:00:01.000Z",
            results: [],
            insufficientReasons: [],
            gapRecalculated: true,
          },
        ],
        lastManualAt: null,
        lastAutoRunAt: "2026-11-30T00:00:01.000Z",
        lastAutoRunStageId: "stage-1",
        reminderDismissedStageId: null,
        reminderDismissedAt: null,
        running: null,
      },
    }),
  );

  assert.equal("reassessment" in payload, false);
  assert.equal(JSON.stringify(payload).includes("reassessment"), false);
  assert.equal(JSON.stringify(payload).includes("run-secret"), false);
  assert.equal(JSON.stringify(payload).includes("stage-1"), false);
  assert.equal(payload.careerGapAnalysis?.overallGapScore, 0.43);
  assert.deepEqual(payload.dailyTasks, []);
});

test("本来就没有 reassessment 的快照保持原样", () => {
  const payload = workspacePayloadForPut(snapshot({ reassessment: undefined }));
  assert.equal("reassessment" in payload, false);
  assert.equal(payload.dailyTasks.length, 0);
});

test("复评指纹：没有 lastResult 且没有 lastAutoRunAt 时不刷新", () => {
  assert.equal(
    reassessmentWorkspaceSyncKey({
      lastResult: null,
      auto: { lastAutoRunAt: null },
    }),
    null,
  );
});

test("复评指纹：lastResult 或 lastAutoRunAt 变化即视为新结果", () => {
  const first = reassessmentWorkspaceSyncKey({
    lastResult: { runId: "run-1" },
    auto: { lastAutoRunAt: null },
  });
  const auto = reassessmentWorkspaceSyncKey({
    lastResult: { runId: "run-1" },
    auto: { lastAutoRunAt: "2026-11-30T01:00:00.000Z" },
  });
  const nextRun = reassessmentWorkspaceSyncKey({
    lastResult: { runId: "run-2" },
    auto: { lastAutoRunAt: "2026-11-30T01:00:00.000Z" },
  });
  assert.equal(first, "run-1|");
  assert.notEqual(first, auto);
  assert.notEqual(auto, nextRun);
});

test("复评后首页标签与校准一致：画像 2、校准 Lv3 时展示 3", () => {
  const tags = resolveDisplayedAbilityTags(
    profileWithTag(2),
    calibrationWithLevel("Lv3"),
  );
  assert.equal(tags[0]?.name, "产品规划能力");
  assert.equal(tags[0]?.level, 3);
});

test("画像已高于校准时不降级", () => {
  const tags = resolveDisplayedAbilityTags(
    profileWithTag(3),
    calibrationWithLevel("Lv2"),
  );
  assert.equal(tags[0]?.level, 3);
});

test("保存带回合并字段后展示更新：合并后画像从 2 抬到 3", () => {
  const merged = applyMergedAbilityLevels(
    profileWithTag(2),
    calibrationWithLevel("Lv3"),
  );
  assert.equal(merged?.abilityTags[0]?.level, 3);
  const tags = resolveDisplayedAbilityTags(merged!, calibrationWithLevel("Lv3"));
  assert.equal(tags[0]?.level, 3);
});
