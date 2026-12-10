import type { CareerState } from "./career-state";

export type QuestionType = "single_choice" | "multiple_choice" | "text";

export type QuestionBankSegment =
  | "explore"
  | "transition"
  | "growth"
  | "unemployed";

export type QuestionOutputField =
  | "assetTarget"
  | "incomeExpectation"
  | "explorationStatus"
  | "experienceHistory"
  | "dislikeDirection"
  | "interestDirection"
  | "targetPeriod"
  | "currentRole"
  | "transitionReason"
  | "targetDirection"
  | "targetDirectionStatus"
  | "transferableAbility"
  | "careerObstacle"
  | "careerLevel"
  | "growthObstacle"
  | "growthDirection"
  | "representativeAchievement"
  | "previousRole"
  | "previousExperienceYears"
  | "industryExperience"
  | "leavingReason"
  | "dislikeRole"
  | "jobSearchObstacle"
  | "jobSearchStatus"
  | "jobSearchPeriod";

export interface QuestionDefinition {
  questionId: string;
  questionText: string;
  questionType: QuestionType;
  options?: readonly string[];
  allowCustomInput?: boolean;
  /** 多选题最大可选数量；未设置表示不限制。 */
  maxSelections?: number;
  outputFields: readonly QuestionOutputField[];
  purpose?: readonly string[];
  /** 选填题可以跳过，不阻塞进入下一题。 */
  optional?: boolean;
}

export interface QuestionSet {
  careerState: CareerState;
  bankSegment: QuestionBankSegment;
  title: string;
  userGoals: readonly string[];
  questions: readonly QuestionDefinition[];
}

export type QuestionResponseValue = string | string[];

export interface QuestionResponse {
  questionId: string;
  value: QuestionResponseValue;
  customInput: string | null;
  answeredAt: string;
}

export type QuestionSessionStatus = "in-progress" | "completed";

/** 可直接放入客户端状态或持久化层的纯 JSON 问答会话。 */
export interface QuestionSession {
  id: string;
  careerState: CareerState;
  currentQuestionIndex: number;
  responses: Record<string, QuestionResponse>;
  status: QuestionSessionStatus;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface QuestionProgress {
  current: number;
  total: number;
  answered: number;
  percent: number;
  isComplete: boolean;
}

export type QuestionnaireOutput = Partial<
  Record<QuestionOutputField, QuestionResponseValue>
>;
