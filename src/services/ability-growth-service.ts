import { createStableId } from "@/lib/career-model-utils";
import type {
  AbilityEvidenceRecord,
  AbilityLevel,
} from "@/types/ability";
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

interface AbilityProgressMetadata {
  evidenceRecords: AbilityEvidenceRecord[];
  lastLevelUpAt: string | null;
}

/**
 * 能力证据是画像内部状态，不扩展 AbilityProgress 的公开语义。
 * 用 WeakMap 将本次评估的内部结果交给 applyAbilityProgressToProfile，
 * 避免把证据台账混入成长历史和 sessionStorage 的 AbilityProgress 结构。
 */
const progressMetadata = new WeakMap<
  AbilityProgress,
  AbilityProgressMetadata
>();

function normalizeAbilityName(name: string): string {
  return name.trim().toLocaleLowerCase();
}

function inferAbilityNames(dailyTask: DailyTask): string[] {
  return dailyTask.relatedAbilities.map((ability) => ability.trim()).filter(Boolean);
}

function getExistingEvidenceRecords(
  ability: UserProfile["abilityTags"][number] | undefined,
): AbilityEvidenceRecord[] {
  return Array.isArray(ability?.evidenceRecords)
    ? ability.evidenceRecords
    : [];
}

function getLatestProfileTimestamp(currentProfile: UserProfile): number {
  const timestamps = currentProfile.abilityTags.flatMap((ability) => [
    ability.lastLevelUpAt,
    ...getExistingEvidenceRecords(ability).map((record) => record.createdAt),
  ]);
  return timestamps.reduce((latest, timestamp) => {
    if (!timestamp) return latest;
    const parsed = Date.parse(timestamp);
    return Number.isNaN(parsed) ? latest : Math.max(latest, parsed);
  }, 0);
}

function createEvaluationTimestamp(currentProfile: UserProfile): string {
  // 确保连续提交发生在同一毫秒时，新的证据仍严格晚于上一次升级时间。
  const now = Date.now();
  return new Date(Math.max(now, getLatestProfileTimestamp(currentProfile) + 1)).toISOString();
}

function getEvidenceWeight(
  feedbackAnalysis: TaskFeedbackAnalysis,
  isPrimaryAbility: boolean,
): number {
  if (feedbackAnalysis.completionAssessment === "not-completed") return 0;

  const fullWeight =
    feedbackAnalysis.masteryStatus === "mastered"
      ? 1
      : feedbackAnalysis.masteryStatus === "developing"
        ? 0.5
        : 0;
  return isPrimaryAbility ? fullWeight : fullWeight * 0.5;
}

function getEvidenceText(
  feedback: TaskFeedback,
  feedbackAnalysis: TaskFeedbackAnalysis,
): string {
  const analysisEvidence = feedbackAnalysis.abilityEvidence
    .map((evidence) => evidence.trim())
    .filter(Boolean)
    .join("；");
  if (analysisEvidence) return analysisEvidence;

  return (
    feedback.artifacts.find((artifact) => artifact.content)?.content ??
    feedback.artifacts.find((artifact) => artifact.name)?.name ??
    "用户提交任务反馈，等待更多能力证据。"
  );
}

function getCurrentCycleRecords(
  records: readonly AbilityEvidenceRecord[],
  lastLevelUpAt: string | null | undefined,
): AbilityEvidenceRecord[] {
  const cycleStart = lastLevelUpAt ?? "1970-01-01T00:00:00.000Z";
  return records.filter((record) => record.createdAt > cycleStart);
}

function calculateConfidence(accumulatedWeight: number): number {
  return Number(
    Math.min(0.95, 0.3 + accumulatedWeight * 0.1).toFixed(2),
  );
}

