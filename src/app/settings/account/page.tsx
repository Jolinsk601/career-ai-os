"use client";

import Link from "next/link";
import { useState } from "react";

import { withRequireAuth } from "@/components/require-auth";
import { useUser } from "@/contexts/user-context";
import { clearPrivacyConsent } from "@/lib/privacy-consent";

function AccountDataPage() {
  const { logout } = useUser();
  const [exportStatus, setExportStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [exportError, setExportError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const downloadExport = async () => {
    if (exportStatus === "loading") return;
    setExportStatus("loading");
    setExportError(null);
    try {
      const response = await fetch("/api/user/export", { cache: "no-store" });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? "导出失败，请稍后重试。");
      }
      const blob = await response.blob();
      const fileName = `zhiyin-export-${new Date().toISOString().slice(0, 10)}.json`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setExportStatus("success");
    } catch (error) {
      setExportStatus("error");
      setExportError(error instanceof Error ? error.message : "导出失败，请稍后重试。");
    }
  };

  const deleteAccount = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch("/api/user/account", { method: "DELETE" });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? "删除账号失败，请稍后重试。");
      }
      clearPrivacyConsent();
      const keys: string[] = [];
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (key?.startsWith("career-ai-os:")) keys.push(key);
      }
      for (const key of keys) window.localStorage.removeItem(key);
      await logout();
    } catch (error) {
      setIsDeleting(false);
      setDeleteError(error instanceof Error ? error.message : "删除账号失败，请稍后重试。");
    }
  };

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 text-slate-950 sm:px-6 sm:py-12">
      <Link href="/" className="text-sm font-semibold text-slate-500 hover:text-slate-950">
        返回职引
      </Link>
      <h1
        className="mt-6 font-semibold tracking-tight"
        style={{ fontSize: "clamp(1.75rem, 4vw, 2.25rem)" }}
      >
        账号与数据
      </h1>
      <p className="mt-4 text-sm leading-7 text-slate-600">
        导出或删除只作用于当前登录账号。导出文件不含密码和 API Key。
      </p>

      <section className="mt-8" aria-labelledby="export-data-title">
        <h2 id="export-data-title" className="text-base font-semibold">
          导出个人数据（JSON）
        </h2>
        <p className="mt-2 text-sm leading-7 text-slate-600">
          包含职业画像、目标岗位、能力结果、成长路线、任务与成长记录、附件清单。
        </p>
        <button
          type="button"
          onClick={() => void downloadExport()}
          disabled={exportStatus === "loading"}
          className="mt-4 inline-flex h-11 items-center bg-slate-950 px-5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {exportStatus === "loading" ? "正在生成导出文件…" : "导出个人数据（JSON）"}
        </button>
        {exportStatus === "success" ? (
          <p className="mt-3 text-sm text-slate-600">导出文件已开始下载。</p>
        ) : null}
        {exportError ? (
          <p className="mt-3 text-sm text-rose-700" role="alert">{exportError}</p>
        ) : null}
      </section>

      <section className="mt-12" aria-labelledby="delete-account-title">
        <h2 id="delete-account-title" className="text-base font-semibold text-rose-800">
          永久删除账号
        </h2>
        <p className="mt-2 text-sm leading-7 text-slate-600">
          会物理删除该用户的数据库记录和上传文件，并退出登录。此操作不可恢复。
        </p>
        {confirmDelete ? (
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void deleteAccount()}
              disabled={isDeleting}
              className="inline-flex h-11 items-center bg-rose-700 px-5 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
            >
              {isDeleting ? "正在删除…" : "确认永久删除"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              disabled={isDeleting}
              className="inline-flex h-11 items-center px-4 text-sm font-semibold text-slate-600 hover:text-slate-950"
            >
              取消
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="mt-4 inline-flex h-11 items-center px-4 text-sm font-semibold text-rose-800 hover:bg-rose-50"
          >
            永久删除账号
          </button>
        )}
        {deleteError ? (
          <p className="mt-3 text-sm text-rose-700" role="alert">{deleteError}</p>
        ) : null}
      </section>
    </main>
  );
}

export default withRequireAuth(AccountDataPage);
