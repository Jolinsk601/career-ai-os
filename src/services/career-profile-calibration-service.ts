import { createStableId, uniqueStrings } from "@/lib/career-model-utils";
import { calculateCalibrationMatchScore } from "@/lib/career-match-metrics";
import type { AbilityCategory, AbilityLevel, AbilityTag } from "@/types/ability";
import type {
  AbilityAssessment,
  ExperienceFact,
} from "@/types/career-competency";
import type { CareerGoal } from "@/types/career-goal";
import type {
  CareerProfileCalibration,
  ResumeProfileDraft,
} from "@/types/career-profile";
import type { UserProfile } from "@/types/user-profile";

export interface CareerProfileCalibrationService {
  calibrateCareerProfile(
    initialProfile: UserProfile,
    selectedCareerGoal: CareerGoal,
    resume: ResumeProfileDraft,
    file?: File | null,
  ): Promise<CareerProfileCalibration>;
}

const leadershipCompetencies = new Set([
  "project-management",
  "cross-team-collaboration",
]);

function toAbilityLevel(
  level: Exclude<AbilityAssessment["level"], null>,
): AbilityLevel {
  return Number(level.slice(2)) as AbilityLevel;
}

function getAbilityCategory(assessment: AbilityAssessment): AbilityCategory {
  return leadershipCompetencies.has(assessment.competencyId)
    ? "leadership"
    : "domain";
}

function describeEvidence(
  assessment: AbilityAssessment,
  factById: ReadonlyMap<string, ExperienceFact>,
): string[] {
  return uniqueStrings(
    assessment.evidence.map((evidence) => {
      const fact = factById.get(evidence.factId);
      if (!fact) return "";
      const context = fact.project ?? fact.role ?? fact.company ?? "简历经历";
      const reference = fact.sourceReference ?? fact.statement;
      return `来自${context}中的“${reference}”`;
    }),
  );
}

function toAbilityTags(
  assessments: AbilityAssessment[],
  experienceFacts: ExperienceFact[],
): AbilityTag[] {
  const factById = new Map(experienceFacts.map((fact) => [fact.factId, fact]));

  return assessments.flatMap((assessment) =>
    assessment.assessmentStatus === "assessed"
      ? [{
          id: createStableId("ability", assessment.competencyId),
          competencyId: assessment.competencyId,
          name: assessment.competency,
          category: getAbilityCategory(assessment),
          level: toAbilityLevel(assessment.level),
          source: "ai-inferred" as const,
          confidence: assessment.confidence,
          reasoning: assessment.reasoning,
          evidence: describeEvidence(assessment, factById),
        }]
      : [],
  );
}

/**
 * 把 Career Competency Engine 的评估结果写回现有职业画像契约。
 * 本层只做数据映射和下游指标同步，不再根据关键词生成能力等级。
 */
function levelRank(level: AbilityAssessment["level"]): number {
  if (!level) return 0;
  return Number(level.slice(2));
}

/** 一条经历最多支撑 2 项能力；有证据的评估不低于 Lv2；粘贴文本不把已有能力打回更低等级。 */
export function applyResumeAssessmentGuards(
  assessments: AbilityAssessment[],
  previousProfile: UserProfile,
  incremental: boolean,
): AbilityAssessment[] {
  const factUse = new Map<string, number>();
  const ranked = [...assessments].sort((left, right) => {
    const leftDirect = left.evidence.filter((item) => item.strength === "direct").length;
    const rightDirect = right.evidence.filter((item) => item.strength === "direct").length;
    return rightDirect - leftDirect || right.confidence - left.confidence;
  });
  const limited = ranked.map((assessment) => {
    const evidence = assessment.evidence.filter((item) => {
      const used = factUse.get(item.factId) ?? 0;
      if (used >= 2) return false;
      factUse.set(item.factId, used + 1);
      return true;
    });
    if (evidence.length === assessment.evidence.length) return assessment;
    if (evidence.length === 0) {
      return {
        ...assessment,
        assessmentStatus: "unknown",
        level: null,
        confidence: 0,
        evidence: [],
        dimensionAssessments: [],
      } as AbilityAssessment;
    }
    return { ...assessment, evidence };
  });
  const byId = new Map(limited.map((item) => [item.competencyId, item]));
  return assessments.map((original) => {
    let next = byId.get(original.competencyId) ?? original;
    const previous = previousProfile.abilityTags.find(
      (tag) => tag.competencyId === next.competencyId,
    );
    if (incremental && previous && previous.level >= 1) {
      if (
        next.assessmentStatus !== "assessed" ||
        levelRank(next.level) < previous.level
      ) {
        const keptLevel = (
          previous.evidence.length > 0 && previous.level < 2
            ? "Lv2"
            : `Lv${previous.level}`
        ) as Exclude<AbilityAssessment["level"], null>;
        next = {
          ...next,
          assessmentStatus: "assessed",
          level: keptLevel,
          confidence: Math.max(next.confidence, previous.confidence || 0.4),
          reasoning:
            previous.reasoning ||
            next.reasoning ||
            "沿用已有能力记录，本次文本校准没有降低等级。",
        } as AbilityAssessment;
      }
    }
    if (
      next.assessmentStatus === "assessed" &&
      next.evidence.length > 0 &&
      levelRank(next.level) > 0 &&
      levelRank(next.level) < 2
    ) {
      next = { ...next, level: "Lv2" } as AbilityAssessment;
    }
    return next;
  });
}

