"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { BackButton } from "@/components/back-button";
import { CapabilityAssessmentPanel } from "@/components/capability-assessment-panel";
import { withRequireAuth } from "@/components/require-auth";
import {
  createCareerGapAnalysisContext,
  isCareerGapAnalysisContextEqual,
} from "@/lib/career-gap-context";
import {
  getCareerWorkspaceSnapshot,
  loadActiveTargetRoleProfile,
  loadCareerGapAnalysis,
  loadCareerProfileCalibration,
  loadCompletedCapabilities,
  loadGrowthRoadmap,
  loadSelectedCareerGoal,
  loadUserProfile,
  saveCareerGapAnalysis,
  saveCareerProfileCalibration,
  saveGrowthRoadmap,
  saveUserProfile,
  subscribeToCareerWorkspace,
} from "@/lib/career-session-storage";
import { applyMergedAbilityLevels } from "@/lib/workspace-client-fields";
import {
  formatRoleNameForDisplay,
  isSupportedCareerGoal,
} from "@/lib/supported-career-goal";
import { careerGapAnalysisService } from "@/services/career-gap-analysis";
import { growthRoadmapService } from "@/services/growth-roadmap";
import { createGrowthRoadmapInput } from "@/services/growth-roadmap-service";
import type {
  AbilityGap,
  CareerGapAnalysis,
  GapLevel,
  GapPriority,
} from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type { CareerProfileCalibration } from "@/types/career-profile";
import type { GrowthRoadmap } from "@/types/growth-roadmap";
import type { TargetRoleProfile } from "@/types/jd-analysis";
import type { UserProfile } from "@/types/user-profile";

type GapPageState =
  | { status: "loading" }
  | { status: "missing-profile" }
  | { status: "missing-goal" }
  | { status: "unsupported-goal" }
  | { status: "missing-jd" }
  | { status: "error" }
  | {
      status: "ready";
      profile: UserProfile;
      goal: CareerGoal;
      targetRoleProfile: TargetRoleProfile;
      calibration: CareerProfileCalibration | null;
      analysis: CareerGapAnalysis;
    };

const priorityStyles: Record<GapPriority, string> = {
  P0: "bg-rose-600 text-white",
  P1: "bg-amber-100 text-amber-800",
  P2: "bg-blue-100 text-blue-700",
  P3: "bg-slate-100 text-slate-600",
};

const gapLevelLabels: Record<GapLevel, string> = {
  large: "大",
  medium: "中",
  small: "小",
  none: "无",
};

const gapLevelStyles: Record<GapLevel, string> = {
  large: "text-rose-700",
  medium: "text-amber-700",
  small: "text-blue-700",
  none: "text-emerald-700",
};

function subscribeToCareerSession(onStoreChange: () => void): () => void {
  return subscribeToCareerWorkspace(onStoreChange);
}

