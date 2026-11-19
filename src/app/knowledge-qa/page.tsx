"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { BackButton } from "@/components/back-button";
import { withRequireAuth } from "@/components/require-auth";
import { httpKnowledgeQaService } from "@/services/http-knowledge-qa-service";
import type { KnowledgeQaAnswer, KnowledgeQaCoverage } from "@/types/knowledge-qa";

const MAX_QUESTION_LENGTH = 300;

const quickPrompts = [
  "RAG 和 Fine-tuning 应该怎么选？",
  "Context、State、Memory 有什么区别？",
  "Agent 调用工具超时了，能直接重试吗？",
  "怎么评估一个 RAG 系统的效果？",
] as const;

interface QaItem {
  id: string;
  question: string;
  status: "loading" | "done" | "error";
  result?: KnowledgeQaAnswer;
  error?: string;
}

const coverageStyle: Record<KnowledgeQaCoverage, { label: string; className: string }> = {
  full: { label: "知识库完整覆盖", className: "bg-emerald-50 text-emerald-700" },
  partial: { label: "知识库部分覆盖", className: "bg-amber-50 text-amber-700" },
  none: { label: "知识库未覆盖", className: "bg-slate-100 text-slate-500" },
};

function KnowledgeQaPage() {
  const [items, setItems] = useState<QaItem[]>([]);
  const [input, setInput] = useState("");
  const nextIdRef = useRef(0);
  const isAsking = items.some((item) => item.status === "loading");

  const ask = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || isAsking) return;

    nextIdRef.current += 1;
    const id = `qa-${nextIdRef.current}`;
    setItems((prev) => [{ id, question, status: "loading" }, ...prev]);
    setInput("");

    try {
      const result = await httpKnowledgeQaService.ask(question);
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, status: "done", result } : item)));
    } catch (error) {
      const message = error instanceof Error ? error.message : "学习教练暂时无法回答，请稍后再试。";
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, status: "error", error: message } : item)));
    }
  };

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-28 top-20 size-96 rounded-full bg-blue-200/30 blur-3xl" />
        <div className="absolute -right-32 top-0 size-[30rem] rounded-full bg-emerald-100/40 blur-3xl" />
        <div className="absolute bottom-[-14rem] left-1/3 size-[34rem] rounded-full bg-cyan-100/50 blur-3xl" />
      </div>

      <div className="relative mx-auto w-full max-w-4xl px-5 py-6 sm:px-8 lg:px-10">
        <header className="flex items-center justify-between gap-3">
          <BackButton />
          <Link href="/daily-tasks" className="text-sm font-medium text-slate-500 transition hover:text-slate-900">
            回到任务中心 →
          </Link>
        </header>

        <div className="pb-16 pt-10 sm:pt-14">
          <section className="rounded-[2rem] border border-white/90 bg-white/80 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
            <p className="text-xs font-semibold tracking-[0.18em] text-emerald-600">LEARNING COACH · RAG</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">学习教练 · 知识问答</h1>
            <p className="mt-3 text-sm leading-6 text-slate-500">
              回答只依据 Career OS 的《AI 产品经理知识体系》知识库，每个回答都会标出参考了哪些知识卡；知识库没覆盖的问题会直接告诉你，不会编造。
            </p>

            <div className="mt-6 flex flex-wrap gap-2" aria-label="示例问题">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void ask(prompt)}
                  disabled={isAsking}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 transition hover:border-emerald-200 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void ask(input);
              }}
              className="mt-4 flex items-end gap-3"
            >
              <label className="min-w-0 flex-1">
                <span className="sr-only">向学习教练提问</span>
                <textarea
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  rows={2}
                  maxLength={MAX_QUESTION_LENGTH}
                  placeholder="问一个 AI 产品经理相关的概念或方案问题，比如：什么时候该用 Agent，什么时候用 Workflow？"
                  className="block w-full resize-none rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm leading-6 outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-100"
                />
              </label>
              <button
                type="submit"
                disabled={!input.trim() || isAsking}
                className="h-12 shrink-0 rounded-2xl bg-slate-950 px-5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                提问
              </button>
            </form>
          </section>

          <section className="mt-6 grid gap-5" aria-live="polite">
            {items.map((item) => (
              <QaCard key={item.id} item={item} />
            ))}
          </section>
        </div>
      </div>
    </main>
  );
}

