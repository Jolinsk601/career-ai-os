import { createStableId, uniqueStrings } from "@/lib/career-model-utils";
import type { AbilityCategory, AbilityLevel, AbilityTag } from "@/types/ability";
import type {
  CapabilityAssessmentAnswer,
  CapabilityAssessmentEvaluation,
  CapabilityAssessmentQuestionSet,
} from "@/types/capability-assessment";
import type {
  AbilityAssessment,
  CompetencyAssessmentLevel,
  ExperienceFact,
} from "@/types/career-competency";
import type { CareerProfileCalibration } from "@/types/career-profile";
import {
  getCareerCompetencyModel,
  getCareerCompetencyModelByCompetencyIds,
  getCompetencies,
} from "@/utils/careerCompetency";

const leadershipCompetencies = new Set([
  "project-management",
  "cross-team-collaboration",
]);

function getAbilityCategory(competencyId: string): AbilityCategory {
  return leadershipCompetencies.has(competencyId) ? "leadership" : "domain";
}

function toAssessmentLevel(level: number): CompetencyAssessmentLevel {
  return `Lv${level}` as CompetencyAssessmentLevel;
}

function buildAnswerStatement(
  questionSet: CapabilityAssessmentQuestionSet,
  answer: CapabilityAssessmentAnswer,
): string {
  const question = questionSet.questions.find(
    (item) => item.questionId === answer.questionId,
  );
  if (!question) return "";
  return question.verificationTypes
    .map((type) => {
      const response = answer.responses[type];
      const option = question.prompts[type]?.options?.find(
        (item) => item.optionId === response?.optionId,
      );
      return [
        `${type}：${option ? `选择“${option.label}”` : "开放回答"}`,
        response?.content.trim() ? `“${response.content.trim()}”` : "",
      ]
        .filter(Boolean)
        .join("；");
    })
    .join("\n");
}

/**
 * 将动态验证结果回写到原 CareerProfileCalibration。
 * 合并只使用 competencyId，回答被保存为 interview 来源事实，保证证据可追溯。
 */
