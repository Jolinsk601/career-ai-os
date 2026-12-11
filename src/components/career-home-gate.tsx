"use client";

import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import { DataPrivacyNote } from "@/components/data-privacy-note";
import { NeedsCalibrationBanner } from "@/components/needs-calibration-banner";
import { ReassessmentPanel } from "@/components/reassessment-panel";
import { UserAccountEntry } from "@/components/user-account-entry";
import { useReassessmentReadiness } from "@/hooks/use-reassessment-readiness";
import { shouldBlockRoadmapStart } from "@/lib/reassessment-readiness";

import {
  createCareerGapAnalysisContext,
  isCareerGapAnalysisContextEqual,
} from "@/lib/career-gap-context";
import {
  getCareerWorkspaceSnapshot,
  loadAbilityProgress,
  loadCareerGapAnalysis,
  loadCareerProfileCalibration,
  loadDailyTasks,
  loadGrowthRoadmap,
  loadActiveTargetRoleProfile,
  loadResumeProfileDraft,
  loadSelectedCareerGoal,
  loadUserProfile,
  subscribeToCareerWorkspace,
} from "@/lib/career-session-storage";
import { resolveDisplayedAbilityTags } from "@/lib/workspace-client-fields";
import { getRoadmapCurrentDay } from "@/lib/growth-roadmap-planning";
import { formatRoleNameForDisplay } from "@/lib/supported-career-goal";
import type { CareerState } from "@/types/career-state";
import { useUser } from "@/contexts/user-context";

interface CareerHomeGateProps {
  children: ReactNode;
}

const careerStateLabels: Record<CareerState, string> = {
  exploring: "探索职业方向",
  "career-change": "准备职业转型",
  "career-growth": "在职成长",
  "job-seeking": "寻找下一份工作",
};

function subscribeToSessionStorage(onStoreChange: () => void): () => void {
  return subscribeToCareerWorkspace(onStoreChange);
}

function getServerSessionSnapshot(): string {
  return "";
}

