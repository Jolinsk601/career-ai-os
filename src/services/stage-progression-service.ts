import type { GrowthRoadmap, GrowthRoadmapStage } from "@/types/growth-roadmap";
import type { TargetRoleProfile } from "@/types/jd-analysis";
import type { StageTransition, TaskAgentContext } from "@/types/task-agent";
import { competencyLevelToRank } from "@/utils/careerCompetency";

export interface StageProgressionDecision {
  canAdvance: boolean;
  nextStage: GrowthRoadmapStage | null;
  reason: string;
}

function getNextStage(
  context: TaskAgentContext,
): GrowthRoadmapStage | null {
  const currentIndex = context.growthRoadmap.stages.findIndex(
    (stage) => stage.stageId === context.currentStage.stageId,
  );
  return currentIndex >= 0
    ? context.growthRoadmap.stages[currentIndex + 1] ?? null
    : null;
}

export function evaluateStageProgression(
  context: TaskAgentContext,
): StageProgressionDecision {
  const nextStage = getNextStage(context);
  if (!nextStage) {
    return {
      canAdvance: false,
      nextStage: null,
      reason: "当前已经是成长路线最后阶段。",
    };
  }

  const currentTasks = context.activeTasks.filter(
    (task) => task.stageId === context.currentStage.stageId,
  );
  if (
    currentTasks.length === 0 ||
    currentTasks.some((task) => task.status !== "completed")
  ) {
    return {
      canAdvance: false,
      nextStage,
      reason: "当前阶段仍有未完成任务，将继续补充同阶段任务。",
    };
  }

  const hasMilestoneEvidence = currentTasks.some(
    (task) => task.feedbackAnalysis?.stageReady === true,
  );
  return {
    canAdvance: hasMilestoneEvidence,
    nextStage,
    reason: hasMilestoneEvidence
      ? `已完成当前阶段任务并形成“${context.currentStage.milestone}”相关证据。`
      : "任务已完成，但反馈证据还不足以确认达到阶段目标。",
  };
}

export function hasStageAbilityEvidence(
  context: TaskAgentContext,
  targetRoleProfile: TargetRoleProfile | null | undefined,
): boolean {
  const stageCompetencyIds = context.currentStage.relatedCompetencies;
  if (stageCompetencyIds.length === 0 || !targetRoleProfile) return false;

  const requirementById = new Map(
    targetRoleProfile.analysis.competencies.map((requirement) => [
      requirement.competencyId,
      requirement,
    ]),
  );
  const abilityById = new Map(
    context.userProfile.abilityTags.flatMap((ability) =>
      ability.competencyId
        ? [[ability.competencyId, ability] as const]
        : [],
    ),
  );

  let matchedRequirementCount = 0;
  for (const competencyId of stageCompetencyIds) {
    const requirement = requirementById.get(competencyId);
    if (!requirement) {
      console.warn(
        `[StageProgression] target role is missing competency requirement: ${competencyId}`,
      );
      continue;
    }
    matchedRequirementCount += 1;
    const ability = abilityById.get(competencyId);
    if (
      !ability ||
      ability.level < competencyLevelToRank(requirement.requiredLevel)
    ) {
      return false;
    }
  }

  // A stage with no target-role requirements that can be matched is not
  // considered complete; unknown IDs must not be silently treated as Lv0.
  return matchedRequirementCount > 0;
}

export function advanceGrowthRoadmap(
  roadmap: GrowthRoadmap,
  nextStage: GrowthRoadmapStage,
  reason: StageTransition["reason"],
): { roadmap: GrowthRoadmap; transition: StageTransition } {
  const createdAt = new Date().toISOString();
  return {
    roadmap: { ...roadmap, currentStage: nextStage.stageId },
    transition: {
      fromStageId: roadmap.currentStage,
      toStageId: nextStage.stageId,
      reason,
      createdAt,
    },
  };
}
