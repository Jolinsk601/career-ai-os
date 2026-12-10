import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "隐私政策 · 职引",
  description: "职引如何保存、导出和删除你的简历与学习进度。",
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-12 text-slate-950 sm:px-6 sm:py-16">
      <p className="text-sm font-semibold text-slate-500">职引</p>
      <h1
        className="mt-4 font-semibold tracking-tight"
        style={{ fontSize: "clamp(1.75rem, 4vw, 2.5rem)" }}
      >
        隐私政策
      </h1>
      <p className="mt-6 text-sm leading-7 text-slate-600">
        职引 - AI产品经理成长教练会在你同意后保存简历文本、目标岗位 JD 和学习进度，用来生成专属学习路线和职业教练上下文。
      </p>
      <ul className="mt-6 space-y-3 text-sm leading-7 text-slate-700">
        <li className="hover:text-slate-950">你可以在账号与数据页导出个人数据（JSON）。</li>
        <li className="hover:text-slate-950">你可以永久删除账号。删除后，该账号的数据库记录和上传文件会被物理清除。</li>
        <li className="hover:text-slate-950">未同意前，不会因为日常浏览反复弹出授权。</li>
      </ul>
      <Link href="/" className="mt-8 inline-flex text-sm font-semibold text-slate-950 underline">
        返回职引
      </Link>
    </main>
  );
}
