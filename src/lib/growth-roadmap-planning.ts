import type {
  GrowthIntensity,
  GrowthRoadmap,
  GrowthRoadmapStage,
} from "@/types/growth-roadmap";

const MIN_DURATION_DAYS = 30;
const MAX_DURATION_DAYS = 730;

function clampDuration(days: number): number {
  return Math.min(MAX_DURATION_DAYS, Math.max(MIN_DURATION_DAYS, Math.round(days)));
}

/** 将问卷中的中文周期或用户自定义周期统一转换为天数。 */
export function parseTargetDurationDays(value: string | null): number {
  if (!value?.trim()) return 90;
  const normalized = value.trim().replace(/\s+/g, "");
  if (normalized.includes("半年")) return 180;
  if (normalized.includes("2年以上")) return 730;

  const amount = Number(normalized.match(/\d+(?:\.\d+)?/)?.[0]);
  if (!Number.isFinite(amount) || amount <= 0) return 90;
  if (normalized.includes("年")) return clampDuration(amount * 365);
  if (normalized.includes("月")) return clampDuration(amount * 30);
  return clampDuration(amount);
}

export function recommendDurationDays(overallGapScore: number): number {
  if (overallGapScore >= 0.68) return 180;
  if (overallGapScore >= 0.42) return 90;
  if (overallGapScore >= 0.2) return 60;
  return 30;
}

export function getDurationAssessment(
  requestedDays: number,
  recommendedDays: number,
): { intensity: GrowthIntensity; text: string } {
  if (requestedDays < recommendedDays) {
    return {
      intensity: "high-intensity",
      text: `结合当前能力差距，建议预留 ${recommendedDays} 天。你选择 ${requestedDays} 天，将按高强度模式规划，并优先完成核心 Gap。`,
    };
  }
  return {
    intensity: "standard",
    text:
      requestedDays === recommendedDays
        ? `当前周期与能力差距匹配，建议按 ${recommendedDays} 天稳步推进。`
        : `当前周期较充分，将在核心能力补齐后安排更多项目实践与成果沉淀。`,
  };
}

/** 按阶段的 Gap 数量与路线位置分配目标周期，确保连续且覆盖全部天数。 */
export function scheduleRoadmapStages(
  stages: Array<Omit<GrowthRoadmapStage, "startDay" | "endDay" | "plannedTaskCount">>,
  totalDays: number,
): GrowthRoadmapStage[] {
  const safeTotalDays = clampDuration(totalDays);
  const weights = stages.map((stage, index) => {
    const baseWeight = [1.05, 1.25, 1.15, 0.8][index] ?? 1;
    return baseWeight + stage.relatedGaps.length * 0.3;
  });
  const weightTotal = weights.reduce((total, weight) => total + weight, 0);
  const rawDurations = weights.map((weight) =>
    Math.max(1, Math.floor((safeTotalDays * weight) / weightTotal)),
  );
  let remainingDays = safeTotalDays - rawDurations.reduce((a, b) => a + b, 0);
  let cursor = 0;
  while (remainingDays > 0) {
    rawDurations[cursor % rawDurations.length] += 1;
    cursor += 1;
    remainingDays -= 1;
  }

  let startDay = 1;
  return stages.map((stage, index) => {
    const duration = rawDurations[index];
    const endDay = startDay + duration - 1;
    const scheduled: GrowthRoadmapStage = {
      ...stage,
      startDay,
      endDay,
      plannedTaskCount: Math.min(12, Math.max(3, Math.ceil(duration / 4))),
    };
    startDay = endDay + 1;
    return scheduled;
  });
}

export function getRoadmapCurrentDay(roadmap: GrowthRoadmap): number {
  const createdAt = Date.parse(roadmap.createdAt);
  if (!Number.isFinite(createdAt)) return roadmap.currentDay;
  const elapsed = Math.floor((Date.now() - createdAt) / 86_400_000) + 1;
  return Math.min(roadmap.targetDurationDays, Math.max(1, elapsed));
}
