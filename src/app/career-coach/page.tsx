"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { BackButton } from "@/components/back-button";
import { withRequireAuth } from "@/components/require-auth";
import { describeAiError } from "@/lib/ai-client-error";
import { isCareerGapAnalysisCurrent } from "@/lib/career-gap-context";
import {
  evaluateCareerCoachReadiness,
  type CareerCoachReadiness,
} from "@/lib/career-coach/readiness";
import {
  getCareerWorkspaceSnapshot,
  loadCareerAssets,
  loadCareerCoachConversation,
  loadCareerGapAnalysis,
  loadCareerProfileCalibration,
  loadDailyTasks,
  loadGrowthRecord,
  loadGrowthRoadmap,
  loadActiveTargetRoleProfile,
  loadSelectedCareerGoal,
  loadTaskHistory,
  loadUserProfile,
  saveCareerCoachConversation,
} from "@/lib/career-session-storage";
import { formatRoleNameForDisplay } from "@/lib/supported-career-goal";
import { careerCoachAgent } from "@/services/career-coach";
import { buildCareerCoachContext } from "@/services/career-coach-context-service";
import {
  getScopedGrowthRecord,
  getScopedTaskHistory,
} from "@/services/task-agent-context-service";
import type {
  CareerCoachContext,
  CareerCoachMessage,
} from "@/types/career-coach";

const quickPrompts = [
  "我现在应该先学什么？",
  "当前任务太难怎么办？",
  "为什么需要优先补这个能力？",
  "RAG 和 Fine-tuning 有什么区别？",
  "我现在该先学 RAG 吗？",
] as const;

function subscribeToCareerSession(): () => void {
  return () => undefined;
}

