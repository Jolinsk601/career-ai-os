import { redirect } from "next/navigation";

/**
 * 「学习教练 · 知识问答」已合并进「职业教练」，这个地址保留为跳转，避免旧链接失效。
 */
export default function KnowledgeQaPage() {
  redirect("/career-coach");
}
