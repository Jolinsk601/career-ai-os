import type {
  CapabilityAssessmentAnswer,
  CapabilityAssessmentEvaluation,
  CapabilityAssessmentQuestionSet,
} from "@/types/capability-assessment";
import type { CareerProfileCalibration } from "@/types/career-profile";
import type { TargetRoleProfile } from "@/types/jd-analysis";

interface CapabilityAssessmentContext {
  targetRole: TargetRoleProfile;
  calibration: CareerProfileCalibration;
}

async function readResponse<T>(response: Response, key: string): Promise<T> {
  const payload = (await response.json()) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(
      typeof payload.message === "string"
        ? payload.message
        : typeof payload.error === "string"
          ? payload.error
          : "能力验证暂时不可用。",
    );
  }
  if (!(key in payload)) throw new Error("能力验证响应不完整。");
  return payload[key] as T;
}

export const httpCapabilityAssessmentService = {
  async generateQuestions(
    context: CapabilityAssessmentContext,
    options?: {
      maxEffortPerSession?: number;
      onlyCompetencyIds?: string[];
    },
  ): Promise<CapabilityAssessmentQuestionSet> {
    const response = await fetch("/api/capability-assessment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "generate",
        targetRole: context.targetRole,
        resumeAnalysis: context.calibration.experienceFacts,
        currentAbilityAssessment: context.calibration.abilityAssessments,
        ...options,
      }),
    });
    return readResponse<CapabilityAssessmentQuestionSet>(response, "questionSet");
  },

  async evaluateAnswers(
    context: CapabilityAssessmentContext,
    questionSet: CapabilityAssessmentQuestionSet,
    answers: CapabilityAssessmentAnswer[],
  ): Promise<CapabilityAssessmentEvaluation> {
    const response = await fetch("/api/capability-assessment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "evaluate",
        targetRole: context.targetRole,
        resumeAnalysis: context.calibration.experienceFacts,
        currentAbilityAssessment: context.calibration.abilityAssessments,
        questionSet,
        answers,
      }),
    });
    return readResponse<CapabilityAssessmentEvaluation>(response, "evaluation");
  },
};
