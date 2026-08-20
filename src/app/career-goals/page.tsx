"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { BackButton } from "@/components/back-button";
import {
  loadSelectedCareerGoal,
  loadUserProfile,
  saveSelectedCareerGoal,
} from "@/lib/career-session-storage";
import { careerGoalRecommendationService } from "@/services/career-goal-recommendation";
import { resolveCareerCompetencyModel } from "@/utils/careerCompetency";
import type { CareerGoal } from "@/types/career-goal";
import type { CareerState } from "@/types/career-state";
import type { UserProfile } from "@/types/user-profile";

type PageStatus = "loading" | "ready" | "missing-profile" | "error";

interface RecommendationCopy {
  eyebrow: string;
  title: string;
  customTitle: string;
  customPrompt: string;
  placeholder: string;
  confirmLabel: string;
  selectionLabel: string;
}

const recommendationCopy: Record<CareerState, RecommendationCopy> = {
  exploring: {
    eyebrow: "根据你的经历和能力",
    title: "推荐以下发展方向",
    customTitle: "没有找到适合你的方向？",
    customPrompt: "输入你想探索的目标方向",
    placeholder: "请输入目标岗位/方向",
    confirmLabel: "确认目标方向",
    selectionLabel: "选择这个发展方向",
  },
  "career-change": {
    eyebrow: "根据你的过往经历和可迁移能力",
    title: "推荐以下转型方向",
    customTitle: "没有找到合适目标？",
    customPrompt: "输入你想转型的岗位",
    placeholder: "请输入目标岗位",
    confirmLabel: "确认目标岗位",
    selectionLabel: "选择这个转型方向",
  },
  "job-seeking": {
    eyebrow: "根据你的经历和求职目标",
    title: "推荐以下岗位",
    customTitle: "没有找到想投递的岗位？",
    customPrompt: "输入你的目标岗位",
    placeholder: "请输入岗位名称",
    confirmLabel: "确认求职目标",
    selectionLabel: "选择这个求职目标",
  },
  "career-growth": {
    eyebrow: "根据你的当前岗位、职级和发展诉求",
    title: "你的下一阶段成长目标",
    customTitle: "没有找到合适的发展目标？",
    customPrompt: "输入你的目标岗位/职级",
    placeholder: "请输入你的目标",
    confirmLabel: "确认成长目标",
    selectionLabel: "确认这个成长目标",
  },
};

function formatExperience(profile: UserProfile): string {
  if (profile.yearsOfExperience !== null) {
    return `${profile.yearsOfExperience}年经验`;
  }

  const labels = {
    unknown: "经验待完善",
    entry: "职场起步阶段",
    junior: "初级阶段",
    mid: "中级阶段",
    senior: "高级阶段",
    expert: "专家阶段",
  } as const;
  return labels[profile.experienceLevel];
}

