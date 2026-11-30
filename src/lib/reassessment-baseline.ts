import type { AbilityTag } from "@/types/ability";
import type { AbilityAssessment, CompetencyLevel } from "@/types/career-competency";
import type { CareerProfileCalibration } from "@/types/career-profile";
import type { CareerGoal } from "@/types/career-goal";
import type { GrowthRoadmap } from "@/types/growth-roadmap";
import type { UserProfile } from "@/types/user-profile";
import {
  getCareerCompetencyModel,
  getCompetencies,
} from "@/utils/careerCompetency";

/**
 * 复评基线的“明确等级”定义（用户已确认的产品规则）。
 *
 * 只有下面两种来源的画像等级，才允许自动补成复评基线：
 * 1. `AbilityTag.source === "assessment"`：用户亲自完成能力校准（能力验证问答）得到的等级；
 * 2. `AbilityTag.source === "ai-inferred"` 且带 `competencyId`：已完成的简历分域评估
 *    （Career Competency Engine 从简历经历逐项评估后写回画像的等级）。
 *
 * 以下都不算明确等级，不补基线，返回 needsCalibration：
 * - `self-reported`：问卷里的自述/关键词规则算出的等级（含系统默认 Lv1）；
 * - `ai-inferred` 但没有 `competencyId`：mock 画像分析按关键词猜的等级；
 * - 校准里 `assessmentStatus` 为 `unknown` 或没有该能力的评估记录；
 * - 等级不是 0–4 的合法数字。
 *
 * 补出来的基线带 `baselineSource: "profile_backfill"` 和 `baselineOrigin`，
 * 与用户亲自校准的结果区分；已有 assessed 记录一律不动（幂等）。
 *
 * 背景：真实账号的 4 项能力没有 assessed 校准就进了路线，任务做完后复评
 * 直接判“未校准不能复评”，用户白做（BUG-E2E-04）。
 */
export type BaselineOrigin = "capability_assessment" | "resume_domain_assessment";

export interface BaselineBackfillItem {
  competencyId: string;
  competencyName: string;
  level: CompetencyLevel;
  origin: BaselineOrigin;
  candidateTaskCount: number;
}

export interface NeedsCalibrationItem {
  competencyId: string;
  competencyName: string;
  reason: string;
}

export interface ReassessmentBaselineResult {
  calibration: CareerProfileCalibration | null;
  backfilled: BaselineBackfillItem[];
  needsCalibration: NeedsCalibrationItem[];
  changed: boolean;
}

const VALID_LEVELS: CompetencyLevel[] = ["Lv0", "Lv1", "Lv2", "Lv3", "Lv4"];

export function levelFromAbilityTag(tag: AbilityTag): CompetencyLevel | null {
  if (typeof tag.level !== "number" || !Number.isInteger(tag.level)) return null;
  const level = `Lv${tag.level}` as CompetencyLevel;
  return VALID_LEVELS.includes(level) ? level : null;
}

/** 画像标签是否来自“用户自己的能力评估”或“已完成的简历分域评估”。 */
export function resolveExplicitBaselineOrigin(
  tag: AbilityTag,
): BaselineOrigin | null {
  if (!tag.competencyId) return null;
  if (tag.source === "assessment") return "capability_assessment";
  if (tag.source === "ai-inferred") return "resume_domain_assessment";
  return null;
}

function emptyCalibration(
  profile: UserProfile,
  goal: CareerGoal | null,
  now: string,
): CareerProfileCalibration {
  return {
    calculationVersion: "v1.0-competency-engine",
    profileId: profile.id,
    goalId: goal?.goalId ?? "",
    capabilityAssessmentVersion: 0,
    calibratedProfile: profile,
    currentAbilityTags: [...profile.abilityTags],
    experienceFacts: [],
    abilityAssessments: [],
    strengths: [],
    abilityGaps: [],
    targetMatchScore: 0,
    matchReasons: [],
    source: "text",
    sourceLabel: "画像等级补齐",
    rawResumeText: "",
    resumeSavedAt: now,
    analyzedAt: now,
  };
}

/**
 * 能力中文名：优先已有记录，其次胜任力模型；都没有时用白话兜底，
 * 不把英文编号直接展示给用户（BUG-E2E-07）。
 */
function competencyNameOf(
  competencyId: string,
  tags: readonly AbilityTag[],
  assessments: readonly AbilityAssessment[],
  roleName?: string | null,
): string {
  const direct =
    assessments.find((item) => item.competencyId === competencyId)?.competency ??
    tags.find((tag) => tag.competencyId === competencyId)?.name;
  if (direct) return direct;
  if (roleName) {
    const model = getCareerCompetencyModel(roleName);
    const name = model
      ? getCompetencies(model).find(
          (item) => item.competencyId === competencyId,
        )?.name
      : null;
    if (name) return name;
  }
  return "未命名能力";
}

