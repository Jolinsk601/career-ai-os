import type {
  DailyTask,
  TaskFeedback,
  TaskFeedbackAnalysis,
} from "@/types/daily-task";
import type { TaskAgentContext } from "@/types/task-agent";

export interface TaskFeedbackService {
  analyzeTaskFeedback(
    context: TaskAgentContext,
    task: DailyTask,
    feedback: TaskFeedback,
  ): Promise<TaskFeedbackAnalysis>;
}

function getArtifactText(feedback: TaskFeedback): string {
  return feedback.artifacts
    .map((artifact) => artifact.content ?? "")
    .filter(Boolean)
    .join("\n")
    .trim();
}

function understandingLabel(
  completionAssessment: TaskFeedbackAnalysis["completionAssessment"],
  evidenceText: string,
): string {
  if (completionAssessment === "completed" && evidenceText.length >= 80) {
    return "提交内容能解释关键概念并形成可检查产出，可继续通过同阶段进阶任务验证迁移能力。";
  }
  if (completionAssessment === "completed") {
    return "任务已完成，但当前理解证据较少，先记录为初步掌握并继续观察。";
  }
  if (completionAssessment === "partial") {
    return "已提交部分证据，尚需补充关键结论或可检查的产出内容。";
  }
  return "当前没有足够证据判断已经理解，应降低任务跨度或改变学习方式。";
}

/** DeepSeek 不可用时的透明 fallback，只根据可见证据做保守判断。 */
export class MockTaskFeedbackService implements TaskFeedbackService {
  async analyzeTaskFeedback(
    context: TaskAgentContext,
    task: DailyTask,
    feedback: TaskFeedback,
  ): Promise<TaskFeedbackAnalysis> {
    const evidenceText = getArtifactText(feedback);
    const hasInspectableEvidence = evidenceText.length >= 40;
    const hasFileEvidence = feedback.artifacts.some(
      (artifact) =>
        artifact.artifactType === "document" ||
        artifact.artifactType === "image",
    );
    const completionAssessment = hasInspectableEvidence
      ? "completed" as const
      : hasFileEvidence || feedback.artifacts.length > 0
        ? "partial" as const
        : "not-completed" as const;
    const difficulties =
      /不懂|不理解|卡住|困难|问题/.test(evidenceText)
        ? [evidenceText.slice(0, 180)]
        : [];
    const abilityEvidence = feedback.artifacts.map((artifact) =>
      artifact.content
        ? `${artifact.name}：${artifact.content.slice(0, 240)}`
        : `已提交${artifact.artifactType === "image" ? "图片" : "文档"}：${artifact.name}`,
    );
    const needsGuidance = completionAssessment !== "completed";
    const recommendedLearningMode = needsGuidance
      ? /概念|看不懂|不理解/.test(evidenceText)
        ? "qa" as const
        : "hands-on" as const
      : task.learningMode;
    const stageReady =
      completionAssessment === "completed" && evidenceText.length >= 80;
    const masteryStatus = stageReady
      ? "mastered" as const
      : completionAssessment === "not-completed"
        ? "needs-support" as const
        : "developing" as const;
    const abilityName =
      task.relatedAbilities[0] ?? context.currentStage.stageName;

    return {
      summary: `Task Feedback Agent 已检查“${task.title}”的 ${feedback.artifacts.length} 项提交证据。`,
      completionAssessment,
      completionEvaluation:
        completionAssessment === "completed"
          ? "提交内容覆盖了任务要求，可记录为已完成。"
          : completionAssessment === "partial"
            ? "已提交作品证据，但当前 Demo 无法完整读取二进制文件内容，暂记录为部分完成。"
            : "没有检测到可评估的任务证据，任务暂未完成。",
      difficulties,
      understandingAssessment: understandingLabel(
        completionAssessment,
        evidenceText,
      ),
      masteryStatus,
      knowledgeSupplement: task.learningContent.slice(0, 3),
      abilityEvidence,
      abilityChangeAssessment: stageReady
        ? `已形成“${abilityName}”的能力证据，可进入等级更新。`
        : `先增加“${abilityName}”的能力置信度，暂不提升等级。`,
      strategyAdjustment: needsGuidance
        ? `下一任务降低跨度，并优先使用${recommendedLearningMode === "qa" ? "问答教学" : "实践任务"}。`
        : `保持当前学习层级，围绕${abilityName}继续形成能力证据。`,
      nextTaskSuggestion: needsGuidance
        ? `继续完成一个更小的 L${task.learningLevel} ${abilityName}任务。`
        : `在当前阶段增加一个同为 L${task.learningLevel}、更接近${context.careerGoal.roleName}真实场景的任务。`,
      stageReady,
      recommendedLearningMode,
      source: "mock",
      analyzedAt: new Date().toISOString(),
    };
  }
}

export const mockTaskFeedbackService = new MockTaskFeedbackService();
