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
  /** 本次任务计入的证据权重；阶段复评时作为输入，不直接决定等级。 */
  evidenceWeight?: number;
  /** 本记录是否真的修改了正式能力等级。日常任务恒为 false。 */
  levelChangeApplied?: boolean;
  profileId?: string;
  goalId?: string;
  assessmentSource?: "mock-rule";
  updatedAt: string;
}
