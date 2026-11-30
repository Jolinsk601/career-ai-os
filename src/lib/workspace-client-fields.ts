import type { CareerWorkspaceSnapshot } from "@/types/user-data";

/**
 * 客户端保存工作区时去掉服务端权威字段。
 *
 * `reassessment`（含 lastAutoRunStageId / runs）由 GET status、POST reassessment
 * 在服务端写入。客户端 PUT 带上旧值、空值或缺字段，会在后端合并逻辑改回时再次覆盖。
 */
export function workspacePayloadForPut(
  workspace: CareerWorkspaceSnapshot,
): CareerWorkspaceSnapshot {
  const payload: CareerWorkspaceSnapshot = { ...workspace };
  delete payload.reassessment;
  return payload;
}

/** 复评结果指纹：lastResult 或 lastAutoRunAt 变化时需要重拉工作区。 */
export function reassessmentWorkspaceSyncKey(status: {
  lastResult: { runId: string } | null;
  auto: { lastAutoRunAt: string | null };
}): string | null {
  const runId = status.lastResult?.runId ?? "";
  const lastAutoRunAt = status.auto.lastAutoRunAt ?? "";
  if (!runId && !lastAutoRunAt) return null;
  return `${runId}|${lastAutoRunAt}`;
}