/**
 * 计算某个范围（默认当前阶段）的复评基线。
 *
 * 纯函数：不读数据库、不写任何东西；调用方决定是否保存。
 */
export function computeReassessmentBaseline(input: {
  profile: UserProfile | null;
  goal: CareerGoal | null;
  calibration: CareerProfileCalibration | null;
  roadmap: GrowthRoadmap | null;
  /** 指定要补齐的能力范围；不传时取路线当前阶段的能力。 */
  competencyIds?: readonly string[];
  /** 已完成任务按能力计数，用于报告“补完就有 N 个任务可当证据”。 */
  tasks?: ReadonlyArray<{ status: string; relatedAbilities: string[] }>;
  now?: string;
}): ReassessmentBaselineResult {
  const now = input.now ?? new Date().toISOString();
  const profile = input.profile;
  if (!profile) {
    return { calibration: input.calibration, backfilled: [], needsCalibration: [], changed: false };
  }
  const roadmap = input.roadmap;
  const stage = roadmap?.stages.find(
    (item) => item.stageId === roadmap.currentStage,
  );
  const competencyIds =
    input.competencyIds ?? stage?.relatedCompetencies ?? [];
  if (competencyIds.length === 0) {
    return { calibration: input.calibration, backfilled: [], needsCalibration: [], changed: false };
  }

  const base =
    input.calibration ?? emptyCalibration(profile, input.goal, now);
  const existing = new Map(
    base.abilityAssessments.map((item) => [item.competencyId, item]),
  );
  const tagsById = new Map(
    profile.abilityTags.flatMap((tag) =>
      tag.competencyId ? [[tag.competencyId, tag] as const] : [],
    ),
  );

  const added: AbilityAssessment[] = [];
  const backfilled: BaselineBackfillItem[] = [];
  const needsCalibration: NeedsCalibrationItem[] = [];

  for (const competencyId of competencyIds) {
    const current = existing.get(competencyId);
    if (current) {
      // 已有明确评估（含用户亲自校准、简历分域评估、之前的补齐）→ 一律不动。
      continue;
    }
    const tag = tagsById.get(competencyId);
    const origin = tag ? resolveExplicitBaselineOrigin(tag) : null;
    const level = tag ? levelFromAbilityTag(tag) : null;
    if (!tag || !origin || !level) {
      needsCalibration.push({
        competencyId,
        competencyName: competencyNameOf(
          competencyId,
          profile.abilityTags,
          base.abilityAssessments,
          input.goal?.roleName,
        ),
        reason:
          tag?.source === "self-reported"
            ? "该能力只有问卷自述等级，不能作为复评基线，请先完成能力校准。"
            : "该能力还没有明确等级，请先完成能力校准。",
      });
      continue;
    }
    const competencyName = competencyNameOf(
      competencyId,
      profile.abilityTags,
      base.abilityAssessments,
      input.goal?.roleName,
    );
    added.push({
      competencyId,
      competency: competencyName,
      assessmentStatus: "assessed",
      level,
      confidence: Math.max(0.4, Math.min(1, tag.confidence || 0.4)),
      reasoning: `由画像等级 ${level} 自动补齐的复评基线（来源：${
        origin === "capability_assessment" ? "能力校准" : "简历分域评估"
      }），不改变用户等级。`,
      dimensionAssessments: [],
      evidence: tag.evidence.map((statement, index) => ({
        factId: `profile-backfill-${competencyId}-${index}`,
        statement,
        source: "resume" as const,
        dimensionId: competencyId,
        strength: "supporting" as const,
      })),
      baselineSource: "profile_backfill",
      baselineOrigin: origin,
    } as AbilityAssessment);
    const candidateTaskCount = (input.tasks ?? []).filter(
      (task) =>
        task.status === "completed" &&
        task.relatedAbilities.some(
          (name) => name.trim() === competencyName.trim(),
        ),
    ).length;
    backfilled.push({ competencyId, competencyName, level, origin, candidateTaskCount });
  }

  if (added.length === 0) {
    return { calibration: base, backfilled, needsCalibration, changed: false };
  }

  return {
    calibration: {
      ...base,
      abilityAssessments: [...base.abilityAssessments, ...added],
      // 补齐后校准比画像新，Gap 才会用基线等级而不是旧画像等级。
      analyzedAt: now,
    },
    backfilled,
    needsCalibration,
    changed: true,
  };
}

/** 给前端/其它路由用的只读视图。 */
export interface ReassessmentReadiness {
  backfilled: BaselineBackfillItem[];
  needsCalibration: NeedsCalibrationItem[];
}

export function toReadiness(result: ReassessmentBaselineResult): ReassessmentReadiness {
  return {
    backfilled: result.backfilled,
    needsCalibration: result.needsCalibration,
  };
}
