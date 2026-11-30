import { calculateCareerMatchMetrics } from "@/lib/career-match-metrics";
import { createCareerGapAnalysisContext } from "@/lib/career-gap-context";
import type { CareerGapAnalysis } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type { CareerProfileCalibration } from "@/types/career-profile";
import type { TargetRoleProfile } from "@/types/jd-analysis";
import type { UserProfile } from "@/types/user-profile";

/**
 * 纯确定性 Gap 结果（不调用任何模型）。
 *
 * 复评只改等级，不改 JD，也不该让模型决定数值：等级 → Gap 必须由本地规则算出。
 * 因此把「指标 → CareerGapAnalysis」的组装抽出来，复评、保存工作区时都可复用，
 * 避免只刷新 analyzedAt 却留着旧等级（BUG-E2E-02）。
 */
export function buildDeterministicCareerGapAnalysis(input: {
  userProfile: UserProfile;
  selectedCareerGoal: CareerGoal;
  targetRoleProfile: TargetRoleProfile;
  calibration?: CareerProfileCalibration | null;
  now?: string;
}): CareerGapAnalysis {
  const now = input.now ?? new Date().toISOString();
  const metrics = calculateCareerMatchMetrics(
    input.userProfile,
    input.selectedCareerGoal,
    input.targetRoleProfile,
    input.calibration,
  );
  return {
    calculationVersion: "v1.0-deterministic",
    goalId: input.selectedCareerGoal.goalId,
    targetRoleProfileId: input.targetRoleProfile.id,
    targetRole: input.targetRoleProfile.targetRoleName,
    overallGapScore: metrics.gapScore,
    currentAbilities: metrics.currentAbilities,
    requiredAbilities: metrics.requiredAbilities,
    abilityGaps: metrics.abilityGaps,
    priorityOrder: metrics.priorityOrder,
    summary: metrics.summary,
    analyzedAt: now,
    analysisContext: createCareerGapAnalysisContext(
      input.targetRoleProfile,
      input.calibration ?? null,
    ),
    createdAt: now,
    updatedAt: now,
  };
}