export default withRequireAuth(KnowledgeQaPage);

function QaCard({ item }: { item: QaItem }) {
  return (
    <article className="overflow-hidden rounded-[2rem] border border-white bg-white/85 shadow-[0_24px_65px_-36px_rgba(15,23,42,0.35)] backdrop-blur-xl">
      <div className="border-b border-slate-100 px-5 py-4 sm:px-7">
        <p className="text-[11px] font-semibold text-slate-400">你的问题</p>
        <h2 className="mt-1 font-semibold leading-7">{item.question}</h2>
      </div>

      <div className="px-5 py-5 sm:px-7">
        {item.status === "loading" ? (
          <div className="flex items-center gap-2 text-sm text-slate-400">
            <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
            正在检索知识库并组织回答…
          </div>
        ) : item.status === "error" ? (
          <p role="alert" className="text-sm text-rose-600">{item.error}</p>
        ) : item.result ? (
          <AnswerBody result={item.result} />
        ) : null}
      </div>
    </article>
  );
}

function AnswerBody({ result }: { result: KnowledgeQaAnswer }) {
  const coverage = coverageStyle[result.coverage];
  return (
    <div>
      <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${coverage.className}`}>
        {coverage.label}
      </span>

      <p className={`mt-3 leading-7 ${result.coverage === "none" ? "text-sm text-slate-600" : "text-base font-semibold text-slate-900"}`}>
        {result.conclusion}
      </p>

      {result.explanation ? (
        <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-700">{result.explanation}</p>
      ) : null}

      {result.example ? (
        <div className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50/60 px-4 py-3">
          <p className="text-[11px] font-semibold text-emerald-700">举个例子</p>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-7 text-emerald-950">{result.example}</p>
        </div>
      ) : null}

      {result.keyPoints.length > 0 ? (
        <div className="mt-4">
          <p className="text-[11px] font-semibold text-slate-400">记住这几点</p>
          <ul className="mt-2 grid gap-1.5">
            {result.keyPoints.map((point) => (
              <li key={point} className="flex gap-2 text-sm leading-6 text-slate-700">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-slate-400" aria-hidden="true" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {result.glossary.length > 0 ? (
        <div className="mt-4 rounded-2xl border border-slate-100 px-4 py-3">
          <p className="text-[11px] font-semibold text-slate-400">术语小抄</p>
          <dl className="mt-2 grid gap-1.5">
            {result.glossary.map((item) => (
              <div key={item.term} className="text-xs leading-6 text-slate-600">
                <dt className="inline font-semibold text-slate-800">{item.term}：</dt>
                <dd className="inline">{item.meaning}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      {result.uncovered ? (
        <div className="mt-4 rounded-2xl border border-amber-100 bg-amber-50/70 px-4 py-3">
          <p className="text-[11px] font-semibold text-amber-700">知识库暂未覆盖的部分</p>
          <p className="mt-1 text-xs leading-6 text-amber-900">{result.uncovered}</p>
        </div>
      ) : null}

      {result.coverage !== "none" ? (
        <div className="mt-5 rounded-2xl bg-slate-50 px-4 py-3">
          <p className="text-[11px] font-semibold text-slate-400">参考的知识卡</p>
          {result.sources.length > 0 ? (
            <ul className="mt-2 grid gap-1.5">
              {result.sources.map((source) => (
                <li key={source.id} className="flex flex-wrap items-baseline gap-x-2 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">{source.title}</span>
                  <span className="text-slate-400">相关度 {source.score.toFixed(2)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-amber-700">这次回答没有标注出可核对的知识卡来源，请谨慎参考。</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
