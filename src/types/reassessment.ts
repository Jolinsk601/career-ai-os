import type { CompetencyLevel } from "./career-competency";

/**
 * 阶段复评（方案 E）的数据结构。
 *
 * 存储位置：工作区快照的 `reassessment` 字段（服务端与浏览器共享同一份快照），
 * 前端据此展示“前后等级”。旧工作区没有该字段时按空状态兼容。
 */
export type ReassessmentTrigger = "manual" | "auto";

export type ReassessmentStatus = "completed" | "insufficient_evidence" | "failed";

export interface ReassessmentResultItem {
  competencyId: string;
  competencyName: string;
  beforeLevel: CompetencyLevel;
  afterLevel: CompetencyLevel;
  /** afterLevel - beforeLevel，未变化为 0。 */
  delta: number;
  rationale: string;
  confidence: number;
  /** 证据引用：任务 id 列表（可能为空）。 */
  evidenceRefs: string[];
}

export interface ReassessmentRun {
  runId: string;
  trigger: ReassessmentTrigger;
  stageId: string;
  stageTitle: string;
  status: ReassessmentStatus;
  startedAt: string;
  completedAt: string;
  results: ReassessmentResultItem[];
  /** 仅 insufficient_evidence / failed 时非空，供前端解释。 */
  insufficientReasons: string[];
  gapRecalculated: boolean;
  /**
   * Gap 解释文案是否还是确定性兜底、需要按需重新生成。
   * 复评不在当下调用模型（BUG-E2E-08），前端可提示“可重新生成解释”。
   */
  gapExplanationsPending?: boolean;
}

export interface ReassessmentState {
  /** 最近 20 次结果，新的在前。 */
  runs: ReassessmentRun[];
  lastManualAt: string | null;
  lastAutoRunAt: string | null;
  /** 已经自动复评过的阶段，避免同一阶段重复自动触发。 */
  lastAutoRunStageId: string | null;
  reminderDismissedStageId: string | null;
  reminderDismissedAt: string | null;
  /** 正在运行的复评（防重复点击/并发）；超过 5 分钟视为失效。 */
  running: { runId: string; startedAt: string } | null;
}
