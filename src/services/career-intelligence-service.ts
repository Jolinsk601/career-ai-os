import type { CareerGapAnalysis } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type { UserProfile } from "@/types/user-profile";

import type { ProfileAnalysisService } from "./profile-analysis-service";

/** Mock 与未来真实 AI 实现共同遵守的产品服务契约。 */
export interface CareerIntelligenceService extends ProfileAnalysisService {
  recommendCareerGoals(
    profile: UserProfile,
    limit?: number,
  ): Promise<CareerGoal[]>;
  analyzeCareerGap(
    profile: UserProfile,
    goal: CareerGoal,
  ): Promise<CareerGapAnalysis>;
}
