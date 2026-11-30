import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";
import type { GrowthRoadmap } from "@/types/growth-roadmap";

type SyncModule = typeof import("@/lib/growth-roadmap-sync");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const {
  resolveSynchronizedRoadmap,
  isRoadmapImmutableToAutoRegeneration,
} = (await jiti.import(
  "@/lib/growth-roadmap-sync.ts",
)) as SyncModule;

function roadmap(
  overrides: Partial<GrowthRoadmap> = {},
): GrowthRoadmap {
  return {
    schemaVersion: "v1.2-cycle-management",
    roadmapVersion: 1,
    goalId: "goal-1",
    targetRole: "AI产品经理",
    roadmapStatus: "planning",
    currentStage: "stage-1",
    currentDay: 1,
    duration: { mode: "standard", selectedDays: 90, estimatedRange: "21-32" },
    durationAssessment: {},
    stages: [],
    verificationItems: [],
    completedStages: [],
    completedStageIds: [],
    completedCapabilities: [],
    adjustments: [],
    versionHistory: [],
    adjustmentPolicy: {
      windowDays: 14,
      maxAdjustments: 2,
      warningCopy: "",
    },
    createdAt: "2026-11-01T00:00:00.000Z",
    statusChangedAt: "2026-11-01T00:00:00.000Z",
    completedAt: null,
    completionReason: null,
    ...overrides,
  } as unknown as GrowthRoadmap;
}

test("executing 路线不会被简历重算退回 planning（P0-1）", () => {
  const executing = roadmap({ roadmapStatus: "executing", statusChangedAt: "2026-11-20T00:00:00.000Z" });
  const regenerated = roadmap({
    roadmapStatus: "planning",
    createdAt: "2026-11-28T00:00:00.000Z",
  });
  const result = resolveSynchronizedRoadmap(executing, regenerated);
  assert.equal(result.preservedStatus, true);
  assert.equal(result.roadmap.roadmapStatus, "executing");
  assert.equal(result.roadmap.createdAt, executing.createdAt);
  assert.equal(result.roadmap.statusChangedAt, executing.statusChangedAt);
});

test("adjusting 与 completed 路线同样不被自动重算覆盖", () => {
  for (const status of ["adjusting", "completed"] as const) {
    const current = roadmap({ roadmapStatus: status });
    const result = resolveSynchronizedRoadmap(current, roadmap());
    assert.equal(result.preservedStatus, true);
    assert.equal(result.roadmap.roadmapStatus, status);
  }
});

test("planning 路线允许按新的 Gap 结果重建", () => {
  const planning = roadmap({ roadmapStatus: "planning" });
  const regenerated = roadmap({ createdAt: "2026-11-28T00:00:00.000Z" });
  const result = resolveSynchronizedRoadmap(planning, regenerated);
  assert.equal(result.preservedStatus, false);
  assert.equal(result.roadmap.createdAt, regenerated.createdAt);
});

test("换了目标岗位时不能沿用旧路线", () => {
  const executing = roadmap({ roadmapStatus: "executing" });
  const otherGoal = roadmap({ goalId: "goal-2" });
  const result = resolveSynchronizedRoadmap(executing, otherGoal);
  assert.equal(result.preservedStatus, false);
  assert.equal(result.roadmap.goalId, "goal-2");
});

test("没有历史路线时直接使用新路线", () => {
  const result = resolveSynchronizedRoadmap(null, roadmap());
  assert.equal(result.preservedStatus, false);
});

test("isRoadmapImmutableToAutoRegeneration 与状态保持一致", () => {
  assert.equal(isRoadmapImmutableToAutoRegeneration(null), false);
  assert.equal(isRoadmapImmutableToAutoRegeneration(roadmap()), false);
  assert.equal(
    isRoadmapImmutableToAutoRegeneration(roadmap({ roadmapStatus: "executing" })),
    true,
  );
});
