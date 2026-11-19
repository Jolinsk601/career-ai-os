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
