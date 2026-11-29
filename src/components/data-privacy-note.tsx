"use client";

import { useUser } from "@/contexts/user-context";
import { getDataPrivacyCopy, type DataPrivacyCopy } from "@/lib/data-privacy-copy";

type Placement = keyof DataPrivacyCopy;

/**
 * 数据与隐私告知条：文案统一从 src/lib/data-privacy-copy.ts 取，
 * 按登录身份渲染，页面不再自己写「上传/存储」类句子。
 */
export function DataPrivacyNote({
  placement,
  className,
}: {
  placement: Placement;
  className?: string;
}) {
  const { mode } = useUser();
  const text = getDataPrivacyCopy(mode === "guest" ? "guest" : "user")[placement];
  if (!text) return null;
  return (
    <p className={className ?? "text-xs leading-6 text-slate-500"}>{text}</p>
  );
}
