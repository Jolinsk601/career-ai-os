import type { AbilityLevel } from "./ability";

/** 一次任务完成后形成的能力等级变化记录。 */
export interface AbilityProgress {
  abilityId: string;
  abilityName: string;
  taskId?: string;
  taskTitle?: string;
  previousLevel: AbilityLevel;
  currentLevel: AbilityLevel;
  previousConfidence?: number;
  currentConfidence?: number;
  changeReason: string;
  evidence: string;
  profileId?: string;
  goalId?: string;
  assessmentSource?: "mock-rule";
  updatedAt: string;
}
