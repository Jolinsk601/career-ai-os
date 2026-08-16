import {
  getCareerCompetencyModel,
  getCompetencies,
} from "@/utils/careerCompetency";
import type {
  Competency,
  CompetencyEvaluation,
  CompetencyEvaluationInput,
  CompetencyLevel,
  CompetencyReasoner,
  ExperienceFact,
} from "@/types/career-competency";
import { reasoningSignalsUnknown } from "@/lib/competency-assessment-status";

const competencyLevels = new Set<CompetencyLevel>([
  "Lv0",
  "Lv1",
  "Lv2",
  "Lv3",
  "Lv4",
]);
const notCapableLevels = new Set(["Lv0", "Lv1", "Lv2"] as const);

function assertEvaluationInput(input: CompetencyEvaluationInput): void {
  if (!input.role.trim()) throw new Error("能力评估缺少目标岗位。");
  if (input.experience.length === 0) throw new Error("能力评估缺少经历事实。");

  const factIds = new Set<string>();
  for (const fact of input.experience) {
    if (!fact.factId.trim() || !fact.statement.trim()) {
      throw new Error("经历事实必须包含 factId 和 statement。");
    }
    if (factIds.has(fact.factId)) {
      throw new Error(`经历事实 factId 重复：${fact.factId}`);
    }
    factIds.add(fact.factId);
  }
}

function assertEvaluationOutput(
  evaluations: CompetencyEvaluation[],
  competencies: Competency[],
  experience: ExperienceFact[],
): void {
  const competencyById = new Map(
    competencies.map((competency) => [competency.competencyId, competency]),
  );
  const factIds = new Set(experience.map((fact) => fact.factId));
  const evaluatedIds = new Set<string>();

  for (const evaluation of evaluations) {
    const competency = competencyById.get(evaluation.competencyId);
    if (!competency) {
      throw new Error(`评估结果包含未请求能力：${evaluation.competencyId}`);
    }
    if (evaluatedIds.has(evaluation.competencyId)) {
      throw new Error(`评估结果包含重复能力：${evaluation.competencyId}`);
    }
    evaluatedIds.add(evaluation.competencyId);

    if (evaluation.competency !== competency.name) {
      throw new Error(`能力 ${evaluation.competencyId} 的名称与模型不一致。`);
    }
    if (
      !Number.isFinite(evaluation.confidence) ||
      evaluation.confidence < 0 ||
      evaluation.confidence > 1
    ) {
      throw new Error(`能力 ${evaluation.competencyId} 的置信度必须在 0 到 1 之间。`);
    }
    if (!evaluation.reasoning.trim()) {
      throw new Error(`能力 ${evaluation.competencyId} 缺少判断依据。`);
    }

    if (evaluation.assessmentStatus === "unknown") {
      if (
        evaluation.level !== null ||
        evaluation.confidence !== 0 ||
        evaluation.evidence.length !== 0 ||
        evaluation.dimensionAssessments.length !== 0
      ) {
        throw new Error(
          `能力 ${evaluation.competencyId} 的 Unknown 评估字段不一致。`,
        );
      }
      continue;
    }

    if (evaluation.assessmentStatus === "not_capable") {
      if (
        !notCapableLevels.has(evaluation.level) ||
        evaluation.confidence <= 0 ||
        evaluation.evidence.length === 0
      ) {
        throw new Error(
          `能力 ${evaluation.competencyId} 的 Not Capable 评估字段不一致。`,
        );
      }
      continue;
    }

    if (!competencyLevels.has(evaluation.level)) {
      throw new Error(`能力 ${evaluation.competencyId} 的等级不符合 Lv0-Lv4。`);
    }
    if (evaluation.evidence.length === 0) {
      throw new Error(`能力 ${evaluation.competencyId} 已评级但缺少能力证据。`);
    }
    if (reasoningSignalsUnknown(evaluation.reasoning)) {
      console.warn(
        `[CompetencyEngine] assessed result contains a cautious reasoning signal; preserving structured result ${JSON.stringify({
          competencyId: evaluation.competencyId,
          evidenceCount: evaluation.evidence.length,
        })}`,
      );
    }

    const dimensionById = new Map(
      competency.evaluationDimensions.map((dimension) => [
        dimension.dimensionId,
        dimension,
      ]),
    );
    const assessedDimensionIds = new Set<string>();

    for (const assessment of evaluation.dimensionAssessments) {
      const dimension = dimensionById.get(assessment.dimensionId);
      if (!dimension) {
        throw new Error(
          `能力 ${evaluation.competencyId} 包含未知评价维度：${assessment.dimensionId}`,
        );
      }
      if (assessedDimensionIds.has(assessment.dimensionId)) {
        throw new Error(
          `能力 ${evaluation.competencyId} 重复评价维度：${assessment.dimensionId}`,
        );
      }
      assessedDimensionIds.add(assessment.dimensionId);

      if (
        assessment.dimensionName !== dimension.name ||
        !competencyLevels.has(assessment.level) ||
        !assessment.reasoning.trim()
      ) {
        throw new Error(
          `能力 ${evaluation.competencyId} 的维度 ${assessment.dimensionId} 评估不完整。`,
        );
      }
      for (const factId of assessment.evidenceFactIds) {
        if (!factIds.has(factId)) {
          throw new Error(`维度判断引用了不存在的经历事实：${factId}`);
        }
      }
    }

    if (assessedDimensionIds.size !== dimensionById.size) {
      throw new Error(`能力 ${evaluation.competencyId} 未覆盖全部评价维度。`);
    }

    for (const evidence of evaluation.evidence) {
      if (!factIds.has(evidence.factId)) {
        throw new Error(`能力证据引用了不存在的经历事实：${evidence.factId}`);
      }
      if (!dimensionById.has(evidence.dimensionId)) {
        throw new Error(
          `能力证据引用了不存在的评价维度：${evidence.dimensionId}`,
        );
      }
    }
  }

  if (evaluatedIds.size !== competencyById.size) {
    const missingIds = competencies
      .map((competency) => competency.competencyId)
      .filter((competencyId) => !evaluatedIds.has(competencyId));
    throw new Error(`评估结果缺少能力：${missingIds.join("、")}`);
  }
}

/**
 * Career Competency Engine 的稳定入口。
 * 本函数只负责模型选择、事实校验和评估范围控制；能力推理由注入的
 * CompetencyReasoner 完成，因此不会把固定规则伪装成 AI 判断。
 */
export async function evaluateCompetency(
  input: CompetencyEvaluationInput,
  reasoner: CompetencyReasoner,
): Promise<CompetencyEvaluation[]> {
  assertEvaluationInput(input);

  const model = getCareerCompetencyModel(input.role);
  if (!model) throw new Error(`暂不支持岗位“${input.role}”的胜任力模型。`);

  const allCompetencies = getCompetencies(model);
  const requestedIds = input.competencyIds
    ? new Set(input.competencyIds)
    : null;
  const competencies = requestedIds
    ? allCompetencies.filter((item) => requestedIds.has(item.competencyId))
    : allCompetencies;

  if (requestedIds && competencies.length !== requestedIds.size) {
    const knownIds = new Set(competencies.map((item) => item.competencyId));
    const unknownIds = [...requestedIds].filter((id) => !knownIds.has(id));
    throw new Error(`模型中不存在能力：${unknownIds.join("、")}`);
  }

  const evaluations = await reasoner.evaluate({
    model,
    experience: input.experience,
    competencies,
  });
  assertEvaluationOutput(evaluations, competencies, input.experience);

  return evaluations;
}
