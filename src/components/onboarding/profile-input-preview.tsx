import type { ProfileAnalysisInput } from "@/types/career-analysis";

interface ProfileInputPreviewProps {
  profileInput: ProfileAnalysisInput;
  onRestart: () => void;
}

export function ProfileInputPreview({
  profileInput,
  onRestart,
}: ProfileInputPreviewProps) {
  return (
    <section className="rounded-[2rem] border border-white/90 bg-white/75 p-3 shadow-[0_24px_70px_-30px_rgba(30,41,59,0.28)] backdrop-blur-2xl sm:p-5">
      <div className="rounded-[1.5rem] border border-slate-100 bg-white p-5 sm:p-7">
        <div className="flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <svg viewBox="0 0 24 24" fill="none" className="size-6" aria-hidden="true">
            <path
              d="m6 12 4 4 8-8"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
          职业探索问答已完成
        </h1>
        <p className="mt-3 text-sm leading-7 text-slate-500">
          Question Engine 已将本次回答转换为结构化 ProfileAnalysisInput。
          当前数据仅保存在页面内存中，尚未进行 AI 分析。
        </p>

        <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <p className="text-xs font-medium text-white/60">ProfileAnalysisInput</p>
            <span className="rounded-full bg-emerald-400/15 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
              GENERATED
            </span>
          </div>
          <pre className="max-h-96 overflow-auto p-4 text-xs leading-6 text-cyan-100">
            {JSON.stringify(profileInput, null, 2)}
          </pre>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onRestart}
            className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-5 text-sm font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-slate-950"
          >
            重新开始
          </button>
        </div>
      </div>
    </section>
  );
}
