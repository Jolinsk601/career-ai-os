import { buildDeterministicCareerGapAnalysis } from "@/lib/career-gap-deterministic";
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

/**
 * Career Gap V1：只用确定性规则计算，**不调用任何模型**。
 *
 * 解释文案（reasoning / evidenceSummary / improvementStrategy）由
 * `POST /api/career-gap/explain` 按需生成，走 AI Gateway 与既有额度/限流/用量记录。
 *
 * 2026-12-01（BUG-E2E-08）：这里原来用相对 URL `fetch("/api/career-gap/explain")`
 * 在服务端自己请求自己。服务端没有页面 origin，相对 URL 在发出前就失败，
 * 于是复评/简历校准永远拿不到新解释，却没有任何错误暴露。
 * 设计结论：复评是确定性操作，不应在 GET/复评里静默消耗模型额度；
 * 新等级的 Gap 先带确定性兜底解释落库，解释文案按需重新生成。
 */
export class CareerGapAnalysisV1Service implements CareerGapAnalysisService {
  async analyzeCareerGap(
    userProfile: UserProfile,
    selectedCareerGoal: CareerGoal,
    targetRoleProfile?: TargetRoleProfile | null,
    calibration?: CareerProfileCalibration | null,
  ): Promise<CareerGapAnalysis> {
    if (!targetRoleProfile) {
      throw new Error("CAREER_GAP_ACTIVE_JD_REQUIRED");
    }
    return buildDeterministicCareerGapAnalysis({
      userProfile,
      selectedCareerGoal,
      targetRoleProfile,
      calibration,
    });
  }
}

export const careerGapAnalysisV1Service = new CareerGapAnalysisV1Service();
