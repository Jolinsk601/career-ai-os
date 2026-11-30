import type { AbilityProgress } from "./ability-progress";
import type { CapabilityAssessmentSession } from "./capability-assessment";
import type { ReassessmentState } from "./reassessment";
import type { CareerGapAnalysis } from "./career-analysis";
import type { CareerGoalAnalysis } from "./career-goal-analysis";
import type { CareerAsset } from "./career-asset";
import type { CareerCoachConversation } from "./career-coach";
import type { AbilityAssessment, ExperienceFact } from "./career-competency";
import type { CareerGoal } from "./career-goal";
import type {
  CareerProfileCalibration,
  ResumeProfileDraft,
} from "./career-profile";
import type { DailyTask } from "./daily-task";
import type { CompletedCapability, GrowthRoadmap } from "./growth-roadmap";
import type { TargetRoleProfile } from "./jd-analysis";
import type {
  GrowthRecord as TaskAgentGrowthRecord,
  LearningPreference,
  TaskHistoryEntry,
} from "./task-agent";
import type { UnsupportedRoleRequest } from "./unsupported-role-request";
import type { UserProfile } from "./user-profile";

export interface User {
  id: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export interface CareerProfile {
  id: string;
  userId: string;
  targetRole: string;
  careerStage: string;
  profileSummary: string;
  strengths: string[];
  weaknesses: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ResumeRecord {
  id: string;
  userId: string;
  fileName: string | null;
  fileUrl: string | null;
  rawText: string;
  experienceFacts: ExperienceFact[];
  createdAt: string;
}

export interface CompetencyAssessment {
  id: string;
  userId: string;
  competencyName: string;
  assessmentStatus: AbilityAssessment["assessmentStatus"];
  level: AbilityAssessment["level"];
  confidence: number;
  reasoning: string;
  evidence: AbilityAssessment["evidence"];
  createdAt: string;
}

export type GrowthRecordType =
  | "learning"
  | "task-completion"
  | "ability-change"
  | "stage-transition";

export interface GrowthRecord {
  id: string;
  userId: string;
  recordType: GrowthRecordType;
  content: unknown;
  createdAt: string;
}

export type UserMemoryType =
  | "long-term-goal"
  | "background"
  | "strength"
  | "weakness"
  | "preference";

/** 仅预留数据契约，本阶段不创建或推理任何 Memory。 */
export interface UserMemory {
  id: string;
  userId: string;
  memoryType: UserMemoryType;
  content: unknown;
  importance: number;
  createdAt: string;
}

/** 登录账号持久化与游客 sessionStorage 共用的数据边界。 */
export interface CareerWorkspaceSnapshot {
  userProfile: UserProfile | null;
  selectedCareerGoal: CareerGoal | null;
  /** 职业目标分析报告；旧工作区没有该字段时按 null 兼容。 */
  careerGoalAnalysis?: CareerGoalAnalysis | null;
  resumeProfileDraft: ResumeProfileDraft | null;
  careerProfileCalibration: CareerProfileCalibration | null;
  careerGapAnalysis: CareerGapAnalysis | null;
  growthRoadmap: GrowthRoadmap | null;
  completedCapabilities: CompletedCapability[];
  dailyTasks: DailyTask[];
  abilityProgress: AbilityProgress[];
  taskHistory: TaskHistoryEntry[];
  learningPreference: LearningPreference | null;
  growthRecord: TaskAgentGrowthRecord | null;
  careerAssets: CareerAsset[];
  careerCoachConversation: CareerCoachConversation | null;
  targetRoleProfiles: TargetRoleProfile[];
  /** 当前能力验证会话；旧工作区没有该字段时按 null 兼容。 */
  capabilityAssessmentSession?: CapabilityAssessmentSession | null;
  /**
   * 用户希望后续开放的岗位（探索态）。不进入正式目标链路；
   * 旧工作区没有该字段时按空数组兼容。
   */
  unsupportedRoleRequests?: UnsupportedRoleRequest[];
  /**
   * 阶段复评（方案 E）状态与历史；旧工作区没有该字段时按空状态兼容。
   * 服务端权威字段：GET 可能带回，客户端 PUT 不得再提交该字段。
   */
  reassessment?: ReassessmentState | null;
}

export interface AuthSessionState {
  user: User | null;
  mode: "guest" | "authenticated";
}
