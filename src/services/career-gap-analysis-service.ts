import { calculateCareerMatchMetrics } from "@/lib/career-match-metrics";
import { createCareerGapAnalysisContext } from "@/lib/career-gap-context";
import type { CareerGapAnalysis } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type { CareerProfileCalibration } from "@/types/career-profile";
import type { UserProfile } from "@/types/user-profile";
import type { TargetRoleProfile } from "@/types/jd-analysis";

export interface CareerGapAnalysisService {
  analyzeCareerGap(
    userProfile: UserProfile,
    selectedCareerGoal: CareerGoal,
    targetRoleProfile?: TargetRoleProfile | null,
    calibration?: CareerProfileCalibration | null,
  ): Promise<CareerGapAnalysis>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readExplanationText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && Array.from(text).length <= maxLength ? text : null;
}

async function requestGapExplanations(
  gaps: CareerGapAnalysis["abilityGaps"],
): Promise<Map<string, {
  reasoning: string;
  evidenceSummary: string;
  improvementStrategy: string;
}>> {
  try {
    const response = await fetch("/api/career-gap/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gaps }),
    });
    if (!response.ok) return new Map();
    const payload = (await response.json()) as unknown;
    if (!isRecord(payload) || !Array.isArray(payload.explanations)) {
      return new Map();
    }
    const allowedIds = new Set(gaps.map((gap) => gap.competencyId));
    const explanations = new Map<string, {
      reasoning: string;
      evidenceSummary: string;
      improvementStrategy: string;
    }>();
    for (const item of payload.explanations) {
      if (!isRecord(item) || typeof item.competencyId !== "string") continue;
      const reasoning = readExplanationText(item.reasoning, 160);
      const evidenceSummary = readExplanationText(item.evidenceSummary, 100);
      const improvementStrategy = readExplanationText(
        item.improvementStrategy,
        120,
      );
      if (
        !allowedIds.has(item.competencyId) ||
        !reasoning ||
        !evidenceSummary ||
        !improvementStrategy
      ) continue;
      explanations.set(item.competencyId, {
        reasoning,
        evidenceSummary,
        improvementStrategy,
      });
    }
    return explanations;
  } catch (error) {
    console.warn("[CareerGap] DeepSeek explanation unavailable", error);
    return new Map();
  }
}

/** Career Gap V1：确定性计算永远先完成，DeepSeek 解释失败时使用本地兜底。 */
export class CareerGapAnalysisV1Service
  implements CareerGapAnalysisService
{
  async analyzeCareerGap(
    userProfile: UserProfile,
    selectedCareerGoal: CareerGoal,
    targetRoleProfile?: TargetRoleProfile | null,
    calibration?: CareerProfileCalibration | null,
  ): Promise<CareerGapAnalysis> {
    if (!targetRoleProfile) {
      throw new Error("CAREER_GAP_ACTIVE_JD_REQUIRED");
    }
    const metrics = calculateCareerMatchMetrics(
      userProfile,
      selectedCareerGoal,
      targetRoleProfile,
      calibration,
    );

    const explanations = await requestGapExplanations(
      metrics.abilityGaps.filter(
        (gap) => gap.assessmentStatus !== "unknown",
      ),
    );
    const abilityGaps = metrics.abilityGaps.map((gap) => {
      const explanation = explanations.get(gap.competencyId);
      return explanation
        ? { ...gap, ...explanation, explanationSource: "deepseek" as const }
        : gap;
    });

    const now = new Date().toISOString();
    return {
      calculationVersion: "v1.0-deterministic",
      goalId: selectedCareerGoal.goalId,
      targetRoleProfileId: targetRoleProfile.id,
      targetRole: targetRoleProfile.targetRoleName,
      overallGapScore: metrics.gapScore,
      currentAbilities: metrics.currentAbilities,
      requiredAbilities: metrics.requiredAbilities,
      abilityGaps,
      priorityOrder: metrics.priorityOrder,
      summary: metrics.summary,
      analyzedAt: now,
      analysisContext: createCareerGapAnalysisContext(
        targetRoleProfile,
        calibration,
      ),
      createdAt: now,
      updatedAt: now,
    };
  }
}

export const careerGapAnalysisV1Service =
  new CareerGapAnalysisV1Service();
