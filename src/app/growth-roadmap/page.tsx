"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { BackButton } from "@/components/back-button";
import { CapabilityAssessmentPanel } from "@/components/capability-assessment-panel";
import { NeedsCalibrationBanner } from "@/components/needs-calibration-banner";
import { withRequireAuth } from "@/components/require-auth";
import { useUser } from "@/contexts/user-context";
import { useReassessmentReadiness } from "@/hooks/use-reassessment-readiness";
import {
  getReassessmentReadiness,
  shouldBlockRoadmapStart,
  type NeedsCalibrationItem,
} from "@/lib/reassessment-readiness";
import { isCareerGapAnalysisCurrent } from "@/lib/career-gap-context";
import {
  careerWorkspaceChangeEvent,
  loadActiveTargetRoleProfile,
  loadCareerGapAnalysis,
  loadCareerProfileCalibration,
  loadCompletedCapabilities,
  loadGrowthRoadmap,
  loadSelectedCareerGoal,
  loadUserProfile,
  saveDailyTasks,
  saveCareerGapAnalysis,
  saveCareerProfileCalibration,
  saveGrowthRoadmap,
  saveUserProfile,
} from "@/lib/career-session-storage";
import { getRoadmapCurrentDay } from "@/lib/growth-roadmap-planning";
import {
  formatRoleNameForDisplay,
  isSupportedCareerGoal,
} from "@/lib/supported-career-goal";
import { growthRoadmapService } from "@/services/growth-roadmap";
import { careerGapAnalysisService } from "@/services/career-gap-analysis";
import {
  beginRoadmapAdjustment,
  cancelRoadmapAdjustment,
  confirmRoadmapAdjustment,
  endRoadmapEarly,
  shouldWarnAboutRoadmapAdjustment,
  startRoadmapExecution,
} from "@/services/growth-roadmap-lifecycle-service";
import { createGrowthRoadmapInput } from "@/services/growth-roadmap-service";
import type {
  GrowthRoadmap,
  GrowthRoadmapGenerationOptions,
  RoadmapDurationStatus,
  RoadmapStage,
} from "@/types/growth-roadmap";
import type { CareerProfileCalibration } from "@/types/career-profile";
import type { TargetRoleProfile } from "@/types/jd-analysis";

type RoadmapPageState =
  | { status: "loading" }
  | { status: "missing-profile" }
  | { status: "missing-goal" }
  | { status: "unsupported-goal" }
  | { status: "missing-gap" }
  | { status: "error"; message?: string }
  | {
      status: "ready";
      roadmap: GrowthRoadmap;
      targetRoleProfile: TargetRoleProfile | null;
      calibration: CareerProfileCalibration | null;
    };

type AdjustmentPanel = "closed" | "frequency-warning" | "editing" | "preview";

/**
 * “开始执行路线”必须先把 executing 状态真正存到服务端，才允许进入每日任务。
 * idle → saving（本地已写、服务端未确认）→ saved（可进入任务）/ error（已回滚）。
 */
type StartExecutionState =
  | { status: "idle" }
  | { status: "saving" }
  | { status: "saved" }
  /** PUT 已成功但没从服务端确认到 executing：保留状态，只提示，不回滚。 */
  | { status: "unverified"; message: string }
  | { status: "error"; message: string };

/** 读取服务端快照里的路线状态，用来确认本地的 executing 真的落库了。 */
async function fetchServerRoadmapStatus(): Promise<string | null> {
  const response = await fetch("/api/user/workspace", { cache: "no-store" });
  if (!response.ok) throw new Error("无法确认服务端保存结果。");
  const payload = (await response.json()) as {
    workspace?: { growthRoadmap?: { roadmapStatus?: string } | null } | null;
  };
  return payload.workspace?.growthRoadmap?.roadmapStatus ?? null;
}

