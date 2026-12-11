import type { AbilityTag } from "@/types/ability";
import type {
  AbilityGap,
  CurrentAbility,
  GapLevel,
  GapPriority,
  RequiredCareerAbility,
} from "@/types/career-analysis";
import type { Evidence } from "@/types/career-competency";
import type { CareerGoal } from "@/types/career-goal";
import type { CareerProfileCalibration } from "@/types/career-profile";
import type { TargetRoleProfile } from "@/types/jd-analysis";
import type { UserProfile } from "@/types/user-profile";
import {
  abilityLevelToCompetencyLevel,
  competencyLevelToRank,
} from "@/utils/careerCompetency";

const priorityRanks: Record<GapPriority, number> = {
  P0: 0,
  P1: 1,
  P2: 2,
  P3: 3,
};

const gapLevelRanks: Record<GapLevel, number> = {
  large: 0,
  medium: 1,
  small: 2,
  none: 3,
};

/**
 * 全站匹配度唯一公式：只统计已评估项，当前等级覆盖目标等级的比例。
 * 没有已评估项时返回 null，调用方不要把它显示成默认 0%。
 */
export function calculateRankCoverageScore(
  pairs: ReadonlyArray<{ currentRank: number | null; targetRank: number }>,
): number | null {
  const assessed = pairs.filter(
    (pair) => pair.currentRank !== null && pair.targetRank > 0,
  );
  if (assessed.length === 0) return null;
  const earned = assessed.reduce(
    (total, pair) => total + Math.min(pair.currentRank ?? 0, pair.targetRank),
    0,
  );
  const possible = assessed.reduce((total, pair) => total + pair.targetRank, 0);
  return Number((earned / possible).toFixed(2));
}

/** 简历校准后、JD 尚未拆解时的初始匹配度。目标等级用模型的负责线 Lv3。 */
export function calculateCalibrationMatchScore(
  calibration: Pick<CareerProfileCalibration, "abilityAssessments"> | null | undefined,
): number | null {
  if (!calibration) return null;
  const targetRank = competencyLevelToRank("Lv3");
  return calculateRankCoverageScore(
    calibration.abilityAssessments.flatMap((item) =>
      item.assessmentStatus === "assessed" && item.level
        ? [{ currentRank: competencyLevelToRank(item.level), targetRank }]
        : [],
    ),
  );
}

export interface CareerMatchMetrics {
  currentAbilities: CurrentAbility[];
  requiredAbilities: RequiredCareerAbility[];
  abilityGaps: AbilityGap[];
  priorityOrder: string[];
  /** 仅覆盖 assessed 项，不代表 Offer 概率或市场竞争力。 */
  matchScore: number;
  gapScore: number;
  summary: {
    assessedCount: number;
    totalCount: number;
    coreGapCount: number;
    unknownCount: number;
  };
}

function getGapLevel(levelDiff: number): GapLevel {
  if (levelDiff <= 0) return "none";
  if (levelDiff === 1) return "small";
  if (levelDiff === 2) return "medium";
  return "large";
}

function getGapScore(gapLevel: GapLevel): number {
  if (gapLevel === "large") return 3;
  if (gapLevel === "medium") return 2;
  if (gapLevel === "small") return 1;
  return 0;
}

function getPriority(priorityScore: number): GapPriority {
  if (priorityScore >= 8) return "P0";
  if (priorityScore >= 4) return "P1";
  if (priorityScore >= 2) return "P2";
  return "P3";
}

function truncateSummary(value: string, maxLength = 100): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  const characters = Array.from(normalized);
  return characters.length <= maxLength
    ? normalized
    : `${characters.slice(0, maxLength - 1).join("")}…`;
}