function CareerGapPage() {
  const sessionSnapshot = useSyncExternalStore(
    subscribeToCareerSession,
    getCareerWorkspaceSnapshot,
    () => "",
  );
  const [pageState, setPageState] = useState<GapPageState>({
    status: "loading",
  });
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    let isCancelled = false;

    const loadGapAnalysis = async () => {
      await Promise.resolve();
      if (isCancelled) return;

      const profile = loadUserProfile();
      if (!profile) {
        setPageState({ status: "missing-profile" });
        return;
      }
      const goal = loadSelectedCareerGoal();
      if (!goal || goal.profileId !== profile.id) {
        setPageState({ status: "missing-goal" });
        return;
      }
      // 没有胜任力模型的岗位不能用 AI 产品经理模型算 Gap。
      if (!isSupportedCareerGoal(goal)) {
        setPageState({ status: "unsupported-goal" });
        return;
      }
      const targetRoleProfile = loadActiveTargetRoleProfile(goal.goalId);
      if (!targetRoleProfile) {
        setPageState({ status: "missing-jd" });
        return;
      }

      const calibration = loadCareerProfileCalibration();
      const mergedProfile =
        applyMergedAbilityLevels(profile, calibration) ?? profile;
      const expectedContext = createCareerGapAnalysisContext(
        targetRoleProfile,
        calibration,
      );
      const cachedAnalysis = loadCareerGapAnalysis();
      const hasValidCachedAnalysis = Boolean(
        cachedAnalysis &&
          cachedAnalysis.goalId === goal.goalId &&
          cachedAnalysis.targetRoleProfileId === targetRoleProfile.id &&
          isCareerGapAnalysisContextEqual(
            cachedAnalysis.analysisContext,
            expectedContext,
          ),
      );

      if (hasValidCachedAnalysis && cachedAnalysis) {
        setAnalysisError(null);
        setPageState({
          status: "ready",
          profile: mergedProfile,
          goal,
          targetRoleProfile,
          calibration,
          analysis: cachedAnalysis,
        });
        return;
      }

      const expectedUpdatedAt = cachedAnalysis?.updatedAt ?? null;
      try {
        const analysis = await careerGapAnalysisService.analyzeCareerGap(
          profile,
          goal,
          targetRoleProfile,
          calibration,
        );
        if (isCancelled) return;

        const saved = saveCareerGapAnalysis(analysis, expectedUpdatedAt);
        const persistedAnalysis = saved
          ? analysis
          : loadCareerGapAnalysis();
        if (
          !persistedAnalysis ||
          persistedAnalysis.goalId !== goal.goalId ||
          persistedAnalysis.targetRoleProfileId !== targetRoleProfile.id ||
          !isCareerGapAnalysisContextEqual(
            persistedAnalysis.analysisContext,
            expectedContext,
          )
        ) {
          throw new Error("CAREER_GAP_ANALYSIS_WRITE_CONFLICT");
        }

        setAnalysisError(null);
        setPageState({
          status: "ready",
          profile: mergedProfile,
          goal,
          targetRoleProfile,
          calibration,
          analysis: persistedAnalysis,
        });
      } catch (error) {
        console.error("[CareerGapPage] analysis failed", error);
        if (!isCancelled) setPageState({ status: "error" });
        if (!isCancelled && cachedAnalysis) {
          setAnalysisError("Gap 分析更新失败");
          setPageState({
            status: "ready",
            profile: mergedProfile,
            goal,
            targetRoleProfile,
            calibration,
            analysis: cachedAnalysis,
          });
        }
      }
    };

    void loadGapAnalysis();
    return () => {
      isCancelled = true;
    };
  }, [retryToken]);

  const liveWorkspace = useMemo(() => {
    if (!sessionSnapshot || pageState.status !== "ready") return null;
    const profile = loadUserProfile() ?? pageState.profile;
    const calibration = loadCareerProfileCalibration();
    const mergedProfile =
      applyMergedAbilityLevels(profile, calibration) ?? profile;
    const analysis = loadCareerGapAnalysis();
    const nextAnalysis =
      analysis &&
      analysis.goalId === pageState.goal.goalId &&
      analysis.targetRoleProfileId === pageState.targetRoleProfile.id
        ? analysis
        : pageState.analysis;
    return {
      profile: mergedProfile,
      calibration,
      analysis: nextAnalysis,
    };
  }, [sessionSnapshot, pageState]);

  const retryAnalysis = () => {
    setAnalysisError(null);
    setPageState({ status: "loading" });
    setRetryToken((token) => token + 1);
  };

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <Background />
      <div className="relative mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 lg:px-10">
        <header><BackButton /></header>
        {pageState.status === "loading" ? (
          <StatusCard
            title="正在生成能力差距分析…"
            description="系统先完成确定性计算，再尝试补充可追溯的 AI 解释。"
            loading
          />
        ) : pageState.status === "missing-profile" ? (
          <StatusCard
            title="还没有可用的职业画像"
            description="请先完成职业问答和简历能力分析。"
            href="/onboarding"
            action="开始职业探索"
          />
        ) : pageState.status === "missing-goal" ? (
          <StatusCard
            title="还没有选择目标岗位"
            description="请先确认职业目标，再分析目标岗位要求。"
            href="/career-goals"
            action="选择目标岗位"
          />
        ) : pageState.status === "unsupported-goal" ? (
          <StatusCard
            title="当前目标岗位暂未开放"
            description="V1 只开放「AI 产品经理」的完整能力模型，请先更换目标岗位。"
            href="/career-goals"
            action="更换目标岗位"
          />
        ) : pageState.status === "missing-jd" ? (
          <StatusCard
            title="还没有生效的目标岗位 JD"
            description="Career Gap V1 只基于当前生效 JD 计算，不使用默认岗位能力模型。"
            href="/jd-analysis"
            action="分析目标岗位 JD"
          />
        ) : pageState.status === "error" ? (
          <StatusCard
            title="能力差距分析暂时失败"
            description="请确认职业画像与当前 JD 数据完整后重试。"
            action="重新尝试"
            onAction={retryAnalysis}
          />
        ) : (
          <>
            {analysisError ? (
              <div
                className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
                role="alert"
              >
                <span>{analysisError}，当前仍保留上一次有效结果。</span>
                <button
                  type="button"
                  onClick={retryAnalysis}
                  className="rounded-lg bg-amber-900 px-3 py-2 text-xs font-semibold text-white"
                >
                  重新尝试
                </button>
              </div>
            ) : null}
            <GapAnalysisContent
              profile={liveWorkspace?.profile ?? pageState.profile}
              goal={pageState.goal}
              targetRoleProfile={pageState.targetRoleProfile}
              calibration={
                liveWorkspace ? liveWorkspace.calibration : pageState.calibration
              }
              analysis={liveWorkspace?.analysis ?? pageState.analysis}
              onCalibrationUpdated={async (calibration) => {
                const previousState = pageState;
                const profile = calibration.calibratedProfile;
                const expectedUpdatedAt = previousState.analysis.updatedAt;
                saveUserProfile(profile);
                saveCareerProfileCalibration(calibration);
                try {
                  const analysis =
                    await careerGapAnalysisService.analyzeCareerGap(
                      profile,
                      previousState.goal,
                      previousState.targetRoleProfile,
                      calibration,
                    );
                  const saved = saveCareerGapAnalysis(
                    analysis,
                    expectedUpdatedAt,
                  );
                  const persistedAnalysis = saved
                    ? analysis
                    : loadCareerGapAnalysis();
                  const expectedContext = createCareerGapAnalysisContext(
                    previousState.targetRoleProfile,
                    calibration,
                  );
                  if (
                    !persistedAnalysis ||
                    !isCareerGapAnalysisContextEqual(
                      persistedAnalysis.analysisContext,
                      expectedContext,
                    )
                  ) {
                    throw new Error("CAREER_GAP_ANALYSIS_WRITE_CONFLICT");
                  }

                  let roadmapSyncError: string | null = null;
                  const currentRoadmap = loadGrowthRoadmap();
                  if (
                    currentRoadmap &&
                    currentRoadmap.goalId === previousState.goal.goalId
                  ) {
                    try {
                      const resolvedIds = new Set(
                        calibration.abilityAssessments
                          .filter((item) => item.assessmentStatus !== "unknown")
                          .map((item) => item.competencyId),
                      );
                      let roadmap: GrowthRoadmap;
                      if (currentRoadmap.roadmapStatus === "planning") {
                        roadmap = await growthRoadmapService.generateGrowthRoadmap(
                          {
                            ...createGrowthRoadmapInput(
                              profile,
                              previousState.goal,
                              persistedAnalysis,
                              previousState.targetRoleProfile,
                              calibration,
                            ),
                            completedCapabilities: [
                              ...loadCompletedCapabilities(),
                              ...currentRoadmap.completedCapabilities,
                            ],
                          },
                          {
                            durationChoice: "user",
                            targetDuration: {
                              value: currentRoadmap.duration.selectedDays,
                              unit: "day",
                            },
                            roadmapStatus: "planning",
                          },
                        );
                      } else {
                        roadmap = {
                          ...currentRoadmap,
                          verificationItems: currentRoadmap.verificationItems.filter(
                            (item) => !resolvedIds.has(item.competencyId),
                          ),
                        };
                      }
                      saveGrowthRoadmap(roadmap);
                    } catch (roadmapError) {
                      console.error(
                        "[CareerGapPage] roadmap synchronization failed",
                        roadmapError,
                      );
                      roadmapSyncError =
                        "能力验证已更新，但成长路线同步失败，请稍后重试。";
                    }
                  }
                  setAnalysisError(null);
                  setPageState({
                    ...previousState,
                    profile,
                    calibration,
                    analysis: persistedAnalysis,
                  });
                  if (roadmapSyncError) setAnalysisError(roadmapSyncError);
                } catch (error) {
                  console.error(
                    "[CareerGapPage] capability recalculation failed",
                    error,
                  );
                  setAnalysisError("Gap 分析更新失败");
                  setPageState({
                    ...previousState,
                    profile,
                    calibration,
                  });
                }
              }}
            />
          </>
        )}
      </div>
    </main>
  );
}

