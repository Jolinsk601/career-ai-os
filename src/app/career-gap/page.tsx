"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { BackButton } from "@/components/back-button";
import {
  loadSelectedCareerGoal,
  loadUserProfile,
  saveCareerGapAnalysis,
} from "@/lib/career-session-storage";
import { careerGapAnalysisService } from "@/services/career-gap-analysis";
import type { AbilityLevel } from "@/types/ability";
import type { CareerGapAnalysis, GapPriority } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type { UserProfile } from "@/types/user-profile";

type GapPageState =
  | { status: "loading" }
  | { status: "missing-profile" }
  | { status: "missing-goal" }
  | { status: "error" }
  | {
      status: "ready";
      profile: UserProfile;
      goal: CareerGoal;
      analysis: CareerGapAnalysis;
    };

const priorityLabels: Record<GapPriority, string> = {
  high: "高优先级",
  medium: "中优先级",
  low: "低优先级",
};

const priorityStyles: Record<GapPriority, string> = {
  high: "bg-rose-50 text-rose-700",
  medium: "bg-amber-50 text-amber-700",
  low: "bg-slate-100 text-slate-600",
};

function AbilityStars({ level }: { level: AbilityLevel }) {
  return (
    <span
      className="whitespace-nowrap tracking-[0.14em]"
      aria-label={`能力等级 ${level} 级，共 5 级`}
    >
      <span className="text-amber-400">{"★".repeat(level)}</span>
      <span className="text-slate-200">{"★".repeat(5 - level)}</span>
    </span>
  );
}

export default function CareerGapPage() {
  const [pageState, setPageState] = useState<GapPageState>({
    status: "loading",
  });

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

      try {
        const analysis = await careerGapAnalysisService.analyzeCareerGap(
          profile,
          goal,
        );
        if (!isCancelled) {
          saveCareerGapAnalysis(analysis);
          setPageState({ status: "ready", profile, goal, analysis });
        }
      } catch {
        if (!isCancelled) setPageState({ status: "error" });
      }
    };

    void loadGapAnalysis();

    return () => {
      isCancelled = true;
    };
  }, []);

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-32 top-24 size-96 rounded-full bg-cyan-200/30 blur-3xl" />
        <div className="absolute -right-40 -top-28 size-[32rem] rounded-full bg-violet-200/35 blur-3xl" />
        <div className="absolute bottom-[-16rem] left-1/3 size-[32rem] rounded-full bg-blue-200/20 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(15,23,42,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.03)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:linear-gradient(to_bottom,black,transparent_78%)]" />
      </div>

      <div className="relative mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 lg:px-10">
        <header><BackButton /></header>

        {pageState.status === "loading" ? (
          <section
            className="flex min-h-[70vh] items-center justify-center"
            aria-live="polite"
          >
            <div className="text-center">
              <span className="mx-auto block size-7 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" aria-hidden="true" />
              <p className="mt-4 text-sm text-slate-500">正在计算能力差距…</p>
            </div>
          </section>
        ) : pageState.status === "missing-profile" ? (
          <section className="mx-auto mt-24 max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
            <h1 className="text-2xl font-semibold tracking-tight">还没有可用的职业画像</h1>
            <p className="mt-3 text-sm leading-7 text-slate-500">
              请先完成职业问答和画像分析，再进行能力差距分析。
            </p>
            <Link href="/onboarding" className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">
              开始职业探索
            </Link>
          </section>
        ) : pageState.status === "missing-goal" ? (
          <section className="mx-auto mt-24 max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
            <h1 className="text-2xl font-semibold tracking-tight">还没有选择目标岗位</h1>
            <p className="mt-3 text-sm leading-7 text-slate-500">
              请先从推荐方向中确认一个目标岗位。
            </p>
            <Link href="/career-goals" className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">
              选择目标岗位
            </Link>
          </section>
        ) : pageState.status === "error" ? (
          <section className="mx-auto mt-24 max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
            <h1 className="text-2xl font-semibold tracking-tight">能力差距分析失败</h1>
            <p className="mt-3 text-sm leading-7 text-slate-500">
              当前 Mock 服务未找到对应岗位要求，请返回重新选择目标岗位。
            </p>
            <Link href="/career-goals" className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">
              返回岗位推荐
            </Link>
          </section>
        ) : (
          <GapAnalysisContent
            profile={pageState.profile}
            goal={pageState.goal}
            analysis={pageState.analysis}
          />
        )}
      </div>
    </main>
  );
}

