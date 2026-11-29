"use client";

import { useCallback, useEffect, useState } from "react";

type ExpiryStatus = "active" | "expiring_soon" | "expired";

interface AttachmentItem {
  attachmentId: string;
  fileName: string;
  mimeType: string | null;
  sizeBytes: number;
  parseStatus: "parsed" | "empty" | "failed";
  createdAt: string;
  expiresAt: string;
  daysUntilExpiry: number;
  expiryStatus: ExpiryStatus;
  expiryMessage: string | null;
  downloadUrl: string;
}

type ListState =
  | { status: "loading" }
  | { status: "hidden" }
  | { status: "error"; message: string }
  | { status: "ready"; items: AttachmentItem[] };

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

/**
 * 任务附件列表与到期提示：
 * 一次拉 GET /api/user/attachments，天数与文案都由服务端给，前端不自己算。
 * 只提示、不提供续存；已到期的附件禁用下载。
 */
export function AttachmentExpiryList({ className }: { className?: string }) {
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/user/attachments", {
        cache: "no-store",
      });
      if (response.status === 401) {
        setState({ status: "hidden" });
        return;
      }
      if (!response.ok) {
        setState({ status: "error", message: "附件列表读取失败，请稍后重试。" });
        return;
      }
      const payload = (await response.json()) as {
        attachments?: AttachmentItem[];
      };
      const items = Array.isArray(payload.attachments)
        ? payload.attachments
        : [];
      setState(
        items.length > 0
          ? { status: "ready", items }
          : { status: "hidden" },
      );
    } catch {
      setState({ status: "error", message: "附件列表读取失败，请检查网络后重试。" });
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const download = async (item: AttachmentItem) => {
    if (downloadingId || item.expiryStatus === "expired") return;
    setDownloadingId(item.attachmentId);
    setDownloadError(null);
    try {
      const response = await fetch(item.downloadUrl, { cache: "no-store" });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
          code?: string;
        };
        throw new Error(
          payload.message ??
            payload.error ??
            (response.status === 410
              ? "附件已到期，无法下载。"
              : "附件下载失败，请稍后重试。"),
        );
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = item.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setDownloadError(
        error instanceof Error ? error.message : "附件下载失败，请稍后重试。",
      );
    } finally {
      setDownloadingId(null);
    }
  };

  if (state.status === "hidden") return null;

  if (state.status === "loading") {
    return (
      <p className={`text-xs text-slate-400 ${className ?? ""}`} aria-live="polite">
        正在读取附件…
      </p>
    );
  }

  if (state.status === "error") {
    return (
      <div className={`rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 ${className ?? ""}`} role="alert">
        <p>{state.message}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-2 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-semibold text-amber-800"
        >
          重新读取
        </button>
      </div>
    );
  }

  return (
    <section className={className} aria-labelledby="attachment-expiry-title">
      <div className="rounded-[1.75rem] border border-white bg-white/85 p-5 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.4)] backdrop-blur-xl sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="attachment-expiry-title" className="text-base font-semibold">任务附件</h2>
            <p className="mt-1 text-xs leading-6 text-slate-500">
              附件保留 180 天，到期前 7 天会在这里提示；到期后无法下载，任务与评审记录仍保留。请及时下载保存。
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-600">
            共 {state.items.length} 个
          </span>
        </div>

        {downloadError ? (
          <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700" role="alert">
            {downloadError}
          </p>
        ) : null}

        <ul className="mt-3 divide-y divide-slate-100">
          {state.items.map((item) => {
            const expired = item.expiryStatus === "expired";
            return (
              <li key={item.attachmentId} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className={`truncate text-sm font-medium ${expired ? "text-slate-400" : "text-slate-800"}`}>
                    {item.fileName}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {formatSize(item.sizeBytes)} · 上传于 {new Date(item.createdAt).toLocaleDateString("zh-CN")}
                  </p>
                  {item.expiryMessage ? (
                    <p className={`mt-1 text-[11px] leading-5 ${expired ? "text-rose-600" : "text-amber-700"}`}>
                      {item.expiryMessage}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {item.expiryStatus === "expiring_soon" ? (
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-700">
                      即将到期
                    </span>
                  ) : null}
                  {expired ? (
                    <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[10px] font-semibold text-rose-700">
                      已到期
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void download(item)}
                    disabled={expired || downloadingId !== null}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {downloadingId === item.attachmentId
                      ? "下载中…"
                      : expired
                        ? "无法下载"
                        : "下载"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
