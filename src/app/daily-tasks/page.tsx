"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { BackButton } from "@/components/back-button";
import { DataPrivacyNote } from "@/components/data-privacy-note";
import { ReassessmentPanel } from "@/components/reassessment-panel";
import { withRequireAuth } from "@/components/require-auth";
import { useUser } from "@/contexts/user-context";
import { describeAiError } from "@/lib/ai-client-error";
import { isCareerGapAnalysisCurrent } from "@/lib/career-gap-context";
import {
  TASK_ATTACHMENT_LIMITS,
  validateTaskAttachment,
} from "@/lib/task-attachment";
import {
  formatRoleNameForDisplay,
  isSupportedCareerGoal,
} from "@/lib/supported-career-goal";
import {
  captureCareerWorkspaceRaw,
  loadActiveTargetRoleProfile,
  loadCareerGapAnalysis,
  loadCareerProfileCalibration,
  loadDailyTasks,
  loadCareerAssets,
  loadGrowthRecord,
  loadGrowthRoadmap,
  loadLearningPreference,
  loadSelectedCareerGoal,
  loadTaskHistory,
  loadUserProfile,
  saveAbilityProgress,
  saveCareerAsset,
  saveDailyTasks,
  saveCompletedCapabilities,
  saveGrowthRecord,
  saveGrowthRoadmap,
  saveLearningPreference,
  saveTaskHistory,
  saveUserProfile,
  restoreCareerWorkspaceRaw,
} from "@/lib/career-session-storage";
import { abilityGrowthService } from "@/services/ability-growth";
import { applyAbilityProgressToProfile } from "@/services/ability-growth-service";
import { createCareerAssetFromTask } from "@/services/career-asset-service";
import { buildCareerCoachContext } from "@/services/career-coach-context-service";
import { taskPlannerAgent } from "@/services/daily-task";
import { recordTaskGrowth } from "@/services/growth-record-service";
import { acceptCurrentRoadmapStage } from "@/services/growth-roadmap-lifecycle-service";
import { hasStageAbilityEvidence } from "@/services/stage-progression-service";
import {
  buildTaskAgentContext,
  getScopedGrowthRecord,
  getScopedLearningPreference,
  getScopedTaskHistory,
  recordReplacementBehavior,
  updateLearningPreference,
} from "@/services/task-agent-context-service";
import { taskEvaluationAgent } from "@/services/task-feedback";
import type { CareerGapAnalysis } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type {
  DailyTask,
  LearningMode,
  TaskCompletionStatus,
  TaskFeedback,
  TaskSubmissionArtifact,
} from "@/types/daily-task";
import type { AbilityLevel } from "@/types/ability";
import type { GrowthRoadmap } from "@/types/growth-roadmap";
import type {
  GrowthRecord,
  LearningPreference,
  TaskAgentContext,
  TaskHistoryEntry,
} from "@/types/task-agent";
import type { UserProfile } from "@/types/user-profile";

interface ReadyState {
  status: "ready";
  profile: UserProfile;
  goal: CareerGoal;
  gapAnalysis: CareerGapAnalysis;
  roadmap: GrowthRoadmap;
  tasks: DailyTask[];
  taskHistory: TaskHistoryEntry[];
  learningPreference: LearningPreference;
  growthRecord: GrowthRecord;
}

type DailyTasksPageState =
  | { status: "loading" }
  | { status: "missing-profile" }
  | { status: "missing-goal" }
  | { status: "unsupported-goal" }
  | { status: "missing-gap" }
  | { status: "missing-roadmap" }
  | { status: "roadmap-planning" }
  | { status: "roadmap-adjusting" }
  | { status: "roadmap-completed" }
  | { status: "error"; message?: string; needsModelSettings?: boolean }
  | ReadyState;

type BusyAction = "more-tasks" | `feedback:${string}` | `replace:${string}`;

/** 服务端提交时同样限制为 3 份产出；前端提前拦截。 */
const MAX_SUBMISSION_FILES = 3;
/** 与共享常量保持一致（PM 拍板 30–3000 字）。 */
const TEXT_SUBMISSION_MIN_LENGTH = TASK_ATTACHMENT_LIMITS.textMinChars;
const TEXT_SUBMISSION_MAX_LENGTH = TASK_ATTACHMENT_LIMITS.textMaxChars;
const SUBMISSION_ACCEPT_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".bmp",
  ".docx",
  ".txt",
  ".md",
].join(",");

function formatLimitMb(bytes: number): string {
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10}MB`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

/** 用与后端相同的纯函数做前期校验，避免前后端白名单各写一份。 */
function checkSubmissionFiles(incoming: File[], existing: File[]) {
  const accepted: File[] = [];
  const errors: string[] = [];
  const seen = new Set(
    existing.map((file) => `${file.name}:${file.size}:${file.lastModified}`),
  );
  for (const file of incoming) {
    const key = `${file.name}:${file.size}:${file.lastModified}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const validation = validateTaskAttachment({
      fileName: file.name,
      mimeType: file.type,
      size: file.size,
    });
    if (!validation.ok) {
      errors.push(`「${file.name}」${validation.message}`);
      continue;
    }
    accepted.push(file);
  }
  if (existing.length + accepted.length > MAX_SUBMISSION_FILES) {
    return {
      accepted: accepted.slice(
        0,
        Math.max(0, MAX_SUBMISSION_FILES - existing.length),
      ),
      errors: [...errors, `一次最多上传 ${MAX_SUBMISSION_FILES} 个附件。`],
    };
  }
  return { accepted, errors };
}

/** 任务提交后的成长反馈展示；字段全部取自已计算出的 TaskFeedbackAnalysis / AbilityProgress，不新增数据来源。 */
interface FeedbackResultDisplay {
  taskId: string;
  status: TaskCompletionStatus;
  evaluation: string;
  nextSuggestion: string;
  abilityChanges: { abilityName: string; from: AbilityLevel; to: AbilityLevel }[];
}

