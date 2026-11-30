import type { CareerProfileCalibration } from "@/types/career-profile";
import type { CompetencyLevel } from "@/types/career-competency";
import type { DailyTask } from "@/types/daily-task";
import type { GrowthRoadmap } from "@/types/growth-roadmap";
import type {
  ReassessmentRun,
  ReassessmentState,
  ReassessmentStatus,
} from "@/types/reassessment";
import type { TaskHistoryEntry } from "@/types/task-agent";

/**
 * 阶段复评（方案 E）的确定性规则。
 *
 * 用户已拍板：
 * - 阶段任务全部通过后自动触发一次；
 * - 用户可主动申请，但需“自上次复评以来新增通过 ≥2 个任务”，且每天只能手动一次；
 * - 阶段结束 7 天内未复评时提醒；
 * - 证据不足返回 insufficient_evidence，不产生任何等级变化。
 *
 * 本模块不调用 LLM：等级变化完全由“任务证据数量 + 现有等级”决定，
 * 符合“LLM 不改等级、单任务不升级”的硬规则。
 */

export const REASSESSMENT_POLICY = {
  /** 手动申请要求的新增通过任务数。 */
  manualMinNewPassedTasks: 2,
  /** 手动申请冷却（自然日，北京时间）。 */
  manualCooldownDays: 1,
  /** 阶段剩余天数 <= 该值时给提醒。 */
  reminderLeadDays: 7,
  /** running 状态超过该时长视为失效，允许重新发起。 */
  staleRunningMs: 5 * 60 * 1000,
  /** 每次能力升级需要的“通过任务”数量。 */
  evidenceTasksPerLevelUp: 2,
  maxRunsKept: 20,
} as const;

const LEVELS: CompetencyLevel[] = ["Lv0", "Lv1", "Lv2", "Lv3", "Lv4"];
const CHINA_OFFSET_MS = 8 * 60 * 60 * 1000;

export function levelRank(level: CompetencyLevel | null | undefined): number {
  if (!level) return 1;
  const index = LEVELS.indexOf(level);
  return index >= 0 ? index : 1;
}

export function rankToLevel(rank: number): CompetencyLevel {
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, rank))]!;
}

export function createEmptyReassessmentState(): ReassessmentState {
  return {
    runs: [],
    lastManualAt: null,
    lastAutoRunAt: null,
    lastAutoRunStageId: null,
    reminderDismissedStageId: null,
    reminderDismissedAt: null,
    running: null,
  };
}

/** 旧快照没有该字段 / 字段残缺时统一成空状态，避免接口 500。 */
export function normalizeReassessmentState(
  value: unknown,
): ReassessmentState {
  if (!value || typeof value !== "object") return createEmptyReassessmentState();
  const raw = value as Partial<ReassessmentState>;
  const runs = Array.isArray(raw.runs)
    ? raw.runs.filter((run): run is ReassessmentRun =>
        Boolean(run && typeof run === "object" && typeof run.runId === "string"),
      )
    : [];
  return {
    runs: runs.slice(0, REASSESSMENT_POLICY.maxRunsKept),
    lastManualAt: typeof raw.lastManualAt === "string" ? raw.lastManualAt : null,
    lastAutoRunAt: typeof raw.lastAutoRunAt === "string" ? raw.lastAutoRunAt : null,
    lastAutoRunStageId:
      typeof raw.lastAutoRunStageId === "string" ? raw.lastAutoRunStageId : null,
    reminderDismissedStageId:
      typeof raw.reminderDismissedStageId === "string"
        ? raw.reminderDismissedStageId
        : null,
    reminderDismissedAt:
      typeof raw.reminderDismissedAt === "string" ? raw.reminderDismissedAt : null,
    running: raw.running && typeof raw.running.runId === "string"
      ? raw.running
      : null,
  };
}

function chinaDayStart(now: Date): number {
  const shifted = new Date(now.getTime() + CHINA_OFFSET_MS);
  return (
    Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate(),
    ) - CHINA_OFFSET_MS
  );
}

