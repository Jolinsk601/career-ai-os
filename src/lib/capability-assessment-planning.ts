import type { CapabilityAssessmentInput } from "@/types/capability-assessment";
import type {
  AbilityAssessment,
  Competency,
  VerificationType,
} from "@/types/career-competency";
import type { JDCompetencyRequirement } from "@/types/jd-analysis";

export const VERIFICATION_EFFORT_WEIGHTS: Record<VerificationType, number> = {
  concept: 1,
  evaluation: 2,
  solution_design: 3,
  metric_design: 3,
};

const levelRanks = { Lv0: 0, Lv1: 1, Lv2: 2, Lv3: 3, Lv4: 4 } as const;

export interface CapabilityAssessmentCandidate {
  competency: Competency;
  requirement: JDCompetencyRequirement;
  assessment: AbilityAssessment | undefined;
  /** 本轮实际安排的类型，始终是 competency.verificationTypes 的子集。 */
  verificationTypes: VerificationType[];
}

export interface CapabilityAssessmentSelection {
  selected: CapabilityAssessmentCandidate[];
  deferred: CapabilityAssessmentCandidate[];
  effortUsed: number;
  effortLimit: number;
}

interface VerificationTask {
  competency: Competency;
  requirement: JDCompetencyRequirement;
  assessment: AbilityAssessment | undefined;
  verificationTypes: [VerificationType];
  score: number;
  sourceIndex: number;
  typeIndex: number;
}

/** assessed / not_capable 都代表已完成校准；只有 unknown 或 join miss 可再次验证。 */
export function canVerifyCapability(
  assessment: AbilityAssessment | undefined,
): boolean {
  return !assessment || assessment.assessmentStatus === "unknown";
}

function groupTasks(tasks: VerificationTask[]): CapabilityAssessmentCandidate[] {
  const grouped = new Map<string, CapabilityAssessmentCandidate>();
  for (const task of tasks) {
    const existing = grouped.get(task.competency.competencyId);
    if (existing) {
      existing.verificationTypes.push(task.verificationTypes[0]);
      continue;
    }
    grouped.set(task.competency.competencyId, {
      competency: task.competency,
      requirement: task.requirement,
      assessment: task.assessment,
      verificationTypes: [...task.verificationTypes],
    });
  }
  for (const candidate of grouped.values()) {
    candidate.verificationTypes.sort(
      (left, right) =>
        candidate.competency.verificationTypes.indexOf(left) -
        candidate.competency.verificationTypes.indexOf(right),
    );
  }
  return [...grouped.values()];
}

/**
 * 按 岗位重要度 × 验证价值 / effortWeight 选择验证任务。
 * 验证价值使用岗位要求等级表示；题型只从 competency.verificationTypes 展开。
 */
export function selectCapabilityAssessmentCandidates(
  input: CapabilityAssessmentInput,
  maxEffortPerSession: number,
  onlyCompetencyIds?: readonly string[],
): CapabilityAssessmentSelection {
  const assessmentById = new Map(
    input.currentAbilityAssessment.map((item) => [item.competencyId, item]),
  );
  const competencyById = new Map(
    input.careerModel.competencyDomains
      .flatMap((domain) => domain.competencies)
      .map((item) => [item.competencyId, item]),
  );
  const requestedIds = onlyCompetencyIds ? new Set(onlyCompetencyIds) : null;
  const tasks = input.targetRole.analysis.competencies
    .flatMap((requirement, sourceIndex): VerificationTask[] => {
      const competency = competencyById.get(requirement.competencyId);
      const assessment = assessmentById.get(requirement.competencyId);
      if (
        !competency ||
        !canVerifyCapability(assessment) ||
        (requestedIds && !requestedIds.has(requirement.competencyId))
      ) {
        return [];
      }
      const importanceWeight = requirement.requirementType === "required" ? 4 : 1;
      const verificationValue = Math.max(
        1,
        levelRanks[requirement.requiredLevel],
      );
      return competency.verificationTypes.map((verificationType, typeIndex) => ({
        competency,
        requirement,
        assessment,
        verificationTypes: [verificationType],
        score:
          (importanceWeight * verificationValue) /
          VERIFICATION_EFFORT_WEIGHTS[verificationType],
        sourceIndex,
        typeIndex,
      }));
    })
    .toSorted(
      (left, right) =>
        right.score - left.score ||
        left.sourceIndex - right.sourceIndex ||
        left.typeIndex - right.typeIndex,
    );

  const effortLimit = Math.max(1, Math.round(maxEffortPerSession));
  const selectedTasks: VerificationTask[] = [];
  const deferredTasks: VerificationTask[] = [];
  let effortUsed = 0;
  for (const task of tasks) {
    const effort = VERIFICATION_EFFORT_WEIGHTS[task.verificationTypes[0]];
    if (effortUsed + effort <= effortLimit) {
      selectedTasks.push(task);
      effortUsed += effort;
    } else {
      deferredTasks.push(task);
    }
  }

  return {
    selected: groupTasks(selectedTasks),
    deferred: groupTasks(deferredTasks),
    effortUsed,
    effortLimit,
  };
}
