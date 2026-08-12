import { careerGapAnalysisService } from "@/services/career-gap-analysis";
import { growthRoadmapService } from "@/services/growth-roadmap";
import type { CareerGapAnalysis } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type { GrowthRoadmap } from "@/types/growth-roadmap";
import type { UserProfile } from "@/types/user-profile";

export interface CareerOsSyncResult {
  gapAnalysis: CareerGapAnalysis;
  roadmap: GrowthRoadmap;
}

export interface CareerOsSyncService {
  synchronizeCareerPlan(
    userProfile: UserProfile,
    careerGoal: CareerGoal,
  ): Promise<CareerOsSyncResult>;
}

/**
 * 简历校准后的统一编排入口。
 * 保持画像、Gap 与成长路线各自的 Service 不变，只负责按依赖顺序同步结果。
 */
class DefaultCareerOsSyncService implements CareerOsSyncService {
  async synchronizeCareerPlan(
    userProfile: UserProfile,
    careerGoal: CareerGoal,
  ): Promise<CareerOsSyncResult> {
    const gapAnalysis = await careerGapAnalysisService.analyzeCareerGap(
      userProfile,
      careerGoal,
    );
    const roadmap = await growthRoadmapService.generateGrowthRoadmap(
      userProfile,
      careerGoal,
      gapAnalysis,
    );

    return { gapAnalysis, roadmap };
  }
}

export const careerOsSyncService = new DefaultCareerOsSyncService();
