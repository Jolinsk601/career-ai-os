import type { AbilityTag } from "@/types/ability";
import type {
  CompletedCapability,
  GrowthRoadmap,
  RoadmapAdjustmentPolicy,
  RoadmapStage,
  RoadmapVersionArchive,
} from "@/types/growth-roadmap";

const DAY_MS = 24 * 60 * 60 * 1000;

function uniqueCapabilities(
  capabilities: readonly CompletedCapability[],
): CompletedCapability[] {
  const byId = new Map<string, CompletedCapability>();
  for (const capability of capabilities) {
    const previous = byId.get(capability.competencyId);
    if (!previous || previous.level < capability.level) {
      byId.set(capability.competencyId, capability);
    }
  }
  return [...byId.values()];
}

export function getRoadmapCompletionProgress(roadmap: GrowthRoadmap): number {
  const total = roadmap.completedStages.length + roadmap.stages.length;
  return total === 0
    ? 100
    : Math.round((roadmap.completedStages.length / total) * 100);
}

export function getRecentRoadmapAdjustmentCount(
  roadmap: GrowthRoadmap,
  policy: RoadmapAdjustmentPolicy = roadmap.adjustmentPolicy,
  now = new Date(),
): number {
  const since = now.getTime() - policy.windowDays * DAY_MS;
  return roadmap.adjustments.filter((item) => {
    const adjustedAt = Date.parse(item.adjustedAt);
    return Number.isFinite(adjustedAt) && adjustedAt >= since;
  }).length;
}

export function shouldWarnAboutRoadmapAdjustment(
  roadmap: GrowthRoadmap,
  policy: RoadmapAdjustmentPolicy = roadmap.adjustmentPolicy,
  now = new Date(),
): boolean {
  return (
    roadmap.roadmapStatus === "executing" &&
    getRecentRoadmapAdjustmentCount(roadmap, policy, now) >=
      policy.maxAdjustments
  );
}

export function startRoadmapExecution(
  roadmap: GrowthRoadmap,
  now = new Date(),
): GrowthRoadmap {
  if (roadmap.roadmapStatus !== "planning") return roadmap;
  return {
    ...roadmap,
    roadmapStatus: "executing",
    statusChangedAt: now.toISOString(),
  };
}

export function beginRoadmapAdjustment(
  roadmap: GrowthRoadmap,
  now = new Date(),
): GrowthRoadmap {
  if (roadmap.roadmapStatus !== "executing") return roadmap;
  return {
    ...roadmap,
    roadmapStatus: "adjusting",
    statusChangedAt: now.toISOString(),
  };
}

export function cancelRoadmapAdjustment(
  roadmap: GrowthRoadmap,
  now = new Date(),
): GrowthRoadmap {
  if (roadmap.roadmapStatus !== "adjusting") return roadmap;
  return {
    ...roadmap,
    roadmapStatus: "executing",
    statusChangedAt: now.toISOString(),
  };
}

function archiveRoadmap(
  roadmap: GrowthRoadmap,
  adjustmentReason: string,
  archivedAt: string,
): RoadmapVersionArchive {
  return {
    version: roadmap.roadmapVersion,
    completionProgress: getRoadmapCompletionProgress(roadmap),
    adjustmentReason,
    archivedAt,
    duration: structuredClone(roadmap.duration),
    currentStage: roadmap.currentStage,
    stages: structuredClone(roadmap.stages),
    completedStages: structuredClone(roadmap.completedStages),
    verificationItems: structuredClone(roadmap.verificationItems),
    createdAt: roadmap.createdAt,
  };
}