export default withRequireAuth(CareerGapPage);

function Background() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <div className="absolute -left-32 top-24 size-96 rounded-full bg-cyan-200/30 blur-3xl" />
      <div className="absolute -right-40 -top-28 size-[32rem] rounded-full bg-violet-200/35 blur-3xl" />
      <div className="absolute bottom-[-16rem] left-1/3 size-[32rem] rounded-full bg-blue-200/20 blur-3xl" />
      <div className="absolute inset-0 bg-[linear-gradient(rgba(15,23,42,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.03)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:linear-gradient(to_bottom,black,transparent_78%)]" />
    </div>
  );
}

function StatusCard({
  title,
  description,
  href,
  action,
  onAction,
  loading = false,
}: {
  title: string;
  description: string;
  href?: string;
  action?: string;
  onAction?: () => void;
  loading?: boolean;
}) {
  return (
    <section className="flex min-h-[70vh] items-center justify-center" aria-live="polite">
      <div className="w-full max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
        {loading ? (
          <span className="mx-auto block size-7 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" aria-hidden="true" />
        ) : null}
        <h1 className={`${loading ? "mt-4 text-lg" : "text-2xl"} font-semibold tracking-tight`}>
          {title}
        </h1>
        <p className="mt-3 text-sm leading-7 text-slate-500">{description}</p>
        {href && action ? (
          <Link href={href} className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">
            {action}
          </Link>
        ) : null}
        {!href && action && onAction ? (
          <button
            type="button"
            onClick={onAction}
            className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white"
          >
            {action}
          </button>
        ) : null}
      </div>
    </section>
  );
}

