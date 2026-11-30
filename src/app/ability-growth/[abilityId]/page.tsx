"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";

import { BackButton } from "@/components/back-button";
import { isCareerGapAnalysisCurrent } from "@/lib/career-gap-context";
import {
  loadActiveTargetRoleProfile,
  getCareerWorkspaceSnapshot,
  loadCareerGapAnalysis,
  loadCareerProfileCalibration,
  loadGrowthRecord,
  loadSelectedCareerGoal,
  loadUserProfile,
  subscribeToCareerWorkspace,
} from "@/lib/career-session-storage";
import { applyMergedAbilityLevels } from "@/lib/workspace-client-fields";
import { formatRoleNameForDisplay } from "@/lib/supported-career-goal";
import { buildAbilityProfile } from "@/services/ability-profile-service";
import type { AbilityProfileItem } from "@/types/ability-profile";

type AbilityDetailState =
  | { status: "loading" }
  | { status: "missing-context" }
  | { status: "not-found" }
  | {
      status: "ready";
      targetRole: string;
      ability: AbilityProfileItem;
    };

function subscribeToCareerSession(onStoreChange: () => void): () => void {
  return subscribeToCareerWorkspace(onStoreChange);
}

export default function AbilityDetailPage() {
  const params = useParams<{ abilityId: string }>();
  const sessionSnapshot = useSyncExternalStore(
    subscribeToCareerSession,
    getCareerWorkspaceSnapshot,
    () => "",
  );
  const pageState = useMemo<AbilityDetailState>(() => {
    if (!sessionSnapshot) return { status: "loading" };
    const profile = loadUserProfile();
    const goal = loadSelectedCareerGoal();
    if (!profile || !goal || goal.profileId !== profile.id) {
      return { status: "missing-context" };
    }

    const gapAnalysis = loadCareerGapAnalysis();
    const currentGapAnalysis = isCareerGapAnalysisCurrent(
      gapAnalysis,
      goal.goalId,
      loadActiveTargetRoleProfile(goal.goalId),
      loadCareerProfileCalibration(),
    )
      ? gapAnalysis
      : null;
    const abilityProfile = buildAbilityProfile(
      applyMergedAbilityLevels(profile, loadCareerProfileCalibration()) ??
        profile,
      goal,
      loadGrowthRecord(),
      currentGapAnalysis,
    );
    const ability = abilityProfile.abilities.find(
      (item) => item.abilityId === params.abilityId,
    );
    return ability
      ? { status: "ready", targetRole: goal.roleName, ability }
      : { status: "not-found" };
  }, [params.abilityId, sessionSnapshot]);

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-32 top-24 size-96 rounded-full bg-emerald-200/25 blur-3xl" />
        <div className="absolute -right-40 -top-28 size-[32rem] rounded-full bg-blue-200/35 blur-3xl" />
        <div className="absolute bottom-[-14rem] left-1/3 size-[34rem] rounded-full bg-violet-200/20 blur-3xl" />
      </div>

      <div className="relative mx-auto w-full max-w-5xl px-5 py-6 sm:px-8 lg:px-10">
        <header><BackButton /></header>

        {pageState.status === "loading" ? (
          <StatusCard title="正在读取能力详情…" />
        ) : pageState.status === "missing-context" ? (
          <StatusCard title="缺少职业画像或目标岗位" action="返回工作台" href="/" />
        ) : pageState.status === "not-found" ? (
          <StatusCard title="没有找到这项能力" action="返回能力列表" href="/ability-growth" />
        ) : (
          <AbilityDetail targetRole={pageState.targetRole} ability={pageState.ability} />
        )}
      </div>
    </main>
  );
}

function StatusCard({
  title,
  action,
  href,
}: {
  title: string;
  action?: string;
  href?: string;
}) {
  return (
    <section className="flex min-h-[70vh] items-center justify-center" aria-live="polite">
      <div className="w-full max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
        <h1 className="text-xl font-semibold">{title}</h1>
        {action && href ? (
          <Link href={href} className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">
            {action}
          </Link>
        ) : null}
      </div>
    </section>
  );
}