function GapAnalysisContent({
  profile,
  goal,
  analysis,
}: {
  profile: UserProfile;
  goal: CareerGoal;
  analysis: CareerGapAnalysis;
}) {
  const coreGaps = analysis.abilityGaps.filter((gap) => gap.gapLevel > 0);
  const requirementByAbility = new Map(
    analysis.requiredAbilities.map((requirement) => [
      requirement.abilityName,
      requirement,
    ]),
  );

  return (
    <div className="pb-16 pt-12 sm:pt-16">
      <section className="rounded-[2rem] border border-white/90 bg-white/75 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold tracking-[0.18em] text-blue-600">
              CAREER GAP ANALYSIS
            </p>
            <h1 className="mt-3 text-balance text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">
              距离目标岗位，你还缺哪些能力？
            </h1>
            <p className="mt-4 text-sm leading-7 text-slate-500 sm:text-base">
              目标岗位：<span className="font-semibold text-slate-800">{goal.roleName}</span>
              <span className="mx-2 text-slate-300">·</span>
              基于校准后的“{profile.headline}”画像进行能力差距计算
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 px-5 py-4 text-white shadow-lg shadow-blue-200">
              <p className="text-xs text-white/70">已有能力</p>
              <p className="mt-1 text-3xl font-semibold">
                {100 - Math.round(analysis.overallGapScore * 100)}%
              </p>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50 px-5 py-4 text-amber-950">
              <p className="text-xs text-amber-700">待提升</p>
              <p className="mt-1 text-3xl font-semibold">
                {Math.round(analysis.overallGapScore * 100)}%
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-8 rounded-[1.75rem] border border-white bg-white/80 p-6 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.35)] backdrop-blur-xl sm:p-8" aria-labelledby="current-advantages-title">
        <div>
          <p className="text-xs font-semibold text-emerald-600">CURRENT STRENGTHS</p>
          <h2 id="current-advantages-title" className="mt-2 text-2xl font-semibold tracking-tight">
            当前优势
          </h2>
        </div>
        {analysis.currentAbilities.length > 0 ? (
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {analysis.currentAbilities.map((ability) => (
              <div key={ability.ability} className="flex items-center justify-between gap-4 rounded-2xl border border-emerald-100 bg-emerald-50/50 px-4 py-3">
                <span className="text-sm font-medium text-slate-700">{ability.ability}</span>
                <AbilityStars level={ability.currentLevel} />
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-5 text-sm text-slate-500">当前画像暂未识别到明确能力标签。</p>
        )}
      </section>

      <section className="mt-8" aria-labelledby="core-gaps-title">
        <div>
          <p className="text-xs font-semibold text-rose-600">CORE GAPS</p>
          <h2 id="core-gaps-title" className="mt-2 text-2xl font-semibold tracking-tight">
            核心差距
          </h2>
        </div>

        {coreGaps.length > 0 ? (
          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            {coreGaps.map((gap) => {
              const requirement = requirementByAbility.get(gap.ability);

              return (
                <article key={gap.ability} className="rounded-[1.75rem] border border-white bg-white/85 p-6 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.4)] backdrop-blur-xl">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-xl font-semibold tracking-tight">{gap.ability}</h3>
                      <p className="mt-1 text-xs text-slate-400">
                        岗位重要程度：{requirement?.importance ?? "low"}
                      </p>
                    </div>
                    <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${priorityStyles[gap.priority]}`}>
                      {priorityLabels[gap.priority]}
                    </span>
                  </div>

                  <div className="mt-6 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl bg-slate-50 p-4">
                      <p className="text-xs text-slate-400">当前 Level {gap.currentLevel}</p>
                      <div className="mt-2 text-lg"><AbilityStars level={gap.currentLevel} /></div>
                    </div>
                    <div className="rounded-2xl bg-blue-50 p-4">
                      <p className="text-xs text-blue-500">目标 Level {gap.targetLevel}</p>
                      <div className="mt-2 text-lg"><AbilityStars level={gap.targetLevel} /></div>
                    </div>
                  </div>

                  <p className="mt-5 rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
                    需要提升 {gap.gapLevel} 级
                  </p>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-800">
            当前能力已满足该岗位目录中的核心要求。
          </div>
        )}
      </section>

      <section className="mt-8 rounded-[1.75rem] bg-slate-950 p-6 text-white shadow-xl shadow-slate-300 sm:p-8" aria-labelledby="priority-order-title">
        <p className="text-xs font-semibold text-cyan-300">PRIORITY ORDER</p>
        <h2 id="priority-order-title" className="mt-2 text-2xl font-semibold tracking-tight">
          优先补齐顺序
        </h2>
        {analysis.priorityOrder.length > 0 ? (
          <ol className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {analysis.priorityOrder.map((ability, index) => (
              <li key={ability} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/5 px-4 py-4">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white text-sm font-semibold text-slate-950">
                  {index + 1}
                </span>
                <span className="text-sm font-medium">{ability}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-5 text-sm text-white/60">当前没有待补齐的能力项。</p>
        )}
      </section>

      <p className="mt-6 text-center text-xs leading-6 text-slate-400">
        当前结果由本地 Mock 规则生成，尚未接入 DeepSeek 或数据库。
      </p>
    </div>
  );
}
