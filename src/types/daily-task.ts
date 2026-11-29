export type DailyTaskType = "learning" | "practice" | "reflection";

export type DailyTaskStatus =
  | "pending"
  | "in-progress"
  | "completed"
  | "replaced";

export type LearningMode = "qa" | "case-study" | "hands-on";

export type TaskGenerationSource = "deepseek" | "mock";

export type TaskGenerationMode = "initial" | "more" | "replacement";

export type TaskCompletionStatus =
  | "completed"
  | "partial"
  | "not-completed";

export type TaskLearningLevel = 0 | 1 | 2 | 3 | 4;

export type TaskArtifactType = "document" | "image" | "text" | "link";

export interface TaskSubmissionArtifact {
  artifactId: string;
  artifactType: TaskArtifactType;
  name: string;
  mimeType: string | null;
  size: number | null;
  /**
   * 文本答案、作品链接，或服务端从图片/Word 抽取出的文本。
   * 解析失败时为 null。
   */
  content: string | null;
  /** 附件没能解析出文字：仍存档并参与提交，但评审只能把它当有限证据。 */
  evidenceLimited?: boolean;
  /** 附件到期信息；上传响应里由服务端给出，旧附件可能没有。 */
  expiresAt?: string;
  daysUntilExpiry?: number;
  expiryStatus?: "active" | "expiring_soon" | "expired";
  expiryMessage?: string | null;
}

/** 用户对一次任务执行结果的结构化反馈。 */
export interface TaskFeedback {
  /** 用户提交的文字回答、作品链接或文件证据；不包含自我评分。 */
  artifacts: TaskSubmissionArtifact[];
  submittedAt: string;
}

export type TaskMasteryStatus = "mastered" | "developing" | "needs-support";

/** DeepSeek 对任务反馈的分析；fallback 时 source 会明确标记为 mock。 */
export interface TaskFeedbackAnalysis {
  summary: string;
  completionAssessment: TaskCompletionStatus;
  completionEvaluation: string;
  difficulties: string[];
  understandingAssessment: string;
  masteryStatus: TaskMasteryStatus;
  knowledgeSupplement: string[];
  abilityEvidence: string[];
  abilityChangeAssessment: string;
  strategyAdjustment: string;
  nextTaskSuggestion: string;
  stageReady: boolean;
  recommendedLearningMode: LearningMode | null;
  source: TaskGenerationSource;
  analyzedAt: string;
}

/** 从成长路线当前阶段拆解出的当日最小可执行任务。 */
export interface DailyTask {
  /** v0.2.2 is retained only so previously persisted tasks remain readable. */
  agentVersion: "v0.3.0-role-agnostic" | "v0.2.2-product-sequence" | "legacy";
  taskId: string;
  profileId: string;
  goalId: string;
  stageId: string;
  title: string;
  description: string;
  /** 任务难度层级：0 基础认知，4 项目实践。 */
  learningLevel: TaskLearningLevel;
  /** 本次成长行为要产生的能力变化。 */
  objective: string;
  /** 具体学习或分析内容，不是泛化学习主题。 */
  learningContent: string[];
  /** 用户需要形成的可验证实践产出。 */
  practiceOutput: string;
  taskType: DailyTaskType;
  learningMode: LearningMode;
  relatedAbilities: string[];
  relatedGaps: string[];
  recommendationReason: string;
  estimatedTime: string;
  status: DailyTaskStatus;
  verification: string;
  generationSource: TaskGenerationSource;
  generationMode: TaskGenerationMode;
  createdAt: string;
  feedback: TaskFeedback | null;
  feedbackAnalysis: TaskFeedbackAnalysis | null;
  /** 兼容 v0.2 既有会话数据；新流程以 feedback 为准。 */
  completionNote: string | null;
}
