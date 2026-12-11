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
import {
  applyMergedAbilityLevels,
  workspacePayloadForPut,
} from "@/lib/workspace-client-fields";
import {
  clearReassessmentReadiness,
  parseReassessmentReadiness,
  setWorkspaceReadiness,
} from "@/lib/reassessment-readiness";
import type {
  AuthSessionState,
  CareerWorkspaceSnapshot,
  User,
} from "@/types/user-data";

interface UserContextValue extends AuthSessionState {
  isLoading: boolean;
  isSaving: boolean;
  /** 多端/多标签页写入冲突后的提示；前端可展示“已同步最新进度”。 */
  syncNotice: string | null;
  /**
   * 登录完成后的本地数据处理策略：
   * - merge：账号没有画像时，把本次游客数据合并到账号；
   * - discard：不合并，账号没有画像时清空本地游客数据。
   * 账号已有画像时，任何策略都不会用游客数据覆盖它。
   */
  completeAuthentication(
    user: User,
    options?: { guestDataPolicy?: "merge" | "discard" },
  ): Promise<void>;
  logout(): Promise<void>;
  saveNow(): Promise<void>;
  /**
   * 复评后重拉服务端工作区，刷新本地能力等级和 Gap。
   * 失败时抛错，调用方可以提示用户手动刷新。
   */
  refreshWorkspaceFromServer(): Promise<void>;
}

const UserContext = createContext<UserContextValue | null>(null);

interface WorkspaceFetchResult {
  workspace: CareerWorkspaceSnapshot | null;
  revision: number;
  readiness: ReturnType<typeof parseReassessmentReadiness>;
}

function applyReadinessFromPayload(payload: unknown): WorkspaceFetchResult["readiness"] {
  const record =
    typeof payload === "object" && payload !== null
      ? (payload as Record<string, unknown>)
      : {};
  const readiness = parseReassessmentReadiness(record.reassessmentReadiness);
  setWorkspaceReadiness(readiness);
  return readiness;
}

async function fetchWorkspace(): Promise<WorkspaceFetchResult> {
  const response = await fetch("/api/user/workspace", { cache: "no-store" });
  if (!response.ok) return { workspace: null, revision: 0, readiness: { backfilled: [], needsCalibration: [] } };
  const payload = (await response.json()) as {
    workspace?: CareerWorkspaceSnapshot | null;
    revision?: number;
    reassessmentReadiness?: unknown;
  };
  return {
    workspace: payload.workspace ?? null,
    revision: typeof payload.revision === "number" ? payload.revision : 0,
    readiness: applyReadinessFromPayload(payload),
  };
}

/** 发送快照版本号；409 时服务端拒绝覆盖旧进度。 */
async function persistWorkspace(
  workspace: CareerWorkspaceSnapshot,
  revision: number | null,
): Promise<{
  status: "ok" | "conflict";
  revision: number | null;
  readiness: ReturnType<typeof parseReassessmentReadiness>;
}> {
  const response = await fetch("/api/user/workspace", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      workspace: workspacePayloadForPut(workspace),
      revision,
    }),
  });
  if (response.status === 409) {
    const payload = (await response.json().catch(() => ({}))) as {
      revision?: number;
    };
    return {
      status: "conflict",
      revision: typeof payload.revision === "number" ? payload.revision : null,
      readiness: { backfilled: [], needsCalibration: [] },
    };
  }
  if (!response.ok) throw new Error("职业成长档案保存失败。");
  const payload = (await response.json()) as {
    revision?: number;
    reassessmentReadiness?: unknown;
  };
  return {
    status: "ok",
    revision: typeof payload.revision === "number" ? payload.revision : null,
    readiness: applyReadinessFromPayload(payload),
  };
}

