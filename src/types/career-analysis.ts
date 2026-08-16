import type {
  CompetencyAssessmentLevel,
  CompetencyAssessmentStatus,
  CompetencyLevel,
  Evidence,
} from "./career-competency";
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

export type GapLevel = "none" | "small" | "medium" | "large";
export type GapPriority = "P0" | "P1" | "P2" | "P3";

export interface CurrentAbility {
  /** Career Competency Model 主键。 */
  competencyId: string;
  ability: string;
  currentLevel: CompetencyAssessmentLevel;
  confidence: number;
  evidence: Evidence[];
  evidenceText: string[];
}

export interface RequiredCareerAbility {
  /** Career Competency Model 主键。 */
  competencyId: string;
  competencyName: string;
  /** 兼容已有展示消费者；不得用于 Gap join。 */
  abilityName: string;
  requiredLevel: CompetencyLevel;
  requirementType: "required" | "bonus";
  evidenceCriteria: string[];
  reasoning: string;
}

export interface AbilityGap {
  /** Gap join 只允许使用该主键，不允许使用 ability 文案。 */
  competencyId: string;
  competencyName: string;
  ability: string;
  requirementType: "required" | "bonus";
  currentLevel: CompetencyAssessmentLevel | null;
  targetLevel: CompetencyLevel;
  assessmentStatus: CompetencyAssessmentStatus;
  /** targetLevel - currentLevel；unknown 时为 null。 */
  levelDiff: number | null;
  gapLevel: GapLevel | null;
  priorityScore: number | null;
  priority: GapPriority | null;
  evidence: Evidence[];
  evidenceText: string[];
  jdEvidenceCriteria: string[];
  jdReasoning: string;
  reasoning: string | null;
  evidenceSummary: string | null;
  improvementStrategy: string | null;
  explanationSource: "deepseek" | "fallback";
}

export interface CareerGapSummary {
  assessedCount: number;
  totalCount: number;
  coreGapCount: number;
  unknownCount: number;
}

export interface CareerGapExplanation {
  competencyId: string;
  reasoning: string;
  evidenceSummary: string;
  improvementStrategy: string;
}

/**
 * Gap 结果对应的完整输入版本。
 *
 * Gap 页面只允许展示与当前这组上下文完全匹配的结果。这里不使用
 * goalId 作为岗位画像版本，因为同一个目标岗位可以先后绑定多份 JD。
 */
export interface CareerGapAnalysisContext {
  targetRoleProfileId: string;
  resumeVersion: string;
  calibrationVersion: string;
  capabilityAssessmentVersion: number;
  competencyModelVersion: string;
}

/** 用户画像与目标岗位之间的结构化差距分析。 */
export interface CareerGapAnalysis {
  calculationVersion: "v1.0-deterministic";
  goalId: string;
  targetRoleProfileId: string;
  targetRole: string;
  /** 兼容既有 Dashboard 的 assessed 能力等级差距比例，不是 Offer 概率。 */
  overallGapScore: number;
  currentAbilities: CurrentAbility[];
  requiredAbilities: RequiredCareerAbility[];
  abilityGaps: AbilityGap[];
  priorityOrder: string[];
  summary: CareerGapSummary;
  analyzedAt: string;
  /** 完整结果的输入版本快照，用于缓存命中和失效判断。 */
  analysisContext: CareerGapAnalysisContext;
  /** 结果首次生成时间。 */
  createdAt: string;
  /** 结果最近一次成功写入时间，同时作为乐观锁版本。 */
  updatedAt: string;
}

/**
 * 产品文档中的 GapAnalysisResult 名称；当前代码沿用 CareerGapAnalysis
 * 作为唯一完整结果实体，避免引入第二份可漂移的结果结构。
 */
export type GapAnalysisResult = CareerGapAnalysis;
