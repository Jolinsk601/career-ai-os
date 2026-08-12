import { calculateCareerMatchMetrics } from "@/lib/career-match-metrics";
import { createStableId } from "@/lib/career-model-utils";
import type {
  AbilityGrowthHistoryEntry,
  AbilityProfile,
} from "@/types/ability-profile";
import type { AbilityProgress } from "@/types/ability-progress";
import type { CareerGoal } from "@/types/career-goal";
import type { GrowthRecord } from "@/types/task-agent";
import type { UserProfile } from "@/types/user-profile";

function uniqueEvidence(values: readonly string[]): string[] {
  const evidenceByContent = new Map<string, string>();

  for (const value of values) {
    const evidence = value.trim();
    if (!evidence) continue;
    const contentKey = evidence.replace(/^任务反馈：/, "");
    if (!evidenceByContent.has(contentKey)) {
      evidenceByContent.set(contentKey, contentKey);
    }
  }

  return [...evidenceByContent.values()];
}

function toHistoryEntry(progress: AbilityProgress): AbilityGrowthHistoryEntry {
  return {
    taskId: progress.taskId ?? null,
    taskTitle: progress.taskTitle ?? null,
    previousLevel: progress.previousLevel,
    currentLevel: progress.currentLevel,
    previousConfidence: progress.previousConfidence ?? 0.3,
    currentConfidence:
      progress.currentConfidence ?? progress.previousConfidence ?? 0.3,
    changeReason: progress.changeReason,
    evidence: progress.evidence,
    updatedAt: progress.updatedAt,
  };
}

/**
 * 将目标能力要求、最新用户画像与 GrowthRecord 聚合为能力成长中心模型。
 * 这里只做透明的数据归并，不新增能力评分算法。
 */
export function buildAbilityProfile(
  userProfile: UserProfile,
  careerGoal: CareerGoal,
  growthRecord: GrowthRecord | null,
): AbilityProfile {
  const metrics = calculateCareerMatchMetrics(userProfile, careerGoal);
  const abilityByName = new Map(
    userProfile.abilityTags.map((ability) => [
      ability.name.toLocaleLowerCase(),
      ability,
    ]),
  );
  const scopedChanges =
    growthRecord?.profileId === userProfile.id &&
    growthRecord.goalId === careerGoal.goalId
      ? growthRecord.abilityChanges
      : [];
  const changesByAbility = new Map<string, AbilityProgress[]>();

  for (const change of scopedChanges) {
    const key = change.abilityName.toLocaleLowerCase();
    changesByAbility.set(key, [...(changesByAbility.get(key) ?? []), change]);
  }

  const gapByAbility = new Map(
    metrics.abilityGaps.map((gap) => [
      gap.ability.toLocaleLowerCase(),
      gap,
    ]),
  );
  const abilities = metrics.requiredAbilities.map((requirement) => {
    const key = requirement.abilityName.toLocaleLowerCase();
    const tag = abilityByName.get(key);
    const gap = gapByAbility.get(key);
    const history = (changesByAbility.get(key) ?? [])
      .toSorted((left, right) => left.updatedAt.localeCompare(right.updatedAt))
      .map(toHistoryEntry);
    const currentLevel = tag?.level ?? gap?.currentLevel ?? 1;
    const confidence = tag?.confidence ?? history.at(-1)?.currentConfidence ?? 0.3;
    const evidence = uniqueEvidence([
      ...(tag?.evidence ?? []),
      ...history.map((entry) => entry.evidence),
    ]);

    return {
      abilityId:
        tag?.id ?? createStableId("ability", requirement.abilityName),
      abilityName: requirement.abilityName,
      currentLevel,
      targetLevel: requirement.requiredLevel,
      confidence,
      gapLevel: Math.max(0, requirement.requiredLevel - currentLevel),
      growthProgress: Math.round(
        Math.min(1, currentLevel / requirement.requiredLevel) * 100,
      ),
      evidence,
      growthHistory: history,
    };
  });

  return {
    profileId: userProfile.id,
    goalId: careerGoal.goalId,
    targetRole: careerGoal.roleName,
    overallMatchScore: metrics.matchScore,
    overallGapScore: metrics.gapScore,
    abilities,
    updatedAt:
      growthRecord?.updatedAt ?? userProfile.updatedAt ?? new Date().toISOString(),
  };
}
