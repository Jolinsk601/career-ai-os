"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useUser } from "@/contexts/user-context";
import { loadGrowthRoadmap } from "@/lib/career-session-storage";
import {
  backfilledBaselineCopy,
  baselineOriginLabel,
  explainInsufficientReason,
  resolveBackfilledBaselineLevel,
} from "@/lib/reassessment-readiness";
import { reassessmentWorkspaceSyncKey } from "@/lib/workspace-client-fields";
import {
  ReassessmentApiError,
  describeNextAvailable,
  dismissReassessmentReminder,
  fetchReassessmentStatus,
  requestReassessment,
  type ReassessmentStatus,
} from "@/services/reassessment";

/** 已应用到本地工作区的复评指纹，避免同一结果重复 GET workspace。 */
let appliedReassessmentSyncKey: string | null = null;

type PanelState =
  | { status: "loading" }
  | { status: "hidden" }
  | { status: "error"; message: string }
  | { status: "ready"; data: ReassessmentStatus };

const levelLabel: Record<string, string> = {
  Lv0: "Lv0",
  Lv1: "Lv1",
  Lv2: "Lv2",
  Lv3: "Lv3",
  Lv4: "Lv4",
};

/**
 * 阶段复评（方案 E）面板：自动提醒、7 天提醒、手动申请、证据不足解释。
 * 数据全部来自服务端 /api/user/reassessment*，前端不自行判断等级变化。
 */