function createHistoryEntry(
  task: DailyTask,
  event: TaskHistoryEntry["event"],
  replacementReason: string | null = null,
  requestedLearningMode: LearningMode | null = null,
): TaskHistoryEntry {
  return {
    historyId: `${task.taskId}-${event}-${Date.now()}`,
    profileId: task.profileId,
    goalId: task.goalId,
    stageId: task.stageId,
    event,
    task,
    replacementReason,
    requestedLearningMode,
    recordedAt: new Date().toISOString(),
  };
}

function buildContext(state: ReadyState, activeTasks = state.tasks): TaskAgentContext {
  return buildTaskAgentContext({
    userProfile: state.profile,
    careerGoal: state.goal,
    careerGapAnalysis: state.gapAnalysis,
    growthRoadmap: state.roadmap,
    activeTasks,
    taskHistory: state.taskHistory,
    learningPreference: state.learningPreference,
    growthRecord: state.growthRecord,
  });
}

function DailyTasksPage() {
  const { syncNotice, mode, saveNow } = useUser();
  const isGuest = mode !== "authenticated";
  const [pageState, setPageState] = useState<DailyTasksPageState>({
    status: "loading",
  });
  const [busyAction, setBusyAction] = useState<BusyAction | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorNeedsSettings, setErrorNeedsSettings] = useState(false);
  const [errorNeedsLogin, setErrorNeedsLogin] = useState(false);
  const [feedbackResult, setFeedbackResult] = useState<FeedbackResultDisplay | null>(null);
  const [reassessmentRefreshToken, setReassessmentRefreshToken] = useState(0);

  useEffect(() => {
    let isCancelled = false;

    const loadTasks = async () => {
      await Promise.resolve();
      if (isCancelled) return;

      const profile = loadUserProfile();
      if (!profile) return setPageState({ status: "missing-profile" });
      const goal = loadSelectedCareerGoal();
      if (!goal || goal.profileId !== profile.id) {
        return setPageState({ status: "missing-goal" });
      }
      // 下游页面兜底：没有胜任力模型的岗位不能进入 Gap / 路线 / 任务链路。
      if (!isSupportedCareerGoal(goal)) {
        return setPageState({ status: "unsupported-goal" });
      }
      const gapAnalysis = loadCareerGapAnalysis();
      if (
        !isCareerGapAnalysisCurrent(
          gapAnalysis,
          goal.goalId,
          loadActiveTargetRoleProfile(goal.goalId),
          loadCareerProfileCalibration(),
        )
      ) {
        return setPageState({ status: "missing-gap" });
      }
      const roadmap = loadGrowthRoadmap();
      if (!roadmap || roadmap.goalId !== goal.goalId) {
        return setPageState({ status: "missing-roadmap" });
      }
      if (roadmap.roadmapStatus === "adjusting") {
        return setPageState({ status: "roadmap-adjusting" });
      }
      if (roadmap.roadmapStatus === "planning") {
        return setPageState({ status: "roadmap-planning" });
      }
      if (roadmap.roadmapStatus === "completed") {
        return setPageState({ status: "roadmap-completed" });
      }

      const taskHistory = getScopedTaskHistory(
        loadTaskHistory(),
        profile.id,
        goal.goalId,
      );
      const learningPreference = getScopedLearningPreference(
        loadLearningPreference(),
        profile.id,
        goal.goalId,
      );
      const growthRecord = getScopedGrowthRecord(
        loadGrowthRecord(),
        profile.id,
        goal.goalId,
      );

      try {
        const savedTasks = loadDailyTasks();
        const canRestoreTasks = Boolean(
          savedTasks?.length &&
          savedTasks.every(
            (task) =>
              task.profileId === profile.id &&
              task.goalId === goal.goalId &&
              task.stageId === roadmap.currentStage &&
              (task.agentVersion === "v0.3.0-role-agnostic" ||
                task.agentVersion === "v0.2.2-product-sequence") &&
              task.status !== "replaced",
          ),
        );
        const baseState: ReadyState = {
          status: "ready",
          profile,
          goal,
          gapAnalysis,
          roadmap,
          tasks: canRestoreTasks ? savedTasks ?? [] : [],
          taskHistory,
          learningPreference,
          growthRecord,
        };
        let tasks = baseState.tasks;
        if (!canRestoreTasks) {
          const result = await taskPlannerAgent.generateDailyTasks(
            buildContext(baseState, []),
            {
              mode: "initial",
              count: 3,
              replacingTask: null,
              replacementReason: null,
              requestedLearningMode: null,
            },
          );
          tasks = result.tasks;
          saveDailyTasks(tasks);
          if (result.source === "mock") {
            setMessage(
              "本次任务由兜底规则生成，非 AI 生成：内容仍按当前阶段与 Gap 约束生成，可以稍后重试以获取模型结果。",
            );
          }
        }
        saveLearningPreference(learningPreference);
        saveGrowthRecord(growthRecord);
        if (!isCancelled) setPageState({ ...baseState, tasks });
      } catch (error) {
        if (isCancelled) return;
        const guidance = describeAiError(error);
        setPageState({
          status: "error",
          message: guidance.message,
          needsModelSettings: guidance.needsModelSettings,
        });
      }
    };

    void loadTasks();
    return () => {
      isCancelled = true;
    };
  }, []);

  const replaceTask = async (taskId: string) => {
    if (pageState.status !== "ready" || busyAction) return;
    const originalTask = pageState.tasks.find((task) => task.taskId === taskId);
    if (!originalTask || originalTask.status === "completed") return;
    setBusyAction(`replace:${taskId}`);
    setMessage(null);
    setErrorMessage(null);
    setErrorNeedsSettings(false);

    try {
      const remainingTasks = pageState.tasks.filter(
        (task) => task.taskId !== taskId,
      );
      const learningPreference = recordReplacementBehavior(
        pageState.learningPreference,
        originalTask,
      );
      const replacedTask: DailyTask = {
        ...originalTask,
        status: "replaced",
      };
      const historyEntry = createHistoryEntry(
        replacedTask,
        "replaced",
        "用户直接更换任务，原因待职业教练后续追问",
        null,
      );
      const taskHistory = [...pageState.taskHistory, historyEntry];
      const provisionalState: ReadyState = {
        ...pageState,
        tasks: remainingTasks,
        taskHistory,
        learningPreference,
      };
      const result = await taskPlannerAgent.generateDailyTasks(
        buildContext(provisionalState),
        {
          mode: "replacement",
          count: 1,
          replacingTask: replacedTask,
          replacementReason: null,
          requestedLearningMode: null,
        },
      );
      const tasks = pageState.tasks.map((task) =>
        task.taskId === taskId ? result.tasks[0] : task,
      );
      saveTaskHistory(taskHistory);
      saveLearningPreference(learningPreference);
      saveDailyTasks(tasks);
      setPageState({ ...provisionalState, tasks });
      setMessage(
        result.source === "mock"
          ? "任务已更换（本次由兜底规则生成，非 AI 生成）。本次行为已记录。"
          : "任务已更换。本次行为已记录，职业教练可在后续对话中了解原因。",
      );
    } catch (error) {
      const guidance = describeAiError(error);
      setErrorNeedsSettings(guidance.needsModelSettings);
      setErrorMessage(`换任务失败，原任务已保留。${guidance.message}`);
    } finally {
      setBusyAction(null);
    }
  };

  const getMoreTasks = async () => {
    if (pageState.status !== "ready" || busyAction) return;
    setBusyAction("more-tasks");
    setMessage(null);
    setErrorMessage(null);
    setErrorNeedsSettings(false);
    try {
      const result = await taskPlannerAgent.generateDailyTasks(
        buildContext(pageState),
        {
          mode: "more",
          count: 2,
          replacingTask: null,
          replacementReason: null,
          requestedLearningMode: null,
        },
      );
      const tasks = [...pageState.tasks, ...result.tasks];
      saveDailyTasks(tasks);
      setPageState({ ...pageState, tasks });
      setMessage(
        result.source === "mock"
          ? "已获取更多任务（本次由兜底规则生成，非 AI 生成）。"
          : "已获取更多任务。",
      );
    } catch (error) {
      const guidance = describeAiError(error);
      setErrorNeedsSettings(guidance.needsModelSettings);
      setErrorMessage(`获取更多任务失败。${guidance.message}`);
    } finally {
      setBusyAction(null);
    }
  };

  const submitFeedback = async (
    taskId: string,
    feedback: TaskFeedback,
  ): Promise<boolean> => {
    if (pageState.status !== "ready" || busyAction) return false;
    const originalTask = pageState.tasks.find((task) => task.taskId === taskId);
    if (!originalTask || originalTask.status === "completed") return false;
    setBusyAction(`feedback:${taskId}`);
    setMessage(null);
    setErrorMessage(null);
    setErrorNeedsSettings(false);
    setErrorNeedsLogin(false);
    setFeedbackResult(null);

    try {
      const context = buildContext(pageState);
      const analysis = await taskEvaluationAgent.analyzeTaskFeedback(
        context,
        originalTask,
        feedback,
      );
      // 兜底规则（mock）不是 AI 评审：只提示，不判定通过、不写证据、不改任务状态。
      if (analysis.source === "mock") {
        setErrorNeedsSettings(true);
        setErrorMessage(
          "本次结果由兜底规则生成，非 AI 评审：不会判定任务通过，也不会写入能力证据。请到模型设置检查 API Key 或平台额度后重新提交。",
        );
        return false;
      }
      const completedNow = analysis.completionAssessment === "completed";
      const updatedTask: DailyTask = {
        ...originalTask,
        status:
          analysis.completionAssessment === "completed"
            ? "completed"
            : analysis.completionAssessment === "partial"
              ? "in-progress"
              : "pending",
        feedback,
        feedbackAnalysis: analysis,
        completionNote:
          feedback.artifacts
            .map((artifact) => {
              if (artifact.content) return artifact.content;
              if (
                artifact.artifactType === "document" ||
                artifact.artifactType === "image"
              ) {
                return `附件：${artifact.name}`;
              }
              return null;
            })
            .filter((value): value is string => Boolean(value))
            .join("；") || null,
      };
      const progresses = await abilityGrowthService.evaluateTaskCompletion(
        updatedTask,
        feedback,
        analysis,
        pageState.profile,
        pageState.goal.goalId,
      );
      const profile = applyAbilityProgressToProfile(
        pageState.profile,
        progresses,
      );
      const tasks = pageState.tasks.map((task) =>
        task.taskId === taskId ? updatedTask : task,
      );
      const historyEntry = createHistoryEntry(
        updatedTask,
        completedNow ? "completed" : "feedback",
      );
      const taskHistory = [...pageState.taskHistory, historyEntry];
      const learningPreference = analysis.recommendedLearningMode
        ? updateLearningPreference(
            pageState.learningPreference,
            analysis.recommendedLearningMode,
            analysis.strategyAdjustment,
          )
        : pageState.learningPreference;
      const growthRecord = recordTaskGrowth(
        pageState.growthRecord,
        progresses,
        analysis,
        completedNow,
      );
      const careerAsset = createCareerAssetFromTask(
        updatedTask,
        feedback,
        analysis,
      );

      const abilityChanges = progresses
        .filter((progress) => progress.previousLevel !== progress.currentLevel)
        .map((progress) => ({
          abilityName: progress.abilityName,
          from: progress.previousLevel,
          to: progress.currentLevel,
        }));
      const currentStageTasks = tasks.filter(
        (task) => task.stageId === pageState.roadmap.currentStage,
      );
      const latestContext = buildContext({
        ...pageState,
        profile,
        tasks,
      });
      const targetRoleProfile = loadActiveTargetRoleProfile(pageState.goal.goalId);
      const stageAccepted =
        currentStageTasks.length > 0 &&
        currentStageTasks.every((task) => task.status === "completed") &&
        (latestContext.currentStage.relatedCompetencies.length === 0 ||
          hasStageAbilityEvidence(latestContext, targetRoleProfile));
      const roadmap = stageAccepted
        ? acceptCurrentRoadmapStage(
            pageState.roadmap,
            profile.abilityTags,
            analysis.summary,
          )
        : pageState.roadmap;
      const stageChanged = roadmap.currentStage !== pageState.roadmap.currentStage;

      // 写入前按原始字节快照整个工作区；任一写入失败就按快照恢复。
      // 逐键恢复、单键失败不影响其它键，避免回滚过程本身把已有数据清空。
      const rawSnapshot = captureCareerWorkspaceRaw();

      try {
        saveTaskHistory(taskHistory);
        saveLearningPreference(learningPreference);
        saveGrowthRecord(growthRecord);
        saveAbilityProgress(progresses);
        if (careerAsset) saveCareerAsset(careerAsset);
        if (stageAccepted) {
          saveGrowthRoadmap(roadmap);
          saveCompletedCapabilities(roadmap.completedCapabilities);
        }
        saveUserProfile(profile);
        saveDailyTasks(stageChanged ? [] : tasks);
        const storedAssets = loadCareerAssets();
        buildCareerCoachContext({
          userProfile: profile,
          targetRole: pageState.goal,
          gapAnalysis: pageState.gapAnalysis,
          roadmap,
          currentTasks: stageChanged ? [] : tasks,
          taskHistory,
          growthRecord,
          careerAssets: careerAsset ? [...storedAssets, careerAsset] : storedAssets,
        });
      } catch (persistError) {
        restoreCareerWorkspaceRaw(rawSnapshot);
        throw persistError;
      }
      // 只有本地写入全部成功后才展示评审结果，避免“提交失败却显示任务完成”。
      setFeedbackResult({
        taskId,
        status: analysis.completionAssessment,
        evaluation: analysis.completionEvaluation,
        nextSuggestion: analysis.nextTaskSuggestion,
        abilityChanges,
      });
      if (roadmap.roadmapStatus === "completed") {
        setPageState({ status: "roadmap-completed" });
        setMessage("全部阶段已通过验收，成长路线已完成。");
        return true;
      }
      setPageState({
        ...pageState,
        profile,
        roadmap,
        tasks: stageChanged ? [] : tasks,
        taskHistory,
        learningPreference,
        growthRecord,
      });
      setMessage(
        careerAsset
          ? "成果已通过评估，并沉淀为一项职业资产。"
          : "成果已提交，任务状态与成长记录已更新。",
      );
      // 先把最新任务状态同步到账号，再刷新复评状态：
      // 最后一个阶段任务通过时，服务端会在 GET status 里当场完成自动复评。
      void saveNow()
        .catch(() => undefined)
        .finally(() => setReassessmentRefreshToken((token) => token + 1));
      return true;
    } catch (error) {
      const guidance = describeAiError(error);
      setErrorNeedsSettings(guidance.needsModelSettings);
      setErrorNeedsLogin(Boolean(guidance.needsLogin));
      setErrorMessage(`成果提交失败，任务状态未更新。${guidance.message}`);
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-32 top-24 size-96 rounded-full bg-cyan-200/30 blur-3xl" />
        <div className="absolute -right-40 -top-28 size-[32rem] rounded-full bg-violet-200/35 blur-3xl" />
        <div className="absolute bottom-[-14rem] left-1/3 size-[34rem] bg-blue-200/20 blur-3xl" />
      </div>

      <div className="relative mx-auto w-full max-w-5xl px-5 py-6 sm:px-8 lg:px-10">
        <header><BackButton /></header>

        {syncNotice ? (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-800" role="status">
            {syncNotice}
          </div>
        ) : null}

        {pageState.status === "loading" ? (
          <CenteredMessage title="正在规划今日成长任务…" loading />
        ) : pageState.status === "missing-profile" ? (
          <CenteredMessage title="还没有可用的职业画像" description="请先完成职业问答和画像分析。" href="/onboarding" action="开始职业探索" />
        ) : pageState.status === "missing-goal" ? (
          <CenteredMessage title="还没有选择目标岗位" description="请先确认目标岗位，再生成今日任务。" href="/career-goals" action="选择目标岗位" />
        ) : pageState.status === "unsupported-goal" ? (
          <CenteredMessage title="当前目标岗位暂未开放" description="V1 只开放「AI 产品经理」的完整能力模型，请先改为该目标。" href="/career-goals" action="更换目标岗位" />
        ) : pageState.status === "missing-gap" ? (
          <CenteredMessage title="还没有能力 Gap" description="请先完成目标岗位能力差距分析。" href="/career-gap" action="分析能力 Gap" />
        ) : pageState.status === "missing-roadmap" ? (
          <CenteredMessage title="还没有成长路线" description="请先生成阶段性成长路线。" href="/growth-roadmap" action="查看成长路线" />
        ) : pageState.status === "roadmap-planning" ? (
          <CenteredMessage title="成长路线等待确认" description="请先确认并开始执行路线，再由 Task Agent 安排当前阶段任务。" href="/growth-roadmap" action="确认成长路线" />
        ) : pageState.status === "roadmap-adjusting" ? (
          <CenteredMessage title="成长路线正在调整" description="调整期间原路线只读，确认或取消调整后可继续执行任务。" href="/growth-roadmap" action="返回成长路线" />
        ) : pageState.status === "roadmap-completed" ? (
          <CenteredMessage title="成长路线已完成" description="当前路线已转为只读。你可以返回成长路线查看最终状态。" href="/growth-roadmap" action="查看成长路线" />
        ) : pageState.status === "error" ? (
          pageState.needsModelSettings ? (
            <CenteredMessage
              title="AI 服务暂时不可用"
              description={pageState.message ?? "当前没有可用的模型或平台额度。"}
              href="/settings/ai-models"
              action="去模型设置"
              secondaryHref="/growth-roadmap"
              secondaryAction="返回成长路线"
            />
          ) : (
            <CenteredMessage
              title="今日任务生成失败"
              description={pageState.message ?? "当前数据暂时无法形成任务规划。"}
              href="/growth-roadmap"
              action="返回成长路线"
            />
          )
        ) : (
          <>
            <ReassessmentPanel
              refreshToken={reassessmentRefreshToken}
              className="mt-6"
            />
            <DailyTasksContent
            state={pageState}
            busyAction={busyAction}
            message={message}
            errorMessage={errorMessage}
            errorNeedsSettings={errorNeedsSettings}
            errorNeedsLogin={errorNeedsLogin}
            isGuest={isGuest}
            feedbackResult={feedbackResult}
            onFeedback={submitFeedback}
            onReplace={replaceTask}
              onGetMoreTasks={getMoreTasks}
            />
          </>
        )}
      </div>
    </main>
  );
}

