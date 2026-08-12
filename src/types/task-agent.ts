import type { AbilityProgress } from "./ability-progress";
import type { CareerGapAnalysis } from "./career-analysis";
import type { CareerGoal } from "./career-goal";
import type {
  DailyTask,
  LearningMode,
  TaskGenerationMode,
  TaskGenerationSource,
} from "./daily-task";
import type { GrowthRoadmap, GrowthRoadmapStage } from "./growth-roadmap";
import type { UserProfile } from "./user-profile";

export type TaskHistoryEvent = "completed" | "feedback" | "replaced";

export interface TaskHistoryEntry {
  historyId: string;
  profileId: string;
  goalId: string;
  stageId: string;
  event: TaskHistoryEvent;
  task: DailyTask;
  replacementReason: string | null;
  requestedLearningMode: LearningMode | null;
  recordedAt: string;
}

export interface TaskReplacementPreference {
  taskId: string;
  originalTaskTitle: string;
  reason: string;
  requestedLearningMode: LearningMode | null;
  createdAt: string;
}

export interface LearningPreference {
  profileId: string;
  goalId: string;
  preferredModes: LearningMode[];
  modeScores: Record<LearningMode, number>;
  replacementHistory: TaskReplacementPreference[];
  lastAdjustmentReason: string | null;
  updatedAt: string;
}

export interface StageTransition {
  fromStageId: string;
  toStageId: string;
  reason: "milestone-confirmed" | "user-confirmed-skip";
  createdAt: string;
}

export interface GrowthRecord {
  profileId: string;
  goalId: string;
  completedTaskCount: number;
  abilityChanges: AbilityProgress[];
  stageTransitions: StageTransition[];
  lastStrategyAdjustment: string | null;
  updatedAt: string;
}

/** Daily Task Agent 每次生成或分析时读取的完整、同目标上下文。 */
export interface TaskAgentContext {
  userProfile: UserProfile;
  careerGoal: CareerGoal;
  careerGapAnalysis: CareerGapAnalysis;
  growthRoadmap: GrowthRoadmap;
  currentStage: GrowthRoadmapStage;
  activeTasks: DailyTask[];
  taskHistory: TaskHistoryEntry[];
  learningPreference: LearningPreference;
  growthRecord: GrowthRecord;
}

export interface TaskGenerationOptions {
  mode: TaskGenerationMode;
  count: number;
  replacingTask: DailyTask | null;
  replacementReason: string | null;
  requestedLearningMode: LearningMode | null;
}

export interface DailyTaskGenerationResult {
  tasks: DailyTask[];
  source: TaskGenerationSource;
}
