import { calculateCareerMatchMetrics } from "@/lib/career-match-metrics";
import type { CareerGapAnalysis } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type { UserProfile } from "@/types/user-profile";

export interface CareerGapAnalysisService {
  analyzeCareerGap(
    userProfile: UserProfile,
    selectedCareerGoal: CareerGoal,
  ): Promise<CareerGapAnalysis>;
}

/** 仅使用现有 AbilityTag 与目标岗位目录进行确定性 Gap 计算。 */
export class MockCareerGapAnalysisService
  implements CareerGapAnalysisService
{
  async analyzeCareerGap(
    userProfile: UserProfile,
    selectedCareerGoal: CareerGoal,
  ): Promise<CareerGapAnalysis> {
    const metrics = calculateCareerMatchMetrics(
      userProfile,
      selectedCareerGoal,
    );

    return {
      goalId: selectedCareerGoal.goalId,
      targetRole: selectedCareerGoal.roleName,
      overallGapScore: metrics.gapScore,
      currentAbilities: metrics.currentAbilities,
      requiredAbilities: metrics.requiredAbilities,
      abilityGaps: metrics.abilityGaps,
      priorityOrder: metrics.priorityOrder,
      analyzedAt: new Date().toISOString(),
    };
  }
}

export const mockCareerGapAnalysisService =
  new MockCareerGapAnalysisService();
