import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "职引隐私政策",
  description: "职引如何收集、使用、存储、导出和删除你的个人数据。",
};

const clauses = [
  {
    title: "我们收集的信息",
    body: "为向您提供 AI 产品经理职业发展分析、简历与岗位 JD 能力校准、学习路线规划及 AI 教练对话服务，我们仅收集您主动提供的注册邮箱、职业背景问答、上传或粘贴的简历文本、目标岗位描述（JD）及学习任务复盘记录。",
  },
  {
    title: "信息使用与第三方 AI 服务说明",
    body: "上述数据仅用于生成您的专属学习计划与动态进度调整。在生成分析与点评时，经过脱敏处理的必要上下文将通过加密传输发送至合作大模型接口进行实时推理，我们不会将您的个人简历出售给任何第三方，也不会用于公开模型训练。",
  },
  {
    title: "数据存储、导出与永久删除",
    body: "您的数据安全存储于受保护的云端服务器中。您随时可以在应用内【账号与数据】页面一键导出全部个人数据（JSON 格式），或点击【永久删除账号】彻底清空您的账户及所有关联记录（删除后不可恢复）。",
  },
  {
    title: "联系我们",
    body: "如对隐私保护或数据删除有任何疑问，请通过应用内反馈或开发者支持邮箱联系我们。",
  },
] as const;

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-12 text-slate-950 sm:px-6 sm:py-16">
      <p className="text-sm font-semibold text-slate-500">职引</p>
      <h1
        className="mt-4 font-semibold tracking-tight"
        style={{ fontSize: "clamp(1.75rem, 4vw, 2.5rem)" }}
      >
        职引隐私政策（更新日期：2026年12月）
      </h1>
      <ol className="mt-8 space-y-8">
        {clauses.map((clause, index) => (
          <li key={clause.title} className="text-sm leading-7 text-slate-700 hover:text-slate-950">
            <h2 className="font-semibold text-slate-950">
              {index + 1}. {clause.title}
            </h2>
            <p className="mt-3 text-slate-600">{clause.body}</p>
          </li>
        ))}
      </ol>
      <Link href="/" className="mt-8 inline-flex text-sm font-semibold text-slate-950 underline">
        返回职引
      </Link>
    </main>
  );
}
