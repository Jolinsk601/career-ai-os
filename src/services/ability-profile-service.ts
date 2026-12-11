import { createStableId } from "@/lib/career-model-utils";
import type {
  AbilityGrowthHistoryEntry,
  AbilityProfile,
} from "@/types/ability-profile";
import type { AbilityLevel } from "@/types/ability";
import type { AbilityProgress } from "@/types/ability-progress";
import type { CareerGapAnalysis } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type { GrowthRecord } from "@/types/task-agent";
import type { UserProfile } from "@/types/user-profile";
import { calculateCalibrationMatchScore } from "@/lib/career-match-metrics";
import type { CareerProfileCalibration } from "@/types/career-profile";
import { competencyLevelToRank } from "@/utils/careerCompetency";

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
  gapAnalysis?: CareerGapAnalysis | null,
  calibration?: CareerProfileCalibration | null,
): AbilityProfile {
  const abilityByCompetencyId = new Map(
    userProfile.abilityTags.flatMap((ability) =>
      ability.competencyId
        ? [[ability.competencyId, ability] as const]
        : [],
    ),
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

  const scopedGapAnalysis =
    gapAnalysis?.goalId === careerGoal.goalId ? gapAnalysis : null;
  const targetGaps = scopedGapAnalysis?.abilityGaps.filter(
    (gap) => gap.assessmentStatus !== "unknown" && gap.currentLevel !== null,
  ) ?? [];
  const matchedChangeKeys = new Set<string>();
  const historyFor = (competencyName: string) => {
    const key = competencyName.toLocaleLowerCase();
    const matched = new Map<string, AbilityProgress[]>();
    for (const [changeKey, changes] of changesByAbility) {
      const sameName = changeKey === key;
      const relatedName =
        key.length >= 4 &&
        changeKey.length >= 4 &&
        (changeKey.includes(key) || key.includes(changeKey));
      if (!sameName && !relatedName) continue;
      matched.set(changeKey, changes);
      matchedChangeKeys.add(changeKey);
    }
    return [...matched.values()]
      .flat()
      .toSorted((left, right) => left.updatedAt.localeCompare(right.updatedAt))
      .map(toHistoryEntry);
  };

  const abilities = targetGaps.map((gap) => {
    const tag = abilityByCompetencyId.get(gap.competencyId);
    const history = historyFor(gap.competencyName);
    const gapLevel = gap.currentLevel
      ? competencyLevelToRank(gap.currentLevel)
      : null;
    const currentLevel = Math.max(gapLevel ?? 1, tag?.level ?? 1) as AbilityLevel;
    const targetLevel = competencyLevelToRank(
      gap.targetLevel,
    ) as AbilityLevel;
    const confidence = tag?.confidence ?? history.at(-1)?.currentConfidence ?? 0.3;
    const evidence = uniqueEvidence([
      ...(tag?.evidence ?? []),
      ...history.map((entry) => entry.evidence),
    ]);

    return {
      abilityId:
        tag?.id ?? createStableId("ability", gap.competencyId),
      abilityName: gap.competencyName,
      currentLevel,
      targetLevel,
      confidence,
      gapLevel: Math.max(0, targetLevel - currentLevel),
      growthProgress: Math.round(
        Math.min(1, currentLevel / targetLevel) * 100,
      ),
      evidence,
      growthHistory: history,
    };
  });

  // 任务证据有时记在阶段名上，对不上已评估的岗位能力。
  // 仍然放进成长中心，避免“成长记录已更新”但页面计数和证据都不动。
  for (const [changeKey, changes] of changesByAbility) {
    if (matchedChangeKeys.has(changeKey)) continue;
    const ordered = [...changes].toSorted((left, right) =>
      left.updatedAt.localeCompare(right.updatedAt),
    );
    const latest = ordered.at(-1);
    if (!latest) continue;
    const history = ordered.map(toHistoryEntry);
    const tag = userProfile.abilityTags.find(
      (ability) => ability.name.toLocaleLowerCase() === changeKey,
    );
    const currentLevel = latest.currentLevel;
    abilities.push({
      abilityId: tag?.id ?? latest.abilityId,
      abilityName: tag?.name ?? latest.abilityName,
      currentLevel,
      targetLevel: currentLevel,
      confidence: latest.currentConfidence ?? tag?.confidence ?? 0.3,
      gapLevel: 0,
      growthProgress: 100,
      evidence: uniqueEvidence([
        ...(tag?.evidence ?? []),
        ...history.map((entry) => entry.evidence),
      ]),
      growthHistory: history,
    });
  }

  return {
    profileId: userProfile.id,
    goalId: careerGoal.goalId,
    targetRole: careerGoal.roleName,
    overallMatchScore: scopedGapAnalysis
      ? 1 - scopedGapAnalysis.overallGapScore
      : (calculateCalibrationMatchScore(calibration) ?? 0),
    overallGapScore: scopedGapAnalysis?.overallGapScore ?? 0,
    abilities,
    updatedAt:
      growthRecord?.updatedAt ?? userProfile.updatedAt ?? new Date().toISOString(),
  };
}
