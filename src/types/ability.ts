import type { TaskMasteryStatus } from "./daily-task";

export type AbilityCategory =
  | "domain"
  | "transferable"
  | "tool"
  | "leadership"
  | "language";

export type AbilityLevel = 0 | 1 | 2 | 3 | 4;
export type AbilityImportance = "high" | "medium" | "low";

export type AbilitySource = "self-reported" | "assessment" | "ai-inferred";

/** 一次任务反馈为能力积累的最小证据记录。 */
export interface AbilityEvidenceRecord {
  taskId: string;
  abilityId: string;
  masteryStatus: TaskMasteryStatus;
  weight: number;
  createdAt: string;
}

/** 用户画像中的一项能力及其证据。 */
export interface AbilityTag {
  id: string;
  /**
   * Career Competency Model 中的稳定能力主键。
   * 旧 session / 问卷 Mock 数据可能没有该字段；缺失时不得根据 name 反推。
   */
  competencyId: string | null;
  name: string;
  category: AbilityCategory;
  level: AbilityLevel;
  source: AbilitySource;
  /** 0 到 1，仅供展示与审计，不参与 Gap、Priority、排序或任务决策。 */
  confidence: number;
  /** Career Competency Engine 基于等级锚点生成的判断过程。 */
  reasoning?: string;
  evidence: string[];
  /** 最近一次能力升级时间；旧画像没有该字段时按空值处理。 */
  lastLevelUpAt?: string | null;
  /** 任务反馈形成的累计能力证据；旧画像没有该字段时按空数组处理。 */
  evidenceRecords?: AbilityEvidenceRecord[];
}

/** 目标岗位对某项能力的要求。 */
export interface AbilityRequirement {
  abilityName: string;
  requiredLevel: AbilityLevel;
  importance: AbilityImportance;
}