function GrowthRoadmapPage() {
  const { user, saveNow, syncNotice } = useUser();
  const readiness = useReassessmentReadiness();
  const needsCalibration = readiness?.needsCalibration ?? [];
  const [pageState, setPageState] = useState<RoadmapPageState>({ status: "loading" });
  const [isUpdating, setIsUpdating] = useState(false);
  const [startState, setStartState] = useState<StartExecutionState>({ status: "idle" });
  const [customDays, setCustomDays] = useState("");
  const [adjustmentPanel, setAdjustmentPanel] = useState<AdjustmentPanel>("closed");
  const [adjustmentDays, setAdjustmentDays] = useState("");
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [adjustmentDraft, setAdjustmentDraft] = useState<GrowthRoadmap | null>(null);
  const [showEndConfirmation, setShowEndConfirmation] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;
    const loadRoadmap = async () => {
      await Promise.resolve();
      if (isCancelled) return;
      const profile = loadUserProfile();
      if (!profile) return setPageState({ status: "missing-profile" });
      const goal = loadSelectedCareerGoal();
      if (!goal || goal.profileId !== profile.id) {
        return setPageState({ status: "missing-goal" });
      }
      if (!isSupportedCareerGoal(goal)) {
        return setPageState({ status: "unsupported-goal" });
      }
      const gapAnalysis = loadCareerGapAnalysis();
      const targetProfile = loadActiveTargetRoleProfile(goal.goalId);
      const calibration = loadCareerProfileCalibration();
      const targetRole = targetProfile?.targetRoleName ?? goal.roleName;
      if (
        !isCareerGapAnalysisCurrent(
          gapAnalysis,
          goal.goalId,
          targetProfile,
          calibration,
        ) ||
        gapAnalysis.targetRole !== targetRole
      ) {
        return setPageState({ status: "missing-gap" });
      }
      try {
        const input = createGrowthRoadmapInput(
          profile,
          goal,
          gapAnalysis,
          targetProfile,
          calibration,
        );
        input.completedCapabilities = loadCompletedCapabilities();
        const saved = loadGrowthRoadmap();
        const roadmap =
          saved?.schemaVersion === "v1.2-cycle-management" &&
          saved.goalId === goal.goalId &&
          saved.targetRole === targetRole
            ? saved
            : await growthRoadmapService.generateGrowthRoadmap(input);
        if (!isCancelled) {
          saveGrowthRoadmap(roadmap);
          setPageState({
            status: "ready",
            roadmap,
            targetRoleProfile: targetProfile,
            calibration: loadCareerProfileCalibration(),
          });
          setCustomDays(String(roadmap.duration.selectedDays));
          if (roadmap.roadmapStatus === "adjusting") {
            setAdjustmentDays(String(roadmap.duration.selectedDays));
            setAdjustmentPanel("editing");
          }
        }
      } catch (error) {
        if (!isCancelled) {
          setPageState({
            status: "error",
            message: error instanceof Error ? error.message : undefined,
          });
        }
      }
    };
    void loadRoadmap();
    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    const syncAfterReassessment = () => {
      setPageState((current) => {
        if (current.status !== "ready") return current;
        return {
          ...current,
          calibration: loadCareerProfileCalibration(),
        };
      });
    };
    window.addEventListener(careerWorkspaceChangeEvent, syncAfterReassessment);
    return () => {
      window.removeEventListener(
        careerWorkspaceChangeEvent,
        syncAfterReassessment,
      );
    };
  }, []);

  const updateRoadmap = (roadmap: GrowthRoadmap) => {
    saveGrowthRoadmap(roadmap);
    setPageState((current) =>
      current.status === "ready"
        ? { ...current, roadmap }
        : {
            status: "ready",
            roadmap,
            targetRoleProfile: null,
            calibration: null,
          },
    );
    setCustomDays(String(roadmap.duration.selectedDays));
  };

  const generateRoadmap = async (
    current: GrowthRoadmap,
    options: GrowthRoadmapGenerationOptions,
  ): Promise<GrowthRoadmap | null> => {
    const profile = loadUserProfile();
    const goal = loadSelectedCareerGoal();
    const gapAnalysis = loadCareerGapAnalysis();
    if (!profile || !goal || !gapAnalysis) return null;
    if (
      current.roadmapStatus === "executing" ||
      current.roadmapStatus === "completed"
    ) {
      return current;
    }
    const targetProfile = loadActiveTargetRoleProfile(goal.goalId);
    const input = {
      ...createGrowthRoadmapInput(
        profile,
        goal,
        gapAnalysis,
        targetProfile,
        loadCareerProfileCalibration(),
      ),
      completedCapabilities: [
        ...loadCompletedCapabilities(),
        ...current.completedCapabilities,
      ],
    };
    return growthRoadmapService.generateGrowthRoadmap(input, options);
  };

  const regeneratePlanningRoadmap = async (
    options: GrowthRoadmapGenerationOptions,
  ) => {
    if (pageState.status !== "ready" || pageState.roadmap.roadmapStatus !== "planning") return;
    try {
      setIsUpdating(true);
      const roadmap = await generateRoadmap(pageState.roadmap, {
        ...options,
        roadmapStatus: "planning",
      });
      if (roadmap) updateRoadmap(roadmap);
    } catch {
      setPageState({ status: "error" });
    } finally {
      setIsUpdating(false);
    }
  };

  const enterAdjustment = () => {
    if (pageState.status !== "ready") return;
    const roadmap = beginRoadmapAdjustment(pageState.roadmap);
    updateRoadmap(roadmap);
    setAdjustmentDays(String(roadmap.duration.selectedDays));
    setAdjustmentReason("");
    setAdjustmentDraft(null);
    setAdjustmentPanel("editing");
    setMessage(null);
  };

  const requestAdjustment = () => {
    if (pageState.status !== "ready" || pageState.roadmap.roadmapStatus !== "executing") return;
    if (shouldWarnAboutRoadmapAdjustment(pageState.roadmap)) {
      setAdjustmentPanel("frequency-warning");
      return;
    }
    enterAdjustment();
  };

  const cancelAdjustment = () => {
    if (pageState.status === "ready") {
      updateRoadmap(cancelRoadmapAdjustment(pageState.roadmap));
    }
    setAdjustmentPanel("closed");
    setAdjustmentDraft(null);
    setAdjustmentReason("");
  };

  const buildAdjustmentDraft = async () => {
    if (pageState.status !== "ready" || pageState.roadmap.roadmapStatus !== "adjusting") return;
    const days = Number(adjustmentDays);
    if (!Number.isFinite(days) || days <= 0 || !adjustmentReason.trim()) return;
    try {
      setIsUpdating(true);
      const draft = await generateRoadmap(pageState.roadmap, {
        durationChoice: "user",
        targetDuration: { value: days, unit: "day" },
        roadmapStatus: "adjusting",
      });
      if (draft) {
        setAdjustmentDraft(draft);
        setAdjustmentPanel("preview");
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const confirmAdjustment = () => {
    if (pageState.status !== "ready" || !adjustmentDraft) return;
    const roadmap = confirmRoadmapAdjustment(
      pageState.roadmap,
      adjustmentDraft,
      adjustmentReason.trim(),
    );
    saveDailyTasks([]);
    updateRoadmap(roadmap);
    setAdjustmentPanel("closed");
    setAdjustmentDraft(null);
    setMessage("已根据你的新目标周期重新规划，已完成能力不会重复安排。");
  };

  const startExecution = async () => {
    const pendingCalibration =
      getReassessmentReadiness()?.needsCalibration ?? needsCalibration;
    if (
      pageState.status !== "ready" ||
      pageState.roadmap.roadmapStatus !== "planning" ||
      startState.status === "saving" ||
      shouldBlockRoadmapStart(
        pageState.roadmap.roadmapStatus,
        pendingCalibration,
      )
    ) {
      return;
    }
    const previousRoadmap = pageState.roadmap;
    const nextRoadmap = startRoadmapExecution(previousRoadmap);

    setStartState({ status: "saving" });
    setMessage(null);
    // 本地先写入（服务端保存读取的是 sessionStorage），但界面仍停留在“待确认”，
    // 等服务端确认后才切换成执行中，避免出现“还没保存就能进任务中心”。
    saveGrowthRoadmap(nextRoadmap);

    try {
      if (user) {
        // 登录态必须等服务端确认，否则刷新 / 新标签页会从旧快照恢复成 planning。
        // PUT 失败会抛错（回滚）；PUT 成功但校验读不到，不算保存失败。
        await saveNow();
        let confirmed = false;
        for (let attempt = 0; attempt < 2 && !confirmed; attempt += 1) {
          try {
            confirmed = (await fetchServerRoadmapStatus()) === "executing";
          } catch {
            confirmed = false;
          }
        }
        if (!confirmed) {
          // 不回滚：PUT 已成功，回滚会把本地 planning 写回服务端抹掉执行状态。
          // 读取当前本地快照：409 冲突时这里已被同步成服务端最新状态。
          const latestLocal = loadGrowthRoadmap();
          if (latestLocal) {
            updateRoadmap(latestLocal);
          }
          setStartState({
            status: "unverified",
            message:
              "执行状态已经提交保存，但暂时没有从服务端确认。请先刷新页面确认状态，确认前不要进入每日任务；如果状态仍为“待确认”，请重新点击开始。",
          });
          return;
        }
      }
      updateRoadmap(nextRoadmap);
      setStartState({ status: "saved" });
      setMessage("成长路线已开始执行并保存，任务中心将按当前阶段安排任务。");
    } catch {
      // PUT 保存失败：回滚本地，仍为“待确认”，不伪装成已开始。
      saveGrowthRoadmap(previousRoadmap);
      updateRoadmap(previousRoadmap);
      setStartState({
        status: "error",
        message:
          "执行状态没有保存成功，路线仍是“待确认”。请检查网络后重试；在保存成功前不要进入每日任务。",
      });
    }
  };

  const confirmEndEarly = () => {
    if (pageState.status !== "ready") return;
    updateRoadmap(endRoadmapEarly(pageState.roadmap));
    setShowEndConfirmation(false);
    setMessage("成长路线已提前结束并转为只读状态。新目标将创建独立路线。");
  };

  const applyCapabilityCalibration = async (
    calibration: CareerProfileCalibration,
  ) => {
    if (pageState.status !== "ready" || !pageState.targetRoleProfile) return;
    const profile = calibration.calibratedProfile;
    const goal = loadSelectedCareerGoal();
    if (!goal) return;
    const expectedGapUpdatedAt = loadCareerGapAnalysis()?.updatedAt ?? null;
    saveUserProfile(profile);
    saveCareerProfileCalibration(calibration);
    const gapAnalysis = await careerGapAnalysisService.analyzeCareerGap(
      profile,
      goal,
      pageState.targetRoleProfile,
      calibration,
    );
    if (!saveCareerGapAnalysis(gapAnalysis, expectedGapUpdatedAt)) {
      setMessage("能力校准结果正在被另一项更新使用，请稍后重试。");
      return;
    }

    const resolvedIds = new Set(
      calibration.abilityAssessments
        .filter((item) => item.assessmentStatus !== "unknown")
        .map((item) => item.competencyId),
    );
    let roadmap: GrowthRoadmap;
    if (pageState.roadmap.roadmapStatus === "planning") {
      roadmap = await growthRoadmapService.generateGrowthRoadmap(
        {
          ...createGrowthRoadmapInput(
            profile,
            goal,
            gapAnalysis,
            pageState.targetRoleProfile,
            calibration,
          ),
          completedCapabilities: [
            ...loadCompletedCapabilities(),
            ...pageState.roadmap.completedCapabilities,
          ],
        },
        {
          durationChoice: "user",
          targetDuration: {
            value: pageState.roadmap.duration.selectedDays,
            unit: "day",
          },
          roadmapStatus: "planning",
        },
      );
    } else {
      roadmap = {
        ...pageState.roadmap,
        verificationItems: pageState.roadmap.verificationItems.filter(
          (item) => !resolvedIds.has(item.competencyId),
        ),
      };
    }
    saveGrowthRoadmap(roadmap);
    setPageState({
      ...pageState,
      roadmap,
      calibration,
    });
    setMessage(
      pageState.roadmap.roadmapStatus === "planning"
        ? "能力校准已更新，路线已按新的能力状态重新生成。"
        : "能力校准已更新；已执行路线保持稳定，新 Gap 将在下次正式调整时纳入。",
    );
  };

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <Background />
      <div className="relative mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 lg:px-10">
        <header><BackButton /></header>
        {syncNotice ? (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-800" role="status">
            {syncNotice}
          </div>
        ) : null}
        {pageState.status === "loading" ? (
          <CenteredMessage title="正在生成成长路线…" loading />
        ) : pageState.status === "missing-profile" ? (
          <CenteredMessage title="还没有可用的职业画像" description="请先完成职业问答和画像分析。" href="/onboarding" action="开始职业探索" />
        ) : pageState.status === "missing-goal" ? (
          <CenteredMessage title="还没有选择目标岗位" description="请先确认一个目标岗位，再生成成长路线。" href="/career-goals" action="选择目标岗位" />
        ) : pageState.status === "unsupported-goal" ? (
          <CenteredMessage title="当前目标岗位暂未开放" description="V1 只开放「AI 产品经理」的完整能力模型，请先更换目标岗位。" href="/career-goals" action="更换目标岗位" />
        ) : pageState.status === "missing-gap" ? (
          <CenteredMessage title="还没有能力差距分析" description="请先分析当前能力与目标岗位之间的差距。" href="/career-gap" action="分析能力差距" />
        ) : pageState.status === "error" ? (
          <CenteredMessage title="成长路线生成失败" description={pageState.message ?? "当前数据暂时无法生成成长路线。"} href="/career-gap" action="返回能力差距" />
        ) : (
          <RoadmapContent
            roadmap={pageState.roadmap}
            customDays={customDays}
            isUpdating={isUpdating}
            startState={startState}
            message={message}
            adjustmentPanel={adjustmentPanel}
            adjustmentDays={adjustmentDays}
            adjustmentReason={adjustmentReason}
            adjustmentDraft={adjustmentDraft}
            showEndConfirmation={showEndConfirmation}
            onCustomDaysChange={setCustomDays}
            onRegenerate={regeneratePlanningRoadmap}
            onStart={startExecution}
            onRequestAdjustment={requestAdjustment}
            onContinueAdjustment={enterAdjustment}
            onCancelAdjustment={cancelAdjustment}
            onAdjustmentDaysChange={setAdjustmentDays}
            onAdjustmentReasonChange={setAdjustmentReason}
            onBuildAdjustment={buildAdjustmentDraft}
            onConfirmAdjustment={confirmAdjustment}
            onShowEndConfirmation={setShowEndConfirmation}
            onConfirmEndEarly={confirmEndEarly}
            targetRoleProfile={pageState.targetRoleProfile}
            calibration={pageState.calibration}
            needsCalibration={needsCalibration}
            onCapabilityCalibration={applyCapabilityCalibration}
          />
        )}
      </div>
    </main>
  );
}

export default withRequireAuth(GrowthRoadmapPage);

function Background() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <div className="absolute -left-32 top-24 size-96 rounded-full bg-cyan-200/30 blur-3xl" />
      <div className="absolute -right-40 -top-28 size-[32rem] rounded-full bg-violet-200/35 blur-3xl" />
      <div className="absolute bottom-[-14rem] left-1/3 size-[34rem] rounded-full bg-blue-200/20 blur-3xl" />
      <div className="absolute inset-0 bg-[linear-gradient(rgba(15,23,42,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.03)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:linear-gradient(to_bottom,black,transparent_80%)]" />
    </div>
  );
}

