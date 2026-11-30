import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

import type { CareerWorkspaceSnapshot } from "@/types/user-data";

type ClientFieldsModule = typeof import("@/lib/workspace-client-fields");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { workspacePayloadForPut, reassessmentWorkspaceSyncKey } =
  (await jiti.import(
    "@/lib/workspace-client-fields.ts",
  )) as ClientFieldsModule;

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
