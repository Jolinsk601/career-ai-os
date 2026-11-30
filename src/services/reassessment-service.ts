import "server-only";

import { randomUUID } from "node:crypto";

import { userDataRepository } from "@/data/repository";
import { careerGapAnalysisService } from "@/services/career-gap-analysis";
import {
  REASSESSMENT_POLICY,
  appendRun,
  applyLevelUpdates,
  countNewPassedTasks,
  evaluateStageReassessment,
  getManualEligibility,
  getReminderState,
  isAutoReassessmentPending,
  normalizeReassessmentState,
  type ManualEligibility,
} from "@/lib/reassessment-policy";
import type { CareerWorkspaceSnapshot } from "@/types/user-data";
import {
  applyBaselineToWorkspace,
  ensureReassessmentBaseline,
  type ReassessmentReadiness,
} from "@/services/reassessment-baseline-service";
import type {
  ReassessmentRun,
  ReassessmentState,
  ReassessmentTrigger,
} from "@/types/reassessment";

export class ReassessmentError extends Error {
  constructor(
    public readonly code:
      | "NOT_ELIGIBLE"
      | "REASSESSMENT_DAILY_LIMIT"
      | "ALREADY_RUNNING"
      | "WORKSPACE_CONFLICT"
      | "NO_WORKSPACE",
    message: string,
    public readonly details: {
      reasons?: string[];
      nextAvailableAt?: string | null;
    } = {},
  ) {
    super(message);
    this.name = "ReassessmentError";
  }
}

function loadState(workspace: CareerWorkspaceSnapshot): ReassessmentState {
  return normalizeReassessmentState(
    (workspace as CareerWorkspaceSnapshot & { reassessment?: unknown })
      .reassessment,
  );
}

function runningIsStale(state: ReassessmentState, now: Date): boolean {
  if (!state.running) return false;
  const started = Date.parse(state.running.startedAt);
  return !Number.isFinite(started) || now.getTime() - started > REASSESSMENT_POLICY.staleRunningMs;
}

export interface ReassessmentStatusView {
  stageId: string | null;
  stageStatus: string | null;
  manual: ManualEligibility;
  auto: { pending: boolean; lastAutoRunAt: string | null };
  reminder: ReturnType<typeof getReminderState>;
  lastResult: ReassessmentRun | null;
  /** 复评基线：哪些能力需要先校准、哪些是服务端自动补齐的。 */
  baseline: ReassessmentReadiness & {
    backfilledBaselines: Array<{
      competencyId: string;
      competencyName: string;
      level: string;
      origin: string;
      baselineLevel: string;
    }>;
  };
}

export interface ReassessmentRunResult {
  status: ReassessmentRun["status"];
  stageId: string;
  runId: string;
  results: ReassessmentRun["results"];
  insufficientReasons: string[];
  gapRecalculated: boolean;
  message: string;
}

