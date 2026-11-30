import { buildDeterministicCareerGapAnalysis } from "@/lib/career-gap-deterministic";
import {
  createCareerGapAnalysisContext,
  isCareerGapAnalysisContextEqual,
  rebindCareerGapAnalysisContext,
} from "@/lib/career-gap-context";
import {
  levelRank,
  normalizeReassessmentState,
} from "@/lib/reassessment-policy";
import type { AbilityLevel } from "@/types/ability";
import type { AbilityAssessment } from "@/types/career-competency";
import type { CareerProfileCalibration } from "@/types/career-profile";
import type { UserProfile } from "@/types/user-profile";
import type { CareerWorkspaceSnapshot } from "@/types/user-data";

/**
 * 服务端权威字段的保存合并（BUG-E2E-01）。
 *
 * `PUT /api/user/workspace` 收到的是客户端整份快照，而客户端快照可能早于服务端刚写入的
 * 复评结果（自动复评发生在 GET status 里）。如果不做字段级合并：
 * 1. `reassessment` 被整份覆盖 → `lastAutoRunStageId` 丢失，下次 GET 又自动复评一次；
 * 2. `careerProfileCalibration` 被旧等级覆盖 → 等级回退，或配合 1 连跳等级。
 *
 * 规则（只保护服务端算出来的字段，客户端可写字段一律照收）：
 * - `reassessment`：永远用服务端值；客户端提交的任何值都忽略。
 * - `careerProfileCalibration.abilityAssessments`：同一能力的已评估等级只升不降；
 *   客户端缺失的能力评估用服务端补回。
 * - `userProfile.abilityTags`：按合并后的校准等级抬到不低于校准值（只升不降）。
 * - `careerGapAnalysis`：服务端发生过复评、或本次合并改了等级时，用确定性规则重算。
 */

function isAssessed(
  assessment: AbilityAssessment | null | undefined,
): assessment is AbilityAssessment & { level: NonNullable<AbilityAssessment["level"]> } {
  return (
    assessment?.assessmentStatus === "assessed" ||
    assessment?.assessmentStatus === "not_capable"
  );
}

function maxIso(left: string | null | undefined, right: string | null | undefined): string {
  const values = [left, right].filter((value): value is string => Boolean(value));
  return values.sort().at(-1) ?? "";
}

export interface CalibrationMergeResult {
  calibration: CareerProfileCalibration | null;
  levelChanged: boolean;
}

export function mergeCalibrationLevels(
  previous: CareerProfileCalibration | null,
  incoming: CareerProfileCalibration | null,
): CalibrationMergeResult {
  if (!previous) return { calibration: incoming, levelChanged: false };
  if (!incoming) return { calibration: previous, levelChanged: false };

  const previousById = new Map(
    previous.abilityAssessments.map((assessment) => [
      assessment.competencyId,
      assessment,
    ]),
  );
  const incomingIds = new Set(
    incoming.abilityAssessments.map((assessment) => assessment.competencyId),
  );

  let levelChanged = false;
  const abilityAssessments = incoming.abilityAssessments.map((assessment) => {
    const serverAssessment = previousById.get(assessment.competencyId);
    if (!isAssessed(serverAssessment) || !isAssessed(assessment)) {
      return assessment;
    }
    if (levelRank(serverAssessment.level) > levelRank(assessment.level)) {
      levelChanged = true;
      return serverAssessment;
    }
    return assessment;
  });

  for (const serverAssessment of previous.abilityAssessments) {
    if (incomingIds.has(serverAssessment.competencyId)) continue;
    if (!isAssessed(serverAssessment)) continue;
    abilityAssessments.push(serverAssessment);
    levelChanged = true;
  }

  return {
    calibration: {
      ...incoming,
      abilityAssessments,
      analyzedAt: maxIso(previous.analyzedAt, incoming.analyzedAt),
    },
    levelChanged,
  };
}