function CenteredMessage({
  title,
  description,
  href,
  action,
  loading = false,
}: {
  title: string;
  description?: string;
  href?: string;
  action?: string;
  loading?: boolean;
}) {
  return (
    <section className="flex min-h-[70vh] items-center justify-center" aria-live="polite">
      <div className="w-full max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
        {loading ? <span className="mx-auto block size-7 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" /> : null}
        <h1 className={`${loading ? "mt-4 text-lg" : "text-2xl"} font-semibold tracking-tight`}>{title}</h1>
        {description ? <p className="mt-3 text-sm leading-7 text-slate-500">{description}</p> : null}
        {href && action ? <Link href={href} className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">{action}</Link> : null}
      </div>
    </section>
  );
}

const durationPresentation: Record<RoadmapDurationStatus, { label: string; classes: string }> = {
  too_short: { label: "周期过短", classes: "bg-red-100 text-red-700" },
  aggressive: { label: "节奏较紧", classes: "bg-orange-100 text-orange-700" },
  reasonable: { label: "周期合理", classes: "bg-emerald-100 text-emerald-700" },
  extended: { label: "周期偏长（可接受）", classes: "bg-amber-100 text-amber-700" },
  too_long: { label: "周期过长", classes: "bg-rose-100 text-rose-700" },
};

const roadmapStatusLabels = {
  planning: "待确认",
  executing: "执行中",
  adjusting: "调整中",
  completed: "已完成",
} as const;

interface RoadmapContentProps {
  roadmap: GrowthRoadmap;
  customDays: string;
  isUpdating: boolean;
  startState: StartExecutionState;
  message: string | null;
  adjustmentPanel: AdjustmentPanel;
  adjustmentDays: string;
  adjustmentReason: string;
  adjustmentDraft: GrowthRoadmap | null;
  showEndConfirmation: boolean;
  targetRoleProfile: TargetRoleProfile | null;
  calibration: CareerProfileCalibration | null;
  needsCalibration: NeedsCalibrationItem[];
  onCustomDaysChange(value: string): void;
  onRegenerate(options: GrowthRoadmapGenerationOptions): Promise<void>;
  onStart(): Promise<void>;
  onRequestAdjustment(): void;
  onContinueAdjustment(): void;
  onCancelAdjustment(): void;
  onAdjustmentDaysChange(value: string): void;
  onAdjustmentReasonChange(value: string): void;
  onBuildAdjustment(): Promise<void>;
  onConfirmAdjustment(): void;
  onShowEndConfirmation(value: boolean): void;
  onConfirmEndEarly(): void;
  onCapabilityCalibration(calibration: CareerProfileCalibration): Promise<void>;
}

function RoadmapContent(props: RoadmapContentProps) {
  const { roadmap } = props;
  const currentDay = roadmap.roadmapStatus === "completed"
    ? roadmap.duration.selectedDays
    : getRoadmapCurrentDay(roadmap);
  const activeIndex = roadmap.stages.findIndex((stage) => stage.stageId === roadmap.currentStage);
  const totalStages = roadmap.completedStages.length + roadmap.stages.length;
  const currentStageNumber = roadmap.roadmapStatus === "completed"
    ? totalStages
    : roadmap.completedStages.length + Math.max(1, activeIndex + 1);
  const durationUi = durationPresentation[roadmap.durationAssessment.status];
  // 执行状态还没被服务端确认时，徽标不能只写“执行中”，否则和下方提示矛盾。
  const statusLabel =
    roadmap.roadmapStatus === "executing" &&
    props.startState.status === "unverified"
      ? "执行中（待确认）"
      : roadmapStatusLabels[roadmap.roadmapStatus];

  return (
    <div className="pb-16 pt-12 sm:pt-16">
      <section className="rounded-[2rem] border border-white/90 bg-white/75 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-blue-600">GROWTH ROADMAP</p>
            <h1 className="mt-3 text-balance text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">{formatRoleNameForDisplay(roadmap.targetRole)}成长路线</h1>
            <p className="mt-4 text-sm leading-7 text-slate-500 sm:text-base">
              目标周期：<strong className="text-slate-900">{roadmap.duration.selectedDays} 天</strong>
              <span className="mx-2 text-slate-300">·</span>
              当前阶段：<strong className="text-slate-900">{currentStageNumber} / {totalStages}</strong>
              <span className="mx-2 text-slate-300">·</span>
              当前进度：<strong className="text-slate-900">Day {currentDay} / {roadmap.duration.selectedDays}</strong>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">{statusLabel}</span>
            <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">路线 V{roadmap.roadmapVersion}</span>
          </div>
        </div>
        {props.message ? <p className="mt-5 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{props.message}</p> : null}
        {props.needsCalibration.length > 0 ? (
          <div className="mt-5">
            <NeedsCalibrationBanner
              kind={
                shouldBlockRoadmapStart(
                  roadmap.roadmapStatus,
                  props.needsCalibration,
                )
                  ? "planning"
                  : "executing"
              }
              items={props.needsCalibration}
            />
          </div>
        ) : null}
        <LifecycleActions {...props} />
      </section>

      <section className="mt-5 rounded-[1.75rem] border border-blue-100 bg-blue-50/70 p-5 sm:p-6" aria-labelledby="duration-plan-title">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="duration-plan-title" className="text-base font-semibold">路线周期与模式</h2>
              <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${durationUi.classes}`}>{durationUi.label}</span>
              <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold text-blue-700">
                {roadmap.duration.mode === "sprint"
                  ? "极限冲刺"
                  : roadmap.durationAssessment.status === "extended"
                    ? "标准路线（含节奏检查点）"
                    : "标准路线"}
              </span>
            </div>
            <p className="mt-3 text-sm leading-7 text-slate-600">系统估算区间：{roadmap.duration.estimatedRange.min}–{roadmap.duration.estimatedRange.max} 天<span className="mx-2 text-blue-200">·</span>当前采用：{roadmap.duration.selectedDays} 天</p>
            <p className="mt-2 text-sm leading-7 text-slate-500">{roadmap.durationAssessment.riskMessage}</p>
            {roadmap.roadmapStatus === "planning" && roadmap.duration.mode === "sprint" ? (
              <button type="button" disabled={props.isUpdating} onClick={() => void props.onRegenerate({ durationChoice: "estimated" })} className="mt-4 inline-flex min-h-10 items-center rounded-xl bg-slate-950 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">调整到系统估算周期</button>
            ) : null}
          </div>
          {roadmap.roadmapStatus === "planning" ? (
            <DurationForm value={props.customDays} disabled={props.isUpdating} onChange={props.onCustomDaysChange} onSubmit={(days) => props.onRegenerate({ durationChoice: "user", targetDuration: { value: days, unit: "day" }, roadmapStatus: "planning" })} />
          ) : (
            <div className="w-full rounded-2xl border border-white bg-white/75 p-4 text-xs leading-6 text-slate-500 lg:max-w-sm">路线进入执行后，周期只能通过“调整成长计划”修改，避免正在执行的阶段被直接覆盖。</div>
          )}
        </div>
      </section>

      {roadmap.completedStages.length > 0 ? <CompletedStages stages={roadmap.completedStages} /> : null}
      <StageTimeline stages={roadmap.stages} currentStageId={roadmap.currentStage} startingIndex={roadmap.completedStages.length} />
      {roadmap.verificationItems.length > 0 ? (
        <VerificationItems
          roadmap={roadmap}
          targetRoleProfile={props.targetRoleProfile}
          calibration={props.calibration}
          onComplete={props.onCapabilityCalibration}
        />
      ) : null}
      <p className="mt-5 text-center text-xs leading-6 text-slate-400">周期、排序、依赖与阶段边界由确定性规则生成；AI仅优化阶段说明文案。</p>
    </div>
  );
}

function LifecycleActions(props: RoadmapContentProps) {
  const { roadmap } = props;
  if (roadmap.roadmapStatus === "planning") {
    const isSaving = props.startState.status === "saving";
    const blockForCalibration = shouldBlockRoadmapStart(
      roadmap.roadmapStatus,
      props.needsCalibration,
    );
    return (
      <div className="mt-6 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={
              props.roadmap.verificationItems.length > 0 ||
              blockForCalibration ||
              isSaving
            }
            onClick={() => void props.onStart()}
            className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSaving ? "正在保存执行状态…" : "开始执行路线"}
          </button>
          {isSaving ? (
            <p className="text-xs text-slate-500" aria-live="polite">
              正在把执行状态保存到你的成长档案，保存成功后才能进入每日任务。
            </p>
          ) : null}
          {blockForCalibration ? (
            <p className="text-xs text-amber-700">
              先确认这些能力的起点等级，才能开始执行。
            </p>
          ) : props.roadmap.verificationItems.length > 0 ? (
            <p className="text-xs text-amber-700">
              还有待验证能力，需先完成验证才能开始执行
            </p>
          ) : null}
        </div>
        {props.startState.status === "error" ||
        props.startState.status === "unverified" ? (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3" role="alert">
            <p className="text-xs leading-6 text-rose-700">
              {props.startState.message}
            </p>
            <button
              type="button"
              onClick={() => void props.onStart()}
              className="rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700"
            >
              重试保存
            </button>
          </div>
        ) : null}
      </div>
    );
  }
  if (roadmap.roadmapStatus === "completed") {
    return <p className="mt-6 text-sm text-slate-500">这条路线已完成并转为只读。设定新的职业目标时，系统会创建独立路线，不会修改本路线版本。</p>;
  }
  return (
    <div className="mt-6">
      {roadmap.roadmapStatus === "executing" ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-3">
            {props.startState.status === "idle" ||
            props.startState.status === "saved" ? (
              <Link
                href="/daily-tasks"
                className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
              >
                进入每日任务
              </Link>
            ) : null}
            <button type="button" disabled={props.startState.status === "saving"} onClick={props.onRequestAdjustment} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">调整成长计划</button>
            <button type="button" disabled={props.startState.status === "saving"} onClick={() => props.onShowEndConfirmation(true)} className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-600 disabled:opacity-50">提前结束路线</button>
          </div>
          {props.startState.status === "unverified" ? (
            <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-6 text-amber-800" role="alert">
              {props.startState.message}
            </p>
          ) : null}
        </div>
      ) : null}
      {roadmap.roadmapStatus === "adjusting" && props.adjustmentPanel === "closed" ? (
        <div className="flex flex-wrap items-center gap-3"><p className="text-sm text-amber-700">路线处于调整中，原路线暂时只读。</p><button type="button" onClick={props.onContinueAdjustment} className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white">继续调整</button><button type="button" onClick={props.onCancelAdjustment} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm">取消调整</button></div>
      ) : null}
      {props.adjustmentPanel === "frequency-warning" ? (
        <ActionPanel title="调整频率提醒">
          <p>你的成长路线已经执行了一段时间，频繁调整可能影响能力积累的连续性。建议完成当前阶段后再重新规划。</p>
          <div className="mt-4 flex flex-wrap gap-3"><button type="button" onClick={props.onContinueAdjustment} className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white">仍然继续调整</button><button type="button" onClick={props.onCancelAdjustment} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm">暂不调整</button></div>
        </ActionPanel>
      ) : null}
      {props.adjustmentPanel === "editing" ? (
        <ActionPanel title="调整成长计划">
          <p>已完成能力会保留并从剩余 Gap 中过滤。调整期间原路线保持只读。</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-700">新目标周期（天）<input type="number" min="1" value={props.adjustmentDays} onChange={(event) => props.onAdjustmentDaysChange(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" /></label><label className="text-xs font-semibold text-slate-700">调整原因<input value={props.adjustmentReason} onChange={(event) => props.onAdjustmentReasonChange(event.target.value)} placeholder="例如：可投入时间发生变化" className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" /></label></div>
          <div className="mt-4 flex flex-wrap gap-3"><button type="button" disabled={props.isUpdating || !props.adjustmentDays || !props.adjustmentReason.trim()} onClick={() => void props.onBuildAdjustment()} className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{props.isUpdating ? "正在重新规划…" : "生成调整方案"}</button><button type="button" onClick={props.onCancelAdjustment} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm">取消</button></div>
        </ActionPanel>
      ) : null}
      {props.adjustmentPanel === "preview" && props.adjustmentDraft ? (
        <ActionPanel title="确认新的成长路线">
          <p>新周期 {props.adjustmentDraft.duration.selectedDays} 天，剩余路线 {props.adjustmentDraft.stages.length} 个阶段。确认后路线版本将从 V{roadmap.roadmapVersion} 更新为 V{roadmap.roadmapVersion + 1}。</p>
          <div className="mt-4 flex flex-wrap gap-3"><button type="button" onClick={props.onConfirmAdjustment} className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white">确认采用新路线</button><button type="button" onClick={props.onCancelAdjustment} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm">放弃调整</button></div>
        </ActionPanel>
      ) : null}
      {props.showEndConfirmation ? (
        <ActionPanel title="确认提前结束路线？">
          <p>未完成阶段将停止执行，当前路线会转为只读。该操作不会产生新的路线版本。</p>
          <div className="mt-4 flex flex-wrap gap-3"><button type="button" onClick={props.onConfirmEndEarly} className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white">确认提前结束</button><button type="button" onClick={() => props.onShowEndConfirmation(false)} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm">继续执行</button></div>
        </ActionPanel>
      ) : null}
    </div>
  );
}

function ActionPanel({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-sm leading-7 text-slate-600" aria-live="polite"><h2 className="font-semibold text-slate-900">{title}</h2><div className="mt-2">{children}</div></section>;
}

function DurationForm({ value, disabled, onChange, onSubmit }: { value: string; disabled: boolean; onChange(value: string): void; onSubmit(days: number): Promise<void> }) {
  return <form className="w-full rounded-2xl border border-white bg-white/75 p-4 lg:max-w-sm" onSubmit={(event) => { event.preventDefault(); const days = Number(value); if (Number.isFinite(days) && days > 0) void onSubmit(days); }}><label htmlFor="custom-roadmap-days" className="text-xs font-semibold text-slate-700">自定义目标周期</label><div className="mt-2 flex gap-2"><input id="custom-roadmap-days" type="number" min="1" value={value} onChange={(event) => onChange(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" /><button type="submit" disabled={disabled || !value} className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 disabled:opacity-50">应用</button></div><p className="mt-2 text-[11px] leading-5 text-slate-400">规划阶段可直接修改；开始执行后需进入调整流程。</p></form>;
}

function CompletedStages({ stages }: { stages: RoadmapStage[] }) {
  return <section className="mt-10 rounded-[1.75rem] border border-emerald-100 bg-emerald-50/60 p-5"><h2 className="text-lg font-semibold text-emerald-900">已完成阶段</h2><div className="mt-3 flex flex-wrap gap-2">{stages.map((stage) => <span key={stage.stageId} className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700">✓ {stage.stageName}</span>)}</div></section>;
}

function StageTimeline({ stages, currentStageId, startingIndex }: { stages: RoadmapStage[]; currentStageId: string; startingIndex: number }) {
  return <section className="mt-10" aria-labelledby="roadmap-stages-title"><p className="text-xs font-semibold text-violet-600">STAGED GROWTH</p><h2 id="roadmap-stages-title" className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">成长阶段</h2>{stages.length === 0 ? <p className="mt-6 rounded-2xl bg-white p-5 text-sm text-slate-500">所有阶段已结束。</p> : <ol className="mt-7 space-y-5">{stages.map((stage, index) => <StageCard key={stage.stageId} stage={stage} index={startingIndex + index} isCurrent={stage.stageId === currentStageId} />)}</ol>}</section>;
}

function StageCard({ stage, index, isCurrent }: { stage: RoadmapStage; index: number; isCurrent: boolean }) {
  return <li className="relative grid gap-4 sm:grid-cols-[4rem_1fr]"><div className={`relative z-10 flex size-16 items-center justify-center rounded-2xl text-sm font-semibold shadow-lg ${isCurrent ? "bg-slate-950 text-white" : "border border-white bg-white text-slate-500"}`}>{String(index + 1).padStart(2, "0")}</div><article className={`rounded-[1.75rem] border bg-white/85 p-6 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.4)] sm:p-7 ${isCurrent ? "border-blue-300 ring-4 ring-blue-100/70" : "border-white"}`}><div className="flex flex-col gap-3 sm:flex-row sm:justify-between"><div><div className="flex items-center gap-2"><p className="text-xs font-semibold text-blue-600">阶段 {index + 1}</p>{isCurrent ? <span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700">当前阶段</span> : null}</div><h3 className="mt-2 text-xl font-semibold sm:text-2xl">{stage.stageName}</h3><p className="mt-3 text-sm leading-7 text-slate-500">{stage.objective}</p></div><span className="shrink-0 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600">Day {stage.startDay}–{stage.endDay}</span></div><div className="mt-6 grid gap-4 border-t border-slate-100 pt-5 md:grid-cols-2"><StageTags title="阶段能力" values={stage.requiredAbilities} empty="聚焦能力证明与岗位表达" tone="blue" /><StageTags title="关联差距" values={stage.relatedGaps} empty="无新增能力差距" tone="amber" /></div><div className="mt-5 rounded-2xl border border-emerald-100 bg-emerald-50/70 px-4 py-3"><p className="text-[11px] font-semibold text-emerald-600">阶段里程碑</p><p className="mt-1 text-sm font-medium text-emerald-900">{stage.milestone}</p><p className="mt-1 text-xs text-emerald-700">规划 {stage.plannedTaskCount} 项阶段任务</p></div><div className="mt-4 grid gap-4 md:grid-cols-2"><StageList title="阶段成长动作" values={stage.tasks} /><StageList title="阶段验收标准" values={stage.completionCriteria} /></div></article></li>;
}

function StageTags({ title, values, empty, tone }: { title: string; values: string[]; empty: string; tone: "blue" | "amber" }) {
  const classes = tone === "blue" ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-700";
  return <div><h4 className="text-xs font-semibold text-slate-900">{title}</h4>{values.length ? <div className="mt-3 flex flex-wrap gap-2">{values.map((value) => <span key={value} className={`rounded-lg px-2.5 py-1.5 text-xs ${classes}`}>{value}</span>)}</div> : <p className="mt-3 text-xs text-slate-400">{empty}</p>}</div>;
}

function StageList({ title, values }: { title: string; values: string[] }) {
  return <div className="rounded-2xl bg-slate-50 px-4 py-4"><h4 className="text-xs font-semibold text-slate-900">{title}</h4><ul className="mt-3 space-y-2 text-xs leading-6 text-slate-600">{values.map((value) => <li key={value}>· {value}</li>)}</ul></div>;
}

function VerificationItems({ roadmap, targetRoleProfile, calibration, onComplete }: { roadmap: GrowthRoadmap; targetRoleProfile: TargetRoleProfile | null; calibration: CareerProfileCalibration | null; onComplete(calibration: CareerProfileCalibration): Promise<void> }) {
  const [activeCompetencyId, setActiveCompetencyId] = useState<string | null>(null);
  const activeItem = roadmap.verificationItems.find((item) => item.competencyId === activeCompetencyId);
  return <section className="mt-10 rounded-[2rem] border border-slate-200 bg-slate-100/80 p-6 sm:p-8" aria-labelledby="verification-items-title"><div className="flex flex-wrap items-center gap-3"><span className="rounded-full bg-slate-800 px-3 py-1.5 text-[10px] font-semibold text-white">Unknown｜待验证</span><h2 id="verification-items-title" className="text-xl font-semibold">待验证能力清单</h2></div><p className="mt-3 max-w-3xl text-sm leading-7 text-slate-500">以下能力当前缺少可追溯材料，不代表能力不足，也不参与阶段排序和周期计算。补充证据会复用与 Gap 前校准相同的动态验证引擎。</p><div className="mt-5 grid gap-3 md:grid-cols-2">{roadmap.verificationItems.map((item) => <article key={item.competencyId} className="rounded-2xl border border-white bg-white/80 p-4"><div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold text-slate-900">{item.competencyName}</h3><span className="text-xs font-semibold text-slate-500">目标 {item.targetLevel}</span></div><p className="mt-3 text-xs leading-6 text-slate-600">{item.suggestedAction}</p>{targetRoleProfile && calibration ? <button type="button" onClick={() => setActiveCompetencyId(item.competencyId)} className="mt-4 rounded-xl bg-slate-950 px-4 py-2 text-xs font-semibold text-white">补充证据</button> : null}</article>)}</div>{activeItem && targetRoleProfile && calibration ? <div className="mt-5"><CapabilityAssessmentPanel key={activeItem.competencyId} targetRole={targetRoleProfile} calibration={calibration} onlyCompetencyIds={[activeItem.competencyId]} title={`验证：${activeItem.competencyName}`} description="该验证题严格来自当前能力模型的评价维度与等级锚点，不会按岗位名称自由发挥。" actionLabel="生成验证题" compact onComplete={async (updated) => { await onComplete(updated); setActiveCompetencyId(null); }} /></div> : null}</section>;
}
