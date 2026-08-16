import { createStableId, toAbilityLevel } from "@/lib/career-model-utils";
import type { AbilityProgress } from "@/types/ability-progress";
import type {
  DailyTask,
  TaskFeedback,
  TaskFeedbackAnalysis,
} from "@/types/daily-task";
import type { UserProfile } from "@/types/user-profile";

export interface AbilityGrowthService {
  evaluateTaskCompletion(
    dailyTask: DailyTask,
    feedback: TaskFeedback,
    feedbackAnalysis: TaskFeedbackAnalysis,
    currentProfile: UserProfile,
    goalId: string,
  ): Promise<AbilityProgress[]>;
}

function inferAbilityName(dailyTask: DailyTask): string | null {
  if (dailyTask.relatedAbilities[0]) return dailyTask.relatedAbilities[0];
  if (dailyTask.title.includes("LLM基础概念")) return "LLM基础理解";
  if (dailyTask.title.includes("AI产品案例")) return "AI产品设计";

  if (dailyTask.taskType === "learning") {
    const match = dailyTask.title.match(/^学习(.+)核心概念$/);
    return match?.[1]?.trim() || null;
  }

  return null;
}

/** 将评估结果合并回 UserProfile，但不改变画像分析服务。 */
export function applyAbilityProgressToProfile(
  currentProfile: UserProfile,
  progresses: readonly AbilityProgress[],
): UserProfile {
  if (progresses.length === 0) return currentProfile;

  const progressByName = new Map(
    progresses.map((progress) => [
      progress.abilityName.toLocaleLowerCase(),
      progress,
    ]),
  );
  const updatedAbilityNames = new Set<string>();
  const abilityTags = currentProfile.abilityTags.map((ability) => {
    const progress = progressByName.get(ability.name.toLocaleLowerCase());
    if (!progress) return ability;

    updatedAbilityNames.add(progress.abilityName.toLocaleLowerCase());
    return {
      ...ability,
      level: progress.currentLevel,
      confidence: progress.currentConfidence ?? ability.confidence,
      evidence: [
        ...ability.evidence,
        `任务反馈：${progress.evidence}`,
      ],
    };
  });

  for (const progress of progresses) {
    if (updatedAbilityNames.has(progress.abilityName.toLocaleLowerCase())) {
      continue;
    }

    abilityTags.push({
      id: progress.abilityId,
      competencyId: null,
      name: progress.abilityName,
      category: "domain",
      level: progress.currentLevel,
      source: "assessment",
      confidence: progress.currentConfidence ?? 0.55,
      evidence: [`任务反馈：${progress.evidence}`],
    });
  }

  return {
    ...currentProfile,
    abilityTags,
    updatedAt: progresses.at(-1)?.updatedAt ?? currentProfile.updatedAt,
  };
}

/** 透明的本地评分规则；DeepSeek 负责理解反馈，本服务只更新等级和置信度。 */
export class MockAbilityGrowthService implements AbilityGrowthService {
  async evaluateTaskCompletion(
    dailyTask: DailyTask,
    feedback: TaskFeedback,
    feedbackAnalysis: TaskFeedbackAnalysis,
    currentProfile: UserProfile,
    goalId: string,
  ): Promise<AbilityProgress[]> {
    if (
      dailyTask.status !== "completed" ||
      feedbackAnalysis.completionAssessment !== "completed"
    ) {
      return [];
    }

    const abilityName = inferAbilityName(dailyTask);
    if (!abilityName) return [];

    const existingAbility = currentProfile.abilityTags.find(
      (ability) =>
        ability.name.toLocaleLowerCase() === abilityName.toLocaleLowerCase(),
    );
    const previousLevel = existingAbility?.level ?? 1;
    const hasStrongEvidence =
      feedbackAnalysis.masteryStatus === "mastered" &&
      feedbackAnalysis.abilityEvidence.length > 0;
    const currentLevel = toAbilityLevel(
      Math.min(5, previousLevel + (hasStrongEvidence ? 1 : 0)),
    );
    const previousConfidence = existingAbility?.confidence ?? 0.3;
    const confidenceIncrease = hasStrongEvidence
      ? 0.12
      : feedbackAnalysis.masteryStatus === "developing"
        ? 0.05
        : 0.02;
    const currentConfidence = Number(
      Math.min(0.98, previousConfidence + confidenceIncrease).toFixed(2),
    );
    const evidence =
      feedbackAnalysis.abilityEvidence[0] ??
      feedback.artifacts[0]?.content ??
      feedback.artifacts[0]?.name;

    return [
      {
        abilityId:
          existingAbility?.id ?? createStableId("ability", abilityName),
        abilityName,
        taskId: dailyTask.taskId,
        taskTitle: dailyTask.title,
        previousLevel,
        currentLevel,
        previousConfidence,
        currentConfidence,
        changeReason: hasStrongEvidence
          ? `规则评估：完成“${dailyTask.title}”且反馈提供了较强能力证据`
          : `规则评估：完成“${dailyTask.title}”，先提高能力置信度并继续观察`,
        evidence: evidence || "用户确认完成任务，等待更多能力证据。",
        profileId: currentProfile.id,
        goalId,
        assessmentSource: "mock-rule",
        updatedAt: new Date().toISOString(),
      },
    ];
  }
}

export const mockAbilityGrowthService = new MockAbilityGrowthService();
