import type { DailyTask, TaskFeedback } from "@/types/daily-task";
import type { TaskAgentContext } from "@/types/task-agent";

/**
 * 任务评审的上下文裁剪（成本控制）。
 *
 * 背景：真实评审单次输入约 19k token，主要来自完整 Gap 分析、全量经历证据、
 * 全部历史记录和 2 万字的附件抽取文本。评审只需要「当前阶段 + 当前任务 +
 * 本阶段相关能力 + 用户本次产出」，其余可以裁掉。
 *
 * 约束：只影响送给模型的上下文，不改变任何确定性判定（等级、Gap、优先级）。
 */
export const TASK_FEEDBACK_PROMPT_LIMITS = {
  maxArtifacts: 3,
  maxArtifactChars: 4_000,
  maxTotalFeedbackChars: 8_000,
  maxGaps: 8,
  maxAbilities: 8,
  maxEvidencePerAbility: 2,
  maxHistory: 4,
  maxGrowthChanges: 4,
  maxFieldChars: 240,
} as const;

function clip(value: string, max: number = TASK_FEEDBACK_PROMPT_LIMITS.maxFieldChars): string {
  const text = value.trim();
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}

function clipArtifacts(feedback: TaskFeedback): Array<Record<string, unknown>> {
  let budget: number = TASK_FEEDBACK_PROMPT_LIMITS.maxTotalFeedbackChars;
  return feedback.artifacts
    .slice(0, TASK_FEEDBACK_PROMPT_LIMITS.maxArtifacts)
    .map((artifact) => {
      const raw = artifact.content ?? null;
      const allowed = Math.min(TASK_FEEDBACK_PROMPT_LIMITS.maxArtifactChars, budget);
      const suffix = "…（内容已截断）";
      let content: string | null;
      if (raw === null) {
        content = null;
      } else if (raw.length <= allowed) {
        content = raw;
      } else if (allowed <= suffix.length) {
        // 预算已用完：只保留元数据，不再塞截断标记，避免超出总字数上限。
        content = null;
      } else {
        content = `${raw.slice(0, allowed - suffix.length)}${suffix}`;
      }
      budget = Math.max(0, budget - (content?.length ?? 0));
      return {
        artifactId: artifact.artifactId,
        artifactType: artifact.artifactType,
        name: artifact.name,
        mimeType: artifact.mimeType,
        size: artifact.size,
        content,
      };
    })
    .filter((artifact) => artifact.content !== null || artifact.name);
}

/** 只把本阶段相关、且有等级的能力放进提示词，避免整份画像灌进去。 */
export function buildTaskFeedbackPromptPayload(
  context: TaskAgentContext,
  task: DailyTask,
  feedback: TaskFeedback,
): Record<string, unknown> {
  const stageCompetencies = new Set(context.currentStage.relatedCompetencies);
  const abilities = context.userProfile.abilityTags
    .filter(
      (ability) =>
        stageCompetencies.size === 0 ||
        stageCompetencies.has(ability.competencyId ?? "") ||
        stageCompetencies.has(ability.id),
    )
    .slice(0, TASK_FEEDBACK_PROMPT_LIMITS.maxAbilities)
    .map((ability) => ({
      name: ability.name,
      level: ability.level,
      evidence: ability.evidence
        .slice(-TASK_FEEDBACK_PROMPT_LIMITS.maxEvidencePerAbility)
        .map((item) => clip(item)),
    }));

  const gaps = context.careerGapAnalysis.abilityGaps
    .slice(0, TASK_FEEDBACK_PROMPT_LIMITS.maxGaps)
    .map((gap) => ({
      competencyId: gap.competencyId,
      competencyName: gap.competencyName,
      requirementType: gap.requirementType,
      priority: gap.priority,
      gapLevel: gap.gapLevel,
      currentLevel: gap.currentLevel,
      targetLevel: gap.targetLevel,
    }));

  return {
    targetRole: context.careerGoal.roleName,
    gapSummary: {
      overallGapScore: context.careerGapAnalysis.overallGapScore,
      topGaps: gaps,
      totalGaps: context.careerGapAnalysis.abilityGaps.length,
    },
    currentStage: {
      stageId: context.currentStage.stageId,
      title: context.currentStage.title,
      objective: clip(context.currentStage.objective),
      relatedCompetencies: context.currentStage.relatedCompetencies,
      completionCriteria: context.currentStage.completionCriteria.map((item) =>
        clip(item),
      ),
    },
    task: {
      taskId: task.taskId,
      title: task.title,
      description: clip(task.description),
      objective: clip(task.objective),
      practiceOutput: clip(task.practiceOutput),
      verification: clip(task.verification),
      relatedAbilities: task.relatedAbilities,
    },
    feedback: {
      submittedAt: feedback.submittedAt,
      artifacts: clipArtifacts(feedback),
    },
    currentAbilityEvidence: abilities,
    recentHistory: context.taskHistory
      .slice(-TASK_FEEDBACK_PROMPT_LIMITS.maxHistory)
      .map((entry) => ({
        event: entry.event,
        taskTitle: clip(entry.task.title, 80),
        recordedAt: entry.recordedAt,
      })),
    recentGrowthRecord: context.growthRecord.abilityChanges
      .slice(-TASK_FEEDBACK_PROMPT_LIMITS.maxGrowthChanges)
      .map((change) => ({
        abilityName: change.abilityName,
        previousLevel: change.previousLevel,
        currentLevel: change.currentLevel,
        changeReason: clip(change.changeReason, 120),
      })),
  };
}
