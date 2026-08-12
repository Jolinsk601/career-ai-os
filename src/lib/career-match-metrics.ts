import { mockRoleCatalog } from "@/data/mock-role-catalog";
import type {
  AbilityImportance,
  AbilityLevel,
} from "@/types/ability";
import type {
  AbilityGap,
  CurrentAbility,
  GapPriority,
  RequiredCareerAbility,
} from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type { UserProfile } from "@/types/user-profile";

const importanceWeights: Record<AbilityImportance, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

const priorityWeights: Record<GapPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

function getPriority(
  gapLevel: number,
  importance: AbilityImportance,
): GapPriority {
  if (importance === "high" && gapLevel >= 2) return "high";
  if (gapLevel >= 1) return "medium";
  return "low";
}

function roundScore(score: number): number {
  return Number(Math.min(1, Math.max(0, score)).toFixed(2));
}

export interface CareerMatchMetrics {
  currentAbilities: CurrentAbility[];
  requiredAbilities: RequiredCareerAbility[];
  abilityGaps: AbilityGap[];
  priorityOrder: string[];
  /** 已有能力占目标岗位总要求的加权比例。 */
  matchScore: number;
  /** 待提升能力占目标岗位总要求的加权比例。 */
  gapScore: number;
}

/** 职业画像与 Gap 页面共用的唯一匹配口径，保证二者严格互补。 */
export function calculateCareerMatchMetrics(
  userProfile: UserProfile,
  selectedCareerGoal: CareerGoal,
): CareerMatchMetrics {
  const targetRole = mockRoleCatalog.find(
    (role) =>
      role.id ===
      (selectedCareerGoal.templateGoalId ?? selectedCareerGoal.goalId),
  );
  const catalogRequirementByName = new Map(
    mockRoleCatalog.flatMap((role) =>
      role.requirements.map(
        (requirement) => [requirement.name, requirement] as const,
      ),
    ),
  );
  const goalRequirements =
    targetRole?.requirements ??
    selectedCareerGoal.requiredAbilities.map(
      (abilityName) =>
        catalogRequirementByName.get(abilityName) ?? {
          name: abilityName,
          category: "domain" as const,
          targetLevel: 3 as const,
          importance: "medium" as const,
        },
    );
  const requiredAbilities: RequiredCareerAbility[] = goalRequirements.map(
    (requirement) => ({
      abilityName: requirement.name,
      requiredLevel: requirement.targetLevel,
      importance: requirement.importance,
    }),
  );
  const currentLevelByAbility = new Map(
    userProfile.abilityTags.map((ability) => [
      ability.name.toLocaleLowerCase(),
      ability.level,
    ]),
  );
  const currentAbilities = userProfile.abilityTags.map((ability) => ({
    ability: ability.name,
    currentLevel: ability.level,
  }));
  const abilityGaps: AbilityGap[] = requiredAbilities.map((requirement) => {
    const currentLevel =
      currentLevelByAbility.get(requirement.abilityName.toLocaleLowerCase()) ??
      1;
    const gapLevel = Math.max(0, requirement.requiredLevel - currentLevel);
    return {
      ability: requirement.abilityName,
      currentLevel: currentLevel as AbilityLevel,
      targetLevel: requirement.requiredLevel,
      gapLevel,
      priority: getPriority(gapLevel, requirement.importance),
    };
  });
  const weightedTarget = requiredAbilities.reduce(
    (total, requirement) =>
      total +
      requirement.requiredLevel * importanceWeights[requirement.importance],
    0,
  );
  const weightedCurrent = requiredAbilities.reduce((total, requirement) => {
    const currentLevel =
      currentLevelByAbility.get(requirement.abilityName.toLocaleLowerCase()) ??
      1;
    return (
      total +
      Math.min(currentLevel, requirement.requiredLevel) *
        importanceWeights[requirement.importance]
    );
  }, 0);
  const matchScore =
    weightedTarget === 0 ? 0.5 : roundScore(weightedCurrent / weightedTarget);
  const gapScore = roundScore(1 - matchScore);
  const priorityOrder = abilityGaps
    .filter((gap) => gap.gapLevel > 0)
    .sort(
      (left, right) =>
        priorityWeights[right.priority] - priorityWeights[left.priority] ||
        right.gapLevel - left.gapLevel,
    )
    .map((gap) => gap.ability);

  return {
    currentAbilities,
    requiredAbilities,
    abilityGaps,
    priorityOrder,
    matchScore,
    gapScore,
  };
}
