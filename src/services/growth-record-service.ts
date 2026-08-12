import type { AbilityProgress } from "@/types/ability-progress";
import type { TaskFeedbackAnalysis } from "@/types/daily-task";
import type { GrowthRecord, StageTransition } from "@/types/task-agent";

export function recordTaskGrowth(
  record: GrowthRecord,
  progresses: readonly AbilityProgress[],
  analysis: TaskFeedbackAnalysis,
  completedNow: boolean,
): GrowthRecord {
  return {
    ...record,
    completedTaskCount:
      record.completedTaskCount + (completedNow ? 1 : 0),
    abilityChanges: [...record.abilityChanges, ...progresses],
    lastStrategyAdjustment: analysis.strategyAdjustment,
    updatedAt: new Date().toISOString(),
  };
}

export function recordStageTransition(
  record: GrowthRecord,
  transition: StageTransition,
): GrowthRecord {
  return {
    ...record,
    stageTransitions: [...record.stageTransitions, transition],
    updatedAt: transition.createdAt,
  };
}
