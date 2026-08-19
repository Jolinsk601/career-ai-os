import type {
  AbilityLevel,
  AbilityRequirement,
  AbilityTag,
} from "@/types/ability";
import type { ExperienceLevel } from "@/types/user-profile";

export function clampScore(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function toAbilityLevel(value: number): AbilityLevel {
  return Math.min(4, Math.max(1, Math.round(value))) as AbilityLevel;
}

export function getExperienceLevel(years: number | undefined): ExperienceLevel {
  if (years === undefined) return "unknown";
  if (years <= 1) return "entry";
  if (years <= 3) return "junior";
  if (years <= 6) return "mid";
  if (years <= 10) return "senior";
  return "expert";
}

export function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

export function createStableId(prefix: string, seed: string): string {
  let hash = 0;

  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  }

  return `${prefix}_${hash.toString(36)}`;
}

export function calculateRoleFit(
  abilityTags: readonly AbilityTag[],
  requirements: readonly AbilityRequirement[],
): number {
  if (requirements.length === 0) return 50;

  const levels = new Map(
    abilityTags.map((ability) => [ability.name.toLocaleLowerCase(), ability.level]),
  );
  let earned = 0;
  let possible = 0;

  for (const requirement of requirements) {
    const weight =
      requirement.importance === "high"
        ? 3
        : requirement.importance === "medium"
          ? 2
          : 1;
    const currentLevel =
      levels.get(requirement.abilityName.toLocaleLowerCase()) ?? 1;
    earned += Math.min(currentLevel / requirement.requiredLevel, 1) * weight;
    possible += weight;
  }

  return clampScore(earned / possible * 100);
}
