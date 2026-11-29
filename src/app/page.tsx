import Link from "next/link";

import { CareerHomeGate } from "@/components/career-home-gate";
import { DataPrivacyNote } from "@/components/data-privacy-note";
import { UserAccountEntry } from "@/components/user-account-entry";

export default function Home() {
  return (
    <CareerHomeGate>
      <main className="relative flex min-h-svh flex-1 overflow-hidden bg-[#f7f9fc] text-slate-950">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-32 top-20 h-96 w-96 rounded-full bg-cyan-200/40 blur-3xl" />
        <div className="absolute -right-40 -top-24 h-[32rem] w-[32rem] rounded-full bg-violet-200/45 blur-3xl" />
        <div className="absolute bottom-[-15rem] left-1/2 h-[28rem] w-[38rem] -translate-x-1/2 rounded-full bg-blue-200/30 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(15,23,42,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.035)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" />
      </div>

      <div className="relative mx-auto flex w-full max-w-7xl flex-col px-6 py-6 sm:px-10 lg:px-12">
        <div className="mt-4 rounded-2xl border border-white/80 bg-white/70 px-4 py-3 shadow-sm backdrop-blur-xl">
          <DataPrivacyNote placement="home" className="text-xs leading-6 text-slate-600" />
        </div>
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="relative flex size-10 items-center justify-center rounded-xl bg-slate-950 text-white shadow-lg shadow-slate-950/15">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="size-5"
                aria-hidden="true"
              >
                <path
                  d="M12 3.5 14.25 9 20 11.25l-5.75 2.25L12 19l-2.25-5.5L4 11.25 9.75 9 12 3.5Z"
                  fill="currentColor"
                />
              </svg>
              <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-[#f7f9fc] bg-cyan-400" />
            </div>
            <div>
              <p className="text-sm font-semibold tracking-tight text-slate-900">
                职引
              </p>
              <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-slate-400">
                AI Career OS
              </p>
            </div>
          </div>

          <UserAccountEntry />
        </header>

        <section className="grid flex-1 items-center gap-14 py-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-20 lg:py-20">
          <div className="mx-auto max-w-2xl text-center lg:mx-0 lg:text-left">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-white/70 px-3.5 py-2 text-xs font-medium text-slate-600 shadow-sm backdrop-blur-xl">
              <svg
                viewBox="0 0 20 20"
                fill="none"
                className="size-4 text-violet-500"
                aria-hidden="true"
              >
                <path
                  d="m10 2 1.45 4.05L15.5 7.5l-4.05 1.45L10 13l-1.45-4.05L4.5 7.5l4.05-1.45L10 2Z"
                  fill="currentColor"
                />
                <path
                  d="m15.75 12 .7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z"
                  fill="currentColor"
                  opacity=".55"
                />
              </svg>
              AI 驱动的职业成长系统
            </div>

            <h1 className="text-balance text-5xl font-semibold leading-[1.08] tracking-[-0.045em] text-slate-950 sm:text-6xl lg:text-7xl">
              职引 AI
              <span className="block bg-gradient-to-r from-cyan-500 via-blue-600 to-violet-600 bg-clip-text text-transparent">
                Career OS
              </span>
            </h1>

            <p className="mt-7 text-xl font-medium tracking-tight text-slate-700 sm:text-2xl">
              你的 AI 职业成长教练
            </p>
            <p className="mx-auto mt-5 max-w-xl text-base leading-8 text-slate-500 sm:text-lg lg:mx-0">
              从职业定位、能力评估，到成长路线和执行计划，
              <br className="hidden sm:block" />
              帮助你一步步接近目标。
            </p>

            <div className="mt-9 flex flex-col items-center gap-4 sm:flex-row sm:justify-center lg:justify-start">
              <Link
                href="/onboarding"
                className="group inline-flex h-14 items-center justify-center gap-3 rounded-2xl bg-slate-950 px-7 text-sm font-semibold text-white shadow-xl shadow-slate-950/20 transition duration-300 hover:-translate-y-0.5 hover:bg-slate-800 hover:shadow-2xl hover:shadow-slate-950/25 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
              >
                开始职业探索
                <span className="flex size-7 items-center justify-center rounded-lg bg-white/10 transition-transform duration-300 group-hover:translate-x-0.5">
                  <svg
                    viewBox="0 0 20 20"
                    fill="none"
                    className="size-4"
                    aria-hidden="true"
                  >
                    <path
                      d="M4 10h12m-4.5-4.5L16 10l-4.5 4.5"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              </Link>
              <p className="text-xs leading-5 text-slate-400">
                探索方向 · 发现优势 · 制定行动
              </p>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[540px] lg:mx-0">
            <div className="absolute inset-x-12 -top-8 h-32 rounded-full bg-gradient-to-r from-cyan-300 via-blue-400 to-violet-400 opacity-25 blur-3xl" />

            <div className="relative overflow-hidden rounded-[2rem] border border-white/90 bg-white/75 p-3 shadow-[0_28px_80px_-28px_rgba(30,41,59,0.28)] backdrop-blur-2xl sm:p-4">
              <div className="rounded-[1.5rem] border border-slate-100 bg-white p-5 sm:p-7">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium text-slate-400">职业成长路径</p>
                    <h2 className="mt-1.5 text-lg font-semibold tracking-tight text-slate-900">
                      你的成长系统正在建立
                    </h2>
                  </div>
                  <div className="flex size-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      className="size-5"
                      aria-hidden="true"
                    >
                      <path
                        d="M5 16.5 9 12l3 2.5L19 7"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M15 7h4v4"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                </div>

                <div className="relative mt-8 grid grid-cols-4 gap-2">
                  <div className="absolute left-[12.5%] right-[12.5%] top-4 h-px bg-slate-100" />
                  {[
                    ["01", "职业定位", "bg-cyan-500"],
                    ["02", "能力评估", "bg-blue-500"],
                    ["03", "成长路线", "bg-indigo-500"],
                    ["04", "执行计划", "bg-violet-500"],
                  ].map(([step, label, color]) => (
                    <div key={step} className="relative flex flex-col items-center">
                      <div
                        className={`flex size-8 items-center justify-center rounded-full ${color} text-[10px] font-semibold text-white shadow-sm ring-4 ring-white`}
                      >
                        {step}
                      </div>
                      <p className="mt-3 whitespace-nowrap text-[11px] font-medium text-slate-600 sm:text-xs">
                        {label}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="mt-8 rounded-2xl bg-slate-950 p-5 text-white">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="flex size-8 items-center justify-center rounded-lg bg-white/10 text-cyan-300">
                        <svg
                          viewBox="0 0 20 20"
                          fill="none"
                          className="size-4"
                          aria-hidden="true"
                        >
                          <path
                            d="m10 2 1.6 4.4L16 8l-4.4 1.6L10 14l-1.6-4.4L4 8l4.4-1.6L10 2Z"
                            fill="currentColor"
                          />
                        </svg>
                      </span>
                      <div>
                        <p className="text-xs font-medium text-white/50">AI 教练建议</p>
                        <p className="mt-0.5 text-sm font-medium">先从了解自己开始</p>
                      </div>
                    </div>
                    <span className="rounded-full bg-emerald-400/15 px-2.5 py-1 text-[10px] font-medium text-emerald-300">
                      READY
                    </span>
                  </div>
                  <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full w-1/4 rounded-full bg-gradient-to-r from-cyan-400 to-violet-400" />
                  </div>
                </div>
              </div>
            </div>

            <div className="absolute -bottom-5 -left-4 hidden items-center gap-3 rounded-2xl border border-white bg-white/90 px-4 py-3 shadow-xl shadow-slate-900/10 backdrop-blur-xl sm:flex">
              <div className="flex size-9 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600">
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  className="size-4"
                  aria-hidden="true"
                >
                  <path
                    d="M10 2.5a5 5 0 0 0-3 9v2h6v-2a5 5 0 0 0-3-9Z"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M8 16h4"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <div>
                <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">Insight</p>
                <p className="text-xs font-semibold text-slate-700">发现你的职业可能</p>
              </div>
            </div>
          </div>
        </section>

        <footer className="flex items-center justify-center border-t border-slate-200/70 pt-5 text-[11px] text-slate-400 lg:justify-between">
          <p>为每一次职业选择，提供更清晰的方向</p>
          <p className="hidden sm:block">AI Career OS · 2026</p>
        </footer>
      </div>
      </main>
    </CareerHomeGate>
  );
}