function GapAnalysisContent({
  profile,
  goal,
  targetRoleProfile,
  calibration,
  analysis,
  onCalibrationUpdated,
}: {
  profile: UserProfile;
  goal: CareerGoal;
  targetRoleProfile: TargetRoleProfile;
  calibration: CareerProfileCalibration | null;
  analysis: CareerGapAnalysis;
  onCalibrationUpdated(calibration: CareerProfileCalibration): Promise<void>;
}) {
  const assessedGaps = analysis.abilityGaps.filter(
    (gap) => gap.assessmentStatus !== "unknown",
  );
  const unknownAbilities = analysis.abilityGaps.filter(
    (gap) => gap.assessmentStatus === "unknown",
  );

  return (
    <div className="pb-16 pt-12 sm:pt-16">
      <section className="rounded-[2rem] border border-white/90 bg-white/75 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
        <div className="flex flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold tracking-[0.18em] text-blue-600">CAREER GAP ANALYSIS V1</p>
            <h1 className="mt-3 text-balance text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">
              距离目标岗位，你还缺哪些能力？
            </h1>
            <p className="mt-4 text-sm leading-7 text-slate-500 sm:text-base">
              目标岗位：<span className="font-semibold text-slate-900">{formatRoleNameForDisplay(analysis.targetRole)}</span>
              <span className="mx-2 text-slate-300">·</span>
              当前画像：{profile.headline}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <SummaryMetric
              label="已评估能力"
              value={`${analysis.summary.assessedCount}/${analysis.summary.totalCount}项`}
              tone="blue"
            />
            <SummaryMetric
              label="核心 Gap"
              value={`${analysis.summary.coreGapCount} 项`}
              note="P0 / P1"
              tone="rose"
            />
            <SummaryMetric
              label="待验证"
              value={`${analysis.summary.unknownCount} 项`}
              note="证据不足"
              tone="slate"
            />
          </div>
        </div>
        <p className="mt-6 border-t border-slate-100 pt-5 text-xs leading-6 text-slate-400">
          已评估能力表示目标岗位能力模型中已有明确等级判断的能力数量，不代表 Offer 概率或市场竞争力。
        </p>
      </section>

      {calibration && unknownAbilities.length > 0 ? (
        <div className="mt-8">
          <CapabilityAssessmentPanel
            key={`${goal.goalId}:${analysis.analyzedAt}`}
            targetRole={targetRoleProfile}
            calibration={calibration}
            onlyCompetencyIds={unknownAbilities.map((gap) => gap.competencyId)}
            title="先校准最关键的待验证能力"
            description="简历信息不足不代表能力不足。系统会优先验证岗位必备能力，本轮最多 5 题；其余能力继续保留为待验证。"
            onComplete={onCalibrationUpdated}
          />
        </div>
      ) : null}

      <section className="mt-8" aria-labelledby="gap-list-title">
        <div>
          <p className="text-xs font-semibold text-rose-600">PRIORITIZED GAPS</p>
          <h2 id="gap-list-title" className="mt-2 text-2xl font-semibold tracking-tight">
            能力差距与判断依据
          </h2>
          <p className="mt-3 text-sm leading-7 text-slate-500">
            已评估能力按 P0 → P3 排序；待验证能力在独立区域展示。
          </p>
        </div>
        <div className="mt-6 grid gap-5">
          {assessedGaps.map((gap) => (
            <GapCard key={gap.competencyId} gap={gap} />
          ))}
        </div>
      </section>

      {unknownAbilities.length > 0 ? (
        <section className="mt-10" aria-labelledby="unknown-list-title">
          <div>
            <p className="text-xs font-semibold text-slate-500">PENDING VERIFICATION</p>
            <h2 id="unknown-list-title" className="mt-2 text-2xl font-semibold tracking-tight">
              待验证能力
            </h2>
            <p className="mt-3 text-sm leading-7 text-slate-500">
              这些能力因信息不足暂不计算 Gap，也不参与 P0–P3 排序。
            </p>
          </div>
          <div className="mt-6 grid gap-5">
            {unknownAbilities.map((gap) => (
              <GapCard key={gap.competencyId} gap={gap} />
            ))}
          </div>
        </section>
      ) : null}

      <p className="mt-7 text-center text-xs leading-6 text-slate-400">
        等级、Gap 和优先级由确定性规则计算；解释文案由 DeepSeek 生成，失败时自动使用可追溯的本地说明。
      </p>
    </div>
  );
}

