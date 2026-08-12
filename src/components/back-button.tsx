"use client";

import { useRouter } from "next/navigation";

export function BackButton() {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={() => router.back()}
      className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/90 bg-white/70 px-4 text-sm font-medium text-slate-600 shadow-sm backdrop-blur-xl transition hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
      aria-label="返回上一页"
    >
      <span aria-hidden="true">←</span>
      返回
    </button>
  );
}
