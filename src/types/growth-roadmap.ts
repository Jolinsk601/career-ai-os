export interface GrowthRoadmapStage {
  stageId: string;
  stageName: string;
  objective: string;
  /** 阶段在目标周期中的起止天数（从 1 开始，包含首尾）。 */
  startDay: number;
  endDay: number;
  /** 用于首页与路线页展示阶段任务进度的规划基数。 */
  plannedTaskCount: number;
  requiredAbilities: string[];
  relatedGaps: string[];
  milestone: string;
}

export type GrowthIntensity = "standard" | "high-intensity";

/** 从当前能力状态到目标岗位要求之间的阶段规划。 */
export interface GrowthRoadmap {
  goalId: string;
  targetRole: string;
  currentStage: string;
  stages: GrowthRoadmapStage[];
  /** 用户最终确认的目标周期。 */
  targetDurationDays: number;
  /** 系统根据能力差距给出的建议周期。 */
  recommendedDurationDays: number;
  /** 用户原始请求的目标周期；与最终周期分开保存以便解释。 */
  requestedDurationDays: number;
  intensity: GrowthIntensity;
  durationAssessment: string;
  currentDay: number;
  estimatedDuration: string;
  createdAt: string;
}
