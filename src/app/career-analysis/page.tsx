"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { BackButton } from "@/components/back-button";
import {
  loadCareerGoalAnalysis,
  loadGrowthRoadmap,
  loadUserProfile,
  saveCareerGoalAnalysis,
} from "@/lib/career-session-storage";
import { formatRoleNameForDisplay } from "@/lib/supported-career-goal";
import { careerGoalAnalysisService } from "@/services/career-goal-analysis";
import {
  buildTimelineRiskWarnings,
  CAREER_GOAL_ANALYSIS_NARRATIVE_VERSION,
  resolveTimelineRiskFromRoadmap,
} from "@/services/career-goal-analysis-service";
import type { CareerGoalAnalysis } from "@/types/career-goal-analysis";
import type { UserProfile } from "@/types/user-profile";

type PageStatus = "loading" | "ready" | "missing-profile" | "error";

const riskLevelStyle: Record<
  CareerGoalAnalysis["timelineRiskAnalysis"]["riskLevel"],
  { badge: string; label: string }
> = {
  low: { badge: "bg-emerald-50 text-emerald-700", label: "风险较低" },
  medium: { badge: "bg-amber-50 text-amber-700", label: "需要关注" },
  high: { badge: "bg-rose-50 text-rose-700", label: "风险偏高" },
};

