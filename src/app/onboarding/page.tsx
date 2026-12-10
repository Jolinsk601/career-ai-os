"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { QuestionCard } from "@/components/onboarding/question-card";
import { BackButton } from "@/components/back-button";
import { DataPrivacyNote } from "@/components/data-privacy-note";
import { useUser } from "@/contexts/user-context";
import { useQuestionEngine } from "@/hooks/use-question-engine";
import { saveUserProfile } from "@/lib/career-session-storage";
import { profileAnalysisService } from "@/services/profile-analysis";
import type { CareerState } from "@/types/career-state";

const careerStages = [
  {
    id: "job-seeking",
    title: "正在求职，希望找到下一份工作",
    number: "01",
    accent: "from-cyan-400 to-cyan-500",
    icon: (
      <path
        d="M7 7V5.8A1.8 1.8 0 0 1 8.8 4h2.4A1.8 1.8 0 0 1 13 5.8V7m-8 3.5h10M4 7h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ),
  },
  {
    id: "career-change",
    title: "想转型，寻找新的职业方向",
    number: "02",
    accent: "from-blue-500 to-blue-600",
    icon: (
      <path
        d="M4 7.5A6.5 6.5 0 0 1 15.7 6M16 3.5V6h-2.5M16 12.5A6.5 6.5 0 0 1 4.3 14M4 16.5V14h2.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ),
  },
  {
    id: "career-growth",
    title: "已在职，希望获得成长和晋升",
    number: "03",
    accent: "from-indigo-500 to-indigo-600",
    icon: (
      <>
        <path
          d="m4 14 4-4 3 2.5L16 7"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M13 7h3v3"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  {
    id: "exploring",
    title: "还不确定方向，希望探索可能性",
    number: "04",
    accent: "from-violet-500 to-violet-600",
    icon: (
      <>
        <circle cx="10" cy="10" r="6.5" stroke="currentColor" strokeWidth="1.5" />
        <path
          d="m12.5 7.5-1.2 3.8-3.8 1.2 1.2-3.8 3.8-1.2Z"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      </>
    ),
  },
] as const satisfies readonly {
  id: CareerState;
  title: string;
  number: string;
  accent: string;
  icon: React.ReactNode;
}[];

export default function OnboardingPage() {
  const router = useRouter();
  const { mode } = useUser();
  const [selectedStage, setSelectedStage] = useState<CareerState | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisAttempt, setAnalysisAttempt] = useState(0);
  const {
    session,
    currentQuestion,
    progress,
    profileInput,
    startQuestionnaire,
    submitCurrentAnswer,
    skipCurrentQuestion,
    goToPreviousQuestion,
    resetQuestionnaire,
  } = useQuestionEngine();
  useEffect(() => {
    if (!profileInput) return;

    let isCancelled = false;

    profileAnalysisService
      .analyzeUserProfile(profileInput)
      .then((profile) => {
        if (isCancelled) return;
        saveUserProfile(profile);
        // 职业目标分析报告（包含真实的 LLM 调用、有真实失败率）完全交给
        // /career-analysis 自己处理生成/加载中/失败/重试的完整生命周期，
        // onboarding 只负责画像本身，不重复一份逻辑。
        router.push("/career-analysis");
      })
      .catch(() => {
        if (!isCancelled) {
          setAnalysisError("职业画像生成失败，请重新尝试。");
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [analysisAttempt, profileInput, router]);

  const restartFlow = () => {
    resetQuestionnaire();
    setSelectedStage(null);
    setAnalysisError(null);
  };

  return (
    <main className="relative flex min-h-svh flex-1 overflow-hidden bg-[#f7f9fc] text-slate-950">
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <div className="absolute -left-32 top-24 h-96 w-96 rounded-full bg-cyan-200/35 blur-3xl" />
        <div className="absolute -right-40 -top-28 h-[32rem] w-[32rem] rounded-full bg-violet-200/40 blur-3xl" />
        <div className="absolute bottom-[-18rem] left-1/2 h-[30rem] w-[42rem] -translate-x-1/2 rounded-full bg-blue-200/25 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(15,23,42,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.03)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:linear-gradient(to_bottom,black,transparent_78%)]" />
      </div>

      <div className="relative mx-auto flex w-full max-w-6xl flex-col px-5 py-5 sm:px-8 sm:py-7 lg:px-10">
        <header><BackButton /></header>

        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center py-10 sm:py-14">
          {profileInput ? (
            <section
              className="rounded-[2rem] border border-white/90 bg-white/75 p-3 shadow-[0_24px_70px_-30px_rgba(30,41,59,0.28)] backdrop-blur-2xl sm:p-5"
              aria-live="polite"
            >
              <div className="rounded-[1.5rem] border border-slate-100 bg-white p-7 text-center sm:p-10">
                <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                  {analysisError ? (
                    <svg viewBox="0 0 24 24" fill="none" className="size-7" aria-hidden="true">
                      <path d="M12 8v5m0 3h.01M10.3 4.7 3.7 16.1A2 2 0 0 0 5.4 19h13.2a2 2 0 0 0 1.7-2.9L13.7 4.7a2 2 0 0 0-3.4 0Z" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                    </svg>
                  ) : (
                    <span className="size-6 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" aria-hidden="true" />
                  )}
                </div>
                <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
                  {analysisError ? "画像生成遇到问题" : "正在生成你的职业画像"}
                </h1>
                <p className="mx-auto mt-3 max-w-lg text-sm leading-7 text-slate-500">
                  {analysisError
                    ? analysisError
                    : "正在整理你的经历和能力，用来评估切入或进阶 AI 产品经理的可行性。"}
                </p>
                {analysisError ? (
                  <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => {
                        setAnalysisError(null);
                        setAnalysisAttempt((attempt) => attempt + 1);
                      }}
                      className="inline-flex h-11 items-center justify-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white transition hover:bg-slate-800"
                    >
                      重新分析
                    </button>
                    <button
                      type="button"
                      onClick={restartFlow}
                      className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-5 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
                    >
                      重新开始
                    </button>
                  </div>
                ) : null}
              </div>
            </section>
          ) : session && currentQuestion && progress ? (
            <div>
              <div className="mb-7 text-center">
                <p className="text-xs font-medium text-blue-600">
                  第二步 · 完善职业信息
                </p>
                <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-slate-950 sm:text-4xl">
                  回答几个关键问题
                </h1>
                <p className="mt-3 text-sm leading-7 text-slate-500">
                  {mode === "guest"
                    ? "问题会根据你选择的职业状态自动匹配，回答仅保存在当前页面。"
                    : "问题会根据你选择的职业状态自动匹配，用来评估你切入或进阶 AI 产品经理的可行性。"}
                </p>
              </div>

              <QuestionCard
                key={currentQuestion.questionId}
                question={currentQuestion}
                response={session.responses[currentQuestion.questionId]}
                progress={progress}
                onNext={submitCurrentAnswer}
                onPrevious={goToPreviousQuestion}
                onSkip={currentQuestion.optional ? skipCurrentQuestion : undefined}
              />

              <div className="mt-5 text-center">
                <button
                  type="button"
                  onClick={restartFlow}
                  className="text-xs font-medium text-slate-400 transition hover:text-slate-600"
                >
                  重新选择职业状态
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="mb-6 flex items-center justify-center gap-2 text-xs font-medium text-slate-400">
                <span className="h-px w-8 bg-gradient-to-r from-transparent to-cyan-400" />
                第一步 · 了解你的现在
                <span className="h-px w-8 bg-gradient-to-l from-transparent to-violet-400" />
              </div>

              <div className="text-center">
                <h1 className="text-balance text-4xl font-semibold leading-tight tracking-[-0.035em] text-slate-950 sm:text-5xl">
                  开始你的职业探索
                </h1>
                <p className="mx-auto mt-5 max-w-2xl text-pretty text-sm leading-7 text-slate-500 sm:text-base sm:leading-8">
                  先了解你的经历和当前状态，评估切入或进阶 AI 产品经理是否可行、路径怎么走。
                </p>
              </div>

              <section className="mt-9 rounded-[2rem] border border-white/90 bg-white/70 p-3 shadow-[0_24px_70px_-30px_rgba(30,41,59,0.28)] backdrop-blur-2xl sm:mt-11 sm:p-5">
                <fieldset className="rounded-[1.5rem] border border-slate-100 bg-white p-4 sm:p-6">
                  <legend className="w-full px-1 text-center text-lg font-semibold tracking-tight text-slate-900 sm:text-xl">
                    你现在处于哪个职业阶段？
                  </legend>

                  <div className="mt-6 grid gap-3 sm:grid-cols-2">
                    {careerStages.map((stage) => {
                      const isSelected = selectedStage === stage.id;

                      return (
                        <label
                          key={stage.id}
                          className={`group relative flex min-h-28 cursor-pointer items-center gap-4 rounded-2xl border p-4 transition duration-200 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-500 sm:p-5 ${
                            isSelected
                              ? "border-blue-500 bg-blue-50/70 shadow-[0_12px_30px_-18px_rgba(37,99,235,0.5)]"
                              : "border-slate-200/90 bg-white hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-lg hover:shadow-slate-200/50"
                          }`}
                        >
                          <input
                            type="radio"
                            name="career-stage"
                            value={stage.id}
                            checked={isSelected}
                            onChange={() => setSelectedStage(stage.id)}
                            className="sr-only"
                          />

                          <span
                            className={`flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm transition-transform duration-200 group-hover:scale-105 ${stage.accent}`}
                            aria-hidden="true"
                          >
                            <svg viewBox="0 0 20 20" fill="none" className="size-5">
                              {stage.icon}
                            </svg>
                          </span>

                          <span className="flex-1">
                            <span className="block text-[10px] font-semibold tracking-[0.18em] text-slate-300">
                              {stage.number}
                            </span>
                            <span className="mt-1 block text-sm font-medium leading-6 text-slate-700">
                              {stage.title}
                            </span>
                          </span>

                          <span
                            className={`flex size-5 shrink-0 items-center justify-center rounded-full border transition ${
                              isSelected
                                ? "border-blue-600 bg-blue-600 text-white"
                                : "border-slate-300 bg-white text-transparent"
                            }`}
                            aria-hidden="true"
                          >
                            <svg viewBox="0 0 16 16" fill="none" className="size-3">
                              <path
                                d="m4 8 2.5 2.5L12 5"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  <div className="mt-6 flex flex-col items-center gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-between">
                    <p className="text-center text-xs text-slate-400 sm:text-left">
                      {selectedStage
                        ? "已记录你的当前状态，可以进入职业问答"
                        : "请选择最符合你当前状态的一项"}
                    </p>
                    <button
                      type="button"
                      disabled={!selectedStage}
                      onClick={() => {
                        if (selectedStage) startQuestionnaire(selectedStage);
                      }}
                      className="inline-flex h-11 items-center justify-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white shadow-lg shadow-slate-950/15 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      进入职业问答
                    </button>
                  </div>
                </fieldset>
              </section>

              <DataPrivacyNote
                placement="onboarding"
                className="mt-6 text-center text-[11px] leading-5 text-slate-500"
              />
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
