import type { AbilityLevel } from "./ability";

/** 一次任务评估带来的单项能力变化。 */
export interface AbilityGrowthHistoryEntry {
  taskId: string | null;
  taskTitle: string | null;
  previousLevel: AbilityLevel;
  currentLevel: AbilityLevel;
  previousConfidence: number;
  currentConfidence: number;
  changeReason: string;
  evidence: string;
  updatedAt: string;
}

/** 面向目标岗位聚合后的单项能力状态。 */
export interface AbilityProfileItem {
  abilityId: string;
  abilityName: string;
  currentLevel: AbilityLevel;
  targetLevel: AbilityLevel;
  confidence: number;
  gapLevel: number;
  growthProgress: number;
  evidence: string[];
  growthHistory: AbilityGrowthHistoryEntry[];
}

/** 能力成长中心使用的统一读取模型。 */
export interface AbilityProfile {
  profileId: string;
  goalId: string;
  targetRole: string;
  overallMatchScore: number;
  overallGapScore: number;
  abilities: AbilityProfileItem[];
  updatedAt: string;
}
