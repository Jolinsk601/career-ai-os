"use client";

import { useRouter } from "next/navigation";

export function BackButton() {
  const router = useRouter();

  const handleBack = () => {
    // 直接在新标签页打开某个页面时，浏览器没有"上一页"，router.back() 会没反应——这种情况回到首页
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/90 bg-white/70 px-4 text-sm font-medium text-slate-600 shadow-sm backdrop-blur-xl transition hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
      aria-label="返回上一页"
    >
      <span aria-hidden="true">←</span>
      返回
    </button>
  );
}
