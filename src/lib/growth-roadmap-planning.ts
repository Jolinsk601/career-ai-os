import type { AbilityGap, GapLevel, GapPriority } from "@/types/career-analysis";
import type {
  CompetencyDependencyGraph,
  DurationAssessment,
  GrowthRoadmap,
  GrowthRoadmapGenerationOptions,
  GrowthRoadmapInput,
  RoadmapDuration,
  RoadmapStage,
  RoadmapTargetDuration,
  VerificationItem,
} from "@/types/growth-roadmap";
import { DEFAULT_ROADMAP_ADJUSTMENT_POLICY } from "../config/growth-roadmap.js";

export const GAP_DURATION_WEEKS: Readonly<Record<GapLevel, number>> = {
  none: 0,
  small: 1,
  medium: 3,
  large: 6,
};

const PRIORITY_RANK: Readonly<Record<GapPriority, number>> = {
  P0: 0,
  P1: 1,
  P2: 2,
  P3: 3,
};

const GAP_RANK: Readonly<Record<Exclude<GapLevel, "none">, number>> = {
  large: 0,
  medium: 1,
  small: 2,
};

const DEFAULT_NO_TARGET_DURATION_DAYS = 30;

export interface RoadmapGapSplit {
  assessedGaps: AbilityGap[];
  unknownGaps: AbilityGap[];
  verificationItems: VerificationItem[];
}

export interface RoadmapDependencyPlan {
  orderedGaps: AbilityGap[];
  layers: AbilityGap[][];
  criticalPathDays: number;
  unknownPrerequisites: Record<string, string[]>;
  ignoredPrerequisites: string[];
  cycleCompetencyIds: string[];
}

export interface RoadmapPlanningLogger {
  warn(message: string): void;
  error(message: string): void;
}

const defaultLogger: RoadmapPlanningLogger = {
  warn: (message) => console.warn(message),
  error: (message) => console.error(message),
};

function clampPositiveDays(days: number): number {
  return Math.max(1, Math.round(days));
}

export function targetDurationToDays(
  duration: RoadmapTargetDuration,
): number {
  return clampPositiveDays(
    duration.unit === "month" ? duration.value * 30 : duration.value,
  );
}