export function buildCareerProfileCalibration(
  initialProfile: UserProfile,
  selectedCareerGoal: CareerGoal,
  resume: ResumeProfileDraft,
  rawResumeText: string,
  experienceFacts: ExperienceFact[],
  abilityAssessments: AbilityAssessment[],
): CareerProfileCalibration {
  const currentAbilityTags = toAbilityTags(abilityAssessments, experienceFacts);
  const abilityGaps: string[] = [];
  const assessedAbilities = abilityAssessments.filter(
    (assessment) => assessment.assessmentStatus === "assessed",
  );
  const strengths = assessedAbilities
    .filter(
      (assessment) =>
        toAbilityLevel(assessment.level) >= 3,
    )
    .sort(
      (left, right) =>
        toAbilityLevel(right.level) - toAbilityLevel(left.level) ||
        left.competencyId.localeCompare(right.competencyId),
    )
    .slice(0, 8)
    .map((assessment) => assessment.competency);
  const sourceLabel =
    resume.source === "text"
      ? "文本简历"
      : resume.fileName ?? "已上传简历文件";
  const now = new Date().toISOString();
  const averageConfidence =
    assessedAbilities.reduce(
      (total, assessment) => total + assessment.confidence,
      0,
    ) / Math.max(1, assessedAbilities.length);
  const calibratedProfile: UserProfile = {
    ...initialProfile,
    summary: `已通过 Resume Analysis Agent 提取 ${experienceFacts.length} 条经历事实，并依据${selectedCareerGoal.roleName}胜任力模型完成 ${assessedAbilities.length} 项能力评估；${abilityAssessments.length - assessedAbilities.length} 项能力待补充验证。`,
    abilityTags: currentAbilityTags,
    strengths,
    weaknesses:
      abilityGaps.length > 0
        ? abilityGaps.map((ability) => `目标能力“${ability}”仍需提升`)
        : [],
    confidence: Number(averageConfidence.toFixed(2)),
    updatedAt: now,
  };
  const strongestAssessments = assessedAbilities
    .filter((assessment) => assessment.evidence.length > 0)
    .sort(
      (left, right) =>
        toAbilityLevel(right.level) - toAbilityLevel(left.level) ||
        left.competencyId.localeCompare(right.competencyId),
    )
    .slice(0, 2);

  return {
    calculationVersion: "v1.0-competency-engine",
    profileId: initialProfile.id,
    goalId: selectedCareerGoal.goalId,
    capabilityAssessmentVersion: 0,
    calibratedProfile,
    currentAbilityTags,
    experienceFacts,
    abilityAssessments,
    strengths,
    abilityGaps,
    targetMatchScore: calculateCalibrationMatchScore({ abilityAssessments }) ?? 0,
    matchReasons: uniqueStrings([
      ...strongestAssessments.map(
        (assessment) =>
          `${assessment.competency} ${assessment.level}：${assessment.reasoning}`,
      ),
      "能力 Gap 将在目标岗位 JD 分析完成后生成",
    ]).slice(0, 3),
    source: resume.source,
    sourceLabel,
    rawResumeText,
    resumeSavedAt: resume.savedAt,
    analyzedAt: now,
  };
}
