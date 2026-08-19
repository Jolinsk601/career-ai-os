import {
  buildDeterministicGrowthRoadmap,
  parseTargetDuration,
} from "@/lib/growth-roadmap-planning";
import type { CareerGapAnalysis } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type { CareerProfileCalibration } from "@/types/career-profile";
import type {
  GrowthRoadmap,
  GrowthRoadmapGenerationOptions,
  GrowthRoadmapInput,
} from "@/types/growth-roadmap";
import type { UserProfile } from "@/types/user-profile";
import type { TargetRoleProfile } from "@/types/jd-analysis";
import {
  getCompetencyDependencyGraph,
  resolveCareerCompetencyModel,
} from "@/utils/careerCompetency";

export interface GrowthRoadmapService {
  generateGrowthRoadmap(
    input: GrowthRoadmapInput,
    options?: GrowthRoadmapGenerationOptions,
  ): Promise<GrowthRoadmap>;
}

export function resolveRoadmapModel(target: {
  roleName: string;
  templateGoalId?: string | null;
  goalId?: string | null;
}) {
  return resolveCareerCompetencyModel(target);
}

/**
 * 将现有 Career OS Workspace 转成 Roadmap Agent V1 契约。
 * Gap 直接复用 Career Gap Analysis V1 的 AbilityGap，不创建第二套类型。
 */
export function createGrowthRoadmapInput(
  userProfile: UserProfile,
  careerGoal: CareerGoal,
  careerGapAnalysis: CareerGapAnalysis,
  targetRoleProfile?: TargetRoleProfile | null,
  calibration?: CareerProfileCalibration | null,
): GrowthRoadmapInput {
  if (
    careerGoal.profileId !== userProfile.id ||
    careerGapAnalysis.goalId !== careerGoal.goalId
  ) {
    throw new Error("画像、目标岗位与能力差距数据不一致。");
  }

  const targetRole =
    targetRoleProfile?.targetRoleName ?? careerGoal.roleName;
  const model = resolveRoadmapModel({
    roleName: targetRole,
    templateGoalId: careerGoal.templateGoalId,
    goalId: careerGoal.goalId,
  });
  if (!model) {
    throw new Error(
      `暂未建立"${targetRole}"的职业胜任力模型，暂时无法生成成长路线。`,
    );
  }

  const abilityAssessment =
    calibration?.profileId === userProfile.id &&
    calibration.goalId === careerGoal.goalId
      ? calibration.abilityAssessments
      : [];
  const targetDuration = parseTargetDuration(
    userProfile.careerPreference.targetPeriod,
  );

  return {
    goalId: careerGoal.goalId,
    targetRole: {
      roleName: targetRole,
      ...(careerGoal.templateGoalId
        ? { templateGoalId: careerGoal.templateGoalId }
        : {}),
    },
    ...(targetDuration ? { targetDuration } : {}),
    abilityAssessment,
    gapAnalysis: careerGapAnalysis.abilityGaps,
    competencyDependencyGraph: getCompetencyDependencyGraph(model),
  };
}

/** 确定性本地实现；DeepSeek 不参与周期、排序、依赖或阶段边界计算。 */
export class DeterministicGrowthRoadmapService
  implements GrowthRoadmapService {
  async generateGrowthRoadmap(
    input: GrowthRoadmapInput,
    options: GrowthRoadmapGenerationOptions = {},
  ): Promise<GrowthRoadmap> {
    return buildDeterministicGrowthRoadmap(input, options);
  }
}

export const deterministicGrowthRoadmapService =
  new DeterministicGrowthRoadmapService();
