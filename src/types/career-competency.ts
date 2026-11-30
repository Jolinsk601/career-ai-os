export type CompetencyLevel = "Lv0" | "Lv1" | "Lv2" | "Lv3" | "Lv4";

/** 能力画像、岗位要求、Gap 与 Roadmap 共用 Lv0-Lv4。 */
export type CompetencyAssessmentLevel = CompetencyLevel;

export type VerificationType =
  | "concept"
  | "solution_design"
  | "evaluation"
  | "metric_design";

export type CompetencyEvaluationCriteria = Partial<Record<
  VerificationType,
  string[]
>>;

export type CompetencyAssessmentStatus =
  | "assessed"
  | "unknown"
  | "not_capable";

export type EvidenceSource =
  | "resume"
  | "project"
  | "interview"
  | "task"
  | "self-reported";

export type EvidenceStrength = "direct" | "supporting" | "weak";

export interface CompetencyLevelDefinition {
  name: string;
  definition: string;
}

export interface EvaluationDimension {
  dimensionId: string;
  name: string;
  description: string;
  levels: Record<CompetencyLevel, string>;
}

export interface Competency {
  competencyId: string;
  name: string;
  description: string;
  /** Growth Roadmap 使用的确定性前置能力关系。 */
  prerequisites?: string[];
  /** 题型只能来自模型；Agent 和前端均不得自行推断。 */
  verificationTypes: VerificationType[];
  /** 每种模型预定义题型对应的评分标准。 */
  evaluationCriteria: CompetencyEvaluationCriteria;
  evaluationDimensions: EvaluationDimension[];
  /** 仅用于提示 Agent 什么是有效经历证据，不参与关键词计分。 */
  evidenceExamples: string[];
}

export interface CompetencyDomain {
  domainId: string;
  name: string;
  description: string;
  competencies: Competency[];
}

export interface CareerModel {
  modelId: string;
  version: string;
  role: string;
  roleAliases: string[];
  levelFramework: Record<CompetencyLevel, CompetencyLevelDefinition>;
  assessmentGuidance: {
    evidenceRule: string;
    levelDecisionRule: string;
    confidenceRule: string;
  };
  competencyDomains: CompetencyDomain[];
}

/** Resume Analysis Agent 或其他事实提取 Agent 提供的一条经历事实。 */
export interface ExperienceFact {
  factId: string;
  company: string | null;
  role: string | null;
  project: string | null;
  action: string[];
  result: string[];
  skills: string[];
  /** 将结构化字段组织为可供能力评估使用的事实陈述。 */
  statement: string;
  source: EvidenceSource;
  /** 可在原始简历中定位的原文片段。 */
  sourceReference?: string;
}

/** 能力结论引用的可追溯证据。 */
export interface Evidence {
  factId: string;
  statement: string;
  source: EvidenceSource;
  sourceReference?: string;
  dimensionId: string;
  strength: EvidenceStrength;
}

export interface DimensionAssessment {
  dimensionId: string;
  dimensionName: string;
  level: CompetencyAssessmentLevel;
  reasoning: string;
  evidenceFactIds: string[];
}

export interface CompetencyEvaluationInput {
  role: string;
  experience: ExperienceFact[];
  /** 不传时评估模型中的全部能力。 */
  competencyIds?: string[];
}

interface BaseCompetencyEvaluation {
  competencyId: string;
  competency: string;
  reasoning: string;
  dimensionAssessments: DimensionAssessment[];
  evidence: Evidence[];
  /**
   * 复评基线来源。仅当该条评估不是用户亲自完成校准，而是服务端从画像等级
   * 自动补齐时才有值；用户亲自校准/简历分域评估的结果不带该字段。
   */
  baselineSource?: "profile_backfill";
  /** 补齐基线时画像等级的原始来源，便于审计与前端区分。 */
  baselineOrigin?: "capability_assessment" | "resume_domain_assessment";
}

export interface AssessedCompetencyEvaluation
  extends BaseCompetencyEvaluation {
  assessmentStatus: "assessed";
  level: CompetencyLevel;
  /** 仅供展示与审计，不参与 Gap、Priority 或排序。 */
  confidence: number;
}

export interface UnknownCompetencyEvaluation
  extends BaseCompetencyEvaluation {
  assessmentStatus: "unknown";
  level: null;
  confidence: 0;
}

/** 动态验证已取得证据，且证据明确表明能力尚未达到独立执行水平。 */
export interface NotCapableCompetencyEvaluation
  extends BaseCompetencyEvaluation {
  assessmentStatus: "not_capable";
  level: "Lv0" | "Lv1" | "Lv2";
  confidence: number;
}

/** 已验证能力使用 Lv0-Lv4；缺少验证材料时必须使用 Unknown 分支。 */
export type CompetencyEvaluation =
  | AssessedCompetencyEvaluation
  | UnknownCompetencyEvaluation
  | NotCapableCompetencyEvaluation;

/** 职业画像侧对胜任力评估结果的语义别名。 */
export type AbilityAssessment = CompetencyEvaluation;

/** 真实 LLM、人工评估器或测试替身都通过这一边界接入。 */
export interface CompetencyReasoner {
  evaluate(input: {
    model: CareerModel;
    experience: ExperienceFact[];
    competencies: Competency[];
  }): Promise<CompetencyEvaluation[]>;
}
