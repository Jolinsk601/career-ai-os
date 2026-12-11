"use client";

import { createPortal } from "react-dom";
import Link from "next/link";

export function PrivacyConsentDialog({
  onAccept,
}: {
  onAccept(): void;
}) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/45 px-4 py-4 sm:items-center"
      style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-consent-title"
        className="w-full max-w-lg bg-white px-6 py-6 text-slate-950 sm:px-8"
      >
        <h2 id="privacy-consent-title" className="text-xl font-semibold">
          保存学习进度前，请先确认
        </h2>
        <p className="mt-4 text-sm leading-7 text-slate-600">
          定制学习路线需要保存简历与学习进度。你可以随时导出或删除这些数据。
        </p>
        <p className="mt-3 text-sm leading-7">
          <Link href="/privacy" className="font-semibold text-slate-950 underline">
            查看隐私政策
          </Link>
        </p>
        <button
          type="button"
          onClick={onAccept}
          className="mt-6 h-11 w-full bg-slate-950 text-sm font-semibold text-white hover:bg-slate-800 sm:w-auto sm:px-6"
        >
          同意并继续
        </button>
      </section>
    </div>,
    document.body,
  );
}