function createMessage(
  role: CareerCoachMessage["role"],
  content: string,
  extras: Partial<CareerCoachMessage> = {},
): CareerCoachMessage {
  return {
    messageId: `coach-${role}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    role,
    content,
    scenario: extras.scenario ?? null,
    source: extras.source ?? null,
    suggestedActions: extras.suggestedActions ?? [],
    createdAt: new Date().toISOString(),
    answerType: extras.answerType,
    knowledgeCoverage: extras.knowledgeCoverage,
    knowledgeSources: extras.knowledgeSources ?? [],
  };
}

function createWelcomeMessage(context: CareerCoachContext): CareerCoachMessage {
  const coreGap = context.gapAnalysis.priorityOrder[0] ?? "当前核心能力";
  return createMessage(
    "assistant",
    `我已经读取你的职业成长上下文。你当前的目标是“${formatRoleNameForDisplay(context.targetRole.roleName)}”，处于“${context.currentStage.stageName}”阶段，优先 Gap 是“${coreGap}”。你可以问我职业目标、成长路线、任务难度或能力差距，也可以问 AI 产品经理相关的概念和技术问题——知识类问题我会基于职引的知识库回答，并标出参考了哪些知识卡。`,
  );
}

function CareerCoachPage() {
  const snapshot = useSyncExternalStore(
    subscribeToCareerSession,
    getCareerWorkspaceSnapshot,
    () => "",
  );
  const coachState = useMemo((): {
    readiness: CareerCoachReadiness;
    context: CareerCoachContext | null;
  } | null => {
    if (!snapshot) return null;

    const profile = loadUserProfile();
    const goal = loadSelectedCareerGoal();
    const gap = loadCareerGapAnalysis();
    const roadmap = loadGrowthRoadmap();
    const targetRoleProfile = goal
      ? loadActiveTargetRoleProfile(goal.goalId)
      : null;
    const calibration = loadCareerProfileCalibration();

    // 按顺序检查前置环节：职业画像 → 目标岗位 → JD 分析 → 能力差距分析 → 成长路线
    const readiness = evaluateCareerCoachReadiness({
      hasProfile: Boolean(profile),
      hasGoal: Boolean(profile && goal && goal.profileId === profile.id),
      hasTargetRoleProfile: Boolean(targetRoleProfile),
      hasCurrentGapAnalysis: Boolean(
        goal &&
          gap &&
          isCareerGapAnalysisCurrent(gap, goal.goalId, targetRoleProfile, calibration),
      ),
      hasRoadmap: Boolean(goal && roadmap && roadmap.goalId === goal.goalId),
    });
    if (!readiness.ready || !profile || !goal || !gap || !roadmap) {
      return { readiness, context: null };
    }

    try {
      const context = buildCareerCoachContext({
        userProfile: profile,
        targetRole: goal,
        gapAnalysis: gap,
        roadmap,
        currentTasks: loadDailyTasks() ?? [],
        taskHistory: getScopedTaskHistory(
          loadTaskHistory(),
          profile.id,
          goal.goalId,
        ),
        growthRecord: getScopedGrowthRecord(
          loadGrowthRecord(),
          profile.id,
          goal.goalId,
        ),
        careerAssets: loadCareerAssets(),
      });
      return { readiness, context };
    } catch {
      return { readiness, context: null };
    }
  }, [snapshot]);

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-28 top-20 size-96 rounded-full bg-blue-200/30 blur-3xl" />
        <div className="absolute -right-32 top-0 size-[30rem] rounded-full bg-violet-200/35 blur-3xl" />
        <div className="absolute bottom-[-14rem] left-1/3 size-[34rem] rounded-full bg-cyan-100/50 blur-3xl" />
      </div>

      <div className="relative mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 lg:px-10">
        <header><BackButton /></header>

        {!coachState ? (
          <StatusCard title="正在读取职业成长上下文…" />
        ) : !coachState.readiness.ready ? (
          <ReadinessCard readiness={coachState.readiness} />
        ) : !coachState.context ? (
          <StatusCard
            title="职业成长数据暂时对不上"
            description="你的目标、能力差距和成长路线之间的数据不一致，可能是最近修改过目标或路线。请回到成长路线页面确认后再来。"
            href="/growth-roadmap"
            action="查看成长路线"
          />
        ) : (
          <CareerCoachWorkspace key={`${coachState.context.profileId}:${coachState.context.goalId}`} context={coachState.context} />
        )}
      </div>
    </main>
  );
}

export default withRequireAuth(CareerCoachPage);

function ReadinessCard({ readiness }: { readiness: CareerCoachReadiness }) {
  const next = readiness.firstMissing;
  const doneCount = readiness.steps.filter((step) => step.done).length;
  if (!next) return null;

  return (
    <section className="flex min-h-[70vh] items-center justify-center" aria-live="polite">
      <div className="w-full max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 shadow-xl shadow-slate-200/60 backdrop-blur-xl">
        <p className="text-xs font-semibold tracking-[0.18em] text-violet-600">CAREER COACH AGENT</p>
        <h1 className="mt-3 text-2xl font-semibold">还差 {readiness.steps.length - doneCount} 步，就能和职业教练对话</h1>
        <p className="mt-3 text-sm leading-7 text-slate-500">
          职业教练需要先了解你的画像、目标岗位、能力差距和成长路线，才能给出真正适合你的建议。下一步请先完成「{next.label}」。
        </p>

        <ol className="mt-6 grid gap-2.5">
          {readiness.steps.map((step, index) => {
            const isNext = step.key === next.key;
            return (
              <li
                key={step.key}
                className={`flex items-start gap-3 rounded-2xl px-4 py-3 ${isNext ? "border border-violet-200 bg-violet-50/70" : "bg-slate-50"}`}
              >
                <span
                  className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${step.done ? "bg-emerald-500 text-white" : isNext ? "bg-violet-600 text-white" : "bg-slate-200 text-slate-500"}`}
                  aria-hidden="true"
                >
                  {step.done ? "✓" : index + 1}
                </span>
                <div className="min-w-0">
                  <p className={`text-sm font-semibold ${step.done ? "text-slate-500" : "text-slate-900"}`}>
                    {step.label}
                    <span className="ml-2 text-xs font-normal text-slate-400">
                      {step.done ? "已完成" : isNext ? "下一步" : "待完成"}
                    </span>
                  </p>
                  {!step.done ? (
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      页面：「{step.pageName}」 · {step.hint}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>

        <Link
          href={next.href}
          className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white"
        >
          去完成「{next.label}」 →
        </Link>
      </div>
    </section>
  );
}

function StatusCard({
  title,
  description,
  href,
  action,
}: {
  title: string;
  description?: string;
  href?: string;
  action?: string;
}) {
  return (
    <section className="flex min-h-[70vh] items-center justify-center" aria-live="polite">
      <div className="w-full max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description ? <p className="mt-3 text-sm leading-7 text-slate-500">{description}</p> : null}
        {href && action ? <Link href={href} className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">{action}</Link> : null}
      </div>
    </section>
  );
}

function CareerCoachWorkspace({ context }: { context: CareerCoachContext }) {
  const [messages, setMessages] = useState<CareerCoachMessage[]>(() => {
    return loadCareerCoachConversation(context.profileId, context.goalId)
      ?.messages ?? [createWelcomeMessage(context)];
  });
  const [input, setInput] = useState("");
  const [isReplying, setIsReplying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  const coreGap = context.gapAnalysis.priorityOrder[0] ?? "暂无明确 Gap";
  const recentGrowth = context.growthRecord.abilityChanges.at(-1);

  const persistMessages = (nextMessages: CareerCoachMessage[]) => {
    saveCareerCoachConversation({
      profileId: context.profileId,
      goalId: context.goalId,
      messages: nextMessages.slice(-30),
      updatedAt: new Date().toISOString(),
    });
  };

  const sendMessage = async (rawMessage: string) => {
    const content = rawMessage.trim();
    if (!content || isReplying) return;

    const userMessage = createMessage("user", content);
    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setInput("");
    setErrorMessage(null);
    setIsReplying(true);
    persistMessages(nextMessages);

    try {
      const reply = await careerCoachAgent.reply(
        context,
        messages.slice(-8),
        content,
      );
      const assistantMessage = createMessage("assistant", reply.content, {
        scenario: reply.scenario,
        source: reply.source,
        suggestedActions: reply.suggestedActions,
        answerType: reply.answerType,
        knowledgeCoverage: reply.knowledgeCoverage,
        knowledgeSources: reply.knowledgeSources,
      });
      const completedMessages = [...nextMessages, assistantMessage];
      setMessages(completedMessages);
      persistMessages(completedMessages);
    } catch (error) {
      const guidance = describeAiError(error);
      setErrorMessage(
        guidance.message === "操作失败，请稍后重试。"
          ? "职业教练暂时无法回复，请稍后再试。你的职业成长数据没有被修改。"
          : guidance.message,
      );
    } finally {
      setIsReplying(false);
    }
  };

  useEffect(() => {
    const list = messageListRef.current;
    if (!list) return;
    list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  }, [messages, isReplying]);

  return (
    <div className="pb-16 pt-10 sm:pt-14">
      <section className="rounded-[2rem] border border-white/90 bg-white/80 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
        <p className="text-xs font-semibold tracking-[0.18em] text-violet-600">CAREER COACH AGENT</p>
        <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">我的职业教练</h1>
            <p className="mt-3 text-sm leading-6 text-slate-500">基于你的真实成长状态提供持续建议，也能结合知识库讲解 AI 产品知识；不替你自动做职业决策。</p>
          </div>
          <p className="rounded-xl bg-slate-950 px-4 py-2 text-xs font-medium text-white">目标周期 {context.targetDuration.days} 天</p>
        </div>

        <dl className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ContextMetric label="目标岗位" value={formatRoleNameForDisplay(context.targetRole.roleName)} />
          <ContextMetric label="当前阶段" value={context.currentStage.stageName} />
          <ContextMetric label="当前核心 Gap" value={coreGap} />
          <ContextMetric
            label="最近成长"
            value={recentGrowth ? `${recentGrowth.abilityName} Lv${recentGrowth.previousLevel}→Lv${recentGrowth.currentLevel}` : "等待任务证据"}
          />
        </dl>
      </section>

      <section className="mt-6 overflow-hidden rounded-[2rem] border border-white bg-white/85 shadow-[0_24px_65px_-36px_rgba(15,23,42,0.35)] backdrop-blur-xl" aria-labelledby="coach-dialog-title">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-7">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 id="coach-dialog-title" className="font-semibold">职业成长对话</h2>
              <p className="mt-1 text-xs text-slate-400">支持目标、路线、任务和能力咨询，也可以问 AI 产品知识</p>
            </div>
            <span className="flex items-center gap-2 text-xs text-emerald-600"><span className="size-2 rounded-full bg-emerald-500" />上下文已同步</span>
          </div>
        </div>

        <div ref={messageListRef} className="max-h-[34rem] min-h-[25rem] overflow-y-auto px-5 py-6 sm:px-7" aria-live="polite">
          <div className="grid gap-5">
            {messages.map((message) => (
              <ChatMessage key={message.messageId} message={message} />
            ))}
            {isReplying ? (
              <div className="flex items-center gap-2 text-sm text-slate-400">
                <span className="size-2 animate-pulse rounded-full bg-violet-500" />
                正在结合 Career Context 分析…
              </div>
            ) : null}
          </div>
        </div>

        <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-5 sm:px-7">
          <div className="mb-4 flex flex-wrap gap-2" aria-label="常用咨询场景">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => void sendMessage(prompt)}
                disabled={isReplying}
                className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 transition hover:border-violet-200 hover:text-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void sendMessage(input);
            }}
            className="flex items-end gap-3"
          >
            <label className="min-w-0 flex-1">
              <span className="sr-only">向职业教练提问</span>
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void sendMessage(input);
                  }
                }}
                rows={2}
                maxLength={500}
                placeholder="问问你的职业目标、成长路线、任务、能力差距，或某个 AI 概念…"
                className="block w-full resize-none rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm leading-6 outline-none transition placeholder:text-slate-400 focus:border-violet-400 focus:ring-4 focus:ring-violet-100"
              />
            </label>
            <button
              type="submit"
              disabled={!input.trim() || isReplying}
              className="h-12 shrink-0 rounded-2xl bg-slate-950 px-5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              发送
            </button>
          </form>
          {errorMessage ? <p role="alert" className="mt-3 text-xs text-rose-600">{errorMessage}</p> : null}
        </div>
      </section>

    </div>
  );
}

function ContextMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-slate-50 px-4 py-4">
      <dt className="text-[11px] text-slate-400">{label}</dt>
      <dd className="mt-1 line-clamp-2 text-sm font-semibold leading-6 text-slate-900">{value}</dd>
    </div>
  );
}

function ChatMessage({ message }: { message: CareerCoachMessage }) {
  const isAssistant = message.role === "assistant";
  const isKnowledgeAnswer =
    isAssistant && (message.answerType === "knowledge" || message.answerType === "mixed");
  const knowledgeSources = message.knowledgeSources ?? [];

  return (
    <article className={`flex ${isAssistant ? "justify-start" : "justify-end"}`}>
      <div className={`max-w-[88%] rounded-2xl px-4 py-3 sm:max-w-[76%] ${isAssistant ? "rounded-tl-md bg-slate-100 text-slate-700" : "rounded-tr-md bg-slate-950 text-white"}`}>
        <p className="whitespace-pre-wrap text-sm leading-7">{message.content}</p>
        {isKnowledgeAnswer && message.knowledgeCoverage !== "none" ? (
          <div className="mt-3 rounded-xl bg-white/80 px-3 py-2.5">
            <p className="text-[11px] font-semibold text-slate-400">参考的知识卡</p>
            {knowledgeSources.length > 0 ? (
              <ul className="mt-1.5 grid gap-1">
                {knowledgeSources.map((source) => (
                  <li key={source.id} className="flex flex-wrap items-baseline gap-x-2 text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">{source.title}</span>
                    <span className="text-slate-400">相关度 {source.score.toFixed(2)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-xs text-amber-700">这次回答没有标注出可核对的知识卡来源，请谨慎参考。</p>
            )}
          </div>
        ) : null}
        {isAssistant && message.suggestedActions.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {message.suggestedActions.map((action) => (
              <Link key={`${action.href}-${action.label}`} href={action.href} className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-violet-700 shadow-sm">
                {action.label} →
              </Link>
            ))}
          </div>
        ) : null}
        <p className={`mt-2 text-[10px] ${isAssistant ? "text-slate-400" : "text-white/45"}`}>
          {isAssistant
            ? message.source === "deepseek"
              ? "DeepSeek · Career Context"
              : message.source === "mock"
                ? "本地上下文建议"
                : "Career Coach"
            : "你"}
        </p>
      </div>
    </article>
  );
}
