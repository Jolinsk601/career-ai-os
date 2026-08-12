import type { CareerAsset, CareerAssetType } from "@/types/career-asset";
import type {
  DailyTask,
  TaskFeedback,
  TaskFeedbackAnalysis,
} from "@/types/daily-task";

function inferAssetType(task: DailyTask): CareerAssetType {
  const taskText = `${task.title} ${task.description} ${task.practiceOutput}`;

  if (/面试/.test(taskText)) return "interview";
  if (/作品集|可展示/.test(taskText)) return "portfolio";
  if (/案例|拆解|PRD/.test(taskText)) return "case";
  if (/项目|原型/.test(taskText)) return "project";
  return "document";
}

function getAssetContent(feedback: TaskFeedback): string {
  return feedback.artifacts
    .map((artifact) =>
      artifact.content
        ? `${artifact.name}：${artifact.content}`
        : `已提交${artifact.artifactType === "image" ? "图片" : "文件"}：${artifact.name}`,
    )
    .join("\n\n")
    .trim();
}

/**
 * 只把 Task Evaluation 认定为已掌握的成果沉淀为资产。
 * 当前使用透明门槛，不引入额外 Asset Agent 或作品评分算法。
 */
export function createCareerAssetFromTask(
  task: DailyTask,
  feedback: TaskFeedback,
  analysis: TaskFeedbackAnalysis,
): CareerAsset | null {
  if (
    analysis.completionAssessment !== "completed" ||
    analysis.masteryStatus !== "mastered" ||
    feedback.artifacts.length === 0
  ) {
    return null;
  }

  const submittedLink =
    feedback.artifacts.find((artifact) => artifact.artifactType === "link")
      ?.content ?? null;
  const fileUrl =
    submittedLink && /^https?:\/\//i.test(submittedLink)
      ? submittedLink
      : null;

  return {
    assetId: `task-asset-${task.taskId}`,
    profileId: task.profileId,
    goalId: task.goalId,
    sourceTaskId: task.taskId,
    assetType: inferAssetType(task),
    title: task.title,
    description: `${analysis.completionEvaluation} ${analysis.abilityChangeAssessment}`,
    content: getAssetContent(feedback),
    fileUrl,
    relatedAbilities: [...new Set(task.relatedAbilities)],
    showcaseReady: true,
    source: "task-evaluation",
    createdTime: analysis.analyzedAt,
  };
}
