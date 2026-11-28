import { careerGapAnalysisService } from "@/services/career-gap-analysis";
import { growthRoadmapService } from "@/services/growth-roadmap";
import { createGrowthRoadmapInput } from "@/services/growth-roadmap-service";
import {
  isRoadmapImmutableToAutoRegeneration,
  resolveSynchronizedRoadmap,
} from "@/lib/growth-roadmap-sync";
import type { CareerGapAnalysis } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type { CareerProfileCalibration } from "@/types/career-profile";
import type {
  CompletedCapability,
  GrowthRoadmap,
} from "@/types/growth-roadmap";
import type { UserProfile } from "@/types/user-profile";
import type { TargetRoleProfile } from "@/types/jd-analysis";

export interface CareerOsSyncResult {
  gapAnalysis: CareerGapAnalysis;
  roadmap: GrowthRoadmap;
}

export interface CareerOsSyncService {
  synchronizeCareerPlan(
    userProfile: UserProfile,
    careerGoal: CareerGoal,
    targetRoleProfile?: TargetRoleProfile | null,
    calibration?: CareerProfileCalibration | null,
    completedCapabilities?: CompletedCapability[],
    existingRoadmap?: GrowthRoadmap | null,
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
    targetRoleProfile?: TargetRoleProfile | null,
    calibration?: CareerProfileCalibration | null,
    completedCapabilities: CompletedCapability[] = [],
    existingRoadmap?: GrowthRoadmap | null,
  ): Promise<CareerOsSyncResult> {
    const gapAnalysis = await careerGapAnalysisService.analyzeCareerGap(
      userProfile,
      careerGoal,
      targetRoleProfile,
      calibration,
    );

    // 已确认执行的路线不能因为一次简历校准被静默退回 planning。
    if (isRoadmapImmutableToAutoRegeneration(existingRoadmap)) {
      return { gapAnalysis, roadmap: existingRoadmap as GrowthRoadmap };
    }

    const candidate = await growthRoadmapService.generateGrowthRoadmap(
      {
        ...createGrowthRoadmapInput(
          userProfile,
          careerGoal,
          gapAnalysis,
          targetRoleProfile,
          calibration,
        ),
        completedCapabilities,
      },
    );

    return {
      gapAnalysis,
      roadmap: resolveSynchronizedRoadmap(existingRoadmap, candidate).roadmap,
    };
  }
}

export const careerOsSyncService = new DefaultCareerOsSyncService();
