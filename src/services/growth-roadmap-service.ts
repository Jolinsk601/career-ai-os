import type { CareerGapAnalysis } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type {
  GrowthRoadmap,
  GrowthRoadmapStage,
} from "@/types/growth-roadmap";
import type { UserProfile } from "@/types/user-profile";
import {
  getDurationAssessment,
  parseTargetDurationDays,
  recommendDurationDays,
  scheduleRoadmapStages,
} from "@/lib/growth-roadmap-planning";

export interface GrowthRoadmapService {
  generateGrowthRoadmap(
    userProfile: UserProfile,
    careerGoal: CareerGoal,
    careerGapAnalysis: CareerGapAnalysis,
  ): Promise<GrowthRoadmap>;
}

function createStage(
  goalId: string,
  order: number,
  stage: Omit<
    GrowthRoadmapStage,
    "stageId" | "startDay" | "endDay" | "plannedTaskCount"
  >,
): Omit<GrowthRoadmapStage, "startDay" | "endDay" | "plannedTaskCount"> {
  return {
    stageId: `${goalId}-stage-${order}`,
    ...stage,
  };
}

function existingAbilities(
  candidates: readonly string[],
  availableAbilities: ReadonlySet<string>,
): string[] {
  return candidates.filter((ability) => availableAbilities.has(ability));
}

function buildAIProductManagerStages(
  goalId: string,
  requiredAbilities: readonly string[],
  gapAbilities: readonly string[],
): Array<Omit<GrowthRoadmapStage, "startDay" | "endDay" | "plannedTaskCount">> {
  const requiredSet = new Set(requiredAbilities);
  const gapSet = new Set(gapAbilities);

  return [
    createStage(goalId, 1, {
      stageName: "AI基础能力",
      objective: "建立LLM和Agent基础认知",
      requiredAbilities: existingAbilities(["LLM基础理解"], requiredSet),
      relatedGaps: existingAbilities(["LLM基础理解"], gapSet),
      milestone: "完成AI基础学习",
    }),
    createStage(goalId, 2, {
      stageName: "AI产品设计能力",
      objective: "建立AI产品方案设计能力",
      requiredAbilities: existingAbilities(["AI产品设计"], requiredSet),
      relatedGaps: existingAbilities(["AI产品设计"], gapSet),
      milestone: "完成一份AI产品方案设计",
    }),
    createStage(goalId, 3, {
      stageName: "Agent项目实践",
      objective: "通过完整Agent项目验证AI产品能力",
      requiredAbilities: [...requiredAbilities],
      relatedGaps: [...gapAbilities],
      milestone: "完成Agent项目作品",
    }),
    createStage(goalId, 4, {
      stageName: "面试作品准备",
      objective: "形成作品集和面试表达能力",
      requiredAbilities: [],
      relatedGaps: [],
      milestone: "完成作品集与面试准备材料",
    }),
  ];
}

function buildGenericStages(
  goalId: string,
  targetRole: string,
  requiredAbilities: readonly string[],
  gapAbilities: readonly string[],
): Array<Omit<GrowthRoadmapStage, "startDay" | "endDay" | "plannedTaskCount">> {
  const foundationAbilities = gapAbilities.slice(0, 1);
  const coreAbilities = gapAbilities.slice(1);

  return [
    createStage(goalId, 1, {
      stageName: "核心能力基础",
      objective: foundationAbilities.length > 0
        ? `建立${foundationAbilities.join("、")}基础认知`
        : `巩固${targetRole}基础能力`,
      requiredAbilities:
        foundationAbilities.length > 0
          ? foundationAbilities
          : requiredAbilities.slice(0, 1),
      relatedGaps: foundationAbilities,
      milestone: "完成核心能力基础验证",
    }),
    createStage(goalId, 2, {
      stageName: "岗位核心能力",
      objective: coreAbilities.length > 0
        ? `系统提升${coreAbilities.join("、")}`
        : `达到${targetRole}核心能力要求`,
      requiredAbilities:
        coreAbilities.length > 0 ? coreAbilities : requiredAbilities.slice(1),
      relatedGaps: coreAbilities,
      milestone: "完成岗位核心能力验证",
    }),
    createStage(goalId, 3, {
      stageName: "项目实践",
      objective: `通过完整项目验证${targetRole}能力`,
      requiredAbilities: [...requiredAbilities],
      relatedGaps: [...gapAbilities],
      milestone: `完成一个${targetRole}方向项目`,
    }),
    createStage(goalId, 4, {
      stageName: "目标岗位准备",
      objective: "形成可展示的能力证明和岗位表达",
      requiredAbilities: [],
      relatedGaps: [],
      milestone: "完成作品集与岗位准备材料",
    }),
  ];
}

/** 纯本地 Mock；只编排已有岗位要求和 Gap，不生成任务或学习资源。 */
export class MockGrowthRoadmapService implements GrowthRoadmapService {
  async generateGrowthRoadmap(
    userProfile: UserProfile,
    careerGoal: CareerGoal,
    careerGapAnalysis: CareerGapAnalysis,
  ): Promise<GrowthRoadmap> {
    if (
      careerGoal.profileId !== userProfile.id ||
      careerGapAnalysis.goalId !== careerGoal.goalId
    ) {
      throw new Error("画像、目标岗位与能力差距数据不一致。");
    }

    const requiredAbilities = careerGapAnalysis.requiredAbilities.map(
      (requirement) => requirement.abilityName,
    );
    const gapAbilities = careerGapAnalysis.priorityOrder;
    const stageDrafts =
      (careerGoal.templateGoalId ?? careerGoal.goalId) ===
      "ai-product-manager"
      ? buildAIProductManagerStages(
          careerGoal.goalId,
          requiredAbilities,
          gapAbilities,
        )
      : buildGenericStages(
          careerGoal.goalId,
          careerGoal.roleName,
          requiredAbilities,
          gapAbilities,
        );

    const requestedDurationDays = parseTargetDurationDays(
      userProfile.careerPreference.targetPeriod,
    );
    const recommendedDuration = recommendDurationDays(
      careerGapAnalysis.overallGapScore,
    );
    const durationAssessment = getDurationAssessment(
      requestedDurationDays,
      recommendedDuration,
    );
    const stages = scheduleRoadmapStages(stageDrafts, requestedDurationDays);
    const createdAt = new Date().toISOString();

    return {
      goalId: careerGoal.goalId,
      targetRole: careerGoal.roleName,
      currentStage: stages[0].stageId,
      stages,
      targetDurationDays: requestedDurationDays,
      requestedDurationDays,
      recommendedDurationDays: recommendedDuration,
      intensity: durationAssessment.intensity,
      durationAssessment: durationAssessment.text,
      currentDay: 1,
      estimatedDuration: `${requestedDurationDays}天`,
      createdAt,
    };
  }
}

export const mockGrowthRoadmapService = new MockGrowthRoadmapService();
