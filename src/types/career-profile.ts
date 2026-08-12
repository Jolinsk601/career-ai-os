import type { AbilityTag } from "./ability";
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
  calculationVersion: "v0.2.1-complementary";
  profileId: string;
  goalId: string;
  calibratedProfile: UserProfile;
  currentAbilityTags: AbilityTag[];
  strengths: string[];
  abilityGaps: string[];
  /** 0-1，表示当前能力证据与目标岗位能力要求的初步匹配程度。 */
  targetMatchScore: number;
  matchReasons: string[];
  source: ResumeSource;
  sourceLabel: string;
  resumeSavedAt: string;
  analyzedAt: string;
}