export function UserProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const userRef = useRef<User | null>(null);
  const revisionRef = useRef<number | null>(null);
  /** 连续 409 次数与自动同步暂停截止时间，避免冲突时 PUT→GET 紧循环。 */
  const conflictStreakRef = useRef(0);
  const syncPausedUntilRef = useRef(0);

  const hydrateAuthenticatedUser = useCallback(async (
    nextUser: User,
    guestDataPolicy: "merge" | "discard" = "merge",
  ) => {
    try {
      const localWorkspace = exportCareerWorkspace();
      const remote = await fetchWorkspace();
      revisionRef.current = remote.revision;
      if (remote.workspace?.userProfile) {
        // 账号已有进度：永远以账号为准，不覆盖。
        importCareerWorkspace(remote.workspace);
      } else if (localWorkspace.userProfile && guestDataPolicy === "merge") {
        try {
          const saved = await persistWorkspace(localWorkspace, remote.revision);
          if (saved.revision !== null) revisionRef.current = saved.revision;
        } catch {
          // 登录后的首次同步失败不能把用户踢回登录页；本地数据还在，稍后自动重试。
          setSyncNotice("本地职业成长档案暂时没有同步到账号，稍后会自动重试。");
        }
      } else if (remote.workspace) {
        importCareerWorkspace(remote.workspace);
      } else if (guestDataPolicy === "discard") {
        // 用户选择丢弃本次游客数据：清空本地，按新账号开始。
        clearCareerWorkspace();
      }
    } catch {
      setSyncNotice("暂时无法读取账号里的职业成长档案，已先使用本机数据。");
    } finally {
      userRef.current = nextUser;
      setUser(nextUser);

    }
  }, []);

  const completeAuthentication = useCallback(
    async (
      nextUser: User,
      options?: { guestDataPolicy?: "merge" | "discard" },
    ) => {
      setIsLoading(true);
      try {
        await hydrateAuthenticatedUser(
          nextUser,
          options?.guestDataPolicy ?? "merge",
        );
      } finally {
        setIsLoading(false);
      }
    },
    [hydrateAuthenticatedUser],
  );

  const refreshWorkspaceFromServer = useCallback(async () => {
    if (!userRef.current) return;
    const response = await fetch("/api/user/workspace", { cache: "no-store" });
    if (!response.ok) {
      throw new Error("无法刷新职业成长档案。");
    }
    const payload = (await response.json()) as {
      workspace?: CareerWorkspaceSnapshot | null;
      revision?: number;
      reassessmentReadiness?: unknown;
    };
    if (typeof payload.revision === "number") {
      revisionRef.current = payload.revision;
    }
    applyReadinessFromPayload(payload);
    if (payload.workspace) {
      importCareerWorkspace(payload.workspace);
    }
  }, []);

  const saveNow = useCallback(async () => {
    if (!userRef.current) return;
    if (Date.now() < syncPausedUntilRef.current) return;
    setIsSaving(true);
    try {
      if (revisionRef.current === null) {
        const remote = await fetchWorkspace();
        revisionRef.current = remote.revision;
      }
      const saved = await persistWorkspace(
        exportCareerWorkspace(),
        revisionRef.current,
      );
      if (saved.status === "conflict") {
        const remote = await fetchWorkspace();
        revisionRef.current = remote.revision;
        const retried = await persistWorkspace(
          exportCareerWorkspace(),
          revisionRef.current,
        );
        if (retried.status === "ok") {
          revisionRef.current = retried.revision;
          conflictStreakRef.current = 0;
          return;
        }
        // 重试后仍冲突，才视为其他页面写入了更新进度。
        conflictStreakRef.current += 1;
        if (remote.workspace) {
          importCareerWorkspace(remote.workspace);
        }
        if (conflictStreakRef.current === 1) {
          setSyncNotice("其他页面已更新职业成长档案，已同步为最新进度。");
        } else {
          // 持续冲突时退避：暂停自动同步一段时间，只保留一条提示，避免紧循环。
          const pauseMs = Math.min(30_000, 3_000 * conflictStreakRef.current);
          syncPausedUntilRef.current = Date.now() + pauseMs;
          setSyncNotice(
            `其他页面正在频繁更新职业成长档案，已暂停自动同步 ${Math.round(
              pauseMs / 1000,
            )} 秒。请确认最新进度后再继续。`,
          );
          window.setTimeout(() => {
            window.dispatchEvent(new Event(careerWorkspaceChangeEvent));
          }, pauseMs);
        }
        return;
      }
      conflictStreakRef.current = 0;

      if (saved.revision !== null) revisionRef.current = saved.revision;
      // PUT 只回版本号；服务端可能已把画像标签抬到校准等级，或刚补了复评基线。
      if (saved.readiness.backfilled.length > 0) {
        const remote = await fetchWorkspace();
        if (remote.workspace) importCareerWorkspace(remote.workspace);
      } else {
        const current = exportCareerWorkspace();
        const mergedProfile = applyMergedAbilityLevels(
          current.userProfile,
          current.careerProfileCalibration,
        );
        if (mergedProfile && mergedProfile !== current.userProfile) {
          importCareerWorkspace({ ...current, userProfile: mergedProfile });
        }
      }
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
    clearReassessmentReadiness();
    router.replace("/");
    router.refresh();
  }, [router, saveNow]);

  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      try {
        // 会话接口偶发 5xx（例如开发环境重启窗口）时重试一次，再按游客处理。
        let response = await fetch("/api/auth/session", { cache: "no-store" });
        if (response.status >= 500) {
          await new Promise((resolve) => setTimeout(resolve, 400));
          response = await fetch("/api/auth/session", { cache: "no-store" });
        }
        let payload: { user?: User | null } = {};
        try {
          payload = (await response.json()) as { user?: User | null };
        } catch {
          payload = {};
        }
        if (!cancelled && response.ok && payload.user) {
          await hydrateAuthenticatedUser(payload.user);
        }
      } catch {
        // 网络错误或响应损坏时按游客继续，不阻塞页面。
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
      // 离开页面时也要带版本号，否则旧标签页关闭时会把新进度覆盖回去。
      void fetch("/api/user/workspace", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspace: workspacePayloadForPut(exportCareerWorkspace()),
          revision: revisionRef.current,
        }),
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
      syncNotice,
      completeAuthentication,
      logout,
      refreshWorkspaceFromServer,
      saveNow,
    }),
    [
      completeAuthentication,
      isLoading,
      isSaving,
      logout,
      refreshWorkspaceFromServer,
      saveNow,
      syncNotice,
      user,
    ],
  );

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

export function useUser(): UserContextValue {
  const context = useContext(UserContext);
  if (!context) throw new Error("useUser 必须在 UserProvider 内使用。");
  return context;
}
