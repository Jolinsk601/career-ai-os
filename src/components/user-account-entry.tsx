"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useUser } from "@/contexts/user-context";

export function UserAccountEntry() {
  const { user, isLoading, isSaving, logout } = useUser();
  const [quotaLabel, setQuotaLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setQuotaLabel(null);
      return;
    }
    let cancelled = false;
    void fetch("/api/user/ai-quota", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as { remaining?: number; limit?: number };
      })
      .then((payload) => {
        if (cancelled || !payload) return;
        const remaining = payload.remaining ?? 0;
        const limit = payload.limit ?? 30;
        setQuotaLabel(`今日剩余 AI 额度（${remaining} / ${limit}）`);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (isLoading) {
    return (
      <span className="rounded-full border border-white/90 bg-white/75 px-4 py-2 text-xs text-slate-400 shadow-sm backdrop-blur-xl">
        正在加载档案…
      </span>
    );
  }

  if (!user) {
    return (
      <Link
        href="/login"
        className="rounded-full border border-white/90 bg-white/80 px-4 py-2 text-xs font-semibold text-blue-700 shadow-sm backdrop-blur-xl hover:bg-white"
      >
        登录保存职业成长档案
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-2 rounded-full border border-white/90 bg-white/80 px-2 py-1.5 text-xs shadow-sm backdrop-blur-xl">
      <Link href="/" className="px-2 font-semibold text-slate-700">
        {user.email.split("@")[0]} / 我的 职引
      </Link>
      <span className="text-slate-300">·</span>
      {quotaLabel ? (
        <span className="px-2 text-slate-600">{quotaLabel}</span>
      ) : null}
      <span className="text-slate-300">·</span>
      <Link href="/settings/account" className="px-2 text-slate-500 hover:text-slate-800">
        账号与数据
      </Link>
      <span className="text-slate-300">·</span>
      <Link href="/settings/ai-models" className="px-2 text-slate-500 hover:text-slate-800">
        模型设置
      </Link>
      <span className="text-slate-300">·</span>
      <button
        type="button"
        onClick={() => void logout()}
        className="px-2 text-slate-400 hover:text-slate-700"
      >
        {isSaving ? "保存中" : "退出"}
      </button>
    </div>
  );
}