function summarizeEvidence(evidenceText: readonly string[]): string {
  const firstEvidence = evidenceText.find((item) => item.trim());
  if (!firstEvidence) {
    return "当前能力已有等级评估，但可展示的项目或经历证据摘要暂不可用。";
  }

  const normalized = firstEvidence.replace(/\s+/g, " ").trim();
  const traceableEvidence = normalized.match(/^来自(.+?)中的[“\"](.+)[”\"]$/);
  if (traceableEvidence) {
    const [, context, action] = traceableEvidence;
    return truncateSummary(`${context}：${action}`);
  }

  return truncateSummary(
    normalized.replace(/^当前判断参考[：:]\s*/, ""),
  );
}

function buildFallbackExplanation(
  gap: Pick<
    AbilityGap,
    | "assessmentStatus"
    | "competencyName"
    | "currentLevel"
    | "targetLevel"
    | "gapLevel"
    | "evidenceText"
    | "jdEvidenceCriteria"
    | "jdReasoning"
  >,
): Pick<
  AbilityGap,
  "reasoning" | "evidenceSummary" | "improvementStrategy"
> {
  if (gap.assessmentStatus === "unknown") {
    const jdReasoning = truncateSummary(
      gap.jdReasoning || `岗位要求具备${gap.competencyName}`,
    ).replace(/[。；，、\s]+$/g, "");
    return {
      reasoning: `${jdReasoning}；当前缺少对应能力评估结果。`,
      evidenceSummary: `当前简历或项目材料中暂无足够的${gap.competencyName}相关案例，暂无法评估该能力。`,
      improvementStrategy:
        gap.jdEvidenceCriteria.length > 0
          ? `补充能够验证“${truncateSummary(gap.jdEvidenceCriteria[0], 60)}”的项目案例或作品证据。`
          : `补充与“${gap.competencyName}”相关的项目案例、具体动作和效果验证。`,
    };
  }

  return {
    reasoning:
      gap.gapLevel === "none"
        ? `当前评估为 ${gap.currentLevel}，已达到岗位要求 ${gap.targetLevel}。`
        : `当前评估为 ${gap.currentLevel}，岗位要求为 ${gap.targetLevel}，存在可确定的等级差距。`,
    evidenceSummary: summarizeEvidence(gap.evidenceText),
    improvementStrategy:
      gap.gapLevel === "none"
        ? "继续沉淀可展示成果，保持该能力的证据有效性。"
        : gap.jdEvidenceCriteria.length > 0
          ? `优先形成能够满足“${gap.jdEvidenceCriteria[0]}”的能力证明。`
          : `围绕“${gap.competencyName}”补充岗位要求对应的能力证明。`,
  };
}

function indexAbilitiesByCompetencyId(
  abilityTags: readonly AbilityTag[],
): Map<string, AbilityTag> {
  const result = new Map<string, AbilityTag>();
  for (const ability of abilityTags) {
    if (!ability.competencyId) {
      console.warn(
        `[CareerGap] ignored ability without competencyId ${JSON.stringify({
          abilityId: ability.id,
          abilityName: ability.name,
        })}`,
      );
      continue;
    }
    if (result.has(ability.competencyId)) {
      console.warn(
        `[CareerGap] ignored duplicate competencyId ${JSON.stringify({
          competencyId: ability.competencyId,
          abilityId: ability.id,
        })}`,
      );
      continue;
    }
    result.set(ability.competencyId, ability);
  }
  return result;
}

function getAssessmentEvidence(
  competencyId: string,
  calibration?: CareerProfileCalibration | null,
): Evidence[] {
  return (
    calibration?.abilityAssessments.find(
      (assessment) => assessment.competencyId === competencyId,
    )?.evidence ?? []
  );
}

function indexAssessmentsByCompetencyId(
  calibration?: CareerProfileCalibration | null,
) {
  return new Map(
    (calibration?.abilityAssessments ?? []).map((assessment) => [
      assessment.competencyId,
      assessment,
    ]),
  );
}

function sortGaps(gaps: AbilityGap[]): AbilityGap[] {
  return gaps
    .map((gap, index) => ({ gap, index }))
    .toSorted((left, right) => {
      if (left.gap.assessmentStatus !== right.gap.assessmentStatus) {
        if (left.gap.assessmentStatus === "unknown") return 1;
        if (right.gap.assessmentStatus === "unknown") return -1;
      }
      if (left.gap.priority !== right.gap.priority) {
        if (left.gap.priority === null) return 1;
        if (right.gap.priority === null) return -1;
        return priorityRanks[left.gap.priority] - priorityRanks[right.gap.priority];
      }
      if (left.gap.gapLevel !== right.gap.gapLevel) {
        if (left.gap.gapLevel === null) return 1;
        if (right.gap.gapLevel === null) return -1;
        return gapLevelRanks[left.gap.gapLevel] - gapLevelRanks[right.gap.gapLevel];
      }
      return left.index - right.index;
    })
    .map(({ gap }) => gap);
}

/**
 * Career Gap V1 确定性计算。
 * 目标要求只来自当前生效 JD，能力 join 只使用 competencyId。
 */
export function calculateCareerMatchMetrics(
  userProfile: UserProfile,
  _selectedCareerGoal: CareerGoal,
  targetRoleProfile?: TargetRoleProfile | null,
  calibration?: CareerProfileCalibration | null,
): CareerMatchMetrics {
  if (!targetRoleProfile) {
    throw new Error("CAREER_GAP_ACTIVE_JD_REQUIRED");
  }

  const abilityByCompetencyId = indexAbilitiesByCompetencyId(
    userProfile.abilityTags,
  );
  const assessmentByCompetencyId = indexAssessmentsByCompetencyId(calibration);
  const requiredAbilities: RequiredCareerAbility[] =
    targetRoleProfile.analysis.competencies.map((requirement) => ({
      competencyId: requirement.competencyId,
      competencyName: requirement.competencyName,
      abilityName: requirement.competencyName,
      requiredLevel: requirement.requiredLevel,
      requirementType: requirement.requirementType,
      evidenceCriteria: [...requirement.evidenceCriteria],
      reasoning: requirement.reasoning,
    }));
  const abilityGaps = sortGaps(requiredAbilities.map((requirement) => {
    const currentAbility = abilityByCompetencyId.get(requirement.competencyId);
    const currentAssessment = assessmentByCompetencyId.get(
      requirement.competencyId,
    );
    const evidence = getAssessmentEvidence(
      requirement.competencyId,
      calibration,
    );
    const evidenceText =
      currentAbility?.evidence ?? evidence.map((item) => item.statement);

    if (
      currentAssessment?.assessmentStatus === "unknown" ||
      (!currentAbility && !currentAssessment)
    ) {
      const deterministicGap: AbilityGap = {
        competencyId: requirement.competencyId,
        competencyName: requirement.competencyName,
        ability: requirement.competencyName,
        requirementType: requirement.requirementType,
        currentLevel: null,
        targetLevel: requirement.requiredLevel,
        assessmentStatus: "unknown",
        levelDiff: null,
        gapLevel: null,
        priorityScore: null,
        priority: null,
        evidence,
        evidenceText,
        jdEvidenceCriteria: [...requirement.evidenceCriteria],
        jdReasoning: requirement.reasoning,
        reasoning: null,
        evidenceSummary: null,
        improvementStrategy: null,
        explanationSource: "fallback",
      };
      return { ...deterministicGap, ...buildFallbackExplanation(deterministicGap) };
    }

    // 复评只写校准结果（careerProfileCalibration），画像 abilityTags 可能仍是旧等级。
    // 校准比画像新时以校准为准，否则沿用画像，避免旧校准盖掉用户后续更新（BUG-E2E-02）。
    const calibratedLevel =
      currentAssessment?.assessmentStatus === "assessed" ||
      currentAssessment?.assessmentStatus === "not_capable"
        ? currentAssessment.level
        : null;
    const calibrationIsNewer =
      calibratedLevel !== null &&
      (!userProfile.updatedAt ||
        !calibration?.analyzedAt ||
        calibration.analyzedAt >= userProfile.updatedAt);
    const currentLevel = calibrationIsNewer
      ? calibratedLevel
      : currentAbility
        ? abilityLevelToCompetencyLevel(currentAbility.level)
        : calibratedLevel;
    if (currentLevel === null) {
      throw new Error(
        `CAREER_GAP_INVALID_ASSESSMENT:${requirement.competencyId}`,
      );
    }
    const levelDiff =
      competencyLevelToRank(requirement.requiredLevel) -
      competencyLevelToRank(currentLevel);
    const gapLevel = getGapLevel(levelDiff);
    const priorityScore =
      (requirement.requirementType === "required" ? 4 : 1) *
      getGapScore(gapLevel);
    const deterministicGap: AbilityGap = {
      competencyId: requirement.competencyId,
      competencyName: requirement.competencyName,
      ability: requirement.competencyName,
      requirementType: requirement.requirementType,
      currentLevel,
      targetLevel: requirement.requiredLevel,
      assessmentStatus:
        currentAssessment?.assessmentStatus === "not_capable"
          ? "not_capable"
          : "assessed",
      levelDiff,
      gapLevel,
      priorityScore,
      priority: getPriority(priorityScore),
      evidence,
      evidenceText,
      jdEvidenceCriteria: [...requirement.evidenceCriteria],
      jdReasoning: requirement.reasoning,
      reasoning: null,
      evidenceSummary: null,
      improvementStrategy: null,
      explanationSource: "fallback",
    };
    return { ...deterministicGap, ...buildFallbackExplanation(deterministicGap) };
  }));

  const currentAbilities: CurrentAbility[] = abilityGaps.flatMap((gap) => {
    if (gap.currentLevel === null) return [];
    const ability = abilityByCompetencyId.get(gap.competencyId);
    const assessment = assessmentByCompetencyId.get(gap.competencyId);
    return [{
      competencyId: gap.competencyId,
      ability: gap.competencyName,
      currentLevel: gap.currentLevel,
      confidence: ability?.confidence ?? assessment?.confidence ?? 0,
      evidence: gap.evidence,
      evidenceText: gap.evidenceText,
    }];
  });

  const assessedGaps = abilityGaps.filter(
    (gap) => gap.assessmentStatus !== "unknown",
  );
  const matchScore =
    calculateRankCoverageScore(
      assessedGaps.map((gap) => ({
        currentRank:
          gap.currentLevel === null ? null : competencyLevelToRank(gap.currentLevel),
        targetRank: competencyLevelToRank(gap.targetLevel),
      })),
    ) ?? 0;
  const gapScore = Number((1 - matchScore).toFixed(2));
  const summary = {
    assessedCount: assessedGaps.length,
    totalCount: abilityGaps.length,
    coreGapCount: abilityGaps.filter(
      (gap) =>
        (gap.priority === "P0" || gap.priority === "P1") &&
        gap.gapLevel !== "none",
    ).length,
    unknownCount: abilityGaps.filter(
      (gap) => gap.assessmentStatus === "unknown",
    ).length,
  };

  return {
    currentAbilities,
    requiredAbilities,
    abilityGaps,
    priorityOrder: abilityGaps
      .filter((gap) => gap.gapLevel !== null && gap.gapLevel !== "none")
      .map((gap) => gap.competencyName),
    matchScore,
    gapScore,
    summary,
  };
}