/** 两个时间是否属于同一个北京自然日（手动复评每天一次判定用）。 */
export function isSameChinaDay(left: string, right: Date = new Date()): boolean {
  const leftTime = Date.parse(left);
  if (!Number.isFinite(leftTime)) return false;
  return chinaDayStart(new Date(leftTime)) === chinaDayStart(right);
}

function nextChinaDayStart(now: Date): string {
  return new Date(chinaDayStart(now) + 24 * 60 * 60 * 1000).toISOString();
}

function stageTasks(roadmap: GrowthRoadmap, tasks: DailyTask[]): DailyTask[] {
  return tasks.filter(
    (task) =>
      task.stageId === roadmap.currentStage && task.status !== "replaced",
  );
}

/** 任务通过时间：优先用提交反馈时间，其次从 taskHistory 的完成事件里找。 */
export function taskPassedAt(
  task: DailyTask,
  history: TaskHistoryEntry[] = [],
): string | null {
  if (task.status !== "completed") return null;
  if (task.feedback?.submittedAt) return task.feedback.submittedAt;
  const entry = history.find(
    (item) =>
      item.task.taskId === task.taskId &&
      item.event === "completed",
  );
  return entry?.recordedAt ?? null;
}

export function lastAssessmentAt(state: ReassessmentState): string | null {
  const times = state.runs
    .map((run) => run.completedAt)
    .filter((value): value is string => typeof value === "string");
  const manual = state.lastManualAt ? [state.lastManualAt] : [];
  const auto = state.lastAutoRunAt ? [state.lastAutoRunAt] : [];
  const all = [...times, ...manual, ...auto];
  if (all.length === 0) return null;
  return all.sort().at(-1) ?? null;
}

/** “自上次复评以来新增通过的任务数”。 */
export function countNewPassedTasks(
  tasks: DailyTask[],
  history: TaskHistoryEntry[],
  state: ReassessmentState,
): number {
  const since = lastAssessmentAt(state);
  return tasks.filter((task) => {
    const passedAt = taskPassedAt(task, history);
    if (!passedAt) return false;
    return !since || passedAt > since;
  }).length;
}

export interface ManualEligibility {
  eligible: boolean;
  reasons: string[];
  newPassedTaskCount: number;
  daysSinceLastAssessment: number | null;
  nextAvailableAt: string | null;
}