function AbilityDetail({
  targetRole,
  ability,
}: {
  targetRole: string;
  ability: AbilityProfileItem;
}) {
  return (
    <div className="pb-16 pt-12 sm:pt-16">
      <section className="rounded-[2rem] border border-white/90 bg-white/80 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
        <p className="text-xs font-semibold tracking-[0.18em] text-emerald-600">ABILITY DETAIL</p>
        <div className="mt-3 flex flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">{ability.abilityName}</h1>
            <p className="mt-4 text-sm text-slate-500">
              目标岗位：<span className="font-semibold text-slate-900">{formatRoleNameForDisplay(targetRole)}</span>
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Metric label="当前等级" value={`Lv${ability.currentLevel}`} accent="slate" />
            <Metric label="目标等级" value={`Lv${ability.targetLevel}`} accent="blue" />
            <Metric label="能力差距" value={`${ability.gapLevel}级`} accent="amber" />
          </div>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <div className="flex justify-between text-xs text-slate-500">
              <span>成长进度</span>
              <span>{ability.growthProgress}%</span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-500 to-emerald-500"
                style={{ width: `${ability.growthProgress}%` }}
              />
            </div>
          </div>
          <div className="rounded-xl bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-700">
            confidence {Math.round(ability.confidence * 100)}%
          </div>
        </div>
      </section>

      <section className="mt-8 rounded-[1.75rem] border border-white bg-white/80 p-6 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.35)] backdrop-blur-xl sm:p-8" aria-labelledby="evidence-title">
        <p className="text-xs font-semibold text-emerald-600">GROWTH EVIDENCE</p>
        <h2 id="evidence-title" className="mt-2 text-2xl font-semibold tracking-tight">成长证据</h2>
        {ability.evidence.length > 0 ? (
          <ul className="mt-6 grid gap-3">
            {ability.evidence.map((evidence, index) => (
              <li key={`${evidence}-${index}`} className="rounded-2xl border border-emerald-100 bg-emerald-50/60 px-4 py-3 text-sm leading-6 text-emerald-950">
                <span className="mr-2 font-semibold text-emerald-600">{String(index + 1).padStart(2, "0")}</span>
                {evidence}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-5 rounded-2xl bg-slate-50 px-4 py-5 text-sm text-slate-500">
            暂无可验证证据。完成关联任务并提交成果后，证据会自动沉淀到这里。
          </p>
        )}
      </section>

      <section className="mt-8" aria-labelledby="history-title">
        <p className="text-xs font-semibold text-blue-600">GROWTH HISTORY</p>
        <h2 id="history-title" className="mt-2 text-2xl font-semibold tracking-tight">历史变化记录</h2>
        {ability.growthHistory.length > 0 ? (
          <ol className="mt-6 grid gap-4">
            {[...ability.growthHistory].reverse().map((entry, index) => (
              <li key={`${entry.updatedAt}-${index}`} className="rounded-[1.5rem] border border-white bg-white/85 p-5 shadow-[0_16px_40px_-30px_rgba(15,23,42,0.4)] sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-xs font-medium text-slate-400">
                      {new Date(entry.updatedAt).toLocaleString("zh-CN", { hour12: false })}
                    </p>
                    <h3 className="mt-2 font-semibold text-slate-900">
                      {entry.taskTitle ?? entry.changeReason}
                    </h3>
                    {entry.taskTitle ? <p className="mt-2 text-sm leading-6 text-slate-500">{entry.changeReason}</p> : null}
                  </div>
                  <div className="shrink-0 rounded-xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white">
                    Lv{entry.previousLevel} → Lv{entry.currentLevel}
                  </div>
                </div>
                <p className="mt-4 rounded-xl bg-blue-50 px-4 py-3 text-sm leading-6 text-blue-950">{entry.evidence}</p>
                <p className="mt-3 text-xs text-slate-400">
                  confidence {Math.round(entry.previousConfidence * 100)}% → {Math.round(entry.currentConfidence * 100)}%
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-5 rounded-2xl border border-dashed border-slate-200 bg-white/60 px-5 py-7 text-sm text-slate-500">
            当前等级来自初始职业画像，尚无任务驱动的变化记录。
          </p>
        )}
      </section>
    </div>
  );
}

function Metric({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent: "slate" | "blue" | "amber";
}) {
  const styles = {
    slate: "bg-slate-950 text-white",
    blue: "bg-blue-50 text-blue-950",
    amber: "bg-amber-50 text-amber-950",
  } as const;

  return (
    <div className={`rounded-2xl px-4 py-3 ${styles[accent]}`}>
      <p className="text-[11px] opacity-60">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}
