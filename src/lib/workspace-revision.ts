/**
 * 工作区快照的条件更新规则（多标签页/多设备并发）。
 *
 * 服务端保存的策略是“乐观锁”：客户端带上自己读到的 revision，
 * 只有与库里一致时才允许写入；否则返回 conflict，让客户端先同步，
 * 避免一个旧标签页把别人刚确认的成长路线覆盖回 planning。
 */
export type WorkspaceWriteDecision =
  | { status: "saved"; revision: number }
  | { status: "conflict"; revision: number };

export function resolveWorkspaceWrite(
  currentRevision: number,
  expectedRevision?: number | null,
): WorkspaceWriteDecision {
  const current = Number.isInteger(currentRevision) && currentRevision >= 0
    ? currentRevision
    : 0;
  if (
    expectedRevision === undefined ||
    expectedRevision === null ||
    !Number.isInteger(expectedRevision) ||
    expectedRevision < 0
  ) {
    // 没带版本号（旧客户端）时按无条件写入处理，但仍要递增版本号。
    return { status: "saved", revision: current + 1 };
  }
  if (expectedRevision !== current) {
    return { status: "conflict", revision: current };
  }
  return { status: "saved", revision: current + 1 };
}