/** 将评估结果合并回 UserProfile，但不改变画像分析服务。 */
export function applyAbilityProgressToProfile(
  currentProfile: UserProfile,
  progresses: readonly AbilityProgress[],
): UserProfile {
  if (progresses.length === 0) return currentProfile;

  const progressByName = new Map(
    progresses.map((progress) => [
      normalizeAbilityName(progress.abilityName),
      progress,
    ]),
  );
  const updatedAbilityNames = new Set<string>();
  const abilityTags = currentProfile.abilityTags.map((ability) => {
    const progress =
      progresses.find((item) => item.abilityId === ability.id) ??
      progressByName.get(normalizeAbilityName(ability.name));
    if (!progress) return ability;

    updatedAbilityNames.add(normalizeAbilityName(progress.abilityName));
    const metadata = progressMetadata.get(progress);
    const nextAbility = {
      ...ability,
      level: progress.currentLevel,
      confidence: progress.currentConfidence ?? ability.confidence,
      evidence: [
        ...ability.evidence,
        `任务反馈：${progress.evidence}`,
      ],
    };

    if (metadata) {
      nextAbility.evidenceRecords = [
        ...getExistingEvidenceRecords(ability),
        ...metadata.evidenceRecords,
      ];
      nextAbility.lastLevelUpAt = metadata.lastLevelUpAt;
    }
    return nextAbility;
  });

  for (const progress of progresses) {
    if (updatedAbilityNames.has(normalizeAbilityName(progress.abilityName))) {
      continue;
    }

    const metadata = progressMetadata.get(progress);
    abilityTags.push({
      id: progress.abilityId,
      competencyId: null,
      name: progress.abilityName,
      category: "domain",
      level: progress.currentLevel,
      source: "assessment",
      confidence: progress.currentConfidence ?? 0.55,
      evidence: [`任务反馈：${progress.evidence}`],
      lastLevelUpAt: metadata?.lastLevelUpAt ?? null,
      evidenceRecords: metadata?.evidenceRecords ?? [],
    });
  }

  return {
    ...currentProfile,
    abilityTags,
    updatedAt: progresses.at(-1)?.updatedAt ?? currentProfile.updatedAt,
  };
}

/** 透明的本地评分规则；DeepSeek 负责理解反馈，本服务只累计证据。 */
export class MockAbilityGrowthService implements AbilityGrowthService {
  async evaluateTaskCompletion(
    dailyTask: DailyTask,
    feedback: TaskFeedback,
    feedbackAnalysis: TaskFeedbackAnalysis,
    currentProfile: UserProfile,
    goalId: string,
  ): Promise<AbilityProgress[]> {
    const abilityNames = inferAbilityNames(dailyTask);
    if (abilityNames.length === 0) return [];

    const now = createEvaluationTimestamp(currentProfile);
    const evidenceText = getEvidenceText(feedback, feedbackAnalysis);
    const progresses: AbilityProgress[] = [];

    for (const [index, abilityName] of abilityNames.entries()) {
      const existingAbility = currentProfile.abilityTags.find(
        (ability) =>
          normalizeAbilityName(ability.name) === normalizeAbilityName(abilityName),
      );
      const abilityId =
        existingAbility?.id ?? createStableId("ability", abilityName);
      const previousLevel = existingAbility?.level ?? 1;
      const previousLastLevelUpAt = existingAbility?.lastLevelUpAt;
      const evidenceRecord: AbilityEvidenceRecord = {
        taskId: dailyTask.taskId,
        abilityId,
        masteryStatus: feedbackAnalysis.masteryStatus,
        weight: getEvidenceWeight(feedbackAnalysis, index === 0),
        createdAt: now,
      };
      const allEvidenceRecords = [
        ...getExistingEvidenceRecords(existingAbility),
        evidenceRecord,
      ];
      const currentCycleRecords = getCurrentCycleRecords(
        allEvidenceRecords,
        previousLastLevelUpAt,
      );
      const accumulatedWeight = currentCycleRecords.reduce(
        (sum, record) => sum + record.weight,
        0,
      );
      const distinctTaskIds = new Set(
        currentCycleRecords.map((record) => record.taskId),
      );
      const shouldLevelUp =
        accumulatedWeight >= 2 && distinctTaskIds.size >= 2;
      const currentLevel = Math.min(
        4,
        previousLevel + (shouldLevelUp ? 1 : 0),
      ) as AbilityLevel;
      const currentConfidence = calculateConfidence(accumulatedWeight);
      const progress: AbilityProgress = {
        abilityId,
        abilityName,
        taskId: dailyTask.taskId,
        taskTitle: dailyTask.title,
        previousLevel,
        currentLevel,
        previousConfidence: existingAbility?.confidence ?? 0.3,
        currentConfidence,
        changeReason: shouldLevelUp
          ? `累计完成不同任务形成 ${accumulatedWeight} 权重的能力证据，等级提升`
          : `累计任务证据权重为 ${accumulatedWeight}，继续积累不同任务的实践证据`,
        evidence: evidenceText,
        profileId: currentProfile.id,
        goalId,
        assessmentSource: "mock-rule",
        updatedAt: now,
      };

      progressMetadata.set(progress, {
        evidenceRecords: [evidenceRecord],
        lastLevelUpAt: shouldLevelUp ? now : previousLastLevelUpAt ?? null,
      });
      progresses.push(progress);
    }

    return progresses;
  }
}

export const mockAbilityGrowthService = new MockAbilityGrowthService();
