import type { GrowthRoadmap } from "@/types/growth-roadmap";

const EXECUTED_STATUSES: ReadonlySet<GrowthRoadmap["roadmapStatus"]> = new Set([
  "executing",
  "adjusting",
  "completed",
]);

/**
 * 简历/Gap 重新同步时决定路线去向。
 *
 * 产品规则：路线一旦经用户确认进入执行，任何自动重算都不能把它退回 planning，
 * 也不能悄悄替换阶段。要改阶段只能走“调整成长计划”并由用户确认。
 */
export function resolveSynchronizedRoadmap(
  previous: GrowthRoadmap | null | undefined,
  candidate: GrowthRoadmap,
): { roadmap: GrowthRoadmap; preservedStatus: boolean } {
  if (!previous) return { roadmap: candidate, preservedStatus: false };
  if (previous.goalId !== candidate.goalId) {
    return { roadmap: candidate, preservedStatus: false };
  }
  if (!EXECUTED_STATUSES.has(previous.roadmapStatus)) {
    return { roadmap: candidate, preservedStatus: false };
  }
  return { roadmap: previous, preservedStatus: true };
}

/** 只读路线（completed）在执行期不可被自动重算覆盖。 */
export function isRoadmapImmutableToAutoRegeneration(
  roadmap: GrowthRoadmap | null | undefined,
): boolean {
  return Boolean(roadmap && EXECUTED_STATUSES.has(roadmap.roadmapStatus));
}