function SummaryMetric({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone: "blue" | "rose" | "slate";
}) {
  const styles = {
    blue: "bg-blue-600 text-white",
    rose: "border border-rose-100 bg-rose-50 text-rose-950",
    slate: "border border-slate-200 bg-white text-slate-950",
  }[tone];
  return (
    <div className={`min-w-24 rounded-2xl px-4 py-4 ${styles}`}>
      <p className="text-xs opacity-65">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {note ? <p className="mt-1 text-[11px] opacity-60">{note}</p> : null}
    </div>
  );
}

function GapCard({ gap }: { gap: AbilityGap }) {
  const isUnknown = gap.assessmentStatus === "unknown";
  const isCore = gap.priority === "P0" || gap.priority === "P1";
  return (
    <article className={`rounded-[1.75rem] border bg-white/85 p-6 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.4)] backdrop-blur-xl sm:p-7 ${isCore ? "border-rose-100" : "border-white"}`}>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-semibold tracking-tight">{gap.competencyName}</h3>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-500">
              {gap.requirementType === "required" ? "岗位必备" : "岗位加分"}
            </span>
            {gap.assessmentStatus === "not_capable" ? (
              <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
                已验证待提升
              </span>
            ) : null}
          </div>
          <p className="mt-2 font-mono text-[11px] text-slate-400">{gap.competencyId}</p>
        </div>
        <div className="flex items-center gap-2">
          {!isUnknown && gap.gapLevel ? (
            <span className={`rounded-full bg-slate-50 px-3 py-1.5 text-xs font-semibold ${gapLevelStyles[gap.gapLevel]}`}>
              Gap：{gapLevelLabels[gap.gapLevel]}
            </span>
          ) : null}
          <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${gap.priority ? priorityStyles[gap.priority] : "bg-slate-800 text-slate-100"}`}>
            {gap.priority ?? "⚠ Unknown｜待验证"}
          </span>
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <LevelBlock
          label="当前"
          value={gap.currentLevel ?? "Unknown"}
          description="来自当前职业能力画像"
        />
        <LevelBlock
          label="目标"
          value={gap.targetLevel}
          description={gap.requirementType === "required" ? "JD 必备要求" : "JD 加分要求"}
          accent
        />
      </div>

      {isUnknown ? (
        <p className="mt-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-600">
          信息不足，暂不计算能力差距与优先级。
        </p>
      ) : null}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <ExplanationBlock label="为什么" content={gap.reasoning} />
        {isUnknown ? (
          <UnknownEvidenceBlock content={gap.evidenceSummary} />
        ) : (
          <ExplanationBlock label="已有证据" content={gap.evidenceSummary} />
        )}
        <ExplanationBlock label="下一步" content={gap.improvementStrategy} />
      </div>
    </article>
  );
}

function UnknownEvidenceBlock({ content }: { content: string | null }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
      <p className="text-xs font-semibold text-slate-500">已有证据</p>
      <span className="mt-3 inline-flex rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-100">
        ⚠ Unknown｜待验证
      </span>
      <p className="mt-3 text-sm font-medium leading-7 text-slate-700">
        当前没有找到足够证据判断该能力等级。
      </p>
      <p className="mt-2 text-sm leading-7 text-slate-600">
        {content ?? "当前简历或项目材料中暂无对应案例，暂无法评估该能力。"}
      </p>
    </div>
  );
}

function LevelBlock({
  label,
  value,
  description,
  accent = false,
}: {
  label: string;
  value: string;
  description: string;
  accent?: boolean;
}) {
  return (
    <div className={`rounded-2xl p-4 ${accent ? "bg-blue-50" : "bg-slate-50"}`}>
      <p className={`text-xs ${accent ? "text-blue-500" : "text-slate-400"}`}>{label}</p>
      <p className="mt-2 text-xl font-semibold">{value}</p>
      <p className="mt-1 text-xs text-slate-400">{description}</p>
    </div>
  );
}

function ExplanationBlock({
  label,
  content,
}: {
  label: string;
  content: string | null;
}) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="mt-2 text-sm leading-7 text-slate-700">
        {content ?? "解释暂不可用，确定性计算结果不受影响。"}
      </p>
    </div>
  );
}
