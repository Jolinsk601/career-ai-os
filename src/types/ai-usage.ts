export type AIUsageFeature =
  | "resume_analysis"
  | "jd_analysis"
  | "gap_analysis"
  | "growth_plan"
  | "daily_task"
  | "task_feedback"
  | "capability_assessment"
  | "career_coach"
  | "career_goal_analysis"
  | "knowledge_qa";

export type AIUsageStatus = "pending" | "succeeded" | "failed";

export type AIUsageUserType = "guest" | "user" | "developer";

export interface AIUsagePrincipal {
  id: string;
  userType: AIUsageUserType;
  /** 本次调用用的是平台 Key 还是用户自填 Key；用户 Key 不占平台额度。 */
  keySource?: "platform" | "user";
  /** 游客场景用于 IP 维度防刷（清 cookie 不能重置额度）。 */
  ip?: string | null;
}

export interface AIUsageRecord {
  id: string;
  userId: string;
  feature: AIUsageFeature;
  status: AIUsageStatus;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  createdAt: string;
}

export interface AIUsageTokenCount {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}
