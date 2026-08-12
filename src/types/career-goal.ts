/** 由职业画像推荐、并可被用户确认的目标岗位。 */
export interface CareerGoal {
  goalId: string;
  /** 自定义岗位复用的既有能力模板；推荐岗位与 goalId 相同。 */
  templateGoalId?: string;
  profileId: string;
  roleName: string;
  roleCategory: string;
  description: string;
  /** 0-1，表示当前画像与该方向的 Mock 匹配度。 */
  matchScore: number;
  matchReasons: string[];
  requiredAbilities: string[];
  userCurrentAdvantages: string[];
  userGapPreview: string[];
  source?: "recommended" | "custom";
  selected: boolean;
  createdAt: string;
}

/** 推荐态与选中态共用结构，通过 selected 区分。 */
export type RecommendedCareerGoal = CareerGoal;