export function ReassessmentPanel({
  refreshToken = 0,
  className,
}: {
  refreshToken?: number;
  className?: string;
}) {
  const { refreshWorkspaceFromServer } = useUser();
  const [state, setState] = useState<PanelState>({ status: "loading" });
  const [isRequesting, setIsRequesting] = useState(false);
  const [isDismissing, setIsDismissing] = useState(false);
  const [actionNote, setActionNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [actionReasons, setActionReasons] = useState<string[]>([]);
  const [gapRecalculated, setGapRecalculated] = useState(false);
  const [workspaceRefreshed, setWorkspaceRefreshed] = useState(true);

  const applyWorkspaceIfReassessmentChanged = useCallback(
    async (data: ReassessmentStatus) => {
      const syncKey = reassessmentWorkspaceSyncKey(data);
      if (!syncKey || syncKey === appliedReassessmentSyncKey) return;
      try {
        await refreshWorkspaceFromServer();
        appliedReassessmentSyncKey = syncKey;
        setWorkspaceRefreshed(true);
      } catch {
        setWorkspaceRefreshed(false);
      }
    },
    [refreshWorkspaceFromServer],
  );

  const load = useCallback(async () => {
    try {
      const data = await fetchReassessmentStatus();
      setState({ status: "ready", data });
      await applyWorkspaceIfReassessmentChanged(data);
    } catch (error) {
      if (error instanceof ReassessmentApiError) {
        if (
          error.code === "NO_WORKSPACE" ||
          error.code === "LOGIN_REQUIRED" ||
          error.status === 404
        ) {
          setState({ status: "hidden" });
          return;
        }
        setState({ status: "error", message: error.message });
        return;
      }
      setState({
        status: "error",
        message: "暂时无法读取阶段复评状态，请稍后重试。",
      });
    }
  }, [applyWorkspaceIfReassessmentChanged]);

  useEffect(() => {
    // 放到下一个任务里执行，避免在 effect 内同步 setState 触发级联渲染。
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load, refreshToken]);

  const manualRequest = async () => {
    if (isRequesting) return;
    setIsRequesting(true);
    setActionNote(null);
    setActionReasons([]);
    setGapRecalculated(false);
    try {
      const result = await requestReassessment();
      setGapRecalculated(result.gapRecalculated);
      if (result.status === "completed") {
        setActionNote({ tone: "success", text: result.message });
      } else {
        setActionNote({
          tone: "error",
          text:
            result.message ||
            "本次复评证据不足，未修改能力等级。继续完成当前阶段任务并补充证据后再试。",
        });
        setActionReasons(result.insufficientReasons);
      }
      await load();
    } catch (error) {
      if (error instanceof ReassessmentApiError) {
        setActionReasons(error.reasons);
        const next = describeNextAvailable(error.nextAvailableAt);
        setActionNote({
          tone: "error",
          text: next ? `${error.message}（${next}）` : error.message,
        });
      } else {
        setActionNote({ tone: "error", text: "申请复评失败，请稍后重试。" });
      }
    } finally {
      setIsRequesting(false);
    }
  };

  const dismissReminder = async () => {
    if (isDismissing) return;
    setIsDismissing(true);
    try {
      await dismissReassessmentReminder();
      await load();
    } catch {
      setActionNote({ tone: "error", text: "关闭提醒失败，请稍后重试。" });
    } finally {
      setIsDismissing(false);
    }
  };

  if (!loadGrowthRoadmap()) return null;
  if (state.status === "hidden") return null;

  if (state.status === "loading") {
    return (
      <section className={`rounded-2xl border border-white bg-white/70 px-4 py-3 text-xs text-slate-400 shadow-sm backdrop-blur-xl ${className ?? ""}`} aria-live="polite">
        正在读取阶段复评状态…
      </section>
    );
  }

  if (state.status === "error") {
    return (
      <section className={`rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 ${className ?? ""}`} role="alert">
        <p>{state.message}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-2 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-semibold text-amber-800"
        >
          重新读取
        </button>
      </section>
    );
  }

  const { data } = state;
  const lastResult = data.lastResult;
  const nextAt = describeNextAvailable(data.manual.nextAvailableAt);
  const backfilledBaselines = data.baseline?.backfilledBaselines ?? [];
  const lastReasonDetails = (lastResult?.insufficientReasons ?? []).map(
    explainInsufficientReason,
  );
  const actionReasonDetails = actionReasons.map(explainInsufficientReason);
  const lastHasMissingBaseline = lastReasonDetails.some(
    (item) => item.missingBaseline,
  );
  const actionHasMissingBaseline = actionReasonDetails.some(
    (item) => item.missingBaseline,
  );

  return (
    <section className={`space-y-3 ${className ?? ""}`} aria-labelledby="reassessment-title">
      <div className="rounded-2xl border border-white/90 bg-white/80 px-4 py-4 shadow-sm backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="reassessment-title" className="text-sm font-semibold text-slate-900">
              阶段能力复评
            </h2>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">
              阶段任务全部通过后自动复评；也可以自己申请。日常任务只沉淀证据，等级只在这里更新。
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-600">
            {data.stageStatus === "completed" ? "阶段已完成" : "当前阶段"}
          </span>
        </div>

        {backfilledBaselines.length > 0 ? (
          <ul className="mt-3 space-y-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-5 text-slate-600">
            {backfilledBaselines.map((item) => (
              <li key={item.competencyId}>
                <p>
                  · {item.competencyName} · {item.level} ·{" "}
                  <span className="font-semibold text-slate-800">
                    {baselineOriginLabel(item.origin)}
                  </span>
                </p>
                {item.origin === "capability_assessment" ? null : (
                  <p className="mt-0.5 pl-3 text-slate-500">
                    {backfilledBaselineCopy(
                      resolveBackfilledBaselineLevel(item, lastResult),
                    )}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void manualRequest()}
            disabled={!data.manual.eligible || isRequesting}
            className="inline-flex h-10 items-center rounded-xl bg-slate-950 px-4 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isRequesting ? "正在复评…" : "重新评估能力"}
          </button>
          <span className="text-[11px] leading-5 text-slate-500">
            自上次复评新增通过 {data.manual.newPassedTaskCount} 个任务；每天最多手动 1 次。
            {nextAt ? ` ${nextAt}。` : ""}
          </span>
        </div>

        {!data.manual.eligible && data.manual.reasons.length > 0 ? (
          <ul className="mt-2 space-y-1 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-5 text-slate-600">
            {data.manual.reasons.map((reason) => (
              <li key={reason}>· {reason}</li>
            ))}
          </ul>
        ) : null}

        {actionNote ? (
          <div className={`mt-3 rounded-xl px-3 py-2 text-[11px] leading-5 ${actionNote.tone === "success" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`} role={actionNote.tone === "error" ? "alert" : "status"}>
            <p>{actionNote.text}</p>
            {actionReasonDetails.length > 0 ? (
              <ul className="mt-1 space-y-1">
                {actionReasonDetails.map((item) => (
                  <li key={item.text}>· {item.text}</li>
                ))}
              </ul>
            ) : null}
            {actionHasMissingBaseline ? (
              <Link
                href="/ability-growth#capability-calibration"
                className="mt-2 inline-flex h-8 items-center rounded-lg bg-slate-950 px-3 text-[11px] font-semibold text-white"
              >
                去补能力校准
              </Link>
            ) : actionReasonDetails.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <Link
                  href="/daily-tasks"
                  className="inline-flex h-8 items-center rounded-lg bg-slate-950 px-3 text-[11px] font-semibold text-white"
                >
                  去完成任务
                </Link>
                <Link
                  href="/career-gap"
                  className="inline-flex h-8 items-center rounded-lg border border-amber-200 bg-white px-3 text-[11px] font-semibold text-amber-900"
                >
                  看看还差什么
                </Link>
              </div>
            ) : null}
            {gapRecalculated && !workspaceRefreshed ? (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-2 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-emerald-800"
              >
                刷新页面查看最新 Gap 与路线
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {data.reminder.due ? (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs leading-6 text-blue-900" role="status">
          <p className="font-semibold">本阶段快要结束了，去复评能力（约 1 分钟）</p>
          <p className="mt-1 text-blue-800">
            阶段结束前完成复评，能力等级与 Gap 才能按本阶段证据更新。
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link
              href="/ability-growth#capability-calibration"
              className="rounded-lg bg-slate-950 px-3 py-1.5 text-[11px] font-semibold text-white"
            >
              查看能力与复评
            </Link>
            {data.reminder.dismissible ? (
              <button
                type="button"
                onClick={() => void dismissReminder()}
                disabled={isDismissing}
                className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-blue-800 disabled:opacity-50"
              >
                {isDismissing ? "关闭中…" : "关闭提醒"}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {lastResult ? (
        <div className="rounded-2xl border border-slate-200 bg-white/80 px-4 py-3 text-xs leading-6 text-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-slate-900">
              {lastResult.status === "completed"
                ? "最近一次复评：已更新能力等级"
                : lastHasMissingBaseline
                  ? "最近一次复评：缺起点等级，未改等级"
                  : "最近一次复评：证据不足，未改等级"}
            </p>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
              {lastResult.trigger === "auto" ? "自动触发" : "手动申请"}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            {lastResult.stageTitle} · {new Date(lastResult.completedAt).toLocaleString("zh-CN")}
          </p>
          {lastResult.results.length > 0 ? (
            <ul className="mt-2 space-y-1">
              {lastResult.results.map((item) => {
                const origin = backfilledBaselines.find(
                  (baseline) => baseline.competencyId === item.competencyId,
                );
                return (
                  <li key={item.competencyId}>
                    · {item.competencyName}：{levelLabel[item.beforeLevel] ?? item.beforeLevel} →{" "}
                    {levelLabel[item.afterLevel] ?? item.afterLevel}
                    <span className="text-slate-500">
                      （{origin
                        ? baselineOriginLabel(origin.origin)
                        : "你自己校准的"}
                      {item.rationale ? `；${item.rationale}` : ""}）
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : null}
          {lastReasonDetails.length > 0 ? (
            <div className="mt-2 space-y-2 rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              <ul className="space-y-1">
                {lastReasonDetails.map((item) => (
                  <li key={item.text}>· {item.text}</li>
                ))}
              </ul>
              {lastHasMissingBaseline ? (
                <Link
                  href="/ability-growth#capability-calibration"
                  className="inline-flex h-8 items-center rounded-lg bg-slate-950 px-3 text-[11px] font-semibold text-white"
                >
                  去补能力校准
                </Link>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Link
                    href="/daily-tasks"
                    className="inline-flex h-8 items-center rounded-lg bg-slate-950 px-3 text-[11px] font-semibold text-white"
                  >
                    去完成任务
                  </Link>
                  <Link
                    href="/career-gap"
                    className="inline-flex h-8 items-center rounded-lg border border-amber-200 bg-white px-3 text-[11px] font-semibold text-amber-900"
                  >
                    看看还差什么
                  </Link>
                </div>
              )}
            </div>
          ) : null}
          {lastResult.gapRecalculated ? (
            <p className="mt-2 text-[11px] text-emerald-700">
              能力等级已更新，Gap 与路线已按新等级重算；路线阶段结构不会自动调整。
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
