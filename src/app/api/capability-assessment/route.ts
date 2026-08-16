import { CAPABILITY_ASSESSMENT_CONFIG } from "@/config/capability-assessment";
import { capabilityAssessmentAgent } from "@/services/capability-assessment-service";
import { aiGateway } from "@/services/ai-gateway";
import { AIUsageError } from "@/services/ai-usage-service";
import { resolveAIUsagePrincipal } from "@/services/ai-usage-identity";
import type {
  CapabilityAssessmentAnswer,
  CapabilityAssessmentQuestionSet,
} from "@/types/capability-assessment";
import type { AbilityAssessment, ExperienceFact } from "@/types/career-competency";
import type { TargetRoleProfile } from "@/types/jd-analysis";
import {
  getCareerCompetencyModel,
  getCareerCompetencyModelByCompetencyIds,
} from "@/utils/careerCompetency";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseBaseInput(value: Record<string, unknown>) {
  const targetRole = value.targetRole as TargetRoleProfile | undefined;
  const resumeAnalysis = value.resumeAnalysis as ExperienceFact[] | undefined;
  const currentAbilityAssessment = value.currentAbilityAssessment as
    | AbilityAssessment[]
    | undefined;
  if (
    !targetRole ||
    typeof targetRole.id !== "string" ||
    typeof targetRole.targetRoleName !== "string" ||
    !Array.isArray(targetRole.analysis?.competencies) ||
    !Array.isArray(resumeAnalysis) ||
    !Array.isArray(currentAbilityAssessment)
  ) {
    throw new Error("能力验证输入不完整。");
  }
  const careerModel =
    getCareerCompetencyModel(targetRole.targetRoleName) ??
    getCareerCompetencyModelByCompetencyIds(
      targetRole.analysis.competencies.map((item) => item.competencyId),
    );
  if (!careerModel) {
    throw new Error(`暂不支持岗位“${targetRole.targetRoleName}”的能力验证。`);
  }
  return {
    targetRole,
    careerModel,
    resumeAnalysis,
    currentAbilityAssessment,
  };
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = (await request.json()) as unknown;
  } catch {
    return Response.json({ error: "请求体必须是有效 JSON。" }, { status: 400 });
  }
  if (!isRecord(body) || (body.action !== "generate" && body.action !== "evaluate")) {
    return Response.json({ error: "能力验证操作无效。" }, { status: 400 });
  }

  try {
    const assessmentInput = parseBaseInput(body);
    const principal = await resolveAIUsagePrincipal();
    if (body.action === "generate") {
      const onlyCompetencyIds = Array.isArray(body.onlyCompetencyIds)
        ? body.onlyCompetencyIds.filter(
            (item): item is string => typeof item === "string",
          )
        : undefined;
      const requestedMax = Number(body.maxEffortPerSession);
      const maxEffortPerSession = Number.isInteger(requestedMax)
        ? Math.max(1, Math.min(20, requestedMax))
        : CAPABILITY_ASSESSMENT_CONFIG.maxEffortPerSession;
      const questionSet = await aiGateway.execute(
        principal,
        "capability_assessment",
        () =>
          capabilityAssessmentAgent.generateQuestions(
            assessmentInput,
            { maxEffortPerSession },
            onlyCompetencyIds,
          ),
      );
      return Response.json({ questionSet });
    }

    const questionSet = body.questionSet as
      | CapabilityAssessmentQuestionSet
      | undefined;
    const answers = body.answers as CapabilityAssessmentAnswer[] | undefined;
    if (
      !questionSet ||
      typeof questionSet.sessionId !== "string" ||
      questionSet.targetRoleProfileId !== assessmentInput.targetRole.id ||
      !Array.isArray(questionSet.questions) ||
      !Array.isArray(answers)
    ) {
      return Response.json({ error: "能力验证答案结构无效。" }, { status: 400 });
    }
    const evaluation = await aiGateway.execute(
      principal,
      "capability_assessment",
      () =>
        capabilityAssessmentAgent.evaluateAnswers({
          assessmentInput,
          questionSet,
          answers,
        }),
    );
    return Response.json({ evaluation });
  } catch (error) {
    if (error instanceof AIUsageError) {
      return Response.json(
        { success: false, error: error.code, message: error.message },
        { status: 429 },
      );
    }
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : "能力验证暂时不可用。",
      },
      { status: 422 },
    );
  }
}
