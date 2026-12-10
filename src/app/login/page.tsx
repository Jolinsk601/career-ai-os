"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { DataPrivacyNote } from "@/components/data-privacy-note";
import { PrivacyConsentDialog } from "@/components/privacy-consent-dialog";
import { useUser } from "@/contexts/user-context";
import { exportCareerWorkspace } from "@/lib/career-session-storage";
import {
  hasPrivacyConsent,
  isPrivacyPromptPending,
  markPrivacyPromptPending,
  acceptPrivacyConsent,
} from "@/lib/privacy-consent";
import type { User } from "@/types/user-data";

type AuthMode = "login" | "register";

function getSafeRedirectPath(): string {
  if (typeof window === "undefined") return "/";

  const requestedPath = new URLSearchParams(window.location.search).get(
    "redirect",
  );
  if (!requestedPath || !requestedPath.startsWith("/") || requestedPath.startsWith("//")) {
    return "/";
  }

  try {
    const target = new URL(requestedPath, window.location.origin);
    if (target.origin !== window.location.origin) return "/";
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "/";
  }
}

export default function LoginPage() {
  const router = useRouter();
  const { user, isLoading, completeAuthentication } = useUser();
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [guestMerge, setGuestMerge] = useState<{
    user: User;
    accountHasProfile: boolean;
  } | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const payload = (await response.json()) as {
        user?: User;
        error?: string;
      };
      if (!response.ok || !payload.user) {
        throw new Error(payload.error ?? "账号操作失败，请重试。");
      }
      const nextUser = payload.user;
      if (mode === "register" && !hasPrivacyConsent()) {
        markPrivacyPromptPending();
      }
      const guestWorkspace = exportCareerWorkspace();

      if (guestWorkspace.userProfile) {
        // 有本次游客数据：先看账号里有没有进度，再让用户选择合并或丢弃（默认丢弃）。
        let accountHasProfile = false;
        try {
          const workspaceResponse = await fetch("/api/user/workspace", {
            cache: "no-store",
          });
          if (workspaceResponse.ok) {
            const workspacePayload = (await workspaceResponse.json()) as {
              workspace?: { userProfile?: unknown } | null;
            };
            accountHasProfile = Boolean(
              workspacePayload.workspace?.userProfile,
            );
          }
        } catch {
          accountHasProfile = false;
        }
        setIsSubmitting(false);
        setGuestMerge({ user: nextUser, accountHasProfile });
        return;
      }

      await completeAuthentication(nextUser);
      if (isPrivacyPromptPending() && !hasPrivacyConsent()) {
        setIsSubmitting(false);
        return;
      }
      router.replace(getSafeRedirectPath());
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "账号操作失败。",
      );
      setIsSubmitting(false);
    }
  };

  const finishGuestMerge = async (policy: "merge" | "discard") => {
    if (!guestMerge) return;
    setIsSubmitting(true);
    try {
      await completeAuthentication(guestMerge.user, {
        guestDataPolicy: policy,
      });
      setGuestMerge(null);
      if (isPrivacyPromptPending() && !hasPrivacyConsent()) {
        setIsSubmitting(false);
        return;
      }
      router.replace(getSafeRedirectPath());
    } catch {
      setError("登录成功，但同步职业数据失败。本地数据还保留着，请重试。");
      setIsSubmitting(false);
    }
  };

  if (!isLoading && user) {
    if (isPrivacyPromptPending() && !hasPrivacyConsent()) {
      return (
        <main className="flex min-h-svh items-center justify-center bg-[#f7f9fc] px-4 text-slate-950">
          <PrivacyConsentDialog
            onAccept={() => {
              acceptPrivacyConsent();
              router.replace(getSafeRedirectPath());
            }}
          />
        </main>
      );
    }
    return (
      <main className="flex min-h-svh items-center justify-center bg-[#f7f9fc] px-5 text-slate-950">
        <section className="w-full max-w-md rounded-[2rem] border border-white bg-white/85 p-8 text-center shadow-xl shadow-slate-200/60">
          <p className="text-xs font-semibold text-slate-500">职引</p>
          <h1 className="mt-3 text-2xl font-semibold">职业成长档案已登录</h1>
          <p className="mt-3 text-sm text-slate-500">{user.email}</p>
          <Link href="/" className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">
            进入我的 职引
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="relative flex min-h-svh items-center justify-center overflow-hidden bg-[#f7f9fc] px-5 py-12 text-slate-950">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-32 top-24 size-96 rounded-full bg-cyan-200/35 blur-3xl" />
        <div className="absolute -right-40 -top-28 size-[32rem] rounded-full bg-violet-200/40 blur-3xl" />
      </div>

      <section className="relative w-full max-w-md rounded-[2rem] border border-white/90 bg-white/85 p-7 shadow-[0_28px_80px_-30px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-9">
        <Link href="/" className="text-xs font-semibold text-slate-500 hover:text-slate-900">← 返回 职引</Link>
        <p className="mt-8 text-xs font-semibold text-slate-500">职引 - AI产品经理成长教练</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.035em]">
          {mode === "login" ? "登录你的职业成长档案" : "创建个人 职引"}
        </h1>
        <p className="mt-3 text-sm leading-7 text-slate-500">
          {mode === "login"
            ? "重新进入时自动恢复职业画像、目标、路线和历史任务。"
            : "注册后，如果本设备有游客数据，会让你选择合并到账号或丢弃；默认丢弃。"}
        </p>

        <div className="mt-7 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
          {(["login", "register"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => { setMode(item); setError(null); }}
              className={`h-10 rounded-lg text-sm font-semibold transition ${
                mode === item ? "bg-white text-slate-950 shadow-sm" : "text-slate-500"
              }`}
            >
              {item === "login" ? "登录" : "注册"}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">邮箱</span>
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">密码</span>
            <input
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="至少 8 位"
              className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
            />
          </label>
          {error ? <p className="text-sm font-medium text-rose-600" role="alert">{error}</p> : null}
          <button
            type="submit"
            disabled={isSubmitting}
            className="h-12 w-full rounded-xl bg-slate-950 text-sm font-semibold text-white disabled:cursor-wait disabled:opacity-60"
          >
            {isSubmitting
              ? "正在同步职业档案…"
              : mode === "login"
                ? "登录并进入 职引"
                : "注册并保存职业档案"}
          </button>
        </form>

        <div className="mt-5 space-y-1 text-center">
          <DataPrivacyNote placement="authForm" className="text-xs leading-6 text-slate-500" />
          <DataPrivacyNote placement="authGuestEntry" className="text-xs leading-6 text-slate-400" />
        </div>
      </section>

      {guestMerge ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-5 py-8 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="guest-merge-title"
        >
          <div className="w-full max-w-md rounded-[1.75rem] border border-white bg-white p-6 shadow-2xl">
            <h2 id="guest-merge-title" className="text-lg font-semibold tracking-tight">
              本次游客数据怎么处理？
            </h2>
            {guestMerge.accountHasProfile ? (
              <p className="mt-3 text-sm leading-6 text-slate-500">
                你的账号里已经有职业画像和进度。本次游客数据不会覆盖它，只能丢弃。
              </p>
            ) : (
              <p className="mt-3 text-sm leading-6 text-slate-500">
                可以合并到账号里继续使用，也可以丢弃、从账号现有进度开始。
                默认不合并，避免把游客数据静默上传。
              </p>
            )}
            <div className="mt-6 flex flex-col gap-2">
              {guestMerge.accountHasProfile ? null : (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void finishGuestMerge("merge")}
                  className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 disabled:opacity-50"
                >
                  合并到我的账号
                </button>
              )}
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void finishGuestMerge("discard")}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {guestMerge.accountHasProfile
                  ? "丢弃游客数据并进入账号"
                  : "丢弃本次游客数据（推荐）"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
