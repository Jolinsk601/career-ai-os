import type { CareerGapAnalysis, ProfileAnalysisInput } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type { UserProfile } from "@/types/user-profile";

import type { CareerIntelligenceService } from "./career-intelligence-service";
import { mockCareerGapAnalysisService } from "./career-gap-analysis-service";
import { mockCareerGoalRecommendationService } from "./career-goal-recommendation-service";
import { mockProfileAnalysisService } from "./mock-profile-analysis-service";

/**
 * 纯本地、确定性规则驱动的 Mock AI。
 * 方法保持异步签名，后续真实模型实现可以无缝替换。
 */
export class MockAIService implements CareerIntelligenceService {
  async analyzeUserProfile(input: ProfileAnalysisInput): Promise<UserProfile> {
    return mockProfileAnalysisService.analyzeUserProfile(input);
  }

  async recommendCareerGoals(
    profile: UserProfile,
    limit = 3,
  ): Promise<CareerGoal[]> {
    const recommendations =
      await mockCareerGoalRecommendationService.recommendCareerGoals(profile);
    return recommendations.slice(0, Math.max(1, limit));
  }

  async analyzeCareerGap(
    profile: UserProfile,
    goal: CareerGoal,
  ): Promise<CareerGapAnalysis> {
    return mockCareerGapAnalysisService.analyzeCareerGap(profile, goal);
  }
}

export const mockAIService = new MockAIService();
