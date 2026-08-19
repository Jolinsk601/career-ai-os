import type { AbilityGap } from "./career-analysis";
import type { CompetencyEvaluation, CompetencyLevel } from "./career-competency";

export type RoadmapDurationStatus =
  | "reasonable"
  | "aggressive"
  | "too_short"
  | "extended"
  | "too_long";

export type RoadmapDurationMode = "standard" | "sprint";

export type RoadmapDurationSource = "user_input" | "system_estimate";

export interface RoadmapTargetDuration {
  value: number;
  unit: "day" | "month";
}

export interface DurationAssessment {
  status: RoadmapDurationStatus;
  estimatedRange: {
    min: number;
    max: number;
  };
  /** 只允许由文案层生成或使用确定性兜底，不参与任何数值计算。 */
  riskMessage: string;
}

export interface RoadmapDuration {
  estimatedRange: DurationAssessment["estimatedRange"];
  /** 阶段时间轴唯一允许读取的周期字段。 */
  selectedDays: number;
  mode: RoadmapDurationMode;
  source: RoadmapDurationSource;
}

export interface VerificationItem {
  competencyId: string;
  competencyName: string;
  targetLevel: CompetencyLevel;
  suggestedAction: string;
}

export type RoadmapStatus =
  | "planning"
  | "executing"
  | "adjusting"
  | "completed";

export type RoadmapStageStatus = "pending" | "active" | "completed";

export interface CompletedCapability {
  competencyId: string;
  competencyName: string;
  level: CompetencyLevel;
  completedAt: string;
  acceptanceResult: string;
}

export interface RoadmapAdjustmentPolicy {
  windowDays: number;
  maxAdjustments: number;
}

export interface RoadmapAdjustmentRecord {
  adjustmentId: string;
  fromVersion: number;
  toVersion: number;
  adjustedAt: string;
  adjustmentReason: string;
  completionProgress: number;
  previousDurationDays: number;
  nextDurationDays: number;
}

export interface RoadmapStage {
  stageId: string;
  title: string;
  duration: {
    startDay: number;
    endDay: number;
  };
  objective: string;
  /** 只保存 Career Competency Model 的稳定 competencyId。 */
  relatedCompetencies: string[];
  tasks: string[];
  completionCriteria: string[];
  /** unknown 前置能力仅形成验证提醒，不会进入 relatedCompetencies。 */
  prerequisiteVerificationNotes: string[];
  status: RoadmapStageStatus;

  /** 以下字段保留给现有 Task Agent / Dashboard 消费者，均由上方结构投影。 */
  stageName: string;
  startDay: number;
  endDay: number;
  plannedTaskCount: number;
  requiredAbilities: string[];
  relatedGaps: string[];
  milestone: string;
}

export type GrowthRoadmapStage = RoadmapStage;

export type GrowthIntensity = "standard" | "high-intensity";

export interface CompetencyDependencyGraph {
  [competencyId: string]: string[];
}

/** 直接复用 Gap V1 的 AbilityGap，不定义第二套 Roadmap Gap 类型。 */
export interface GrowthRoadmapInput {
  goalId: string;
  targetRole: {
    roleName: string;
    /** 可选：成长目标的内部稳定 ID，用于按 ID 精确匹配职业胜任力模型。 */
    templateGoalId?: string;
  };
  targetDuration?: RoadmapTargetDuration;
  abilityAssessment: CompetencyEvaluation[];
  gapAnalysis: AbilityGap[];
  competencyDependencyGraph: CompetencyDependencyGraph;
  /** 路线调整时由 Growth State 注入；匹配 competencyId 且等级达标的 Gap 会被跳过。 */
  completedCapabilities?: CompletedCapability[];
}

export interface GrowthRoadmapGenerationOptions {
  /** user 使用用户目标周期；estimated 使用系统估算下限。 */
  durationChoice?: "user" | "estimated";
  /** 自定义周期会重新经过 Duration Planner，而不是直接覆盖时间轴。 */
  targetDuration?: RoadmapTargetDuration;
  /** 新建路线默认为 planning；调整草稿保持 adjusting。 */
  roadmapStatus?: Extract<RoadmapStatus, "planning" | "adjusting">;
}

export interface RoadmapVersionArchive {
  version: number;
  completionProgress: number;
  adjustmentReason: string;
  archivedAt: string;
  duration: RoadmapDuration;
  currentStage: string;
  stages: RoadmapStage[];
  /** 已验收阶段的只读快照；不再进入 Task Agent 的当前阶段计算。 */
  completedStages: RoadmapStage[];
  verificationItems: VerificationItem[];
  createdAt: string;
}

/** 从当前能力状态到目标岗位要求之间的阶段规划。 */
export interface GrowthRoadmap {
  /** 数据格式版本与业务路线版本分离，避免字符串版本承担两种语义。 */
  schemaVersion: "v1.2-cycle-management";
  roadmapVersion: number;
  goalId: string;
  targetRole: string;
  currentStage: string;
  duration: RoadmapDuration;
  durationAssessment: DurationAssessment;
  stages: RoadmapStage[];
  /** 已验收阶段的只读快照；不再进入 Task Agent 的当前阶段计算。 */
  completedStages: RoadmapStage[];
  verificationItems: VerificationItem[];
  narrativeSource: "deepseek" | "fallback";
  roadmapStatus: RoadmapStatus;
  completedStageIds: string[];
  completedCapabilities: CompletedCapability[];
  adjustmentPolicy: RoadmapAdjustmentPolicy;
  adjustments: RoadmapAdjustmentRecord[];
  versionHistory: RoadmapVersionArchive[];
  statusChangedAt: string;
  completedAt: string | null;
  completionReason: "all-stages-accepted" | "user-ended-early" | null;
  currentDay: number;
  createdAt: string;

  /** 兼容既有 Dashboard / Task Agent；值始终由 duration 投影。 */
  targetDurationDays: number;
  requestedDurationDays: number;
  recommendedDurationDays: number;
  intensity: GrowthIntensity;
  estimatedDuration: string;
}
