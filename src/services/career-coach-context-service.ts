import { buildAbilityProfile } from "@/services/ability-profile-service";
import type { CareerGapAnalysis } from "@/types/career-analysis";
import type { CareerAsset } from "@/types/career-asset";
import type { CareerCoachContext } from "@/types/career-coach";
import type { CareerGoal } from "@/types/career-goal";
import type { DailyTask } from "@/types/daily-task";
import type { GrowthRoadmap } from "@/types/growth-roadmap";
import type { GrowthRecord, TaskHistoryEntry } from "@/types/task-agent";
import type { UserProfile } from "@/types/user-profile";

export function buildCareerCoachContext({
  userProfile,
  targetRole,
  gapAnalysis,
  roadmap,
  currentTasks,
  taskHistory,
  growthRecord,
  careerAssets,
}: {
  userProfile: UserProfile;
  targetRole: CareerGoal;
  gapAnalysis: CareerGapAnalysis;
  roadmap: GrowthRoadmap;
  currentTasks: DailyTask[];
  taskHistory: TaskHistoryEntry[];
  growthRecord: GrowthRecord;
  careerAssets: CareerAsset[];
}): CareerCoachContext {
  if (
    targetRole.profileId !== userProfile.id ||
    gapAnalysis.goalId !== targetRole.goalId ||
    roadmap.goalId !== targetRole.goalId ||
    growthRecord.profileId !== userProfile.id ||
    growthRecord.goalId !== targetRole.goalId
  ) {
    throw new Error("Career Coach Context 中的画像、目标与成长数据不一致。");
  }

  const currentStage = roadmap.stages.find(
    (stage) => stage.stageId === roadmap.currentStage,
  ) ?? roadmap.completedStages.at(-1);
  if (!currentStage) {
    throw new Error(`未找到当前成长阶段：${roadmap.currentStage}`);
  }

  return {
    profileId: userProfile.id,
    goalId: targetRole.goalId,
    userProfile,
    targetRole,
    targetDuration: {
      days: roadmap.targetDurationDays,
      intensity: roadmap.intensity,
      assessment: roadmap.durationAssessment.riskMessage,
    },
    abilityProfile: buildAbilityProfile(
      userProfile,
      targetRole,
      growthRecord,
      gapAnalysis,
    ),
    gapAnalysis,
    roadmap,
    currentStage,
    currentTasks: currentTasks.filter(
      (task) =>
        task.profileId === userProfile.id && task.goalId === targetRole.goalId,
    ),
    taskHistory: taskHistory
      .filter(
        (entry) =>
          entry.profileId === userProfile.id && entry.goalId === targetRole.goalId,
      )
      .slice(-12),
    growthRecord: {
      ...growthRecord,
      abilityChanges: growthRecord.abilityChanges.slice(-12),
      stageTransitions: growthRecord.stageTransitions.slice(-8),
    },
    careerAssets: careerAssets
      .filter(
        (asset) =>
          asset.profileId === userProfile.id && asset.goalId === targetRole.goalId,
      )
      .slice(-12),
    generatedAt: new Date().toISOString(),
  };
}
