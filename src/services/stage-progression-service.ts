import type { GrowthRoadmap, GrowthRoadmapStage } from "@/types/growth-roadmap";
import type { StageTransition, TaskAgentContext } from "@/types/task-agent";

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

export function hasStageAbilityEvidence(context: TaskAgentContext): boolean {
  if (context.currentStage.requiredAbilities.length === 0) return false;
  const abilityByName = new Map(
    context.userProfile.abilityTags.map((ability) => [
      ability.name.toLocaleLowerCase(),
      ability,
    ]),
  );
  return context.currentStage.requiredAbilities.every((abilityName) => {
    const ability = abilityByName.get(abilityName.toLocaleLowerCase());
    return Boolean(
      ability &&
      ability.level >= 3 &&
      ability.confidence >= 0.65 &&
      ability.evidence.length > 0,
    );
  });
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