/** 画像里的 abilityTags 只升不降，避免页面显示旧等级。 */
export function alignProfileAbilityLevels(
  profile: UserProfile | null,
  calibration: CareerProfileCalibration | null,
): UserProfile | null {
  if (!profile || !calibration) return profile;
  const calibrated = new Map(
    calibration.abilityAssessments
      .filter(isAssessed)
      .map((assessment) => [assessment.competencyId, assessment.level]),
  );
  let changed = false;
  const abilityTags = profile.abilityTags.map((tag) => {
    if (!tag.competencyId) return tag;
    const level = calibrated.get(tag.competencyId);
    if (!level) return tag;
    const rank = levelRank(level);
    if (rank <= tag.level) return tag;
    changed = true;
    return {
      ...tag,
      level: rank as AbilityLevel,
      source: "assessment" as const,
    };
  });
  // updatedAt 保持不变：否则画像会比校准“更新”，Gap 又回到旧等级。
  return changed ? { ...profile, abilityTags } : profile;
}

/** 已评估能力的等级是否完全一致（补基线只加记录、不改等级）。 */
function sameAssessedLevels(
  previous: CareerProfileCalibration | null,
  next: CareerProfileCalibration | null,
): boolean {
  const levels = (calibration: CareerProfileCalibration | null) =>
    new Map(
      (calibration?.abilityAssessments ?? [])
        .filter(isAssessed)
        .map((assessment) => [assessment.competencyId, assessment.level]),
    );
  const left = levels(previous);
  const right = levels(next);
  if (left.size !== right.size) return false;
  for (const [competencyId, level] of left) {
    if (right.get(competencyId) !== level) return false;
  }
  return true;
}

export function mergeServerOwnedWorkspaceFields(
  previous: CareerWorkspaceSnapshot | null,
  incoming: CareerWorkspaceSnapshot,
): CareerWorkspaceSnapshot {
  const state = normalizeReassessmentState(previous?.reassessment);
  const { calibration, levelChanged } = mergeCalibrationLevels(
    previous?.careerProfileCalibration ?? null,
    incoming.careerProfileCalibration ?? null,
  );
  const userProfile = alignProfileAbilityLevels(
    incoming.userProfile,
    calibration,
  );

  let careerGapAnalysis = incoming.careerGapAnalysis ?? null;
  const activeTargetProfile = (incoming.targetRoleProfiles ?? []).find(
    (profile) =>
      profile.isActive &&
      (!incoming.selectedCareerGoal ||
        profile.goalId === incoming.selectedCareerGoal.goalId),
  );
  const serverRanReassessment = state.runs.length > 0;
  const levelsChanged = !sameAssessedLevels(
    previous?.careerProfileCalibration ?? null,
    calibration,
  );
  const gapContextCurrent = Boolean(
    careerGapAnalysis &&
      activeTargetProfile &&
      isCareerGapAnalysisContextEqual(
        careerGapAnalysis.analysisContext,
        createCareerGapAnalysisContext(activeTargetProfile, calibration),
      ),
  );
  // 只有版本引用过期、等级没变（典型：补基线刷新了校准时间）→ 重绑即可，
  // 保留原有数值与解释，不调模型（BUG-E2E-05）。
  let gapRebound = false;
  if (
    careerGapAnalysis &&
    !gapContextCurrent &&
    !levelsChanged &&
    !serverRanReassessment &&
    incoming.selectedCareerGoal &&
    activeTargetProfile
  ) {
    careerGapAnalysis = rebindCareerGapAnalysisContext(
      careerGapAnalysis,
      incoming.selectedCareerGoal.goalId,
      activeTargetProfile,
      calibration,
    );
    gapRebound = true;
  }
  if (
    calibration &&
    userProfile &&
    incoming.selectedCareerGoal &&
    activeTargetProfile &&
    (serverRanReassessment || levelsChanged || (!gapContextCurrent && !gapRebound))
  ) {
    try {
      careerGapAnalysis = buildDeterministicCareerGapAnalysis({
        userProfile,
        selectedCareerGoal: incoming.selectedCareerGoal,
        targetRoleProfile: activeTargetProfile,
        calibration,
      });
    } catch (error) {
      // 重算失败时保留服务端上一次的 Gap，绝不回退到客户端的旧版本。
      console.warn("[Workspace] Gap 重算失败，保留服务端结果", error);
      careerGapAnalysis =
        previous?.careerGapAnalysis ?? incoming.careerGapAnalysis ?? null;
    }
  }

  return {
    ...incoming,
    userProfile,
    careerProfileCalibration: calibration,
    careerGapAnalysis,
    reassessment: state,
  };
}
