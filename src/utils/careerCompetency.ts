import { rawCareerModels } from "@/data/career-models";
import type { AbilityLevel } from "@/types/ability";
import type {
  CareerModel,
  Competency,
  CompetencyAssessmentLevel,
  CompetencyLevel,
  EvaluationDimension,
  VerificationType,
} from "@/types/career-competency";

const competencyLevels: readonly CompetencyLevel[] = [
  "Lv0",
  "Lv1",
  "Lv2",
  "Lv3",
  "Lv4",
];

const competencyLevelRanks: Record<CompetencyLevel, number> = {
  Lv0: 0,
  Lv1: 1,
  Lv2: 2,
  Lv3: 3,
  Lv4: 4,
};

const competencyAssessmentLevelRanks: Record<CompetencyAssessmentLevel, number> =
  competencyLevelRanks;

const verificationTypes = new Set<VerificationType>([
  "concept",
  "solution_design",
  "evaluation",
  "metric_design",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasLevelAnchors(value: unknown): boolean {
  return (
    isRecord(value) &&
    competencyLevels.every(
      (level) => typeof value[level] === "string" && value[level].length > 0,
    )
  );
}

function isEvaluationDimension(value: unknown): value is EvaluationDimension {
  return (
    isRecord(value) &&
    typeof value.dimensionId === "string" &&
    typeof value.name === "string" &&
    typeof value.description === "string" &&
    hasLevelAnchors(value.levels)
  );
}

function isCompetency(value: unknown): value is Competency {
  const modelVerificationTypes =
    isRecord(value) && Array.isArray(value.verificationTypes)
      ? value.verificationTypes
      : null;
  const evaluationCriteria =
    isRecord(value) && isRecord(value.evaluationCriteria)
      ? value.evaluationCriteria
      : null;
  return (
    isRecord(value) &&
    typeof value.competencyId === "string" &&
    typeof value.name === "string" &&
    typeof value.description === "string" &&
    (value.prerequisites === undefined ||
      (Array.isArray(value.prerequisites) &&
        value.prerequisites.every((item) => typeof item === "string"))) &&
    Boolean(modelVerificationTypes?.length) &&
    modelVerificationTypes!.every(
      (item) =>
        typeof item === "string" &&
        verificationTypes.has(item as VerificationType),
    ) &&
    new Set(modelVerificationTypes).size === modelVerificationTypes!.length &&
    Boolean(evaluationCriteria) &&
    modelVerificationTypes!.every((item) => {
      const criteria = evaluationCriteria![item];
      return (
        Array.isArray(criteria) &&
        criteria.length > 0 &&
        criteria.every(
          (criterion) => typeof criterion === "string" && criterion.length > 0,
        )
      );
    }) &&
    Array.isArray(value.evaluationDimensions) &&
    value.evaluationDimensions.length > 0 &&
    value.evaluationDimensions.every(isEvaluationDimension) &&
    Array.isArray(value.evidenceExamples) &&
    value.evidenceExamples.every((item) => typeof item === "string")
  );
}

function assertCareerModel(value: unknown): asserts value is CareerModel {
  const levelFramework =
    isRecord(value) && isRecord(value.levelFramework)
      ? value.levelFramework
      : null;

  if (
    !isRecord(value) ||
    typeof value.modelId !== "string" ||
    typeof value.version !== "string" ||
    typeof value.role !== "string" ||
    !Array.isArray(value.roleAliases) ||
    !value.roleAliases.every((alias) => typeof alias === "string") ||
    !levelFramework ||
    !competencyLevels.every((level) => {
      const definition = levelFramework[level];
      return (
        isRecord(definition) &&
        typeof definition.name === "string" &&
        typeof definition.definition === "string"
      );
    }) ||
    !isRecord(value.assessmentGuidance) ||
    typeof value.assessmentGuidance.evidenceRule !== "string" ||
    typeof value.assessmentGuidance.levelDecisionRule !== "string" ||
    typeof value.assessmentGuidance.confidenceRule !== "string" ||
    !Array.isArray(value.competencyDomains) ||
    !value.competencyDomains.every(
      (domain) =>
        isRecord(domain) &&
        typeof domain.domainId === "string" &&
        typeof domain.name === "string" &&
        typeof domain.description === "string" &&
        Array.isArray(domain.competencies) &&
        domain.competencies.every(isCompetency),
    )
  ) {
    throw new Error("职业胜任力模型数据不符合 CareerModel 结构。");
  }
}

const rawModels: readonly unknown[] = rawCareerModels;
const careerModels = rawModels.map((model) => {
  assertCareerModel(model);
  return model;
});

function normalizeRole(role: string): string {
  return role.trim().toLocaleLowerCase().replace(/[\s_-]+/g, "");
}

const modelByRole = new Map<string, CareerModel>();

for (const model of careerModels) {
  for (const role of [model.role, ...model.roleAliases]) {
    modelByRole.set(normalizeRole(role), model);
  }
}

const modelById = new Map<string, CareerModel>();

for (const model of careerModels) {
  modelById.set(model.modelId, model);
}

/** 按岗位名称或明确别名读取模型；不会进行模糊关键词匹配。 */
export function getCareerCompetencyModel(role: string): CareerModel | null {
  return modelByRole.get(normalizeRole(role)) ?? null;
}

/** 按 Career Model 的 modelId 精确读取模型；不做名称或别名匹配。 */
export function getCareerCompetencyModelById(modelId: string): CareerModel | null {
  return modelById.get(modelId) ?? null;
}

/**
 * 解析目标岗位对应的职业胜任力模型。
 * 背景：onboarding 展示给用户的岗位名称（如“AI产品负责人”）与已注册胜任力模型的
 * role/roleAliases（如“AI产品经理”）是两套独立维护的数据源，字面不保证一致。
 * 优先用目标关联的稳定内部 ID（templateGoalId，其次 goalId）按 modelId 精确匹配，
 * 找不到再退回原有的岗位名称匹配，兼容用户手动输入/自定义的岗位名场景。
 */
export function resolveCareerCompetencyModel(target: {
  roleName: string;
  templateGoalId?: string | null;
  goalId?: string | null;
}): CareerModel | null {
  if (target.templateGoalId) {
    const byTemplate = getCareerCompetencyModelById(target.templateGoalId);
    if (byTemplate) return byTemplate;
  }
  if (target.goalId) {
    const byGoal = getCareerCompetencyModelById(target.goalId);
    if (byGoal) return byGoal;
  }
  return getCareerCompetencyModel(target.roleName);
}

/** 当前已注册、有完整能力模型的岗位名称列表。 */
export function listSupportedRoleNames(): readonly string[] {
  return careerModels.map((model) => model.role);
}

/** 用已经通过 JD Agent 校验的稳定 competencyId 反查其唯一能力模型。 */
export function getCareerCompetencyModelByCompetencyIds(
  competencyIds: readonly string[],
): CareerModel | null {
  if (competencyIds.length === 0) return null;
  const requested = new Set(competencyIds);
  const matches = careerModels.filter((model) => {
    const modelIds = new Set(
      getCompetencies(model).map((competency) => competency.competencyId),
    );
    return [...requested].every((competencyId) => modelIds.has(competencyId));
  });
  return matches.length === 1 ? matches[0] : null;
}

export function getCompetencies(model: CareerModel): Competency[] {
  return model.competencyDomains.flatMap((domain) => domain.competencies);
}

export function getCompetencyById(
  model: CareerModel,
  competencyId: string,
): Competency | null {
  return (
    getCompetencies(model).find(
      (competency) => competency.competencyId === competencyId,
    ) ?? null
  );
}

/** 从唯一 Career Competency Model 构建 Roadmap 使用的依赖图。 */
export function getCompetencyDependencyGraph(
  model: CareerModel,
): Record<string, string[]> {
  return Object.fromEntries(
    getCompetencies(model).map((competency) => [
      competency.competencyId,
      [...(competency.prerequisites ?? [])],
    ]),
  );
}

/** Career Competency Engine 唯一等级顺序转换，供确定性计算复用。 */
export function competencyLevelToRank(level: CompetencyAssessmentLevel): number {
  return competencyAssessmentLevelRanks[level];
}

export function abilityLevelToCompetencyLevel(
  level: AbilityLevel,
): CompetencyAssessmentLevel {
  return `Lv${level}` as CompetencyAssessmentLevel;
}
