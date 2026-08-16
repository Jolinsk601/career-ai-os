import type { AbilityTag } from "./ability";
import type { AbilityAssessment, ExperienceFact } from "./career-competency";
import type { UserProfile } from "./user-profile";

export type ResumeSource = "file" | "text";

/** Phase 1 职业档案入口保存的本地简历草稿；文件本体不会写入 sessionStorage。 */
export interface ResumeProfileDraft {
  profileId: string;
  goalId: string;
  source: ResumeSource;
  fileName: string | null;
  fileType: string | null;
  textContent: string | null;
  savedAt: string;
}

/** 问卷初始画像经职业档案校准后的结构化结果。 */
export interface CareerProfileCalibration {
  calculationVersion: "v1.0-competency-engine";
  profileId: string;
  goalId: string;
  /** 能力校准完成次数；旧 session 缺失时按 0 兼容。 */
  capabilityAssessmentVersion?: number;
  calibratedProfile: UserProfile;
  currentAbilityTags: AbilityTag[];
  /** Resume Analysis Agent 提取、且可回溯到简历原文的经历事实。 */
  experienceFacts: ExperienceFact[];
  /** Career Competency Engine 的完整维度判断结果。 */
  abilityAssessments: AbilityAssessment[];
  strengths: string[];
  abilityGaps: string[];
  /** 0-1，表示当前能力证据与目标岗位能力要求的初步匹配程度。 */
  targetMatchScore: number;
  matchReasons: string[];
  source: ResumeSource;
  sourceLabel: string;
  /** 服务端文档提取结果，用于登录账号的 ResumeRecord 持久化。 */
  rawResumeText: string;
  resumeSavedAt: string;
  analyzedAt: string;
}
