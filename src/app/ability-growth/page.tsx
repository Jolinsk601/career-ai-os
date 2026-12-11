"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";

import { BackButton } from "@/components/back-button";
import { NeedsCalibrationBanner } from "@/components/needs-calibration-banner";
import { ReassessmentPanel } from "@/components/reassessment-panel";
import { withRequireAuth } from "@/components/require-auth";
import { useReassessmentReadiness } from "@/hooks/use-reassessment-readiness";
import { shouldBlockRoadmapStart } from "@/lib/reassessment-readiness";
import { isCareerGapAnalysisCurrent } from "@/lib/career-gap-context";
import {
  loadActiveTargetRoleProfile,
  getCareerWorkspaceSnapshot,
  loadCareerGapAnalysis,
  loadCareerProfileCalibration,
  loadGrowthRecord,
  loadGrowthRoadmap,
  loadSelectedCareerGoal,
  loadUserProfile,
  subscribeToCareerWorkspace,
} from "@/lib/career-session-storage";
import { applyMergedAbilityLevels } from "@/lib/workspace-client-fields";
import { formatRoleNameForDisplay } from "@/lib/supported-career-goal";
import { buildAbilityProfile } from "@/services/ability-profile-service";
import type { AbilityProfile } from "@/types/ability-profile";

type AbilityGrowthPageState =
  | { status: "loading" }
  | { status: "missing-profile" }
  | { status: "missing-goal" }
  | { status: "ready"; abilityProfile: AbilityProfile };

function subscribeToCareerSession(onStoreChange: () => void): () => void {
  return subscribeToCareerWorkspace(onStoreChange);
}

function AbilityGrowthPage() {
  const readiness = useReassessmentReadiness();
  const sessionSnapshot = useSyncExternalStore(
    subscribeToCareerSession,
    getCareerWorkspaceSnapshot,
    () => "",
  );
  const pageState = useMemo<AbilityGrowthPageState>(() => {
    if (!sessionSnapshot) return { status: "loading" };
    const profile = loadUserProfile();
    if (!profile) return { status: "missing-profile" };

    const goal = loadSelectedCareerGoal();
    if (!goal || goal.profileId !== profile.id) return { status: "missing-goal" };

    const gapAnalysis = loadCareerGapAnalysis();
    const currentGapAnalysis = isCareerGapAnalysisCurrent(
      gapAnalysis,
      goal.goalId,
      loadActiveTargetRoleProfile(goal.goalId),
      loadCareerProfileCalibration(),
    )
      ? gapAnalysis
      : null;

    return {
      status: "ready",
      abilityProfile: buildAbilityProfile(
        applyMergedAbilityLevels(profile, loadCareerProfileCalibration()) ??
          profile,
        goal,
        loadGrowthRecord(),
        currentGapAnalysis,
        loadCareerProfileCalibration(),
      ),
    };
  }, [sessionSnapshot]);

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <Background />

      <div className="relative mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 lg:px-10">
        <Header />

        {pageState.status === "loading" ? (
          <CenteredMessage title="正在读取能力画像…" loading />
        ) : pageState.status === "missing-profile" ? (
          <CenteredMessage
            title="还没有可用的职业画像"
            description="请先完成职业问答和画像分析。"
            href="/onboarding"
            action="开始职业探索"
          />
        ) : pageState.status === "missing-goal" ? (
          <CenteredMessage
            title="还没有选择目标岗位"
            description="请先确认目标岗位，再建立目标能力画像。"
            href="/career-goals"
            action="选择目标岗位"
          />
        ) : (
          <>
            <div id="capability-calibration" className="mt-6 space-y-3">
              {readiness && readiness.needsCalibration.length > 0 ? (
                <NeedsCalibrationBanner
                  kind={
                    shouldBlockRoadmapStart(
                      loadGrowthRoadmap()?.roadmapStatus,
                      readiness.needsCalibration,
                    )
                      ? "planning"
                      : "executing"
                  }
                  items={readiness.needsCalibration}
                />
              ) : null}
              <ReassessmentPanel />
            </div>
            <AbilityGrowthContent abilityProfile={pageState.abilityProfile} />
          </>
        )}
      </div>
    </main>
  );
}

export default withRequireAuth(AbilityGrowthPage);

function Background() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <div className="absolute -left-32 top-24 size-96 rounded-full bg-emerald-200/25 blur-3xl" />
      <div className="absolute -right-40 -top-28 size-[32rem] rounded-full bg-blue-200/35 blur-3xl" />
      <div className="absolute bottom-[-14rem] left-1/3 size-[34rem] rounded-full bg-violet-200/20 blur-3xl" />
      <div className="absolute inset-0 bg-[linear-gradient(rgba(15,23,42,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.03)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:linear-gradient(to_bottom,black,transparent_80%)]" />
    </div>
  );
}

