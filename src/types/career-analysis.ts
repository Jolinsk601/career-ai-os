import type {
  AbilityImportance,
  AbilityLevel,
} from "./ability";
import type { CareerState } from "./career-state";

export type CareerAnswerValue = string | string[] | number | boolean | null;

export interface CareerAnswer {
  questionId: string;
  value: CareerAnswerValue;
}

/** 问答流程交给画像分析服务的输入契约。 */
export interface ProfileAnalysisInput {
  careerState: CareerState;
  answers: CareerAnswer[];
  assetTarget?: string;
  incomeExpectation?: string;
  targetPeriod?: string;
  currentRole?: string;
  previousRole?: string;
  previousExperienceYears?: string;
  experienceHistory?: string;
  industryExperience?: string;
  interestDirection?: string[];
  dislikeDirection?: string[];
  transferableAbility?: string[];
  careerObstacle?: string[];
  growthDirection?: string[];
  targetDirectionStatus?: string;
  representativeAchievement?: string;
  leavingReason?: string;
  jobSearchStatus?: string;
  yearsOfExperience?: number;
  selfReportedSkills?: string[];
  strengths?: string[];
  interests?: string[];
  constraints?: string[];
}

export type GapPriority = "high" | "medium" | "low";

export interface CurrentAbility {
  ability: string;
  currentLevel: AbilityLevel;
}

export interface RequiredCareerAbility {
  abilityName: string;
  requiredLevel: AbilityLevel;
  importance: AbilityImportance;
}

export interface AbilityGap {
  ability: string;
  currentLevel: AbilityLevel;
  targetLevel: AbilityLevel;
  gapLevel: number;
  priority: GapPriority;
}

/** 用户画像与目标岗位之间的结构化差距分析。 */
export interface CareerGapAnalysis {
  goalId: string;
  targetRole: string;
  /** 0-1；数值越高，表示待补齐的加权能力差距越大。 */
  overallGapScore: number;
  currentAbilities: CurrentAbility[];
  requiredAbilities: RequiredCareerAbility[];
  abilityGaps: AbilityGap[];
  priorityOrder: string[];
  analyzedAt: string;
}
