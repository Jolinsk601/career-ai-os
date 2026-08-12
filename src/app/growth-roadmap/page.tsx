"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { BackButton } from "@/components/back-button";
import {
  loadCareerGapAnalysis,
  loadGrowthRoadmap,
  loadSelectedCareerGoal,
  loadUserProfile,
  saveGrowthRoadmap,
} from "@/lib/career-session-storage";
import { getRoadmapCurrentDay } from "@/lib/growth-roadmap-planning";
import { growthRoadmapService } from "@/services/growth-roadmap";
import type { GrowthRoadmap } from "@/types/growth-roadmap";

type RoadmapPageState =
  | { status: "loading" }
  | { status: "missing-profile" }
  | { status: "missing-goal" }
  | { status: "missing-gap" }
  | { status: "error" }
  | { status: "ready"; roadmap: GrowthRoadmap };

export default function GrowthRoadmapPage() {
  const [pageState, setPageState] = useState<RoadmapPageState>({
    status: "loading",
  });
  useEffect(() => {
    let isCancelled = false;

    const loadRoadmap = async () => {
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

      const gapAnalysis = loadCareerGapAnalysis();
      if (!gapAnalysis || gapAnalysis.goalId !== goal.goalId) {
        setPageState({ status: "missing-gap" });
        return;
      }

      try {
        const savedRoadmap = loadGrowthRoadmap();
        const roadmap =
          savedRoadmap?.goalId === goal.goalId
            ? savedRoadmap
            : await growthRoadmapService.generateGrowthRoadmap(
                profile,
                goal,
                gapAnalysis,
              );
        if (!isCancelled) {
          saveGrowthRoadmap(roadmap);
          setPageState({ status: "ready", roadmap });
        }
      } catch {
        if (!isCancelled) setPageState({ status: "error" });
      }
    };

    void loadRoadmap();

    return () => {
      isCancelled = true;
    };
  }, []);

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-32 top-24 size-96 rounded-full bg-cyan-200/30 blur-3xl" />
        <div className="absolute -right-40 -top-28 size-[32rem] rounded-full bg-violet-200/35 blur-3xl" />
        <div className="absolute bottom-[-14rem] left-1/3 size-[34rem] rounded-full bg-blue-200/20 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(15,23,42,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.03)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:linear-gradient(to_bottom,black,transparent_80%)]" />
      </div>

      <div className="relative mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 lg:px-10">
        <header><BackButton /></header>

        {pageState.status === "loading" ? (
          <CenteredMessage title="正在生成成长路线…" loading />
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
            description="请先确认一个目标岗位，再生成成长路线。"
            href="/career-goals"
            action="选择目标岗位"
          />
        ) : pageState.status === "missing-gap" ? (
          <CenteredMessage
            title="还没有能力差距分析"
            description="请先分析当前能力与目标岗位之间的差距。"
            href="/career-gap"
            action="分析能力差距"
          />
        ) : pageState.status === "error" ? (
          <CenteredMessage
            title="成长路线生成失败"
            description="当前 Mock 服务无法编排这组画像和岗位数据。"
            href="/career-gap"
            action="返回能力差距"
          />
        ) : (
          <RoadmapContent roadmap={pageState.roadmap} />
        )}
      </div>
    </main>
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
          <span className="mx-auto block size-7 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" aria-hidden="true" />
        ) : null}
        <h1 className={`${loading ? "mt-4 text-lg" : "text-2xl"} font-semibold tracking-tight`}>
          {title}
        </h1>
        {description ? (
          <p className="mt-3 text-sm leading-7 text-slate-500">{description}</p>
        ) : null}
        {href && action ? (
          <Link href={href} className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">
            {action}
          </Link>
        ) : null}
      </div>
    </section>
  );
}