export default withRequireAuth(DailyTasksPage);

function CenteredMessage({
  title,
  description,
  href,
  action,
  secondaryHref,
  secondaryAction,
  loading = false,
}: {
  title: string;
  description?: string;
  href?: string;
  action?: string;
  secondaryHref?: string;
  secondaryAction?: string;
  loading?: boolean;
}) {
  return (
    <section className="flex min-h-[70vh] items-center justify-center" aria-live="polite">
      <div className="w-full max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
        {loading ? <span className="mx-auto block size-7 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" /> : null}
        <h1 className={`${loading ? "mt-4 text-lg" : "text-2xl"} font-semibold`}>{title}</h1>
        {description ? <p className="mt-3 text-sm leading-7 text-slate-500">{description}</p> : null}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {href && action ? <Link href={href} className="inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">{action}</Link> : null}
          {secondaryHref && secondaryAction ? <Link href={secondaryHref} className="inline-flex h-11 items-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-600">{secondaryAction}</Link> : null}
        </div>
      </div>
    </section>
  );
}

function DailyTasksContent({
  state,
  busyAction,
  message,
  errorMessage,
  errorNeedsSettings,
  errorNeedsLogin,
  isGuest,
  feedbackResult,
  onFeedback,
  onReplace,
  onGetMoreTasks,
}: {
  state: ReadyState;
  busyAction: BusyAction | null;
  message: string | null;
  errorMessage: string | null;
  errorNeedsSettings: boolean;
  errorNeedsLogin: boolean;
  isGuest: boolean;
  feedbackResult: FeedbackResultDisplay | null;
  onFeedback: (taskId: string, feedback: TaskFeedback) => Promise<boolean>;
  onReplace: (taskId: string) => void;
  onGetMoreTasks: () => Promise<void>;
}) {
  const context = buildContext(state);
  const currentStage = context.currentStage;

  return (
    <div className="pb-16 pt-12 sm:pt-16">
      <section className="rounded-[2rem] border border-white/90 bg-white/75 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
        <div>
          <p className="text-xs font-semibold tracking-[0.18em] text-blue-600">TASK CENTER</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">任务中心</h1>
        </div>
        <dl className="mt-6 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-slate-50 px-4 py-3">
            <dt className="text-[11px] text-slate-400">当前目标岗位</dt>
            <dd className="mt-1 text-base font-semibold text-slate-900">{formatRoleNameForDisplay(state.goal.roleName)}</dd>
          </div>
          <div className="rounded-2xl bg-slate-50 px-4 py-3">
            <dt className="text-[11px] text-slate-400">当前阶段</dt>
            <dd className="mt-1 text-base font-semibold text-slate-900">{currentStage.stageName}</dd>
          </div>
        </dl>
        <div className="mt-3 rounded-2xl border border-blue-100 bg-blue-50/70 px-4 py-3">
          <p className="text-[11px] font-semibold text-blue-600">当前阶段目标</p>
          <p className="mt-1 text-sm leading-6 text-blue-950">{currentStage.objective}</p>
        </div>
        <Link
          href="/career-coach"
          className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 transition hover:text-blue-900"
        >
          做任务时遇到不懂的地方？问问职业教练 →
        </Link>
      </section>

      {message ? <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-800" role="status">{message}</div> : null}
      {errorMessage ? (
        <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700" role="alert">
          <p>{errorMessage}</p>
          {errorNeedsSettings ? (
            <Link
              href="/settings/ai-models"
              className="mt-3 inline-flex h-9 items-center rounded-xl bg-slate-950 px-4 text-xs font-semibold text-white"
            >
              去模型设置填写 Key / 改用 DeepSeek
            </Link>
          ) : null}
          {errorNeedsLogin ? (
            <Link
              href="/login?redirect=%2Fdaily-tasks"
              className="mt-3 inline-flex h-9 items-center rounded-xl bg-slate-950 px-4 text-xs font-semibold text-white"
            >
              去登录后上传附件
            </Link>
          ) : null}
        </div>
      ) : null}
      {feedbackResult ? (
        <div
          className="mt-5 rounded-2xl border border-blue-200 bg-blue-50/70 px-5 py-4 text-sm text-blue-950"
          role="status"
        >
          <p className="font-semibold">
            {feedbackResult.status === "completed"
              ? "任务完成 ✅"
              : feedbackResult.status === "partial"
                ? "任务部分完成"
                : "任务未完成"}
          </p>
          {feedbackResult.status === "completed" ? (
            <p className="mt-2 leading-6">AI评价：{feedbackResult.evaluation}</p>
          ) : (
            <>
              <p className="mt-2 leading-6">不足：{feedbackResult.evaluation}</p>
              {feedbackResult.nextSuggestion ? (
                <p className="mt-1 leading-6">建议继续完善：{feedbackResult.nextSuggestion}</p>
              ) : null}
            </>
          )}
          {feedbackResult.abilityChanges.length > 0 ? (
            <div className="mt-2">
              <p className="font-semibold">能力变化：</p>
              <ul className="mt-1 space-y-0.5">
                {feedbackResult.abilityChanges.map((change) => (
                  <li key={change.abilityName}>
                    {change.abilityName} Lv{change.from} → Lv{change.to}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <Link href="/ability-growth" className="mt-3 inline-block font-semibold text-blue-700 underline">
            查看能力成长 →
          </Link>
        </div>
      ) : null}

      <section className="mt-8" aria-labelledby="today-tasks-title">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-violet-600">CURRENT STAGE PLAN</p>
            <h2 id="today-tasks-title" className="mt-2 text-2xl font-semibold">当前阶段任务</h2>
          </div>
          <p className="text-xs text-slate-400">共 {state.tasks.length} 项</p>
        </div>

        <div className="mt-6 grid gap-5">
          {state.tasks.map((task, index) => (
            <TaskCard
              key={task.taskId}
              task={task}
              index={index}
              busyAction={busyAction}
              isGuest={isGuest}
              onFeedback={onFeedback}
              onReplace={onReplace}
            />
          ))}
        </div>
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => void onGetMoreTasks()}
            disabled={busyAction !== null}
            className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 shadow-sm disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busyAction === "more-tasks" ? "获取中…" : "获取更多任务"}
          </button>
        </div>
      </section>
    </div>
  );
}

/** 只提示即将到期/已到期的附件，正常附件不占版位。 */
function taskExpiryWarnings(task: DailyTask): TaskSubmissionArtifact[] {
  return (task.feedback?.artifacts ?? []).filter(
    (artifact) =>
      artifact.expiryStatus === "expiring_soon" ||
      artifact.expiryStatus === "expired",
  );
}

function TaskCard({
  task,
  index,
  busyAction,
  isGuest,
  onFeedback,
  onReplace,
}: {
  task: DailyTask;
  index: number;
  busyAction: BusyAction | null;
  isGuest: boolean;
  onFeedback: (taskId: string, feedback: TaskFeedback) => Promise<boolean>;
  onReplace: (taskId: string) => void;
}) {
  const [showSubmission, setShowSubmission] = useState(false);
  const [submissionText, setSubmissionText] = useState("");
  const [submissionLink, setSubmissionLink] = useState("");
  const [submissionFiles, setSubmissionFiles] = useState<File[]>([]);
  const [submissionFileError, setSubmissionFileError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const isCompleted = task.status === "completed";
  const isSubmitting = busyAction === `feedback:${task.taskId}`;
  const isReplacing = busyAction === `replace:${task.taskId}`;
  const isUploading = uploadProgress !== null;
  const trimmedTextLength = submissionText.trim().length;
  const hasTextInput = trimmedTextLength > 0;
  const textTooShort =
    hasTextInput &&
    trimmedTextLength < TEXT_SUBMISSION_MIN_LENGTH &&
    submissionLink.trim().length === 0 &&
    submissionFiles.length === 0;
  const canSubmitEvidence =
    (hasTextInput && !textTooShort) ||
    submissionLink.trim().length > 0 ||
    submissionFiles.length > 0;

  const handleFileSelection = (fileList: FileList | null) => {
    if (isGuest || !fileList?.length) return;
    const { accepted, errors } = checkSubmissionFiles(
      Array.from(fileList),
      submissionFiles,
    );
    if (accepted.length > 0) {
      setSubmissionFiles((current) => [...current, ...accepted]);
    }
    setSubmissionFileError(errors.length > 0 ? errors.join(" ") : null);
  };

  /**
   * 逐个文件调用后端上传/解析接口（字段名 file，一次一个）。
   * 解析出文字的附件把 content 一起带进评审；解析失败标 evidenceLimited，
   * 上传本身失败则中止这次提交，不要把没有落盘的附件当成证据。
   */
  const uploadSubmissionFiles = async (): Promise<TaskSubmissionArtifact[]> => {
    const uploaded: TaskSubmissionArtifact[] = [];
    for (let index = 0; index < submissionFiles.length; index += 1) {
      const file = submissionFiles[index];
      setUploadProgress({ done: index, total: submissionFiles.length });
      const formData = new FormData();
      formData.append("file", file, file.name);

      let response: Response;
      try {
        response = await fetch("/api/daily-tasks/attachments", {
          method: "POST",
          body: formData,
        });
      } catch {
        throw new Error(`「${file.name}」上传失败，请检查网络后重试。`);
      }

      const payload = (await response.json().catch(() => null)) as {
        artifact?: TaskSubmissionArtifact;
        parseStatus?: "parsed" | "empty" | "failed";
        expiresAt?: string;
        daysUntilExpiry?: number;
        expiryStatus?: "active" | "expiring_soon" | "expired";
        expiryMessage?: string | null;
        message?: string;
        error?: string;
      } | null;

      if (!response.ok || !payload?.artifact?.artifactId) {
        throw new Error(
          payload?.message ??
            payload?.error ??
            `「${file.name}」上传失败，请重试。`,
        );
      }

      uploaded.push({
        ...payload.artifact,
        evidenceLimited: payload.parseStatus !== "parsed",
        ...(payload.expiresAt ? { expiresAt: payload.expiresAt } : {}),
        ...(typeof payload.daysUntilExpiry === "number"
          ? { daysUntilExpiry: payload.daysUntilExpiry }
          : {}),
        ...(payload.expiryStatus ? { expiryStatus: payload.expiryStatus } : {}),
        ...(payload.expiryMessage !== undefined
          ? { expiryMessage: payload.expiryMessage }
          : {}),
      });
    }
    setUploadProgress(null);
    return uploaded;
  };

  const submitTaskEvidence = async () => {
    if (!canSubmitEvidence || isSubmitting || isUploading) return;

    let fileArtifacts: TaskSubmissionArtifact[] = [];
    if (submissionFiles.length > 0) {
      try {
        fileArtifacts = await uploadSubmissionFiles();
      } catch (error) {
        setUploadProgress(null);
        setSubmissionFileError(
          error instanceof Error ? error.message : "附件上传失败，请重试。",
        );
        return;
      }
    }

    const artifacts: TaskSubmissionArtifact[] = [
      ...(submissionText.trim()
        ? [{
            artifactId: `${task.taskId}-text-${Date.now()}`,
            artifactType: "text" as const,
            name: "文字回答",
            mimeType: "text/plain",
            size: submissionText.trim().length,
            content: submissionText.trim(),
        }]
        : []),
      ...(submissionLink.trim()
        ? [{
            artifactId: `${task.taskId}-link-${Date.now()}`,
            artifactType: "link" as const,
            name: "成果链接",
            mimeType: "text/uri-list",
            size: submissionLink.trim().length,
            content: submissionLink.trim(),
          }]
        : []),
      ...fileArtifacts,
    ];
    const submitted = await onFeedback(task.taskId, {
      artifacts,
      submittedAt: new Date().toISOString(),
    });
    if (submitted) {
      setShowSubmission(false);
      setSubmissionText("");
      setSubmissionLink("");
      setSubmissionFiles([]);
      setSubmissionFileError(null);
    }
  };

  return (
    <article className={`rounded-[1.75rem] border bg-white/85 p-5 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.4)] backdrop-blur-xl sm:p-7 ${isCompleted ? "border-emerald-300 ring-4 ring-emerald-100/70" : "border-white"}`}>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <div className={`flex size-11 shrink-0 items-center justify-center rounded-xl border text-sm font-semibold ${isCompleted ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-200 bg-white text-slate-400"}`}>
          {isCompleted ? "✓" : String(index + 1).padStart(2, "0")}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-semibold text-blue-600">今日任务 {String(index + 1).padStart(2, "0")}</p>
              <h3 className={`mt-2 text-xl font-semibold ${isCompleted ? "text-slate-400 line-through" : "text-slate-950"}`}>{task.title}</h3>
              {task.generationSource === "mock" ? (
                <p className="mt-2 text-xs font-semibold text-slate-500">基础模板</p>
              ) : null}
              <p className="mt-2 text-sm leading-7 text-slate-500">{task.description}</p>
            </div>
            <span className="shrink-0 rounded-xl bg-slate-100 px-3 py-2 text-xs font-medium text-slate-600">预计 {task.estimatedTime}</span>
          </div>

          {taskExpiryWarnings(task).length > 0 ? (
            <section className="mt-5 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs leading-6 text-amber-900" aria-label="附件到期提示">
              <p className="font-semibold">附件到期提示</p>
              <ul className="mt-1 space-y-1">
                {taskExpiryWarnings(task).map((item, warningIndex) => (
                  <li
                    key={`${item.name}-${warningIndex}`}
                    className={item.expiryStatus === "expired" ? "text-rose-700" : undefined}
                  >
                    · {item.name}：{item.expiryStatus === "expired" ? "已到期，无法下载。" : item.expiryMessage}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
              <p className="text-[11px] font-semibold text-slate-500">任务明细</p>
              <ul className="mt-2 space-y-2 text-sm leading-6 text-slate-700">
                {task.learningContent.map((content) => (
                  <li key={content} className="flex gap-2">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-blue-500" aria-hidden="true" />
                    <span>{content}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 border-t border-slate-200 pt-3 text-sm leading-6 text-slate-700">需要提交：{task.practiceOutput}</p>
            </section>
            <section className="rounded-2xl border border-violet-100 bg-violet-50/60 p-4">
              <p className="text-[11px] font-semibold text-violet-700">任务目的</p>
              <p className="mt-2 text-sm leading-6 text-violet-950">{task.recommendationReason}</p>
              <p className="mt-4 text-[11px] font-semibold text-violet-700">任务目标</p>
              <p className="mt-2 text-sm font-medium leading-6 text-violet-950">{task.objective}</p>
            </section>
          </div>

          {!isCompleted ? (
            <div className="mt-5 border-t border-slate-100 pt-5">
              <div className="flex flex-wrap justify-between gap-3">
                <button type="button" onClick={() => onReplace(task.taskId)} disabled={busyAction !== null} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 disabled:opacity-40">{isReplacing ? "正在更换…" : "换个任务"}</button>
                <button type="button" onClick={() => setShowSubmission(true)} disabled={busyAction !== null} className="rounded-xl bg-slate-950 px-4 py-2 text-xs font-semibold text-white disabled:opacity-35">
                  提交任务
                </button>
              </div>

              {showSubmission ? createPortal(
                <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/45 px-4 py-4 sm:items-center sm:px-5" style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}>
                  <section role="dialog" aria-modal="true" aria-labelledby={`submission-title-${task.taskId}`} className="max-h-full w-full max-w-xl overflow-y-auto rounded-[1.75rem] border border-white bg-white p-5 shadow-2xl sm:p-6">
                    <div className="flex items-center justify-between gap-4">
                      <h4 id={`submission-title-${task.taskId}`} className="text-xl font-semibold">提交成果</h4>
                      <button type="button" onClick={() => setShowSubmission(false)} disabled={isSubmitting} className="flex size-9 items-center justify-center rounded-full bg-slate-100 text-sm text-slate-500 disabled:opacity-40" aria-label="关闭提交窗口">×</button>
                    </div>

                    <div className="mt-5 space-y-4">
                      <TextField label="文本输入" value={submissionText} onChange={setSubmissionText} placeholder="填写答案、分析结论或成果说明…" />
                      <label className="block text-xs font-medium text-slate-600">
                        链接提交
                        <input type="url" value={submissionLink} onChange={(event) => setSubmissionLink(event.target.value)} placeholder="https://…" className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100" />
                      </label>
                      <div className="rounded-xl border border-dashed border-blue-200 bg-blue-50/45 p-4">
                        {isGuest ? (
                          <div className="text-xs leading-6 text-slate-600">
                            <p>游客模式不能上传附件。登录后可以上传图片和 Word。</p>
                            <Link
                              href="/login?redirect=%2Fdaily-tasks"
                              className="mt-2 inline-flex h-9 items-center rounded-xl bg-slate-950 px-4 text-xs font-semibold text-white"
                            >
                              去登录
                            </Link>
                          </div>
                        ) : (
                          <>
                            <label className="flex cursor-pointer items-center justify-between gap-4 text-xs text-slate-600">
                              <span>{submissionFiles.length > 0 ? `已选择 ${submissionFiles.length} 个附件` : "上传图片、Word 或文本文件"}</span>
                              <span className="font-semibold text-blue-700">选择文件</span>
                              <input
                                type="file"
                                multiple
                                accept={SUBMISSION_ACCEPT_EXTENSIONS}
                                onChange={(event) => {
                                  handleFileSelection(event.currentTarget.files);
                                  event.currentTarget.value = "";
                                }}
                                disabled={isSubmitting || isUploading}
                                className="sr-only"
                              />
                            </label>
                            <p className="mt-2 text-[11px] leading-5 text-slate-400">
                              图片 PNG / JPG / WEBP / BMP 单个 ≤
                              {formatLimitMb(TASK_ATTACHMENT_LIMITS.maxImageBytes)}；Word
                              DOC / DOCX 单个 ≤
                              {formatLimitMb(TASK_ATTACHMENT_LIMITS.maxDocumentBytes)}（仅 .docx）；TXT
                              / MD 单个 ≤
                              {formatLimitMb(TASK_ATTACHMENT_LIMITS.maxTextBytes)}；一次最多{" "}
                              {MAX_SUBMISSION_FILES} 个附件。图片只做 OCR，Word 只收 .docx，解析出的文字参与评审。
                            </p>
                            <DataPrivacyNote
                              placement="attachment"
                              className="mt-2 text-[11px] leading-5 text-slate-500"
                            />
                          </>
                        )}
                        {submissionFiles.length > 0 ? (
                          <ul className="mt-3 space-y-2">
                            {submissionFiles.map((file) => (
                              <li key={`${file.name}-${file.size}-${file.lastModified}`} className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-xs text-slate-600">
                                <span className="min-w-0 truncate">
                                  {file.name}
                                  <span className="ml-2 text-slate-400">{formatFileSize(file.size)}</span>
                                </span>
                                <button
                                  type="button"
                                  disabled={isSubmitting || isUploading}
                                  onClick={() => {
                                    setSubmissionFiles((current) =>
                                      current.filter(
                                        (item) =>
                                          !(
                                            item.name === file.name &&
                                            item.size === file.size &&
                                            item.lastModified === file.lastModified
                                          ),
                                      ),
                                    );
                                    setSubmissionFileError(null);
                                  }}
                                  className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 disabled:opacity-40"
                                  aria-label={`移除 ${file.name}`}
                                >
                                  移除
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        <div className="mt-2 min-h-5" aria-live="polite">
                          {submissionFileError ? (
                            <p className="text-[11px] font-medium leading-5 text-rose-600" role="alert">
                              {submissionFileError}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="mt-1 min-h-5 text-right">
                      {textTooShort ? (
                        <p className="text-[11px] font-medium text-amber-600" role="status">
                          文字至少 {TEXT_SUBMISSION_MIN_LENGTH} 字；也可以改为上传附件或提交链接。
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-3 flex justify-end">
                      <button type="button" disabled={!canSubmitEvidence || busyAction !== null || isUploading} onClick={() => void submitTaskEvidence()} className="inline-flex h-11 min-w-24 items-center justify-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white disabled:opacity-35">
                        {isUploading
                          ? `上传附件 ${(uploadProgress?.done ?? 0) + 1}/${uploadProgress?.total ?? submissionFiles.length}…`
                          : isSubmitting
                            ? "提交中…"
                            : "提交"}
                      </button>
                    </div>
                  </section>
                  </div>,
                document.body,
              ) : null}

            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function TextField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <label className="text-xs font-medium text-slate-600">
      {label}
      <textarea value={value} onChange={(event) => onChange(event.target.value)} rows={4} maxLength={TEXT_SUBMISSION_MAX_LENGTH} placeholder={placeholder} className="mt-1.5 w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm leading-6 text-slate-700 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100" />
      <span className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
        <span>{TEXT_SUBMISSION_MIN_LENGTH}–{TEXT_SUBMISSION_MAX_LENGTH} 字</span>
        <span className={value.length > 0 && value.trim().length < TEXT_SUBMISSION_MIN_LENGTH ? "text-amber-600" : ""}>{value.trim().length} 字</span>
      </span>
    </label>
  );
}
