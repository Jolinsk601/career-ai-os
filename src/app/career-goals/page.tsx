"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useUser } from "@/contexts/user-context";
import {
  loadSelectedCareerGoal,
  loadUserProfile,
  saveSelectedCareerGoal,
} from "@/lib/career-session-storage";
import {
  buildLockedAiProductManagerGoal,
  isSupportedCareerGoal,
} from "@/lib/supported-career-goal";

/**
 * 方向推荐已下线。这个路由保留给报告 CTA 和旧链接：
 * 锁定「AI 产品经理」后进入简历与 JD 校准，避免死链或空白页。
 */
export default function CareerGoalsPage() {
  const router = useRouter();
  const { saveNow } = useUser();
  const [message, setMessage] = useState("正在锁定 AI 产品经理，并进入简历与 JD 校准…");

  useEffect(() => {
    let cancelled = false;

    const enterCalibration = async () => {
      const profile = loadUserProfile();
      if (!profile) {
        router.replace("/onboarding");
        return;
      }

      const existing = loadSelectedCareerGoal();
      const locked =
        existing &&
        existing.profileId === profile.id &&
        isSupportedCareerGoal(existing)
          ? { ...existing, selected: true }
          : buildLockedAiProductManagerGoal(profile.id);
      saveSelectedCareerGoal(locked);
      await saveNow().catch(() => undefined);
      if (!cancelled) router.replace("/career-profile");
    };

    void enterCalibration().catch(() => {
      if (!cancelled) {
        setMessage("暂时无法进入校准页，请返回报告后重试。");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [router, saveNow]);

  return (
    <main className="flex min-h-svh items-center justify-center bg-[#f7f9fc] px-4 text-slate-950">
      <section className="w-full max-w-md px-4 py-8 text-center">
        <p className="text-xs font-semibold tracking-[0.08em] text-slate-500">职引</p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">下一步：简历与 JD 校准</h1>
        <p className="mt-3 text-sm leading-7 text-slate-600">{message}</p>
      </section>
    </main>
  );
}