export default function CareerAnalysisPage() {
  const router = useRouter();
  const [status, setStatus] = useState<PageStatus>("loading");
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [analysis, setAnalysis] = useState<CareerGoalAnalysis | null>(null);
  // 报告生成失败时用户可以在原地重试；递增这个计数器会重新触发下面的 effect。
  const [retryToken, setRetryToken] = useState(0);
  // 本次是否刚刚触发过一次新的报告生成（而不是直接读缓存）。无论游客还是已登录用户，
  // 只要这次是读缓存（不是刚生成），底部的"查看完整推荐并选择方向"和"重新生成报告"
  // 按钮都不展示——报告一旦生成过，之后再进这个页面就没有这两个按钮了。
  const [isFreshGeneration, setIsFreshGeneration] = useState(false);
  // 用户主动点"重新生成报告"时置为 true，让下面的 effect 跳过缓存、强制重新调用一次
  // LLM；已登录用户的报告会同步到后端，单纯清 sessionStorage 不够用，所以需要这个
  // 显式的强制刷新入口。用完立即复位，不影响后续正常的“先读缓存”逻辑。
  const forceRegenerateRef = useRef(false);

  useEffect(() => {
    let isCancelled = false;

    const load = async () => {
      setStatus("loading");
      const savedProfile = loadUserProfile();
      if (!savedProfile) {
        setStatus("missing-profile");
        return;
      }
      setProfile(savedProfile);

      try {
        // 报告首次生成（或用户主动点“重新生成报告”）时才会调用一次 LLM；已缓存的报告
        // 直接复用，不会重复触发生成。
        // narrativeVersion 必须匹配当前版本——老账号在这次LLM改造之前就生成、同步过的
        // 缓存没有这个字段（或版本不同），会被当成无效缓存，重新走一次真正的LLM生成，
        // 而不是把老的模板内容当成"已经生成过"一直展示下去。
        const bypassCache = forceRegenerateRef.current;
        forceRegenerateRef.current = false;
        const existing = loadCareerGoalAnalysis();
        const isCacheHit =
          !bypassCache &&
          Boolean(
            existing &&
              existing.profileId === savedProfile.id &&
              existing.narrativeVersion === CAREER_GOAL_ANALYSIS_NARRATIVE_VERSION,
          );
        const base = isCacheHit
          ? existing!
          : await careerGoalAnalysisService.analyzeCareerGoal(savedProfile);
        if (isCancelled) return;
        setIsFreshGeneration(!isCacheHit);

        // 「时间目标风险分析」必须始终跟当前的成长路线规划保持一致。这一步纯本地计算，
        // 不会触发任何网络请求或 LLM 调用：只在“已经存在成长路线”时才对模块3做校准，
        // 避免报告缓存于成长路线生成之前、两处判断互相矛盾；不会影响已经由 LLM
        // 生成的短期/中期建议文案。
        const growthRoadmap = loadGrowthRoadmap();
        const resolved: CareerGoalAnalysis = growthRoadmap
          ? (() => {
              const override = resolveTimelineRiskFromRoadmap(growthRoadmap);
              return {
                ...base,
                timelineRiskAnalysis: { ...base.timelineRiskAnalysis, ...override },
                riskWarnings: buildTimelineRiskWarnings(
                  override.riskLevel,
                  override.paceLabel,
                ),
              };
            })()
          : base;

        saveCareerGoalAnalysis(resolved);
        setAnalysis(resolved);
        setStatus("ready");
      } catch (loadError) {
        console.error("[CareerGoalAnalysis] 报告生成/校准失败：", loadError);
        if (!isCancelled) setStatus("error");
      }
    };

    void load();

    return () => {
      isCancelled = true;
    };
  }, [retryToken]);

  const riskStyle = analysis
    ? riskLevelStyle[analysis.timelineRiskAnalysis.riskLevel]
    : null;

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-32 top-24 size-96 rounded-full bg-cyan-200/30 blur-3xl" />
        <div className="absolute -right-40 -top-28 size-[32rem] rounded-full bg-violet-200/35 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(15,23,42,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.03)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:linear-gradient(to_bottom,black,transparent_75%)]" />
      </div>

      <div className="relative mx-auto w-full max-w-5xl px-5 py-6 sm:px-8 lg:px-10">
        <header><BackButton /></header>

        {status === "loading" ? (
          <section className="flex min-h-[70vh] items-center justify-center" aria-live="polite">
            <div className="text-center">
              <span className="mx-auto block size-7 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" aria-hidden="true" />
              <p className="mt-4 text-sm text-slate-500">正在生成你的职业发展分析报告…</p>
            </div>
          </section>
        ) : status === "missing-profile" ? (
          <section className="mx-auto mt-24 max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
            <h1 className="text-2xl font-semibold tracking-tight">还没有可用的初始画像</h1>
            <p className="mt-3 text-sm leading-7 text-slate-500">
              请先完成职业状态选择和快速问答，再查看分析报告。
            </p>
            <Link href="/onboarding" className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">
              开始职业探索
            </Link>
          </section>
        ) : status === "error" ? (
          <section className="mx-auto mt-24 max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
            <h1 className="text-2xl font-semibold tracking-tight">报告生成失败</h1>
            <p className="mt-3 text-sm leading-7 text-slate-500">
              生成职业发展分析报告时出现问题，不影响你已经完成的职业画像。可以重新生成，或者先跳过报告，直接查看目标推荐。
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => setRetryToken((token) => token + 1)}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                重新生成报告
              </button>
              <button
                type="button"
                onClick={() => router.push("/career-goals")}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-5 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
              >
                跳过报告，查看目标推荐
              </button>
            </div>
            <Link href="/onboarding" className="mt-4 inline-block text-xs font-medium text-slate-400 underline-offset-2 hover:text-slate-600 hover:underline">
              画像本身有问题？返回重新生成初始画像
            </Link>
          </section>
        ) : profile && analysis && riskStyle ? (
          <div className="pb-16 pt-12 sm:pt-16">
            <section>
              <p className="text-xs font-semibold tracking-[0.18em] text-blue-600">CAREER GOAL ANALYSIS</p>
              <h1 className="mt-3 text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">
                你的职业发展分析报告
              </h1>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-500">
                {analysis.targetInsight.summary}
              </p>
            </section>

            {/* 模块1：职业目标理解 */}
            <section className="mt-8 rounded-[2rem] border border-white/90 bg-white/75 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
              <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">你的目标特点</h2>
              <ul className="mt-4 space-y-2.5 text-sm leading-7 text-slate-600">
                {analysis.targetInsight.highlights.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-blue-500" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </section>

            {/* 模块2：财务目标路径分析 */}
            <section className="mt-6 rounded-[2rem] border border-white/90 bg-white/75 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">财务目标路径分析</h2>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
                  {analysis.financialPathAnalysis.positioningLabel}
                </span>
              </div>
              <p className="mt-3 text-sm leading-7 text-slate-600">
                {analysis.financialPathAnalysis.positioningExplanation}
              </p>

              <div className="mt-6 grid gap-4 sm:grid-cols-3">
                {analysis.financialPathAnalysis.paths.map((path) => (
                  <div key={path.id} className="rounded-2xl border border-slate-100 bg-white p-4">
                    <h3 className="text-sm font-semibold text-slate-900">{path.title}</h3>
                    <ul className="mt-2.5 space-y-1.5 text-xs leading-6 text-slate-500">
                      {path.traits.map((trait) => <li key={trait}>· {trait}</li>)}
                    </ul>
                  </div>
                ))}
              </div>

              <p className="mt-5 text-sm leading-7 text-slate-600">
                {analysis.financialPathAnalysis.systemJudgement}
              </p>
              <p className="mt-3 text-xs leading-6 text-slate-400">
                {analysis.financialPathAnalysis.caveat}
              </p>
            </section>

            {/* 模块3：时间目标风险分析 */}
            <section className="mt-6 rounded-[2rem] border border-white/90 bg-white/75 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">时间目标风险分析</h2>
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${riskStyle.badge}`}>
                  {riskStyle.label}
                </span>
              </div>
              <p className="mt-3 text-sm leading-7 text-slate-600">{analysis.timelineRiskAnalysis.narrative}</p>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-slate-100 bg-white p-4">
                  <h3 className="text-xs font-semibold text-slate-900">短期可以先做</h3>
                  <ul className="mt-2.5 space-y-1.5 text-sm leading-6 text-slate-500">
                    {analysis.timelineRiskAnalysis.shortTermSuggestions.map((item) => (
                      <li key={item}>· {item}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-white p-4">
                  <h3 className="text-xs font-semibold text-slate-900">中期继续推进</h3>
                  <ul className="mt-2.5 space-y-1.5 text-sm leading-6 text-slate-500">
                    {analysis.timelineRiskAnalysis.midTermSuggestions.map((item) => (
                      <li key={item}>· {item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>

            {/* 模块4：能力迁移分析 */}
            <section className="mt-6 rounded-[2rem] border border-white/90 bg-white/75 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
              <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">你的能力迁移分析</h2>
              {analysis.transferableSkills.items.length > 0 ? (
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {analysis.transferableSkills.items.map((item) => (
                    <div key={item.name} className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
                      <p className="text-sm font-semibold text-emerald-800">{item.name}</p>
                      <p className="mt-1.5 text-xs leading-6 text-emerald-700">{item.source}</p>
                    </div>
                  ))}
                </div>
              ) : null}
              <p className="mt-4 text-sm leading-7 text-slate-500">{analysis.transferableSkills.note}</p>
            </section>

            {/* 模块5：职业方向推荐预览 */}
            <section className="mt-6 rounded-[2rem] border border-white/90 bg-white/75 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
              <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">基于以上分析，我们初步推荐</h2>
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {analysis.recommendedCareerPaths.map((path) => (
                  <div key={path.goalId} className="rounded-2xl border border-slate-100 bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900">{formatRoleNameForDisplay(path.roleName)}</p>
                      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                        {Math.round(path.matchScore * 100)}%
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-6 text-slate-500">{path.topReason}</p>
                  </div>
                ))}
              </div>

              {analysis.riskWarnings.length > 0 ? (
                <div className="mt-5 rounded-2xl border border-amber-100 bg-amber-50/70 p-4">
                  {analysis.riskWarnings.map((warning) => (
                    <p key={warning} className="text-xs leading-6 text-amber-800">⚠ {warning}</p>
                  ))}
                </div>
              ) : null}

              {isFreshGeneration ? (
                <div className="mt-6 flex justify-center">
                  <button
                    type="button"
                    onClick={() => router.push("/career-goals")}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-slate-950 px-6 text-sm font-semibold text-white transition hover:bg-slate-800"
                  >
                    查看完整推荐并选择方向
                    <span aria-hidden="true">→</span>
                  </button>
                </div>
              ) : null}
            </section>

            {/* 免责声明 */}
            <section className="mt-6 rounded-[1.5rem] border border-slate-100 bg-slate-50/70 p-5">
              <h2 className="text-xs font-semibold text-slate-500">关于本报告</h2>
              <p className="mt-2 text-xs leading-6 text-slate-500">{analysis.disclaimer}</p>
              {isFreshGeneration ? (
                <div className="mt-4 flex justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      forceRegenerateRef.current = true;
                      setRetryToken((token) => token + 1);
                    }}
                    className="text-xs font-medium text-slate-400 underline-offset-2 hover:text-slate-600 hover:underline"
                  >
                    重新生成报告
                  </button>
                </div>
              ) : null}
            </section>
          </div>
        ) : null}
      </div>
    </main>
  );
}
