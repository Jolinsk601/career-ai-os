export type AbilityCategory =
  | "domain"
  | "transferable"
  | "tool"
  | "leadership"
  | "language";

export type AbilityLevel = 1 | 2 | 3 | 4 | 5;
export type AbilityImportance = "high" | "medium" | "low";

export type AbilitySource = "self-reported" | "assessment" | "ai-inferred";

/** 用户画像中的一项能力及其证据。 */
export interface AbilityTag {
  id: string;
  name: string;
  category: AbilityCategory;
  level: AbilityLevel;
  source: AbilitySource;
  /** 0 到 1，表示分析结果对该能力判断的信心。 */
  confidence: number;
  evidence: string[];
}

/** 目标岗位对某项能力的要求。 */
export interface AbilityRequirement {
  abilityName: string;
  requiredLevel: AbilityLevel;
  importance: AbilityImportance;
}