export default function CareerGoalsPage() {
  const router = useRouter();
  const [status, setStatus] = useState<PageStatus>("loading");
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [goals, setGoals] = useState<CareerGoal[]>([]);
  const [customRoleName, setCustomRoleName] = useState("");
  const [customGoalError, setCustomGoalError] = useState<string | null>(null);
  const [isCreatingCustomGoal, setIsCreatingCustomGoal] = useState(false);
  // 目前只有"AI产品经理"配了完整的职业胜任力模型，选中其他方向后续做JD分析/Gap分析
  // 会直接报错。选中时先用同一套 resolveCareerCompetencyModel 判断一下，没有模型就弹窗
  // 提示，而不是让用户走到后面才发现卡住。
  const [pendingUnsupportedGoal, setPendingUnsupportedGoal] = useState<CareerGoal | null>(null);

  useEffect(() => {
    let isCancelled = false;

    const loadRecommendations = async () => {
      await Promise.resolve();
      if (isCancelled) return;

      const savedProfile = loadUserProfile();
      if (!savedProfile) {
        setStatus("missing-profile");
        return;
      }

      setProfile(savedProfile);
      try {
        const recommendations =
          savedProfile.careerState === "career-growth"
            ? await careerGoalRecommendationService.recommendGrowthGoals(
                savedProfile,
              )
            : await careerGoalRecommendationService.recommendCareerGoals(
                savedProfile,
              );
        if (isCancelled) return;

        const savedGoal = loadSelectedCareerGoal();
        setGoals(
          recommendations.map((goal) => ({
            ...goal,
            selected:
              savedGoal?.profileId === savedProfile.id &&
              savedGoal.goalId === goal.goalId,
          })),
        );
        setStatus("ready");
      } catch {
        if (!isCancelled) setStatus("error");
      }
    };

    void loadRecommendations();

    return () => {
      isCancelled = true;
    };
  }, []);

  const selectGoal = (goal: CareerGoal) => {
    saveSelectedCareerGoal({ ...goal, selected: true });
    router.push("/");
  };

  const hasCompetencyModel = (goal: CareerGoal): boolean =>
    Boolean(
      resolveCareerCompetencyModel({
        roleName: goal.roleName,
        templateGoalId: goal.templateGoalId,
        goalId: goal.goalId,
      }),
    );

  const handleSelectGoal = (goal: CareerGoal) => {
    if (!hasCompetencyModel(goal)) {
      setPendingUnsupportedGoal(goal);
      return;
    }
    selectGoal(goal);
  };

  const confirmPendingUnsupportedGoal = () => {
    if (!pendingUnsupportedGoal) return;
    const goal = pendingUnsupportedGoal;
    setPendingUnsupportedGoal(null);
    selectGoal(goal);
  };

  const submitCustomGoal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!profile || !customRoleName.trim()) {
      setCustomGoalError(
        profile?.careerState === "career-growth"
          ? "请输入你的成长目标。"
          : "请输入目标岗位或方向。",
      );
      return;
    }

    setIsCreatingCustomGoal(true);
    setCustomGoalError(null);
    try {
      const goal =
        profile.careerState === "career-growth"
          ? await careerGoalRecommendationService.createCustomGrowthGoal(
              profile,
              customRoleName,
            )
          : await careerGoalRecommendationService.createCustomCareerGoal(
              profile,
              customRoleName,
            );
      setIsCreatingCustomGoal(false);
      if (!hasCompetencyModel(goal)) {
        setPendingUnsupportedGoal(goal);
        return;
      }
      saveSelectedCareerGoal(goal);
      router.push("/");
      return;
    } catch (error) {
      setCustomGoalError(
        error instanceof Error ? error.message : "目标保存失败，请重试。",
      );
      setIsCreatingCustomGoal(false);
    }
  };

  const copy = profile ? recommendationCopy[profile.careerState] : null;
  const isGrowth = profile?.careerState === "career-growth";

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-32 top-24 size-96 rounded-full bg-cyan-200/30 blur-3xl" />
        <div className="absolute -right-40 -top-28 size-[32rem] rounded-full bg-violet-200/35 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(15,23,42,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.03)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:linear-gradient(to_bottom,black,transparent_75%)]" />
      </div>

      <div className="relative mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 lg:px-10">
        <header className="flex items-center justify-between gap-3">
          <BackButton />
          <Link
            href="/career-analysis"
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/90 bg-white/70 px-4 text-sm font-medium text-slate-600 shadow-sm backdrop-blur-xl transition hover:text-slate-950"
          >
            查看职业发展分析报告
          </Link>
        </header>

        {status === "loading" ? (
          <section className="flex min-h-[70vh] items-center justify-center" aria-live="polite">
            <div className="text-center">
              <span className="mx-auto block size-7 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" aria-hidden="true" />
              <p className="mt-4 text-sm text-slate-500">正在整理适合你的下一阶段目标…</p>
            </div>
          </section>
        ) : status === "missing-profile" ? (
          <section className="mx-auto mt-24 max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
            <h1 className="text-2xl font-semibold tracking-tight">还没有可用的初始画像</h1>
            <p className="mt-3 text-sm leading-7 text-slate-500">
              请先完成职业状态选择和快速问答，再确认下一阶段目标。
            </p>
            <Link href="/onboarding" className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">
              开始职业探索
            </Link>
          </section>
        ) : status === "error" ? (
          <section className="mx-auto mt-24 max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
            <h1 className="text-2xl font-semibold tracking-tight">目标生成失败</h1>
            <p className="mt-3 text-sm leading-7 text-slate-500">
              当前 Mock 推荐服务未能完成匹配，请返回重新生成初始画像。
            </p>
            <Link href="/onboarding" className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">
              返回职业探索
            </Link>
          </section>
        ) : profile && copy ? (
          <div className="pb-16 pt-12 sm:pt-16">
            <section className="rounded-[2rem] border border-white/90 bg-white/75 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
              <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                <div className="max-w-3xl">
                  <p className="text-xs font-semibold tracking-[0.18em] text-blue-600">INITIAL CAREER PROFILE</p>
                  <h1 className="mt-3 text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">
                    你的初始职业画像
                  </h1>
                  <p className="mt-4 text-sm leading-7 text-slate-600 sm:text-base">
                    {profile.headline}
                  </p>
                  <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-500">
                    {profile.summary}
                  </p>
                  <p className="mt-3 text-xs leading-6 text-blue-600">
                    当前结论来自快速问卷，进入 Career OS 后还会结合简历、工作与项目经历持续完善。
                  </p>
                </div>
                <div className="rounded-2xl border border-blue-100 bg-blue-50/70 px-5 py-4">
                  <p className="text-xs text-blue-500">初始信息完整度</p>
                  <p className="mt-1 text-2xl font-semibold text-blue-700">
                    {Math.round(profile.confidence * 100)}%
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap gap-2">
                {profile.strengths.slice(0, 6).map((strength) => (
                  <span key={strength} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">
                    {strength}
                  </span>
                ))}
              </div>
            </section>

            <section className="mt-10" aria-labelledby="recommendation-title">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-xs font-semibold text-violet-600">{copy.eyebrow}</p>
                  <h2 id="recommendation-title" className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                    {copy.title}
                  </h2>
                  {isGrowth ? (
                    <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-500">
                      AI为你规划下一阶段成长路径
                    </p>
                  ) : null}
                </div>
                <p className="text-xs text-slate-400">
                  {isGrowth ? "基于当前职业阶段 · Mock 规划" : "按初始画像匹配度排序 · Mock 推荐"}
                </p>
              </div>

              {isGrowth ? (
                <div className="mt-6 flex flex-wrap gap-3 rounded-2xl border border-white bg-white/75 px-5 py-4 text-sm shadow-sm backdrop-blur-xl">
                  <span className="font-semibold text-slate-900">当前</span>
                  <span className="text-slate-600">{profile.currentRole ?? "当前岗位待完善"}</span>
                  <span className="text-slate-300">·</span>
                  <span className="text-slate-600">{formatExperience(profile)}</span>
                </div>
              ) : null}

              <div className="mt-6 grid gap-5">
                {goals.map((goal, index) => (
                  <article
                    key={goal.goalId}
                    className="rounded-[1.75rem] border border-white bg-white/85 p-5 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.4)] backdrop-blur-xl transition sm:p-7"
                  >
                    <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                      <div className="flex gap-4">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-xs font-semibold text-white">
                          {isGrowth ? `目标 ${index + 1}` : `Top ${index + 1}`}
                        </span>
                        <div>
                          <p className="text-xs font-medium text-slate-400">{goal.roleCategory}</p>
                          <h3 className="mt-1 text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">
                            {goal.roleName}
                          </h3>
                          <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-500">
                            {goal.description}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 px-5 py-4 text-white shadow-lg shadow-blue-200">
                        <p className="text-[11px] text-white/70">匹配度</p>
                        <p className="mt-1 text-2xl font-semibold">{Math.round(goal.matchScore * 100)}%</p>
                      </div>
                    </div>

                    <div className="mt-6 grid gap-4 border-t border-slate-100 pt-6 md:grid-cols-3">
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900">推荐原因</h4>
                        <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-500">
                          {goal.matchReasons.map((reason) => <li key={reason}>· {reason}</li>)}
                        </ul>
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-emerald-700">已有优势</h4>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {goal.userCurrentAdvantages.map((advantage) => (
                            <span key={advantage} className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-700">{advantage}</span>
                          ))}
                        </div>
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-amber-700">需要补充能力</h4>
                        <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-500">
                          {goal.userGapPreview.map((gap) => <li key={gap}>· {gap}</li>)}
                        </ul>
                      </div>
                    </div>

                    <div className="mt-6 flex flex-col gap-4 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-xs text-slate-400">
                        {isGrowth ? "重点能力" : "核心要求"}：{goal.requiredAbilities.join(" · ")}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleSelectGoal(goal)}
                        className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white transition hover:bg-slate-800"
                      >
                        {copy.selectionLabel}
                      </button>
                    </div>
                  </article>
                ))}
              </div>

              <form
                onSubmit={submitCustomGoal}
                className="mt-8 rounded-[1.75rem] border border-white bg-white/85 p-5 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.35)] backdrop-blur-xl sm:p-7"
              >
                <div className="max-w-2xl">
                  <p className="text-xs font-semibold text-blue-600">CUSTOM CAREER GOAL</p>
                  <h3 className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl">
                    {copy.customTitle}
                  </h3>
                  <p className="mt-2 text-sm leading-7 text-slate-500">
                    {copy.customPrompt}
                  </p>
                </div>

                <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                  <label htmlFor="custom-career-goal" className="sr-only">
                    {copy.customPrompt}
                  </label>
                  <input
                    id="custom-career-goal"
                    type="text"
                    value={customRoleName}
                    onChange={(event) => {
                      setCustomRoleName(event.target.value);
                      setCustomGoalError(null);
                    }}
                    placeholder={copy.placeholder}
                    className="h-12 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-100"
                  />
                  <button
                    type="submit"
                    disabled={isCreatingCustomGoal || !customRoleName.trim()}
                    className="inline-flex h-12 shrink-0 items-center justify-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    {isCreatingCustomGoal ? "正在保存…" : copy.confirmLabel}
                  </button>
                </div>
                <div className="mt-2 min-h-5" aria-live="polite">
                  {customGoalError ? (
                    <p className="text-xs font-medium text-rose-600" role="alert">
                      {customGoalError}
                    </p>
                  ) : null}
                </div>
              </form>

              <p className="mt-6 text-center text-xs leading-6 text-slate-400">
                确认后进入 Career OS 首页；当前数据仅保存在本浏览器会话中。
              </p>
            </section>
          </div>
        ) : null}
      </div>

      {pendingUnsupportedGoal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 px-5 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unsupported-goal-title"
        >
          <div className="w-full max-w-sm rounded-[1.75rem] border border-white bg-white p-6 text-center shadow-2xl">
            <h2 id="unsupported-goal-title" className="text-lg font-semibold tracking-tight">
              当前暂未开放此岗位模型，敬请期待～
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-500">
              「{pendingUnsupportedGoal.roleName}」还没有配置完整的能力评估模型，选择后能力Gap分析、成长路线等环节暂时无法使用。
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <button
                type="button"
                onClick={confirmPendingUnsupportedGoal}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                我知道了，仍然选择
              </button>
              <button
                type="button"
                onClick={() => setPendingUnsupportedGoal(null)}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                换一个方向
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
