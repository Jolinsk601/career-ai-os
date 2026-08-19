import type {
  DailyTaskGenerationResult,
  TaskAgentContext,
  TaskGenerationOptions,
} from "@/types/task-agent";

export interface DailyTaskGenerationRequest {
  context: TaskAgentContext;
  options: TaskGenerationOptions;
}

export type DailyTaskGenerationResponse = DailyTaskGenerationResult;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isLearningMode(value: unknown): boolean {
  return value === "qa" || value === "case-study" || value === "hands-on";
}

export function isDailyTask(value: unknown): boolean {
  return (
    isRecord(value) &&
    (value.agentVersion === "v0.3.0-role-agnostic" ||
      value.agentVersion === "v0.2.2-product-sequence") &&
    isNonEmptyString(value.taskId) &&
    isNonEmptyString(value.profileId) &&
    isNonEmptyString(value.goalId) &&
    isNonEmptyString(value.stageId) &&
    isNonEmptyString(value.title) &&
    isNonEmptyString(value.description) &&
    (value.learningLevel === 0 ||
      value.learningLevel === 1 ||
      value.learningLevel === 2 ||
      value.learningLevel === 3 ||
      value.learningLevel === 4) &&
    isNonEmptyString(value.objective) &&
    isStringArray(value.learningContent) &&
    value.learningContent.length > 0 &&
    isNonEmptyString(value.practiceOutput) &&
    (value.taskType === "learning" ||
      value.taskType === "practice" ||
      value.taskType === "reflection") &&
    isLearningMode(value.learningMode) &&
    isStringArray(value.relatedAbilities) &&
    isStringArray(value.relatedGaps) &&
    isNonEmptyString(value.recommendationReason) &&
    isNonEmptyString(value.estimatedTime) &&
    isNonEmptyString(value.verification) &&
    (value.generationSource === "deepseek" || value.generationSource === "mock") &&
    (value.generationMode === "initial" ||
      value.generationMode === "more" ||
      value.generationMode === "replacement") &&
    isNonEmptyString(value.createdAt)
  );
}

export function isTaskAgentContext(value: unknown): value is TaskAgentContext {
  if (!isRecord(value)) return false;
  const profile = value.userProfile;
  const goal = value.careerGoal;
  const gap = value.careerGapAnalysis;
  const roadmap = value.growthRoadmap;
  const stage = value.currentStage;
  return (
    isRecord(profile) &&
    isNonEmptyString(profile.id) &&
    Array.isArray(profile.abilityTags) &&
    isRecord(goal) &&
    isNonEmptyString(goal.goalId) &&
    goal.profileId === profile.id &&
    isRecord(gap) &&
    gap.goalId === goal.goalId &&
    Array.isArray(gap.abilityGaps) &&
    isRecord(roadmap) &&
    roadmap.goalId === goal.goalId &&
    Array.isArray(roadmap.stages) &&
    isRecord(stage) &&
    isNonEmptyString(stage.stageId) &&
    roadmap.currentStage === stage.stageId &&
    Array.isArray(value.activeTasks) &&
    Array.isArray(value.taskHistory) &&
    isRecord(value.learningPreference) &&
    isRecord(value.growthRecord)
  );
}

function isOptions(value: unknown): value is TaskGenerationOptions {
  return (
    isRecord(value) &&
    (value.mode === "initial" ||
      value.mode === "more" ||
      value.mode === "replacement") &&
    typeof value.count === "number" &&
    value.count >= 1 &&
    value.count <= 3 &&
    (value.requestedLearningMode === null ||
      isLearningMode(value.requestedLearningMode)) &&
    (value.replacementReason === null ||
      typeof value.replacementReason === "string") &&
    (value.replacingTask === null || isDailyTask(value.replacingTask))
  );
}

export function parseDailyTaskGenerationRequest(
  value: unknown,
): DailyTaskGenerationRequest | null {
  if (
    !isRecord(value) ||
    !isTaskAgentContext(value.context) ||
    !isOptions(value.options)
  ) {
    return null;
  }
  return { context: value.context, options: value.options };
}

export function parseDailyTaskGenerationResponse(
  value: unknown,
): DailyTaskGenerationResponse | null {
  if (
    !isRecord(value) ||
    (value.source !== "deepseek" && value.source !== "mock") ||
    !Array.isArray(value.tasks) ||
    value.tasks.length === 0 ||
    !value.tasks.every(isDailyTask)
  ) {
    return null;
  }
  return {
    source: value.source,
    tasks: value.tasks as DailyTaskGenerationResult["tasks"],
  };
}
