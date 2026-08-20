import type { CareerState } from "./career-state";

export type PositioningTendency =
  | "entry"
  | "core"
  | "mid-senior"
  | "senior-management";

export type TimelinePace = "aggressive" | "tight" | "moderate" | "relaxed";

export type TimelineRiskLevel = "low" | "medium" | "high";

/** 模块1：把用户的问卷选择翻译成一句可读的“你的目标意味着什么”。 */
export interface TargetInsight {
  summary: string;
  highlights: string[];
}

export interface CareerPathOption {
  id: "career-growth" | "entrepreneurship" | "investment";
  title: string;
  traits: string[];
}

/** 模块2：只做路径倾向分类，不做精确财务测算。 */
export interface FinancialPathAnalysis {
  positioningTendency: PositioningTendency;
  positioningLabel: string;
  positioningExplanation: string;
  paths: CareerPathOption[];
  systemJudgement: string;
  /** 强调规则基于通用经验、可能与实际存在偏差；单独展示，不依赖底部通用免责声明。 */
  caveat: string;
}

/** 模块3：时间目标节奏与风险提示，定性表述，不做精确对比。 */
export interface TimelineRiskAnalysis {
  pace: TimelinePace;
  paceLabel: string;
  riskLevel: TimelineRiskLevel;
  narrative: string;
  shortTermSuggestions: string[];
  midTermSuggestions: string[];
}

export interface TransferableSkillItem {
  name: string;
  source: string;
}

/** 模块4：能力迁移分析，数据源固定为 profile.abilityTags / strengths。 */
export interface TransferableSkillsAnalysis {
  items: TransferableSkillItem[];
  note: string;
}

/** 模块5预览：完整候选与匹配度仍由 career-goal-recommendation-service 计算，这里只做摘要引导。 */
export interface RecommendedPathPreview {
  goalId: string;
  roleName: string;
  matchScore: number;
  topReason: string;
}

/**
 * DeepSeek 只负责把确定性结论转写成自然语言，禁止重新判断分类/风险等级。
 * 首次生成成功后整份 CareerGoalAnalysis 会被持久化，之后打开报告直接读缓存，
 * 不会重复调用 LLM；只有用户主动点“重新生成报告”才会再次触发这里。
 */
export interface CareerGoalNarrativeBundle {
  targetInsightSummary: string;
  positioningExplanation: string;
  systemJudgement: string;
  timelineNarrative: string;
  shortTermSuggestions: string[];
  midTermSuggestions: string[];
  transferableSkillsNote: string;
}

/** 插在 /onboarding 之后、/career-goals 之前的职业目标分析报告。 */
export interface CareerGoalAnalysis {
  analysisId: string;
  profileId: string;
  /**
   * 标记这份分析是由当前这版 DeepSeek 叙述生成流程产出的。
   * 老账号在这次LLM改造之前就已经生成、缓存/同步过的 CareerGoalAnalysis 不会有这个
   * 字段（值为 undefined），据此可以和"新生成的LLM版本"区分开——缓存命中判断时
   * 会要求这个值必须等于当前版本号，不然会被当成"尚未真正用LLM生成过"，重新触发一次
   * 生成，而不是把老的模板内容当成有效缓存一直展示下去。
   */
  narrativeVersion: string;
  careerState: CareerState;
  targetInsight: TargetInsight;
  financialPathAnalysis: FinancialPathAnalysis;
  timelineRiskAnalysis: TimelineRiskAnalysis;
  transferableSkills: TransferableSkillsAnalysis;
  recommendedCareerPaths: RecommendedPathPreview[];
  riskWarnings: string[];
  disclaimer: string;
  createdAt: string;
}