function RoadmapContent({ roadmap }: { roadmap: GrowthRoadmap }) {
  const currentDay = getRoadmapCurrentDay(roadmap);

  return (
    <div className="pb-16 pt-12 sm:pt-16">
      <section className="rounded-[2rem] border border-white/90 bg-white/75 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
        <div>
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-blue-600">
              GROWTH ROADMAP
            </p>
            <h1 className="mt-3 text-balance text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">
              {roadmap.targetRole}成长路线
            </h1>
            <p className="mt-4 text-sm leading-7 text-slate-500 sm:text-base">
              目标周期：<span className="font-semibold text-slate-900">{roadmap.targetDurationDays} 天</span>
              <span className="mx-2 text-slate-300">·</span>
              当前进度：<span className="font-semibold text-slate-900">Day {currentDay} / {roadmap.targetDurationDays}</span>
            </p>
          </div>
        </div>
      </section>

      <section className="mt-10" aria-labelledby="roadmap-stages-title">
        <p className="text-xs font-semibold text-violet-600">STAGED GROWTH</p>
        <h2 id="roadmap-stages-title" className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          成长阶段
        </h2>

        <ol className="mt-7 space-y-5">
          {roadmap.stages.map((stage, index) => {
            const isCurrent = stage.stageId === roadmap.currentStage;

            return (
              <li key={stage.stageId} className="relative grid gap-4 sm:grid-cols-[4rem_1fr]">
                {index < roadmap.stages.length - 1 ? (
                  <span className="absolute bottom-[-1.25rem] left-8 top-14 hidden w-px bg-gradient-to-b from-blue-300 to-violet-200 sm:block" aria-hidden="true" />
                ) : null}
                <div className={`relative z-10 flex size-16 items-center justify-center rounded-2xl text-sm font-semibold shadow-lg ${
                  isCurrent
                    ? "bg-slate-950 text-white shadow-slate-300"
                    : "border border-white bg-white text-slate-500 shadow-slate-200/60"
                }`}>
                  {String(index + 1).padStart(2, "0")}
                </div>

                <article className={`rounded-[1.75rem] border bg-white/85 p-6 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.4)] backdrop-blur-xl sm:p-7 ${
                  isCurrent ? "border-blue-300 ring-4 ring-blue-100/70" : "border-white"
                }`}>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-semibold text-blue-600">阶段 {index + 1}</p>
                        {isCurrent ? (
                          <span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700">当前阶段</span>
                        ) : null}
                      </div>
                      <h3 className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl">
                        {stage.stageName}
                      </h3>
                      <p className="mt-3 text-sm leading-7 text-slate-500">{stage.objective}</p>
                    </div>
                    <span className="shrink-0 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600">
                      Day {stage.startDay}–{stage.endDay}
                    </span>
                  </div>

                  <div className="mt-6 grid gap-4 border-t border-slate-100 pt-5 md:grid-cols-2">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900">阶段能力</h4>
                      {stage.requiredAbilities.length > 0 ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {stage.requiredAbilities.map((ability) => (
                            <span key={ability} className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs text-blue-700">
                              {ability}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-3 text-xs text-slate-400">聚焦能力证明与岗位表达</p>
                      )}
                    </div>
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900">关联差距</h4>
                      {stage.relatedGaps.length > 0 ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {stage.relatedGaps.map((gap) => (
                            <span key={gap} className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-700">
                              {gap}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-3 text-xs text-slate-400">无新增能力差距</p>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 rounded-2xl border border-emerald-100 bg-emerald-50/70 px-4 py-3">
                    <p className="text-[11px] font-semibold text-emerald-600">阶段里程碑</p>
                    <p className="mt-1 text-sm font-medium text-emerald-900">{stage.milestone}</p>
                    <p className="mt-1 text-xs text-emerald-700">规划 {stage.plannedTaskCount} 项阶段任务</p>
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
      </section>

      <p className="mt-5 text-center text-xs leading-6 text-slate-400">
        当前路线由本地 Mock 规则生成，仅表示阶段规划，不包含学习资源。
      </p>
    </div>
  );
}