export function CareerHomeGate({ children }: CareerHomeGateProps) {
  const { isLoading, mode, syncNotice } = useUser();
  const readiness = useReassessmentReadiness();
  const sessionSnapshot = useSyncExternalStore(
    subscribeToSessionStorage,
    getCareerWorkspaceSnapshot,
    getServerSessionSnapshot,
  );
  const profile = sessionSnapshot ? loadUserProfile() : null;
  const goal = sessionSnapshot ? loadSelectedCareerGoal() : null;

  if (isLoading) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-[#f7f9fc]">
        <div className="text-center text-sm text-slate-500">
          <span className="mx-auto mb-4 block size-7 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" />
          正在加载你的 职引…
        </div>
      </main>
    );
  }

  if (!sessionSnapshot || !profile || goal?.profileId !== profile.id) {
    return children;
  }

  const calibration = loadCareerProfileCalibration();
  const resume = loadResumeProfileDraft();
  const roadmap = loadGrowthRoadmap();
  const tasks = (loadDailyTasks() ?? []).filter(
    (task) => task.profileId === profile.id && task.goalId === goal.goalId,
  );
  const abilityProgress = (loadAbilityProgress() ?? []).filter(
    (progress) =>
      progress.profileId === profile.id && progress.goalId === goal.goalId,
  );
  const currentStage = roadmap?.stages.find(
    (stage) => stage.stageId === roadmap.currentStage,
  ) ?? roadmap?.completedStages.at(-1);
  const currentStageIndex = roadmap
    ? roadmap.roadmapStatus === "completed"
      ? Math.max(0, roadmap.completedStages.length - 1)
      : roadmap.completedStages.length + Math.max(
          0,
          roadmap.stages.findIndex(
            (stage) => stage.stageId === roadmap.currentStage,
          ),
        )
    : -1;
  const totalRoadmapStages = roadmap
    ? roadmap.completedStages.length + roadmap.stages.length
    : 0;
  const currentDay = roadmap ? getRoadmapCurrentDay(roadmap) : null;
  const pendingTask = tasks.find((task) => task.status !== "completed") ?? null;
  const completedTaskCount = tasks.filter(
    (task) => task.status === "completed",
  ).length;
  const displayName = profile.displayName?.trim() || "职引用户";
  const scopedCalibration =
    calibration?.profileId === profile.id && calibration.goalId === goal.goalId
      ? calibration
      : null;
  const abilityTags = resolveDisplayedAbilityTags(
    profile,
    scopedCalibration,
  ).slice(0, 6);
  const hasResume =
    resume?.profileId === profile.id && resume.goalId === goal.goalId;
  const activeTargetRoleProfile = loadActiveTargetRoleProfile(goal.goalId);
  // 能力Gap分析（/career-gap）目前要求登录才能查看；游客在完成JD分析、拿到
  // activeTargetRoleProfile 之后点这个入口会被直接跳去登录页。为了不让游客
  // 误以为功能坏了，这种情况下把入口在视觉上置灰，并提示需要登录。
  const gapRequiresLogin = mode === "guest" && Boolean(activeTargetRoleProfile);
  const gapAnalysis = loadCareerGapAnalysis();
  const hasCurrentGapAnalysis = Boolean(
    gapAnalysis &&
      activeTargetRoleProfile &&
      gapAnalysis.goalId === goal.goalId &&
      gapAnalysis.targetRoleProfileId === activeTargetRoleProfile.id &&
      isCareerGapAnalysisContextEqual(
        gapAnalysis.analysisContext,
        createCareerGapAnalysisContext(activeTargetRoleProfile, calibration),
      ),
  );
  const calibrationAssessed =
    calibration?.profileId === profile.id &&
    calibration.goalId === goal.goalId &&
    calibration.abilityAssessments.some(
      (item) => item.assessmentStatus === "assessed" && item.level,
    );
  const abilityMatchScore = hasCurrentGapAnalysis
    ? Math.max(0, Math.min(1, 1 - (gapAnalysis?.overallGapScore ?? 1)))
    : calibrationAssessed
      ? calibration.targetMatchScore
      : null;
  const displayedTargetRole =
    activeTargetRoleProfile?.companyName
      ? `${formatRoleNameForDisplay(activeTargetRoleProfile.targetRoleName)} · ${activeTargetRoleProfile.companyName}`
      : formatRoleNameForDisplay(
          activeTargetRoleProfile?.targetRoleName ?? goal.roleName,
        );

  const quickNavigation = [
    {
      title: "能力Gap分析",
      description: gapRequiresLogin
        ? "登录后可用"
        : activeTargetRoleProfile
          ? "查看目标岗位能力差距"
          : "上传目标岗位 JD 后开始分析",
      href: activeTargetRoleProfile ? "/career-gap" : "/jd-analysis",
      index: "01",
      tone: "blue" as const,
      locked: gapRequiresLogin,
    },
    {
      title: "成长路线",
      description: roadmap
        ? roadmap.roadmapStatus === "completed"
          ? `${totalRoadmapStages} 个阶段已完成`
          : `${totalRoadmapStages} 个阶段已规划`
        : "系统将在能力分析后自动同步",
      href: "/growth-roadmap",
      index: "02",
      tone: "violet" as const,
    },
    {
      title: "任务中心",
      description: `${completedTaskCount} 项任务已完成`,
      href: "/daily-tasks",
      index: "03",
      tone: "blue" as const,
    },
    {
      title: "能力成长中心",
      description: `${abilityProgress.length} 条能力变化记录`,
      href: "/ability-growth",
      index: "04",
      tone: "emerald" as const,
    },
    {
      title: "职业发展分析报告",
      description: "查看目标背后的分析和推荐理由",
      href: "/career-analysis",
      index: "05",
      tone: "amber" as const,
    },
    {
      title: "AI 职业教练 Agent",
      description: "围绕目标与成长状态获得建议",
      href: "/career-coach",
      index: "06",
      tone: "dark" as const,
    },
  ];

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f6f8fc] text-slate-950">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-32 top-20 size-96 rounded-full bg-cyan-200/30 blur-3xl" />
        <div className="absolute -right-40 -top-28 size-[32rem] rounded-full bg-violet-200/35 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(15,23,42,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.03)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:linear-gradient(to_bottom,black,transparent_90%)]" />
      </div>

      <div className="relative mx-auto w-full max-w-7xl px-5 py-5 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3" aria-label="职引 首页">
            <div className="relative flex size-10 items-center justify-center rounded-xl bg-slate-950 text-white shadow-lg shadow-slate-950/15">
              <span aria-hidden="true">✦</span>
              <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-[#f6f8fc] bg-cyan-400" />
            </div>
            <div>
              <p className="text-sm font-semibold">职引</p>
              <p className="text-[10px] uppercase tracking-[0.22em] text-slate-400">AI产品经理成长教练</p>
            </div>
          </Link>
          <UserAccountEntry />
        </header>

        <div className="mt-4 rounded-2xl border border-white/80 bg-white/70 px-4 py-3 shadow-sm backdrop-blur-xl">
          <DataPrivacyNote placement="home" className="text-xs leading-6 text-slate-600" />
        </div>

        {syncNotice ? (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-800" role="status">
            {syncNotice} 如果本机的最近操作没有出现在下面的进度里，请刷新页面后重新做一次。
          </div>
        ) : null}

        {readiness && readiness.needsCalibration.length > 0 && roadmap ? (
          <div className="mt-4">
            <NeedsCalibrationBanner
              kind={
                shouldBlockRoadmapStart(
                  roadmap.roadmapStatus,
                  readiness.needsCalibration,
                )
                  ? "planning"
                  : "executing"
              }
              items={readiness.needsCalibration}
            />
          </div>
        ) : null}

        <ReassessmentPanel className="mt-4" />

        <section className="pb-6 pt-5" aria-labelledby="dashboard-title">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold tracking-[0.18em] text-blue-600">职业成长工作台</p>
              <h1 id="dashboard-title" className="mt-1.5 text-3xl font-semibold tracking-[-0.035em]">职引</h1>
              <p className="mt-2 text-sm font-medium text-slate-600">职引 - AI产品经理成长教练</p>
            </div>
            <Link href="/career-goals" className="text-xs font-semibold text-blue-600 hover:text-blue-700">调整职业目标 →</Link>
          </div>

          <section className="mt-4 rounded-[2rem] border border-white/90 bg-white/80 p-5 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-6" aria-labelledby="career-status-title">
            <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr] lg:items-center">
              <div className="flex items-start gap-4">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-lg font-semibold text-white">{displayName.slice(0, 1)}</div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 id="career-status-title" className="text-xl font-semibold">{displayName}</h2>
                    <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-semibold text-blue-700">{careerStateLabels[profile.careerState]}</span>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">{profile.currentRole ?? profile.headline}</p>
                  <div className="mt-4 flex flex-wrap gap-2" aria-label="当前能力标签">
                    {abilityTags.length > 0 ? abilityTags.map((ability) => (
                      <span key={ability.id} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-600">{ability.name} · Lv{ability.level}</span>
                    )) : <span className="text-xs text-slate-400">等待完善职业档案后识别能力标签</span>}
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <StatusItem label="目标岗位" value={displayedTargetRole} />
                <StatusItem label="目标周期" value={roadmap ? `${roadmap.targetDurationDays} 天` : profile.careerPreference.targetPeriod ?? "待设置"} />
                <StatusItem label="当前阶段" value={currentStage?.stageName ?? "系统同步中"} />
                <StatusItem
                  label="能力匹配度"
                  value={
                    abilityMatchScore === null
                      ? "待评估"
                      : `${Math.round(abilityMatchScore * 100)}%`
                  }
                />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-400">简历用于校准真实经历、项目和能力证据。</p>
              <div className="flex flex-wrap gap-2">
                <Link href="/career-profile?mode=resume" className="inline-flex min-h-10 items-center rounded-xl bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800">{hasResume ? "更新简历与职业画像" : "上传简历，完善职业画像"}</Link>
                <Link href="/jd-analysis" className="inline-flex min-h-10 items-center rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 transition hover:border-blue-300 hover:bg-blue-100">上传目标岗位JD，让AI精准分析</Link>
              </div>
            </div>
          </section>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Link
              href={activeTargetRoleProfile ? "/career-gap" : "/jd-analysis"}
              className={
                gapRequiresLogin
                  ? "group rounded-[1.75rem] border border-slate-200 bg-slate-50/80 p-5 shadow-sm opacity-70 transition hover:-translate-y-0.5 hover:shadow-md"
                  : "group rounded-[1.75rem] border border-blue-100 bg-blue-50/75 p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg"
              }
            >
              <div className="flex h-full flex-col justify-between gap-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className={gapRequiresLogin ? "text-xs font-semibold text-slate-500" : "text-xs font-semibold text-blue-600"}>能力Gap分析</p>
                      {gapRequiresLogin ? (
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-500">需登录</span>
                      ) : null}
                    </div>
                    <h2 className={gapRequiresLogin ? "mt-2 text-xl font-semibold text-slate-500" : "mt-2 text-xl font-semibold"}>
                      {gapRequiresLogin
                        ? "登录后查看能力评估"
                        : activeTargetRoleProfile
                          ? "已完成目标岗位能力评估"
                          : "等待目标岗位能力信息"}
                    </h2>
                    <p className="mt-2 text-sm leading-6 text-slate-500">
                      {gapRequiresLogin
                        ? "已生成目标岗位画像，登录后即可查看能力差距分析。"
                        : activeTargetRoleProfile
                          ? "查看当前能力与目标岗位要求之间的差距。"
                          : "上传目标岗位JD后，系统将分析你的能力差距。"}
                    </p>
                  </div>
                  <span className={gapRequiresLogin ? "text-slate-400 transition-transform group-hover:translate-x-0.5" : "text-blue-500 transition-transform group-hover:translate-x-0.5"}>→</span>
                </div>
                <p className={gapRequiresLogin ? "text-xs font-semibold text-slate-500" : "text-xs font-semibold text-blue-700"}>
                  {gapRequiresLogin
                    ? "登录后查看能力差距 →"
                    : activeTargetRoleProfile
                      ? "查看距离目标岗位还缺哪些能力 →"
                      : "上传目标岗位 JD →"}
                </p>
              </div>
            </Link>

            <Link href="/growth-roadmap" className="group rounded-[1.75rem] border border-violet-100 bg-violet-50/75 p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-violet-600">成长路线</p>
                  <h2 className="mt-2 text-xl font-semibold">{currentStage?.stageName ?? "成长路线同步中"}</h2>
                  <p className="mt-2 text-xs font-semibold text-violet-700">
                    {activeTargetRoleProfile
                      ? "基于能力Gap分析生成"
                      : "完成目标岗位JD分析后生成"}
                  </p>
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    {roadmap
                      ? "根据当前能力差距生成成长阶段："
                      : "系统会根据你的目标岗位与能力差距生成成长阶段。"}
                  </p>
                </div>
                <span className="text-violet-500 transition-transform group-hover:translate-x-0.5">→</span>
              </div>
              {roadmap ? (
                <div className="mt-4">
                  <div className="flex flex-wrap items-center gap-1.5" aria-label="成长阶段路径">
                    {roadmap.stages.map((stage, index) => (
                      <div key={stage.stageId} className="flex items-center gap-1.5">
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${stage.stageId === roadmap.currentStage ? "bg-violet-600 text-white" : "bg-white/80 text-violet-700"}`}>
                          {stage.stageName}
                        </span>
                        {index < roadmap.stages.length - 1 ? <span className="text-xs text-violet-300">→</span> : null}
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-xs font-semibold text-violet-700">阶段 {currentStageIndex + 1} / {totalRoadmapStages} · Day {currentDay} / {roadmap.targetDurationDays}</p>
                </div>
              ) : (
                <p className="mt-4 text-xs font-semibold text-violet-700">等待职业档案校准</p>
              )}
            </Link>

            <Link href="/daily-tasks" className="group rounded-[1.75rem] border border-cyan-100 bg-cyan-50/75 p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-cyan-700">今日任务</p>
                  <h2 className="mt-2 text-xl font-semibold">{pendingTask?.title ?? "当前阶段尚无待办任务"}</h2>
                  <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-500">{pendingTask?.description ?? "Task Agent 将根据当前阶段安排下一步行动。"}</p>
                </div>
                <span className="text-cyan-600 transition-transform group-hover:translate-x-0.5">→</span>
              </div>
              <p className="mt-4 text-xs font-semibold text-cyan-800">{pendingTask ? `预计 ${pendingTask.estimatedTime}` : "进入任务中心查看当前阶段任务"}</p>
            </Link>
          </div>

          <section className="mt-4" aria-labelledby="quick-navigation-title">
            <div className="flex items-center justify-between gap-4">
              <h2 id="quick-navigation-title" className="text-base font-semibold">快速导航</h2>
              <p className="text-xs text-slate-400">进入对应工作空间</p>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              {quickNavigation.map((item) => <QuickNavigationCard key={item.title} {...item} />)}
            </div>
          </section>
        </section>
      </div>
    </main>
  );
}

function StatusItem({ label, value }: { label: string; value: string }) {
  return (
    <dl className="rounded-2xl bg-slate-50 px-4 py-3">
      <dt className="text-[10px] text-slate-400">{label}</dt>
      <dd className="mt-1 text-sm font-semibold text-slate-900">{value}</dd>
    </dl>
  );
}

function QuickNavigationCard({
  title,
  description,
  href,
  index,
  tone,
  locked,
}: {
  title: string;
  description: string;
  href: string;
  index: string;
  tone: "blue" | "emerald" | "amber" | "violet" | "dark";
  locked?: boolean;
}) {
  const styles = {
    blue: "border-blue-100 bg-blue-50/75 text-blue-700",
    emerald: "border-emerald-100 bg-emerald-50/75 text-emerald-700",
    amber: "border-amber-100 bg-amber-50/75 text-amber-700",
    violet: "border-violet-100 bg-violet-50/75 text-violet-700",
    dark: "border-slate-900 bg-slate-950 text-cyan-300",
  };
  const isDark = tone === "dark";
  // 游客态下有些入口（如未登录时的能力Gap分析）点进去会被强制跳转登录页；
  // 用置灰样式 + "需登录" 标签提前告知，而不是让用户点进去才发现被拦下。
  const lockedStyles = "border-slate-200 bg-slate-50/80 text-slate-400 opacity-70";

  return (
    <Link href={href} className={`group rounded-2xl border p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${locked ? lockedStyles : styles[tone]}`}>
      <div className="flex items-center justify-between">
        <span className={`text-[10px] font-semibold ${locked ? "text-slate-400" : isDark ? "text-cyan-300" : ""}`}>{index}</span>
        {locked ? (
          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[9px] font-semibold text-slate-500">需登录</span>
        ) : (
          <span className={isDark ? "text-white" : "text-slate-400"}>→</span>
        )}
      </div>
      <h3 className={`mt-3 text-sm font-semibold ${locked ? "text-slate-500" : isDark ? "text-white" : "text-slate-950"}`}>{title}</h3>
      <p className={`mt-1 text-xs leading-5 ${locked ? "text-slate-400" : isDark ? "text-white/55" : "text-slate-500"}`}>{description}</p>
    </Link>
  );
}
