import type { CareerGapAnalysis } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type { DailyTask, LearningMode } from "@/types/daily-task";
import type { GrowthRoadmap } from "@/types/growth-roadmap";
import type {
  GrowthRecord,
  LearningPreference,
  TaskAgentContext,
  TaskHistoryEntry,
} from "@/types/task-agent";
import type { UserProfile } from "@/types/user-profile";

const emptyModeScores: Record<LearningMode, number> = {
  qa: 0,
  "case-study": 0,
  "hands-on": 0,
};

export function createLearningPreference(
  profileId: string,
  goalId: string,
): LearningPreference {
  return {
    profileId,
    goalId,
    preferredModes: [],
    modeScores: { ...emptyModeScores },
    replacementHistory: [],
    lastAdjustmentReason: null,
    updatedAt: new Date().toISOString(),
  };
}

export function createGrowthRecord(
  profileId: string,
  goalId: string,
): GrowthRecord {
  return {
    profileId,
    goalId,
    completedTaskCount: 0,
    abilityChanges: [],
    stageTransitions: [],
    lastStrategyAdjustment: null,
    updatedAt: new Date().toISOString(),
  };
}

export function getScopedLearningPreference(
  preference: LearningPreference | null,
  profileId: string,
  goalId: string,
): LearningPreference {
  return preference?.profileId === profileId && preference.goalId === goalId
    ? preference
    : createLearningPreference(profileId, goalId);
}

export function getScopedGrowthRecord(
  record: GrowthRecord | null,
  profileId: string,
  goalId: string,
): GrowthRecord {
  return record?.profileId === profileId && record.goalId === goalId
    ? record
    : createGrowthRecord(profileId, goalId);
}

export function getScopedTaskHistory(
  history: TaskHistoryEntry[],
  profileId: string,
  goalId: string,
): TaskHistoryEntry[] {
  return history.filter(
    (entry) => entry.profileId === profileId && entry.goalId === goalId,
  );
}

export function buildTaskAgentContext({
  userProfile,
  careerGoal,
  careerGapAnalysis,
  growthRoadmap,
  activeTasks,
  taskHistory,
  learningPreference,
  growthRecord,
}: {
  userProfile: UserProfile;
  careerGoal: CareerGoal;
  careerGapAnalysis: CareerGapAnalysis;
  growthRoadmap: GrowthRoadmap;
  activeTasks: DailyTask[];
  taskHistory: TaskHistoryEntry[];
  learningPreference: LearningPreference;
  growthRecord: GrowthRecord;
}): TaskAgentContext {
  if (
    careerGoal.profileId !== userProfile.id ||
    careerGapAnalysis.goalId !== careerGoal.goalId ||
    growthRoadmap.goalId !== careerGoal.goalId
  ) {
    throw new Error("Task Agent 上下文中的画像、目标、Gap 与路线不一致。");
  }

  const currentStage = growthRoadmap.stages.find(
    (stage) => stage.stageId === growthRoadmap.currentStage,
  );
  if (!currentStage) {
    throw new Error(`未找到当前成长阶段：${growthRoadmap.currentStage}`);
  }

  return {
    userProfile,
    careerGoal,
    careerGapAnalysis,
    growthRoadmap,
    currentStage,
    activeTasks,
    taskHistory,
    learningPreference,
    growthRecord,
  };
}

export function updateLearningPreference(
  preference: LearningPreference,
  mode: LearningMode,
  reason: string,
): LearningPreference {
  const modeScores = {
    ...preference.modeScores,
    [mode]: preference.modeScores[mode] + 1,
  };
  const preferredModes = (Object.entries(modeScores) as Array<
    [LearningMode, number]
  >)
    .filter(([, score]) => score > 0)
    .sort((left, right) => right[1] - left[1])
    .map(([learningMode]) => learningMode);

  return {
    ...preference,
    preferredModes,
    modeScores,
    lastAdjustmentReason: reason,
    updatedAt: new Date().toISOString(),
  };
}

export function recordReplacementPreference(
  preference: LearningPreference,
  task: DailyTask,
  reason: string,
  requestedLearningMode: LearningMode,
): LearningPreference {
  const updatedPreference = updateLearningPreference(
    preference,
    requestedLearningMode,
    `将“${task.title}”更换为更适合的学习方式：${reason}`,
  );

  return {
    ...updatedPreference,
    replacementHistory: [
      ...preference.replacementHistory,
      {
        taskId: task.taskId,
        originalTaskTitle: task.title,
        reason,
        requestedLearningMode,
        createdAt: new Date().toISOString(),
      },
    ],
  };
}

/** 一键换任务只记录行为，不推断原因或学习偏好，留给职业教练后续追问。 */
export function recordReplacementBehavior(
  preference: LearningPreference,
  task: DailyTask,
): LearningPreference {
  return {
    ...preference,
    replacementHistory: [
      ...preference.replacementHistory,
      {
        taskId: task.taskId,
        originalTaskTitle: task.title,
        reason: "用户直接更换任务，原因待职业教练后续追问",
        requestedLearningMode: null,
        createdAt: new Date().toISOString(),
      },
    ],
    lastAdjustmentReason: null,
    updatedAt: new Date().toISOString(),
  };
}