export function confirmRoadmapAdjustment(
  current: GrowthRoadmap,
  draft: GrowthRoadmap,
  adjustmentReason: string,
  now = new Date(),
): GrowthRoadmap {
  if (current.roadmapStatus !== "adjusting") {
    throw new Error("只有 adjusting 状态可以确认新路线。");
  }
  if (current.goalId !== draft.goalId) {
    throw new Error("调整路线必须沿用同一个 goalId。");
  }
  const adjustedAt = now.toISOString();
  const nextVersion = current.roadmapVersion + 1;
  const stages = draft.stages.map((stage, index): RoadmapStage => {
    const stageId = `${current.goalId}-v${nextVersion}-stage-${index + 1}`;
    return {
      ...stage,
      stageId,
      status: index === 0 ? "active" : "pending",
    };
  });
  const completionProgress = getRoadmapCompletionProgress(current);
  return {
    ...draft,
    schemaVersion: "v1.2-cycle-management",
    roadmapVersion: nextVersion,
    goalId: current.goalId,
    roadmapStatus: "executing",
    currentStage: stages[0]?.stageId ?? "",
    stages,
    completedStages: structuredClone(current.completedStages),
    completedStageIds: current.completedStages.map((stage) => stage.stageId),
    completedCapabilities: uniqueCapabilities([
      ...current.completedCapabilities,
      ...draft.completedCapabilities,
    ]),
    adjustmentPolicy: { ...current.adjustmentPolicy },
    adjustments: [
      ...current.adjustments,
      {
        adjustmentId: `${current.goalId}-adjustment-${nextVersion}-${now.getTime()}`,
        fromVersion: current.roadmapVersion,
        toVersion: nextVersion,
        adjustedAt,
        adjustmentReason,
        completionProgress,
        previousDurationDays: current.duration.selectedDays,
        nextDurationDays: draft.duration.selectedDays,
      },
    ],
    versionHistory: [
      ...current.versionHistory,
      archiveRoadmap(current, adjustmentReason, adjustedAt),
    ],
    statusChangedAt: adjustedAt,
    completedAt: null,
    completionReason: null,
  };
}

export function acceptCurrentRoadmapStage(
  roadmap: GrowthRoadmap,
  abilityTags: readonly AbilityTag[],
  acceptanceResult: string,
  now = new Date(),
): GrowthRoadmap {
  if (roadmap.roadmapStatus !== "executing") return roadmap;
  const current = roadmap.stages.find(
    (stage) => stage.stageId === roadmap.currentStage,
  );
  if (!current) return roadmap;
  const completedAt = now.toISOString();
  const abilityById = new Map(
    abilityTags.flatMap((ability) =>
      ability.competencyId ? [[ability.competencyId, ability] as const] : [],
    ),
  );
  const completedCapabilities = current.relatedCompetencies.flatMap(
    (competencyId, index): CompletedCapability[] => {
      const ability = abilityById.get(competencyId);
      if (!ability || ability.level === 0) return [];
      return [{
        competencyId,
        competencyName: current.requiredAbilities[index] ?? ability.name,
        level: `Lv${ability.level}`,
        completedAt,
        acceptanceResult,
      }];
    },
  );
  const completedStage: RoadmapStage = { ...current, status: "completed" };
  const stages = roadmap.stages
    .filter((stage) => stage.stageId !== current.stageId)
    .map((stage, index) => ({
      ...stage,
      status: index === 0 ? "active" as const : "pending" as const,
    }));
  const isCompleted = stages.length === 0;
  return {
    ...roadmap,
    roadmapStatus: isCompleted ? "completed" : "executing",
    currentStage: stages[0]?.stageId ?? current.stageId,
    stages,
    completedStages: [...roadmap.completedStages, completedStage],
    completedStageIds: [...roadmap.completedStageIds, current.stageId],
    completedCapabilities: uniqueCapabilities([
      ...roadmap.completedCapabilities,
      ...completedCapabilities,
    ]),
    statusChangedAt: completedAt,
    completedAt: isCompleted ? completedAt : null,
    completionReason: isCompleted ? "all-stages-accepted" : null,
  };
}

export function endRoadmapEarly(
  roadmap: GrowthRoadmap,
  now = new Date(),
): GrowthRoadmap {
  if (roadmap.roadmapStatus !== "executing") return roadmap;
  const completedAt = now.toISOString();
  return {
    ...roadmap,
    roadmapStatus: "completed",
    statusChangedAt: completedAt,
    completedAt,
    completionReason: "user-ended-early",
  };
}
