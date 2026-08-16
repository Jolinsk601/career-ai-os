"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";

import {
  careerWorkspaceChangeEvent,
  clearCareerWorkspace,
  exportCareerWorkspace,
  importCareerWorkspace,
} from "@/lib/career-session-storage";
import type {
  AuthSessionState,
  CareerWorkspaceSnapshot,
  User,
} from "@/types/user-data";

interface UserContextValue extends AuthSessionState {
  isLoading: boolean;
  isSaving: boolean;
  completeAuthentication(user: User): Promise<void>;
  logout(): Promise<void>;
  saveNow(): Promise<void>;
}

const UserContext = createContext<UserContextValue | null>(null);

async function fetchWorkspace(): Promise<CareerWorkspaceSnapshot | null> {
  const response = await fetch("/api/user/workspace", { cache: "no-store" });
  if (!response.ok) return null;
  const payload = (await response.json()) as {
    workspace?: CareerWorkspaceSnapshot | null;
  };
  return payload.workspace ?? null;
}

async function persistWorkspace(
  workspace: CareerWorkspaceSnapshot,
): Promise<void> {
  const response = await fetch("/api/user/workspace", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ workspace }),
  });
  if (!response.ok) throw new Error("职业成长档案保存失败。");
}

export function UserProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const userRef = useRef<User | null>(null);

  const hydrateAuthenticatedUser = useCallback(async (nextUser: User) => {
    const localWorkspace = exportCareerWorkspace();
    const remoteWorkspace = await fetchWorkspace();
    if (remoteWorkspace?.userProfile) {
      importCareerWorkspace(remoteWorkspace);
    } else if (localWorkspace.userProfile) {
      await persistWorkspace(localWorkspace);
    } else if (remoteWorkspace) {
      importCareerWorkspace(remoteWorkspace);
    }
    userRef.current = nextUser;
    setUser(nextUser);
  }, []);

  const completeAuthentication = useCallback(
    async (nextUser: User) => {
      setIsLoading(true);
      try {
        await hydrateAuthenticatedUser(nextUser);
      } finally {
        setIsLoading(false);
      }
    },
    [hydrateAuthenticatedUser],
  );

  const saveNow = useCallback(async () => {
    if (!userRef.current) return;
    setIsSaving(true);
    try {
      await persistWorkspace(exportCareerWorkspace());
    } finally {
      setIsSaving(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await saveNow().catch(() => undefined);
    await fetch("/api/auth/logout", { method: "POST" });
    userRef.current = null;
    setUser(null);
    clearCareerWorkspace();
    router.replace("/");
    router.refresh();
  }, [router, saveNow]);

  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store" });
        const payload = (await response.json()) as { user?: User | null };
        if (!cancelled && payload.user) {
          await hydrateAuthenticatedUser(payload.user);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    void initialize();
    return () => {
      cancelled = true;
    };
  }, [hydrateAuthenticatedUser]);

  useEffect(() => {
    if (!user) return;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const scheduleSave = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => void saveNow().catch(() => undefined), 500);
    };
    window.addEventListener(careerWorkspaceChangeEvent, scheduleSave);
    return () => {
      window.removeEventListener(careerWorkspaceChangeEvent, scheduleSave);
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [saveNow, user]);

  useEffect(() => {
    if (!user) return;
    const persistBeforeLeaving = () => {
      void fetch("/api/user/workspace", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspace: exportCareerWorkspace() }),
        keepalive: true,
      });
    };
    window.addEventListener("pagehide", persistBeforeLeaving);
    return () => window.removeEventListener("pagehide", persistBeforeLeaving);
  }, [user]);

  const value = useMemo<UserContextValue>(
    () => ({
      user,
      mode: user ? "authenticated" : "guest",
      isLoading,
      isSaving,
      completeAuthentication,
      logout,
      saveNow,
    }),
    [completeAuthentication, isLoading, isSaving, logout, saveNow, user],
  );

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

export function useUser(): UserContextValue {
  const context = useContext(UserContext);
  if (!context) throw new Error("useUser 必须在 UserProvider 内使用。");
  return context;
}