/** 将问卷中的中文周期或用户自定义周期转换为显式目标；缺失时返回 null。 */
export function parseTargetDuration(
  value: string | null | undefined,
): RoadmapTargetDuration | null {
  if (!value?.trim()) return null;
  const normalized = value.trim().replace(/\s+/g, "");
  if (normalized.includes("半年")) return { value: 6, unit: "month" };
  if (normalized.includes("2年以上")) return { value: 24, unit: "month" };

  const amount = Number(normalized.match(/\d+(?:\.\d+)?/)?.[0]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (normalized.includes("年")) return { value: amount * 12, unit: "month" };
  if (normalized.includes("月")) return { value: amount, unit: "month" };
  return { value: amount, unit: "day" };
}

/** 旧消费者的兼容入口；新 Roadmap 生成不得用它判断“未填写周期”。 */
export function parseTargetDurationDays(value: string | null): number {
  const duration = parseTargetDuration(value);
  return duration
    ? targetDurationToDays(duration)
    : DEFAULT_NO_TARGET_DURATION_DAYS;
}

function compareRoadmapGaps(left: AbilityGap, right: AbilityGap): number {
  const priorityDiff =
    PRIORITY_RANK[left.priority ?? "P3"] -
    PRIORITY_RANK[right.priority ?? "P3"];
  if (priorityDiff !== 0) return priorityDiff;
  return (
    GAP_RANK[left.gapLevel as Exclude<GapLevel, "none">] -
    GAP_RANK[right.gapLevel as Exclude<GapLevel, "none">]
  );
}

export function splitRoadmapGaps(
  gaps: readonly AbilityGap[],
  completedCapabilities: GrowthRoadmapInput["completedCapabilities"] = [],
): RoadmapGapSplit {
  const completedLevelById = new Map(
    completedCapabilities.map((item) => [
      item.competencyId,
      Number(item.level.slice(2)),
    ]),
  );
  const assessedGaps = gaps
    .filter(
      (gap) =>
        gap.assessmentStatus !== "unknown" &&
        gap.gapLevel !== null &&
        gap.gapLevel !== "none" &&
        (completedLevelById.get(gap.competencyId) ?? 0) <
          Number(gap.targetLevel.slice(2)),
    )
    .map((gap, index) => ({ gap, index }))
    .sort((left, right) =>
      compareRoadmapGaps(left.gap, right.gap) || left.index - right.index,
    )
    .map(({ gap }) => gap);
  const unknownGaps = gaps.filter(
    (gap) => gap.assessmentStatus === "unknown",
  );

  return {
    assessedGaps,
    unknownGaps,
    verificationItems: unknownGaps.map((gap) => ({
      competencyId: gap.competencyId,
      competencyName: gap.competencyName,
      targetLevel: gap.targetLevel,
      suggestedAction: `整理${gap.competencyName}相关项目经历、作品或案例，补充可追溯的能力证据。`,
    })),
  };
}

function detectCycleNodes(
  prerequisitesById: ReadonlyMap<string, readonly string[]>,
): Set<string> {
  const color = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const cycleNodes = new Set<string>();

  const visit = (competencyId: string): void => {
    color.set(competencyId, 1);
    stack.push(competencyId);
    for (const prerequisite of prerequisitesById.get(competencyId) ?? []) {
      const prerequisiteColor = color.get(prerequisite) ?? 0;
      if (prerequisiteColor === 0) {
        visit(prerequisite);
      } else if (prerequisiteColor === 1) {
        const cycleStart = stack.lastIndexOf(prerequisite);
        for (const item of stack.slice(Math.max(0, cycleStart))) {
          cycleNodes.add(item);
        }
      }
    }
    stack.pop();
    color.set(competencyId, 2);
  };

  for (const competencyId of prerequisitesById.keys()) {
    if ((color.get(competencyId) ?? 0) === 0) visit(competencyId);
  }
  return cycleNodes;
}

export function planCompetencyDependencies(
  assessedGaps: readonly AbilityGap[],
  unknownGaps: readonly AbilityGap[],
  graph: CompetencyDependencyGraph,
  logger: RoadmapPlanningLogger = defaultLogger,
): RoadmapDependencyPlan {
  const gapById = new Map(
    assessedGaps.map((gap) => [gap.competencyId, gap]),
  );
  const unknownIds = new Set(unknownGaps.map((gap) => gap.competencyId));
  const knownIds = new Set(Object.keys(graph));
  const ignoredPrerequisites: string[] = [];
  const unknownPrerequisites: Record<string, string[]> = {};
  const prerequisitesById = new Map<string, string[]>();

  for (const gap of assessedGaps) {
    const prerequisites: string[] = [];
    for (const prerequisite of graph[gap.competencyId] ?? []) {
      if (!knownIds.has(prerequisite)) {
        const warning = `${gap.competencyId} -> ${prerequisite}`;
        ignoredPrerequisites.push(warning);
        logger.warn(
          `[GrowthRoadmap] 忽略不存在的 prerequisite：${warning}`,
        );
        continue;
      }
      if (unknownIds.has(prerequisite)) {
        (unknownPrerequisites[gap.competencyId] ??= []).push(prerequisite);
        continue;
      }
      if (gapById.has(prerequisite)) prerequisites.push(prerequisite);
    }
    prerequisitesById.set(gap.competencyId, prerequisites);
  }

  const cycleNodes = detectCycleNodes(prerequisitesById);
  if (cycleNodes.size > 0) {
    logger.error(
      `[GrowthRoadmap] 检测到能力依赖环，已将环内能力降级为并行处理：${[
        ...cycleNodes,
      ].join("、")}`,
    );
    for (const [competencyId, prerequisites] of prerequisitesById) {
      prerequisitesById.set(
        competencyId,
        prerequisites.filter(
          (prerequisite) =>
            !(cycleNodes.has(competencyId) && cycleNodes.has(prerequisite)),
        ),
      );
    }
  }

  const remaining = new Set(gapById.keys());
  const layers: AbilityGap[][] = [];
  const orderedGaps: AbilityGap[] = [];
  const longestWeeks = new Map<string, number>();

  while (remaining.size > 0) {
    const ready = assessedGaps
      .filter(
        (gap) =>
          remaining.has(gap.competencyId) &&
          (prerequisitesById.get(gap.competencyId) ?? []).every(
            (prerequisite) => !remaining.has(prerequisite),
          ),
      )
      .sort(compareRoadmapGaps);
    const layer = ready.length > 0
      ? ready
      : assessedGaps.filter((gap) => remaining.has(gap.competencyId));

    for (const gap of layer) {
      const prerequisiteWeeks = Math.max(
        0,
        ...(prerequisitesById.get(gap.competencyId) ?? []).map(
          (prerequisite) => longestWeeks.get(prerequisite) ?? 0,
        ),
      );
      longestWeeks.set(
        gap.competencyId,
        prerequisiteWeeks + GAP_DURATION_WEEKS[gap.gapLevel ?? "none"],
      );
      remaining.delete(gap.competencyId);
      orderedGaps.push(gap);
    }
    layers.push(layer);
  }

  return {
    orderedGaps,
    layers,
    criticalPathDays: Math.max(0, ...longestWeeks.values()) * 7,
    unknownPrerequisites,
    ignoredPrerequisites,
    cycleCompetencyIds: [...cycleNodes],
  };
}

export function assessGrowthDuration(
  userDays: number | null,
  estimatedMinDays: number,
): DurationAssessment {
  const min = Math.max(0, Math.round(estimatedMinDays));
  const max = Math.ceil(min * 1.5);
  const status =
    userDays === null || min === 0
      ? "reasonable"
      : userDays < min * 0.5
        ? "too_short"
        : userDays < min
          ? "aggressive"
          : userDays <= max
            ? "reasonable"
            : userDays <= max * 2
              ? "extended"
              : "too_long";
  const riskMessage =
    userDays === null
      ? `当前没有明确目标周期，系统按能力依赖关键路径估算为 ${min}-${max} 天。`
      : status === "reasonable"
        ? min === 0
          ? "当前没有已确认的能力差距，目标周期用于整理能力证明与岗位表达。"
          : `目标周期 ${userDays} 天可以覆盖当前识别出的核心能力差距。`
        : status === "extended"
          ? `当前目标周期略长于系统建议的 ${min}-${max} 天。建议设置阶段性检查点，避免节奏过慢影响学习效果。`
          : status === "too_long"
            ? `目标周期 ${userDays} 天明显长于系统建议的 ${min}-${max} 天，过长周期可能削弱执行节奏，请确认后继续。`
            : `目标周期 ${userDays} 天短于系统估算的 ${min}-${max} 天；冲刺路线将优先覆盖核心 Gap，无法覆盖完整岗位能力模型。`;

  return { status, estimatedRange: { min, max }, riskMessage };
}

export function resolveRoadmapDuration(
  userDays: number | null,
  assessment: DurationAssessment,
  choice: GrowthRoadmapGenerationOptions["durationChoice"] = "user",
): RoadmapDuration {
  if (userDays === null) {
    return {
      estimatedRange: assessment.estimatedRange,
      selectedDays: Math.max(
        DEFAULT_NO_TARGET_DURATION_DAYS,
        assessment.estimatedRange.min,
      ),
      mode: "standard",
      source: "system_estimate",
    };
  }
  if (
    choice === "estimated" &&
    assessment.status !== "reasonable"
  ) {
    return {
      estimatedRange: assessment.estimatedRange,
      selectedDays: Math.max(1, assessment.estimatedRange.min),
      mode: "standard",
      source: "system_estimate",
    };
  }
  return {
    estimatedRange: assessment.estimatedRange,
    selectedDays: userDays,
    mode:
      assessment.status === "aggressive" ||
      assessment.status === "too_short"
        ? "sprint"
        : "standard",
    source: "user_input",
  };
}

interface RoadmapStageDraft {
  stageId: string;
  title: string;
  objective: string;
  relatedCompetencies: string[];
  competencyNames: string[];
  tasks: string[];
  completionCriteria: string[];
  prerequisiteVerificationNotes: string[];
  weight: number;
}

function mergeLayersToLimit(
  layers: AbilityGap[][],
  maximumLayerCount: number,
): AbilityGap[][] {
  if (layers.length <= maximumLayerCount) return layers;
  const merged = Array.from(
    { length: maximumLayerCount },
    (): AbilityGap[] => [],
  );
  layers.forEach((layer, index) => {
    const target = Math.min(
      maximumLayerCount - 1,
      Math.floor((index * maximumLayerCount) / layers.length),
    );
    merged[target].push(...layer);
  });
  return merged.filter((layer) => layer.length > 0);
}

function buildStageDrafts(
  goalId: string,
  targetRole: string,
  dependencyPlan: RoadmapDependencyPlan,
  allGaps: readonly AbilityGap[],
  selectedDays: number,
): RoadmapStageDraft[] {
  const nameById = new Map(
    allGaps.map((gap) => [gap.competencyId, gap.competencyName]),
  );
  const includeIntegrationStage = selectedDays > 1;
  const maximumLayerCount = Math.max(
    1,
    selectedDays - (includeIntegrationStage ? 1 : 0),
  );
  const layers = mergeLayersToLimit(
    dependencyPlan.layers,
    maximumLayerCount,
  );
  const drafts = layers.map((layer, index): RoadmapStageDraft => {
    const competencyNames = layer.map((gap) => gap.competencyName);
    const unknownPrerequisiteIds = [
      ...new Set(
        layer.flatMap(
          (gap) =>
            dependencyPlan.unknownPrerequisites[gap.competencyId] ?? [],
        ),
      ),
    ];
    const prerequisiteVerificationNotes = unknownPrerequisiteIds.map(
      (competencyId) =>
        `建议先确认${nameById.get(competencyId) ?? competencyId}前置能力的证据情况。`,
    );
    const title =
      competencyNames.length === 1
        ? `${competencyNames[0]}提升`
        : `核心能力提升 ${index + 1}`;
    return {
      stageId: `${goalId}-stage-${index + 1}`,
      title,
      objective: `围绕${competencyNames.join("、")}完成从能力理解到可验证成果的提升。${prerequisiteVerificationNotes.join("")}`,
      relatedCompetencies: layer.map((gap) => gap.competencyId),
      competencyNames,
      tasks: [
        `梳理${competencyNames.join("、")}的岗位要求与当前差距`,
        `完成一项能证明${competencyNames.join("、")}的岗位情境实践`,
        ...prerequisiteVerificationNotes,
      ],
      completionCriteria: [
        `形成至少一项可追溯的${competencyNames.join("、")}能力证据`,
        "能够说明实践过程、关键判断与结果验证方式",
      ],
      prerequisiteVerificationNotes,
      weight: Math.max(
        1,
        ...layer.map((gap) => GAP_DURATION_WEEKS[gap.gapLevel ?? "none"]),
      ),
    };
  });

  if (dependencyPlan.orderedGaps.length === 0) {
    return [{
      stageId: `${goalId}-stage-1`,
      title: "岗位能力证明与准备",
      objective: `整理${targetRole}方向的现有能力证明，并形成可展示的岗位表达。`,
      relatedCompetencies: [],
      competencyNames: [],
      tasks: ["整理已有项目与能力证据", "形成目标岗位能力说明"],
      completionCriteria: ["完成一份可用于岗位沟通的能力证据清单"],
      prerequisiteVerificationNotes: [],
      weight: 1,
    }];
  }

  if (includeIntegrationStage) {
    drafts.push({
      stageId: `${goalId}-stage-${drafts.length + 1}`,
      title: "综合实践与岗位准备",
      objective: `把已补齐能力整合为${targetRole}方向的可展示项目与岗位表达。`,
      relatedCompetencies: dependencyPlan.orderedGaps.map(
        (gap) => gap.competencyId,
      ),
      competencyNames: dependencyPlan.orderedGaps.map(
        (gap) => gap.competencyName,
      ),
      tasks: ["完成一项综合岗位实践", "整理项目复盘与岗位表达材料"],
      completionCriteria: ["完成一项可展示成果", "能够清晰说明能力提升与业务价值"],
      prerequisiteVerificationNotes: [],
      weight: 1.5,
    });
  }
  return drafts;
}

function scheduleStageDrafts(
  drafts: readonly RoadmapStageDraft[],
  selectedDays: number,
): RoadmapStage[] {
  const safeDays = clampPositiveDays(selectedDays);
  const weights = drafts.map((draft) => draft.weight);
  const weightTotal = weights.reduce((total, weight) => total + weight, 0);
  const durations = weights.map((weight) =>
    Math.max(1, Math.floor((safeDays * weight) / weightTotal)),
  );
  let assigned = durations.reduce((total, duration) => total + duration, 0);
  let cursor = 0;
  while (assigned < safeDays) {
    durations[cursor % durations.length] += 1;
    cursor += 1;
    assigned += 1;
  }
  while (assigned > safeDays) {
    const index = durations.findIndex((duration) => duration > 1);
    if (index < 0) break;
    durations[index] -= 1;
    assigned -= 1;
  }

  let startDay = 1;
  return drafts.map((draft, index) => {
    const endDay = Math.min(
      safeDays,
      startDay + durations[index] - 1,
    );
    const milestone = draft.completionCriteria[0] ?? "完成阶段能力验证";
    const stage: RoadmapStage = {
      stageId: draft.stageId,
      title: draft.title,
      duration: { startDay, endDay },
      objective: draft.objective,
      relatedCompetencies: [...draft.relatedCompetencies],
      tasks: [...draft.tasks],
      completionCriteria: [...draft.completionCriteria],
      prerequisiteVerificationNotes: [
        ...draft.prerequisiteVerificationNotes,
      ],
      status: index === 0 ? "active" : "pending",
      stageName: draft.title,
      startDay,
      endDay,
      plannedTaskCount: draft.tasks.length,
      requiredAbilities: [...draft.competencyNames],
      relatedGaps: [...draft.competencyNames],
      milestone,
    };
    startDay = endDay + 1;
    return stage;
  });
}

export function buildDeterministicGrowthRoadmap(
  input: GrowthRoadmapInput,
  options: GrowthRoadmapGenerationOptions = {},
  logger: RoadmapPlanningLogger = defaultLogger,
): GrowthRoadmap {
  const split = splitRoadmapGaps(
    input.gapAnalysis,
    input.completedCapabilities,
  );
  const durationPlan = planCompetencyDependencies(
    split.assessedGaps,
    split.unknownGaps,
    input.competencyDependencyGraph,
    logger,
  );
  const effectiveTargetDuration = options.targetDuration ?? input.targetDuration;
  const userDays = effectiveTargetDuration
    ? targetDurationToDays(effectiveTargetDuration)
    : null;
  const durationAssessment = assessGrowthDuration(
    userDays,
    durationPlan.criticalPathDays,
  );
  const duration = resolveRoadmapDuration(
    userDays,
    durationAssessment,
    options.durationChoice,
  );
  const stageGaps =
    duration.mode === "sprint"
      ? (() => {
          const core = split.assessedGaps.filter(
            (gap) => gap.priority === "P0" || gap.priority === "P1",
          );
          return core.length > 0 ? core : split.assessedGaps.slice(0, 1);
        })()
      : split.assessedGaps;
  const stageDependencyPlan = planCompetencyDependencies(
    stageGaps,
    split.unknownGaps,
    input.competencyDependencyGraph,
    logger,
  );
  const stages = scheduleStageDrafts(
    buildStageDrafts(
      input.goalId,
      input.targetRole.roleName,
      stageDependencyPlan,
      input.gapAnalysis,
      duration.selectedDays,
    ),
    duration.selectedDays,
  ).map((stage) =>
    durationAssessment.status === "extended"
      ? {
          ...stage,
          tasks: [
            ...stage.tasks,
            "阶段完成后检查目标周期与执行节奏，必要时通过成长计划调整流程收紧周期",
          ],
          plannedTaskCount: stage.plannedTaskCount + 1,
        }
      : stage,
  );
  const createdAt = new Date().toISOString();
  const requestedDurationDays = userDays ?? duration.selectedDays;

  return {
    schemaVersion: "v1.2-cycle-management",
    roadmapVersion: 1,
    goalId: input.goalId,
    targetRole: input.targetRole.roleName,
    currentStage: stages[0].stageId,
    duration,
    durationAssessment,
    stages,
    completedStages: [],
    verificationItems: split.verificationItems,
    narrativeSource: "fallback",
    roadmapStatus: options.roadmapStatus ?? "planning",
    completedStageIds: [],
    completedCapabilities: [...(input.completedCapabilities ?? [])],
    adjustmentPolicy: { ...DEFAULT_ROADMAP_ADJUSTMENT_POLICY },
    adjustments: [],
    versionHistory: [],
    statusChangedAt: createdAt,
    completedAt: null,
    completionReason: null,
    currentDay: 1,
    createdAt,
    targetDurationDays: duration.selectedDays,
    requestedDurationDays,
    recommendedDurationDays: duration.estimatedRange.min,
    intensity:
      duration.mode === "sprint" ? "high-intensity" : "standard",
    estimatedDuration: `${duration.selectedDays}天`,
  };
}

export function getRoadmapCurrentDay(roadmap: GrowthRoadmap): number {
  const createdAt = Date.parse(roadmap.createdAt);
  if (!Number.isFinite(createdAt)) return roadmap.currentDay;
  const elapsed = Math.floor((Date.now() - createdAt) / 86_400_000) + 1;
  return Math.min(
    roadmap.duration.selectedDays,
    Math.max(1, elapsed),
  );
}
