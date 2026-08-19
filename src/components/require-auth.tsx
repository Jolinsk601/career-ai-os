"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  type ComponentType,
  type ReactNode,
} from "react";

import { useUser } from "@/contexts/user-context";

function AuthLoadingState() {
  return (
    <main className="flex min-h-svh items-center justify-center bg-[#f7f9fc] px-5 text-slate-950">
      <section
        className="w-full max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl"
        aria-live="polite"
      >
        <span
          className="mx-auto block size-7 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600"
          aria-hidden="true"
        />
        <p className="mt-4 text-lg font-semibold tracking-tight">
          正在确认登录状态…
        </p>
      </section>
    </main>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { user, isLoading } = useUser();
  const hasRedirected = useRef(false);

  useEffect(() => {
    if (isLoading || user || hasRedirected.current) return;

    hasRedirected.current = true;
    const currentPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    router.replace(`/login?redirect=${encodeURIComponent(currentPath)}`);
  }, [isLoading, router, user]);

  if (isLoading || !user) return <AuthLoadingState />;
  return <>{children}</>;
}

export function withRequireAuth<P extends object>(
  Page: ComponentType<P>,
): ComponentType<P> {
  function ProtectedPage(props: P) {
    return (
      <RequireAuth>
        <Page {...props} />
      </RequireAuth>
    );
  }

  return ProtectedPage;
}