function Header() {
  return (
    <header><BackButton /></header>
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
        {loading ? (
          <span className="mx-auto block size-7 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-600" aria-hidden="true" />
        ) : null}
        <h1 className={`${loading ? "mt-4 text-lg" : "text-2xl"} font-semibold tracking-tight`}>
          {title}
        </h1>
        {description ? <p className="mt-3 text-sm leading-7 text-slate-500">{description}</p> : null}
        {href && action ? (
          <Link href={href} className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">
            {action}
          </Link>
        ) : null}
      </div>
    </section>
  );
}

function AbilityGrowthContent({
  abilityProfile,
}: {
  abilityProfile: AbilityProfile;
}) {
  const changedAbilities = abilityProfile.abilities.filter(
    (ability) => ability.growthHistory.length > 0,
  ).length;

  return (
    <div className="pb-16 pt-12 sm:pt-16">
      <section className="rounded-[2rem] border border-white/90 bg-white/75 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
        <div className="flex flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-emerald-600">
              ABILITY GROWTH CENTER
            </p>
            <h1 className="mt-3 text-balance text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">
              能力成长中心
            </h1>
            <p className="mt-4 text-sm leading-7 text-slate-500 sm:text-base">
              当前目标岗位：
              <span className="font-semibold text-slate-900">{formatRoleNameForDisplay(abilityProfile.targetRole)}</span>
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:min-w-[310px]">
            <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-cyan-600 px-5 py-4 text-white shadow-lg shadow-emerald-200">
              <p className="text-xs text-white/70">整体匹配度</p>
              <p className="mt-1 text-3xl font-semibold">
                {abilityProfile.abilities.length === 0 && abilityProfile.overallMatchScore === 0
                  ? "待评估"
                  : `${Math.round(abilityProfile.overallMatchScore * 100)}%`}
              </p>
            </div>
            <div className="rounded-2xl border border-white bg-white/85 px-5 py-4">
              <p className="text-xs text-slate-400">已有成长记录</p>
              <p className="mt-1 text-3xl font-semibold">{changedAbilities} 项</p>
            </div>
          </div>
        </div>

        <div className="mt-7 h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-500"
            style={{ width: `${Math.round(abilityProfile.overallMatchScore * 100)}%` }}
          />
        </div>
        <div className="mt-2 flex justify-between text-xs text-slate-400">
          <span>已有能力 {Math.round(abilityProfile.overallMatchScore * 100)}%</span>
          <span>待提升 {Math.round(abilityProfile.overallGapScore * 100)}%</span>
        </div>
      </section>

      <section className="mt-8" aria-labelledby="ability-list-title">
        <p className="text-xs font-semibold text-blue-600">ABILITY PROFILE</p>
        <div className="mt-2 flex items-end justify-between gap-4">
          <h2 id="ability-list-title" className="text-2xl font-semibold tracking-tight">
            目标能力列表
          </h2>
          <p className="text-xs text-slate-400">点击能力查看证据与历史</p>
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          {abilityProfile.abilities.map((ability) => (
            <Link
              key={ability.abilityId}
              href={`/ability-growth/${encodeURIComponent(ability.abilityId)}`}
              className="group rounded-[1.75rem] border border-white bg-white/85 p-6 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.4)] backdrop-blur-xl transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-[0_24px_55px_-28px_rgba(5,150,105,0.35)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600"
            >
              <div className="flex items-start justify-between gap-5">
                <div>
                  <h3 className="text-xl font-semibold tracking-tight">{ability.abilityName}</h3>
                  <p className="mt-2 text-sm text-slate-500">
                    当前 Lv{ability.currentLevel}
                    <span className="mx-2 text-slate-300">→</span>
                    目标 Lv{ability.targetLevel}
                  </p>
                </div>
                <span className="text-lg text-slate-300 transition group-hover:translate-x-1 group-hover:text-emerald-600" aria-hidden="true">
                  →
                </span>
              </div>

              <div className="mt-6">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-600">成长进度 {ability.growthProgress}%</span>
                  <span className="text-slate-400">confidence {Math.round(ability.confidence * 100)}%</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-500 to-emerald-500"
                    style={{ width: `${ability.growthProgress}%` }}
                  />
                </div>
              </div>

              <div className="mt-5 flex gap-2 text-xs">
                <span className="rounded-full bg-slate-100 px-3 py-1.5 text-slate-600">
                  Gap {ability.gapLevel} 级
                </span>
                <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-emerald-700">
                  {ability.evidence.length} 条证据
                </span>
                <span className="rounded-full bg-blue-50 px-3 py-1.5 text-blue-700">
                  {ability.growthHistory.length} 次变化
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
