import {
  getCareerCompetencyModel,
  getCareerCompetencyModelByCompetencyIds,
} from "@/utils/careerCompetency";
import type {
  CareerGapAnalysis,
  CareerGapAnalysisContext,
} from "@/types/career-analysis";
import type { CareerProfileCalibration } from "@/types/career-profile";
import type { TargetRoleProfile } from "@/types/jd-analysis";

/**
 * 从当前生效的 JD、简历校准结果和能力模型生成 Gap 的输入版本。
 * 这个函数只读取输入版本，不执行任何 Gap 计算，也不依赖 DeepSeek。
 */
export function createCareerGapAnalysisContext(
  targetRoleProfile: TargetRoleProfile,
  calibration: CareerProfileCalibration | null | undefined,
): CareerGapAnalysisContext {
  const competencyModel =
    getCareerCompetencyModel(targetRoleProfile.targetRoleName) ??
    getCareerCompetencyModelByCompetencyIds(
      targetRoleProfile.analysis.competencies.map(
        (requirement) => requirement.competencyId,
      ),
    );

  return {
    targetRoleProfileId: targetRoleProfile.id,
    resumeVersion: calibration?.resumeSavedAt ?? "none",
    calibrationVersion: calibration?.analyzedAt ?? "none",
    capabilityAssessmentVersion: calibration?.capabilityAssessmentVersion ?? 0,
    competencyModelVersion: competencyModel?.version ?? "unknown",
  };
}

export function isCareerGapAnalysisContextEqual(
  left: CareerGapAnalysisContext | null | undefined,
  right: CareerGapAnalysisContext | null | undefined,
): boolean {
  if (!left || !right) return false;
  return (
    left.targetRoleProfileId === right.targetRoleProfileId &&
    left.resumeVersion === right.resumeVersion &&
    left.calibrationVersion === right.calibrationVersion &&
    left.capabilityAssessmentVersion === right.capabilityAssessmentVersion &&
    left.competencyModelVersion === right.competencyModelVersion
  );
}

/**
 * 把已有 Gap 的版本引用重绑到新的校准输入上（不重算数值）。
 *
 * 适用：补复评基线只新增 assessed 记录、等级没变（数值仍有效），但
 * `calibration.analyzedAt` 变了会让任务中心判定“没有能力 Gap”（BUG-E2E-05）。
 * 只在确定等级未变时使用；等级变了必须按确定性规则重算。
 */
export function rebindCareerGapAnalysisContext(
  analysis: CareerGapAnalysis,
  goalId: string,
  targetRoleProfile: TargetRoleProfile,
  calibration: CareerProfileCalibration | null | undefined,
): CareerGapAnalysis {
  const context = createCareerGapAnalysisContext(targetRoleProfile, calibration);
  if (isCareerGapAnalysisContextEqual(analysis.analysisContext, context)) {
    return analysis;
  }
  return {
    ...analysis,
    goalId,
    targetRoleProfileId: targetRoleProfile.id,
    analysisContext: context,
  };
}

/** 判断一份已保存的 Gap 结果是否对应当前目标岗位与能力校准输入。 */
export function isCareerGapAnalysisCurrent(
  analysis: CareerGapAnalysis | null | undefined,
  goalId: string,
  targetRoleProfile: TargetRoleProfile | null | undefined,
  calibration: CareerProfileCalibration | null | undefined,
): analysis is CareerGapAnalysis {
  if (!analysis || !targetRoleProfile) return false;
  return (
    analysis.goalId === goalId &&
    analysis.targetRoleProfileId === targetRoleProfile.id &&
    isCareerGapAnalysisContextEqual(
      analysis.analysisContext,
      createCareerGapAnalysisContext(targetRoleProfile, calibration),
    )
  );
}
