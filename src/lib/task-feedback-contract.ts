import {
  isDailyTask,
  isTaskAgentContext,
} from "@/lib/daily-task-contract";
import { TASK_ATTACHMENT_LIMITS } from "@/lib/task-attachment";
import type {
  DailyTask,
  TaskFeedback,
  TaskFeedbackAnalysis,
} from "@/types/daily-task";
import type { TaskAgentContext } from "@/types/task-agent";

export interface TaskFeedbackAnalysisRequest {
  context: TaskAgentContext;
  task: DailyTask;
  feedback: TaskFeedback;
}

export interface TaskFeedbackAnalysisResponse {
  analysis: TaskFeedbackAnalysis;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFeedback(value: unknown): value is TaskFeedback {
  return (
    isRecord(value) &&
    Array.isArray(value.artifacts) &&
    value.artifacts.length > 0 &&
    value.artifacts.every(
      (artifact) =>
        isRecord(artifact) &&
        typeof artifact.artifactId === "string" &&
        (artifact.artifactType === "document" ||
          artifact.artifactType === "image" ||
          artifact.artifactType === "text" ||
          artifact.artifactType === "link") &&
        typeof artifact.name === "string" &&
        (artifact.mimeType === null || typeof artifact.mimeType === "string") &&
        (artifact.size === null || typeof artifact.size === "number") &&
        (artifact.content === null || typeof artifact.content === "string"),
    ) &&
    typeof value.submittedAt === "string"
  );
}

function isAnalysis(value: unknown): value is TaskFeedbackAnalysis {
  return (
    isRecord(value) &&
    typeof value.summary === "string" &&
    (value.completionAssessment === "completed" ||
      value.completionAssessment === "partial" ||
      value.completionAssessment === "not-completed") &&
    typeof value.completionEvaluation === "string" &&
    Array.isArray(value.difficulties) &&
    typeof value.understandingAssessment === "string" &&
    (value.masteryStatus === "mastered" ||
      value.masteryStatus === "developing" ||
      value.masteryStatus === "needs-support") &&
    Array.isArray(value.knowledgeSupplement) &&
    Array.isArray(value.abilityEvidence) &&
    typeof value.abilityChangeAssessment === "string" &&
    typeof value.strategyAdjustment === "string" &&
    typeof value.nextTaskSuggestion === "string" &&
    typeof value.stageReady === "boolean" &&
    (value.recommendedLearningMode === null ||
      value.recommendedLearningMode === "qa" ||
      value.recommendedLearningMode === "case-study" ||
      value.recommendedLearningMode === "hands-on") &&
    (value.source === "deepseek" || value.source === "mock") &&
    typeof value.analyzedAt === "string"
  );
}

/** 一次任务提交最多 3 份产出；二进制单文件上限由上传接口校验。 */
export const MAX_TASK_ARTIFACTS = 3;

function isArtifactWithinLimits(artifact: TaskFeedback["artifacts"][number]): boolean {
  if (artifact.artifactType === "image") {
    return artifact.size === null || artifact.size <= 5 * 1024 * 1024;
  }
  if (artifact.artifactType === "document") {
    return artifact.size === null || artifact.size <= 10 * 1024 * 1024;
  }
  if (artifact.artifactType === "text") {
    const length = Array.from(artifact.content ?? "").length;
    // 用户拍板：任务文字回答 30–3000 字。图片/Word 的抽取文本不按这个限制。
    return length >= TASK_ATTACHMENT_LIMITS.minTextChars &&
      length <= TASK_ATTACHMENT_LIMITS.maxTextChars;
  }
  if (artifact.content) {
    return Array.from(artifact.content).length <= 20_000;
  }
  return true;
}

export function parseTaskFeedbackAnalysisRequest(
  value: unknown,
): TaskFeedbackAnalysisRequest | null {
  if (
    !isRecord(value) ||
    !isTaskAgentContext(value.context) ||
    !isDailyTask(value.task) ||
    !isFeedback(value.feedback)
  ) {
    return null;
  }
  if (
    value.feedback.artifacts.length > MAX_TASK_ARTIFACTS ||
    !value.feedback.artifacts.every(isArtifactWithinLimits)
  ) {
    return null;
  }
  return {
    context: value.context,
    task: value.task as DailyTask,
    feedback: value.feedback,
  };
}

export function parseTaskFeedbackAnalysisResponse(
  value: unknown,
): TaskFeedbackAnalysisResponse | null {
  return isRecord(value) && isAnalysis(value.analysis)
    ? { analysis: value.analysis }
    : null;
}