export const reassessmentService = {
  async getStatus(userId: string, now = new Date()): Promise<ReassessmentStatusView> {
    const ensured = await ensureReassessmentBaseline(userId);
    const record = ensured.workspace
      ? { workspace: ensured.workspace, revision: ensured.revision }
      : null;
    if (!record) {
      throw new ReassessmentError("NO_WORKSPACE", "还没有职业成长档案，无法复评。");
    }
    let workspace = record.workspace;
    let state = loadState(workspace);
    const roadmap = workspace.growthRoadmap ?? null;
    const tasks = workspace.dailyTasks ?? [];
    const history = workspace.taskHistory ?? [];

    // 自动触发：阶段任务全部通过且该阶段尚未自动复评 → 直接在读状态时执行一次。
    let lastResult = state.runs[0] ?? null;
    let autoPending = isAutoReassessmentPending(roadmap, tasks, state);
    if (autoPending && roadmap && !(state.running && !runningIsStale(state, now))) {
      const run = await this.execute({ userId, trigger: "auto", now });
      lastResult = run.run;
      autoPending = false;
      const reloaded = await userDataRepository.loadWorkspace(userId);
      if (reloaded) {
        workspace = reloaded;
        state = loadState(workspace);
      }
    }

    const stage = roadmap?.stages.find((item) => item.stageId === roadmap.currentStage) ?? null;
    const backfilledBaselines = (
      workspace.careerProfileCalibration?.abilityAssessments ?? []
    )
      .filter((assessment) => assessment.baselineSource === "profile_backfill")
      .map((assessment) => {
        const currentLevel = assessment.level ?? "Lv0";
        const beforeLevel = lastResult?.results.find(
          (item) => item.competencyId === assessment.competencyId,
        )?.beforeLevel;
        return {
          competencyId: assessment.competencyId,
          competencyName: assessment.competency,
          level: currentLevel,
          origin: assessment.baselineOrigin ?? "profile_backfill",
          // 来源说明用补基线当时的等级，不用升级后的当前值（BUG-E2E-06）。
          baselineLevel: beforeLevel ?? currentLevel,
        };
      });

    return {
      stageId: stage?.stageId ?? null,
      stageStatus: stage?.status ?? null,
      manual: getManualEligibility({ roadmap, tasks, history, state, now }),
      auto: { pending: autoPending, lastAutoRunAt: state.lastAutoRunAt },
      reminder: getReminderState({ roadmap, state }),
      lastResult: lastResult ?? null,
      baseline: {
        ...ensured.readiness,
        backfilledBaselines,
      },
    };
  },

  async runManual(userId: string, now = new Date()): Promise<ReassessmentRunResult> {
    const record = await userDataRepository.loadWorkspaceRecord(userId);
    if (!record) {
      throw new ReassessmentError("NO_WORKSPACE", "还没有职业成长档案，无法复评。");
    }
    const workspace = record.workspace;
    const state = loadState(workspace);
    const roadmap = workspace.growthRoadmap ?? null;
    const tasks = workspace.dailyTasks ?? [];
    const history = workspace.taskHistory ?? [];

    if (state.running && !runningIsStale(state, now)) {
      throw new ReassessmentError("ALREADY_RUNNING", "上一次复评还在进行，请稍后再试。");
    }

    const eligibility = getManualEligibility({ roadmap, tasks, history, state, now });
    if (state.lastManualAt && eligibility.nextAvailableAt) {
      throw new ReassessmentError(
        "REASSESSMENT_DAILY_LIMIT",
        "今天已经手动复评过一次，明天可以再次申请。",
        { reasons: eligibility.reasons, nextAvailableAt: eligibility.nextAvailableAt },
      );
    }
    if (!eligibility.eligible || !roadmap) {
      throw new ReassessmentError(
        "NOT_ELIGIBLE",
        "当前不满足主动申请复评的条件。",
        { reasons: eligibility.reasons, nextAvailableAt: eligibility.nextAvailableAt },
      );
    }

    const result = await this.execute({
      userId,
      trigger: "manual",
      now,
      expectedRevision: record.revision,
    });
    return result.summary;
  },

  /** 真正执行一次：判等级 → 写回校准 → 重算 Gap → 保存工作区。 */
  async execute(input: {
    userId: string;
    trigger: ReassessmentTrigger;
    now?: Date;
    expectedRevision?: number;
  }): Promise<{ run: ReassessmentRun; summary: ReassessmentRunResult }> {
    const now = input.now ?? new Date();
    const record = await userDataRepository.loadWorkspaceRecord(input.userId);
    if (!record) {
      throw new ReassessmentError("NO_WORKSPACE", "还没有职业成长档案，无法复评。");
    }
    // 复评前先确定性补基线：旧账号缺 assessed 状态但有明确画像等级时，
    // 直接以该等级为基线，而不是做完任务后回“未校准不能复评”。
    const applied = applyBaselineToWorkspace(record.workspace);
    const workspace = applied.workspace;
    const roadmap = workspace.growthRoadmap;
    if (!roadmap) {
      throw new ReassessmentError("NOT_ELIGIBLE", "当前没有可复评的成长路线。");
    }
    const state = loadState(workspace);
    const stage = roadmap.stages.find((item) => item.stageId === roadmap.currentStage);
    const stageId = stage?.stageId ?? roadmap.currentStage;

    // 幂等：同一阶段已复评过、且没有新增通过任务 → 不再跑一次（否则同一批证据会再升一级）。
    const priorRun = state.runs.find(
      (run) => run.stageId === stageId && run.status !== "failed",
    );
    if (priorRun) {
      const stageTaskList = (workspace.dailyTasks ?? []).filter(
        (task) => task.stageId === stageId && task.status !== "replaced",
      );
      const newPassed = countNewPassedTasks(
        stageTaskList,
        workspace.taskHistory ?? [],
        state,
      );
      if (newPassed === 0) {
        if (input.trigger === "auto" && state.lastAutoRunStageId !== stageId) {
          // 旧数据可能丢了 lastAutoRunStageId：补写一次，避免每次 GET status 都重复判定。
          const saved = await userDataRepository.saveWorkspace(
            input.userId,
            {
              ...workspace,
              reassessment: { ...state, lastAutoRunStageId: stageId },
            },
            input.expectedRevision ?? record.revision,
          );
          if (saved.status === "conflict") {
            throw new ReassessmentError(
              "WORKSPACE_CONFLICT",
              "职业成长档案刚被其它页面更新，请刷新后重试。",
            );
          }
        }
        return {
          run: priorRun,
          summary: {
            status: priorRun.status,
            stageId,
            runId: priorRun.runId,
            results: priorRun.results,
            insufficientReasons: priorRun.insufficientReasons,
            gapRecalculated: false,
            message: "该阶段已经复评过，且没有新增通过任务，本次不重复调整能力等级。",
          },
        };
      }
    }

    const evaluation = evaluateStageReassessment({
      roadmap,
      tasks: workspace.dailyTasks ?? [],
      calibration: workspace.careerProfileCalibration,
      now,
      state,
    });
    const updatedCalibration = applyLevelUpdates(
      workspace.careerProfileCalibration,
      evaluation.levelUpdates,
    );

    let gapRecalculated = false;
    let nextGap = workspace.careerGapAnalysis;
    const activeTargetProfile = (workspace.targetRoleProfiles ?? []).find(
      (profile) => profile.isActive && profile.goalId === roadmap.goalId,
    );
    if (
      evaluation.levelUpdates.length > 0 &&
      workspace.userProfile &&
      workspace.selectedCareerGoal &&
      activeTargetProfile
    ) {
      try {
        nextGap = await careerGapAnalysisService.analyzeCareerGap(
          workspace.userProfile,
          workspace.selectedCareerGoal,
          activeTargetProfile,
          updatedCalibration,
        );
        gapRecalculated = true;
      } catch (error) {
        console.warn("[Reassessment] Gap 重算失败，保留旧结果", error);
      }
    }

    const run: ReassessmentRun = {
      runId: `reassess_${randomUUID()}`,
      trigger: input.trigger,
      stageId: stage?.stageId ?? roadmap.currentStage,
      stageTitle: stage?.title ?? "当前阶段",
      status: evaluation.status,
      startedAt: now.toISOString(),
      completedAt: now.toISOString(),
      results: evaluation.results,
      insufficientReasons: evaluation.insufficientReasons,
      gapRecalculated,
      gapExplanationsPending: gapRecalculated,
    };

    const nextWorkspace: CareerWorkspaceSnapshot = {
      ...workspace,
      careerProfileCalibration: updatedCalibration,
      careerGapAnalysis: nextGap,
      reassessment: appendRun(state, run),
    };

    const saved = await userDataRepository.saveWorkspace(
      input.userId,
      nextWorkspace,
      input.expectedRevision ?? record.revision,
    );
    if (saved.status === "conflict") {
      throw new ReassessmentError(
        "WORKSPACE_CONFLICT",
        "职业成长档案刚被其它页面更新，请刷新后重试。",
      );
    }

    const newPassed = countNewPassedTasks(
      (workspace.dailyTasks ?? []).filter((task) => task.stageId === run.stageId),
      workspace.taskHistory ?? [],
      state,
    );
    const message =
      run.status === "completed"
        ? `阶段复评完成：${run.results.filter((item) => item.delta > 0).length} 项能力升级，Gap 已${
            gapRecalculated
              ? "按新等级重新计算（解释文案可按需重新生成）"
              : "保留原结果"
          }。`
        : "当前证据不足，本次没有调整任何能力等级；补齐下面列出的证据后可再次申请。";

    return {
      run,
      summary: {
        status: run.status,
        stageId: run.stageId,
        runId: run.runId,
        results: run.results,
        insufficientReasons: run.insufficientReasons,
        gapRecalculated,
        message: `${message}（本次统计新增通过任务 ${newPassed} 个）`,
      },
    };
  },

  async dismissReminder(userId: string, now = new Date()): Promise<{ dismissedAt: string }> {
    const record = await userDataRepository.loadWorkspaceRecord(userId);
    if (!record) {
      throw new ReassessmentError("NO_WORKSPACE", "还没有职业成长档案。");
    }
    const workspace = record.workspace;
    const roadmap = workspace.growthRoadmap;
    if (!roadmap) {
      throw new ReassessmentError("NOT_ELIGIBLE", "当前没有可复评的成长路线。");
    }
    const state = loadState(workspace);
    const dismissedAt = now.toISOString();
    const nextState: ReassessmentState = {
      ...state,
      reminderDismissedStageId: roadmap.currentStage,
      reminderDismissedAt: dismissedAt,
    };
    const saved = await userDataRepository.saveWorkspace(
      userId,
      { ...workspace, reassessment: nextState },
      record.revision,
    );
    if (saved.status === "conflict") {
      throw new ReassessmentError(
        "WORKSPACE_CONFLICT",
        "职业成长档案刚被其它页面更新，请刷新后重试。",
      );
    }
    return { dismissedAt };
  },
};
