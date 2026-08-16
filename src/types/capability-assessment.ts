import type {
  AbilityAssessment,
  CareerModel,
  CompetencyAssessmentLevel,
  CompetencyAssessmentStatus,
  EvidenceStrength,
  ExperienceFact,
  VerificationType,
} from "./career-competency";
import type { GapLevel, GapPriority } from "./career-analysis";
import type { TargetRoleProfile } from "./jd-analysis";

export interface CapabilityAssessmentConfig {
  maxEffortPerSession: number;
}

export interface CapabilityAssessmentInput {
  targetRole: TargetRoleProfile;
  careerModel: CareerModel;
  resumeAnalysis: ExperienceFact[];
  currentAbilityAssessment: AbilityAssessment[];
}

export interface CapabilityQuestionOption {
  optionId: string;
  label: string;
}

export interface CapabilityVerificationPrompt {
  scenario: string;
  prompt: string;
  /** 仅 concept 使用；开放题不得携带选项。 */
  options?: CapabilityQuestionOption[];
}

export type CapabilityVerificationPrompts = Partial<
  Record<VerificationType, CapabilityVerificationPrompt>
>;

export interface CapabilityAssessmentQuestion {
  questionId: string;
  competencyId: string;
  competencyName: string;
  /** 原样继承自 Career Competency Model，禁止由 LLM 或前端改写。 */
  verificationTypes: VerificationType[];
  prompts: CapabilityVerificationPrompts;
  /** 证明题目严格来自同一 Career Competency Model。 */
  dimensionIds: string[];
  evaluationCriteria: Partial<Record<VerificationType, string[]>>;
  source: "deepseek";
}

export interface CapabilityAssessmentQuestionSet {
  sessionId: string;
  targetRoleProfileId: string;
  questions: CapabilityAssessmentQuestion[];
  deferredCompetencyIds: string[];
  effortUsed: number;
  effortLimit: number;
  generatedAt: string;
}

/** 单题回答状态；不提供跳过语义，Unknown 只由评估 Agent 判定。 */
export type CapabilityAnswerStatus = "answered" | "insufficient";

export interface CapabilityAnswerResponse {
  optionId?: string;
  content: string;
}

export interface CapabilityAssessmentAnswer {
  questionId: string;
  competencyId: string;
  answerStatus: CapabilityAnswerStatus;
  responses: Partial<Record<VerificationType, CapabilityAnswerResponse>>;
}

export interface CapabilityAssessmentEvidence {
  questionId: string;
  dimensionId: string;
  strength: EvidenceStrength;
  statement: string;
}

export interface CapabilityDimensionResult {
  dimensionId: string;
  level: 0 | 1 | 2 | 3 | 4;
  reasoning: string;
}

export interface CapabilityAssessmentResult {
  competencyId: string;
  competencyName: string;
  assessmentStatus: CompetencyAssessmentStatus;
  answerStatus: CapabilityAnswerStatus;
  /** unknown 为 null；not_capable 必须在 0-2；assessed 使用 0-4。 */
  level: 0 | 1 | 2 | 3 | 4 | null;
  confidence: number;
  reasoning: string;
  dimensionAssessments: CapabilityDimensionResult[];
  evidence: CapabilityAssessmentEvidence[];
  verificationNeeded: boolean;
}

export interface CapabilityAssessmentEvaluation {
  sessionId: string;
  results: CapabilityAssessmentResult[];
  evaluatedAt: string;
}

export interface CapabilityAssessmentLevelSnapshot {
  competencyId: string;
  competencyName: string;
  assessmentStatus: CompetencyAssessmentStatus;
  level: CompetencyAssessmentLevel | null;
  confidence: number;
}

/** 完成页使用与 Career Gap V1 对齐的字段结构展示本轮变化。 */
export interface CapabilityAssessmentGapChange {
  competencyId: string;
  competencyName: string;
  requirementType: "required" | "bonus";
  targetLevel: CompetencyAssessmentLevel;
  before: {
    currentLevel: CompetencyAssessmentLevel | null;
    assessmentStatus: CompetencyAssessmentStatus;
    levelDiff: number | null;
    gapLevel: GapLevel | null;
    priority: GapPriority | null;
  };
  after: {
    currentLevel: CompetencyAssessmentLevel | null;
    assessmentStatus: CompetencyAssessmentStatus;
    levelDiff: number | null;
    gapLevel: GapLevel | null;
    priority: GapPriority | null;
  };
}

export interface CapabilityAssessmentCompletion {
  beforeAssessments: CapabilityAssessmentLevelSnapshot[];
  afterAssessments: CapabilityAssessmentLevelSnapshot[];
  gapChanges: CapabilityAssessmentGapChange[];
  nextStep: string;
}

export type CapabilityAssessmentSessionStatus =
  | "answering"
  | "submitting"
  | "analyzing"
  | "completed";

/**
 * 能力验证最小持久化会话。
 * 游客写入 sessionStorage；登录用户随 CareerWorkspaceSnapshot 同步到 SQLite。
 */
export interface CapabilityAssessmentSession {
  sessionId: string;
  targetRoleProfileId: string;
  profileId: string;
  goalId: string;
  scopeKey: string;
  questionSet: CapabilityAssessmentQuestionSet;
  answers: Record<string, CapabilityAssessmentAnswer>;
  currentIndex: number;
  status: CapabilityAssessmentSessionStatus;
  sourceCalibrationAnalyzedAt: string;
  evaluation: CapabilityAssessmentEvaluation | null;
  completion: CapabilityAssessmentCompletion | null;
  submittedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
}