export function applyCapabilityAssessmentEvaluation(
  calibration: CareerProfileCalibration,
  targetRoleName: string,
  questionSet: CapabilityAssessmentQuestionSet,
  answers: CapabilityAssessmentAnswer[],
  evaluation: CapabilityAssessmentEvaluation,
): CareerProfileCalibration {
  if (evaluation.sessionId !== questionSet.sessionId) {
    throw new Error("能力验证会话不匹配。");
  }
  const model =
    getCareerCompetencyModel(targetRoleName) ??
    getCareerCompetencyModelByCompetencyIds(
      questionSet.questions.map((item) => item.competencyId),
    );
  if (!model) throw new Error(`暂不支持岗位“${targetRoleName}”的能力验证。`);
  const competencyById = new Map(
    getCompetencies(model).map((competency) => [
      competency.competencyId,
      competency,
    ]),
  );
  const answerByCompetencyId = new Map(
    answers.map((answer) => [answer.competencyId, answer]),
  );
  const facts: ExperienceFact[] = [];
  const assessmentById = new Map(
    calibration.abilityAssessments.map((assessment) => [
      assessment.competencyId,
      assessment,
    ]),
  );

  for (const result of evaluation.results) {
    const competency = competencyById.get(result.competencyId);
    const answer = answerByCompetencyId.get(result.competencyId);
    if (!competency || !answer) {
      throw new Error(`无法回写能力验证结果：${result.competencyId}`);
    }
    const statement = buildAnswerStatement(questionSet, answer);
    const factId = `capability-${questionSet.sessionId}-${result.competencyId}`;
    if (statement) {
      const fact: ExperienceFact = {
        factId,
        company: null,
        role: targetRoleName,
        project: `能力验证：${competency.name}`,
        action: [statement],
        result: [],
        skills: [competency.name],
        statement,
        source: "interview",
        sourceReference: statement,
      };
      facts.push(fact);
    }

    if (result.assessmentStatus === "unknown" || result.level === null) {
      assessmentById.set(result.competencyId, {
        competencyId: result.competencyId,
        competency: competency.name,
        assessmentStatus: "unknown",
        level: null,
        confidence: 0,
        reasoning: result.reasoning,
        dimensionAssessments: [],
        evidence: [],
      });
      continue;
    }

    const level = toAssessmentLevel(result.level);
    const dimensionNameById = new Map(
      competency.evaluationDimensions.map((dimension) => [
        dimension.dimensionId,
        dimension.name,
      ]),
    );
    const mappedAssessment: AbilityAssessment = {
      competencyId: result.competencyId,
      competency: competency.name,
      assessmentStatus: result.assessmentStatus,
      level: level as never,
      confidence: result.confidence,
      reasoning: result.reasoning,
      dimensionAssessments: result.dimensionAssessments.map((dimension) => ({
        dimensionId: dimension.dimensionId,
        dimensionName:
          dimensionNameById.get(dimension.dimensionId) ?? dimension.dimensionId,
        level: toAssessmentLevel(dimension.level),
        reasoning: dimension.reasoning,
        evidenceFactIds: [factId],
      })),
      evidence: result.evidence.map((item) => ({
        factId,
        statement,
        source: "interview",
        sourceReference: statement,
        dimensionId: item.dimensionId,
        strength: item.strength,
      })),
    } as AbilityAssessment;
    assessmentById.set(result.competencyId, mappedAssessment);
  }

  const abilityByCompetencyId = new Map(
    calibration.currentAbilityTags.flatMap((ability) =>
      ability.competencyId ? [[ability.competencyId, ability] as const] : [],
    ),
  );
  for (const result of evaluation.results) {
    if (
      result.assessmentStatus === "unknown" ||
      result.level === null ||
      result.level === 0
    ) {
      abilityByCompetencyId.delete(result.competencyId);
      continue;
    }
    const level = result.level as AbilityLevel;
    const tag: AbilityTag = {
      id: createStableId("ability", result.competencyId),
      competencyId: result.competencyId,
      name: result.competencyName,
      category: getAbilityCategory(result.competencyId),
      level,
      source: "assessment",
      confidence: result.confidence,
      reasoning: result.reasoning,
      evidence: result.evidence.map((item) => item.statement),
    };
    abilityByCompetencyId.set(result.competencyId, tag);
  }

  const abilityAssessments = [...assessmentById.values()];
  const currentAbilityTags = [...abilityByCompetencyId.values()];
  const assessedAbilities = abilityAssessments.filter(
    (item) => item.assessmentStatus !== "unknown",
  );
  const strengths = assessedAbilities
    .filter(
      (item) => item.assessmentStatus === "assessed" && Number(item.level.slice(2)) >= 3,
    )
    .map((item) => item.competency)
    .slice(0, 8);
  const averageConfidence =
    assessedAbilities.reduce((sum, item) => sum + item.confidence, 0) /
    Math.max(1, assessedAbilities.length);
  const unknownCount = abilityAssessments.filter(
    (item) => item.assessmentStatus === "unknown",
  ).length;
  const now = evaluation.evaluatedAt;

  return {
    ...calibration,
    capabilityAssessmentVersion:
      (calibration.capabilityAssessmentVersion ?? 0) + 1,
    experienceFacts: [...calibration.experienceFacts, ...facts],
    abilityAssessments,
    currentAbilityTags,
    strengths,
    calibratedProfile: {
      ...calibration.calibratedProfile,
      summary: `已结合简历与动态能力验证完成 ${assessedAbilities.length} 项能力校准；${unknownCount} 项能力仍待补充验证。`,
      abilityTags: currentAbilityTags,
      strengths,
      confidence: Number(averageConfidence.toFixed(2)),
      updatedAt: now,
    },
    matchReasons: uniqueStrings([
      ...calibration.matchReasons,
      ...evaluation.results
        .filter((item) => item.assessmentStatus !== "unknown")
        .map((item) => `${item.competencyName}：${item.reasoning}`),
    ]).slice(-3),
    analyzedAt: now,
  };
}