export function getManualEligibility(input: {
  roadmap: GrowthRoadmap | null;
  tasks: DailyTask[];
  history: TaskHistoryEntry[];
  state: ReassessmentState;
  now?: Date;
}): ManualEligibility {
  const now = input.now ?? new Date();
  const { roadmap, state } = input;
  const reasons: string[] = [];

  if (!roadmap) {
    return {
      eligible: false,
      reasons: ["还没有生成成长路线，无法进行阶段复评。"],
      newPassedTaskCount: 0,
      daysSinceLastAssessment: null,
      nextAvailableAt: null,
    };
  }
  if (roadmap.roadmapStatus !== "executing") {
    reasons.push("成长路线不在执行中，阶段复评只对执行中的路线开放。");
  }

  const tasks = stageTasks(roadmap, input.tasks);
  const newPassed = countNewPassedTasks(tasks, input.history, state);
  if (tasks.length > 0 && newPassed < REASSESSMENT_POLICY.manualMinNewPassedTasks) {
    reasons.push(
      `自上次复评以来新增通过任务 ${newPassed} 个，主动申请至少需要 ${REASSESSMENT_POLICY.manualMinNewPassedTasks} 个。`,
    );
  }

  const since = lastAssessmentAt(state);
  const daysSinceLastAssessment = since
    ? Math.floor((now.getTime() - Date.parse(since)) / (24 * 60 * 60 * 1000))
    : null;

  let nextAvailableAt: string | null = null;
  if (state.lastManualAt) {
    const lastDay = chinaDayStart(new Date(state.lastManualAt));
    if (lastDay === chinaDayStart(now)) {
      nextAvailableAt = nextChinaDayStart(now);
      reasons.push("今天已经手动复评过一次，明天可以再次申请。");
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    newPassedTaskCount: newPassed,
    daysSinceLastAssessment,
    nextAvailableAt,
  };
}

/** 阶段任务全部通过、且该阶段还没自动复评过 → 待自动触发。 */
export function isAutoReassessmentPending(
  roadmap: GrowthRoadmap | null,
  tasks: DailyTask[],
  state: ReassessmentState,
): boolean {
  if (!roadmap || roadmap.roadmapStatus !== "executing") return false;
  if (state.lastAutoRunStageId === roadmap.currentStage) return false;
  const current = stageTasks(roadmap, tasks);
  if (current.length === 0) return false;
  return current.every((task) => task.status === "completed");
}

export interface ReminderState {
  due: boolean;
  dismissible: boolean;
  lastDismissedAt: string | null;
}

export function getReminderState(input: {
  roadmap: GrowthRoadmap | null;
  state: ReassessmentState;
}): ReminderState {
  const { roadmap, state } = input;
  if (!roadmap || roadmap.roadmapStatus !== "executing") {
    return { due: false, dismissible: false, lastDismissedAt: state.reminderDismissedAt };
  }
  const stage = roadmap.stages.find((item) => item.stageId === roadmap.currentStage);
  if (!stage) {
    return { due: false, dismissible: false, lastDismissedAt: state.reminderDismissedAt };
  }
  const daysLeft = stage.endDay - roadmap.currentDay;
  const stageAssessed = state.runs.some(
    (run) => run.stageId === stage.stageId && run.status !== "failed",
  );
  const dismissed =
    state.reminderDismissedStageId === stage.stageId &&
    Boolean(state.reminderDismissedAt);
  const due =
    daysLeft <= REASSESSMENT_POLICY.reminderLeadDays && !stageAssessed && !dismissed;
  return {
    due,
    dismissible: due,
    lastDismissedAt: state.reminderDismissedAt,
  };
}

export interface StageEvaluation {
  status: Extract<ReassessmentStatus, "completed" | "insufficient_evidence">;
  results: ReassessmentRun["results"];
  insufficientReasons: string[];
  /** 需要写回校准结果的新等级。 */
  levelUpdates: Array<{ competencyId: string; level: CompetencyLevel }>;
}

/**
 * 按阶段能力逐项判定：同一能力在当前阶段有 ≥2 个通过任务 → 升一级（上限 Lv4）。
 * 证据不足的能力不改等级，并给出原因。
 */
export function evaluateStageReassessment(input: {
  roadmap: GrowthRoadmap;
  tasks: DailyTask[];
  calibration: CareerProfileCalibration | null;
  now?: Date;
  /** 已有复评记录：同一任务不能重复当证据，避免重跑时连跳等级。 */
  state?: ReassessmentState;
}): StageEvaluation {
  const stage = input.roadmap.stages.find(
    (item) => item.stageId === input.roadmap.currentStage,
  );
  if (!stage) {
    return {
      status: "insufficient_evidence",
      results: [],
      insufficientReasons: ["当前阶段信息缺失，无法复评。"],
      levelUpdates: [],
    };
  }
  const assessments = input.calibration?.abilityAssessments ?? [];
  const byId = new Map(assessments.map((item) => [item.competencyId, item]));
  const tasks = stageTasks(input.roadmap, input.tasks);
  const usedEvidence = new Set(
    (input.state?.runs ?? [])
      .filter((run) => run.stageId === stage.stageId)
      .flatMap((run) => run.results.flatMap((item) => item.evidenceRefs)),
  );
  const results: ReassessmentRun["results"] = [];
  const insufficientReasons: string[] = [];
  const levelUpdates: StageEvaluation["levelUpdates"] = [];
  const now = input.now ?? new Date();

  for (const competencyId of stage.relatedCompetencies) {
    const assessment = byId.get(competencyId);
    const competencyName = assessment?.competency ?? competencyId;
    if (!assessment || assessment.assessmentStatus !== "assessed") {
      insufficientReasons.push(
        `「${competencyName}」还没有完成能力校准，不能进入阶段复评。`,
      );
      continue;
    }
    const evidenceTasks = tasks.filter(
      (task) =>
        task.status === "completed" &&
        !usedEvidence.has(task.taskId) &&
        task.relatedAbilities.some(
          (ability) => ability.trim() === competencyName.trim(),
        ),
    );
    const beforeLevel = assessment.level;
    if (
      evidenceTasks.length < REASSESSMENT_POLICY.evidenceTasksPerLevelUp ||
      levelRank(beforeLevel) >= LEVELS.length - 1
    ) {
      if (levelRank(beforeLevel) >= LEVELS.length - 1) {
        results.push({
          competencyId,
          competencyName,
          beforeLevel,
          afterLevel: beforeLevel,
          delta: 0,
          rationale: `「${competencyName}」已达到 Lv4，无需继续升级。`,
          confidence: 0.9,
          evidenceRefs: evidenceTasks.map((task) => task.taskId),
        });
      } else {
        insufficientReasons.push(
          `「${competencyName}」当前阶段只有 ${evidenceTasks.length} 个通过任务，至少需要 ${REASSESSMENT_POLICY.evidenceTasksPerLevelUp} 个才能升级。`,
        );
      }
      continue;
    }
    const afterLevel = rankToLevel(levelRank(beforeLevel) + 1);
    results.push({
      competencyId,
      competencyName,
      beforeLevel,
      afterLevel,
      delta: levelRank(afterLevel) - levelRank(beforeLevel),
      rationale: `本阶段完成 ${evidenceTasks.length} 个通过任务，形成可验证证据，等级由 ${beforeLevel} 升到 ${afterLevel}。`,
      confidence: Math.min(0.95, 0.5 + evidenceTasks.length * 0.1),
      evidenceRefs: evidenceTasks.map((task) => task.taskId),
    });
    levelUpdates.push({ competencyId, level: afterLevel });
  }

  if (stage.relatedCompetencies.length === 0) {
    insufficientReasons.push("当前阶段没有可复评的能力项。");
  }

  const status =
    levelUpdates.length > 0 ? "completed" : "insufficient_evidence";
  void now;
  return { status, results, insufficientReasons, levelUpdates };
}

/** 把新等级写回校准结果（不动其它字段）。 */
export function applyLevelUpdates(
  calibration: CareerProfileCalibration | null,
  updates: StageEvaluation["levelUpdates"],
): CareerProfileCalibration | null {
  if (!calibration || updates.length === 0) return calibration;
  const byId = new Map(updates.map((item) => [item.competencyId, item.level]));
  return {
    ...calibration,
    abilityAssessments: calibration.abilityAssessments.map((assessment) => {
      const next = byId.get(assessment.competencyId);
      if (!next) return assessment;
      // 等级只升不降：即使重复触发也不能把已升级的结果写回旧值。
      const level =
        levelRank(next) >= levelRank(assessment.level)
          ? next
          : assessment.level;
      return { ...assessment, level } as typeof assessment;
    }),
    analyzedAt: new Date().toISOString(),
  };
}

export function appendRun(
  state: ReassessmentState,
  run: ReassessmentRun,
): ReassessmentState {
  return {
    ...state,
    runs: [run, ...state.runs].slice(0, REASSESSMENT_POLICY.maxRunsKept),
    lastManualAt: run.trigger === "manual" ? run.completedAt : state.lastManualAt,
    lastAutoRunAt: run.trigger === "auto" ? run.completedAt : state.lastAutoRunAt,
    lastAutoRunStageId:
      run.trigger === "auto" ? run.stageId : state.lastAutoRunStageId,
    running: null,
  };
}
