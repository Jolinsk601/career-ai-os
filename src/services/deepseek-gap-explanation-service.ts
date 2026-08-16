import "server-only";

import type { AIProvider } from "@/providers/ai-provider";
import { aiGatewayProvider } from "@/services/ai-gateway";
import type {
  AbilityGap,
  CareerGapExplanation,
} from "@/types/career-analysis";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readText(value: unknown, maxLength = 1_000): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && text.length <= maxLength ? text : null;
}

function parseExplanations(
  value: unknown,
  allowedCompetencyIds: ReadonlySet<string>,
): CareerGapExplanation[] {
  if (!isRecord(value) || !Array.isArray(value.explanations)) {
    throw new Error("Gap Explanation Agent 返回结构无效。");
  }

  const seen = new Set<string>();
  const forbiddenFields = new Set([
    "currentLevel",
    "targetLevel",
    "gapLevel",
    "levelDiff",
    "priority",
    "priorityScore",
    "requirementType",
  ]);
  return value.explanations.flatMap((item) => {
    if (!isRecord(item)) return [];
    if (Object.keys(item).some((key) => forbiddenFields.has(key))) {
      console.warn("[CareerGapExplanation] filtered deterministic field override");
      return [];
    }
    const competencyId = readText(item.competencyId, 100);
    const reasoning = readText(item.reasoning, 160);
    const evidenceSummary = readText(item.evidenceSummary, 100);
    const improvementStrategy = readText(item.improvementStrategy, 120);
    if (
      !competencyId ||
      !allowedCompetencyIds.has(competencyId) ||
      seen.has(competencyId) ||
      !reasoning ||
      !evidenceSummary ||
      !improvementStrategy
    ) {
      console.warn(
        `[CareerGapExplanation] filtered invalid explanation ${JSON.stringify({
          competencyId: competencyId ?? null,
        })}`,
      );
      return [];
    }
    seen.add(competencyId);
    return [{
      competencyId,
      reasoning,
      evidenceSummary,
      improvementStrategy,
    }];
  });
}

export class DeepSeekGapExplanationService {
  constructor(private readonly provider: AIProvider = aiGatewayProvider) {}

  async explain(gaps: readonly AbilityGap[]): Promise<CareerGapExplanation[]> {
    if (gaps.length === 0) return [];
    const allowedCompetencyIds = new Set(
      gaps.map((gap) => gap.competencyId),
    );
    const output = await this.provider.generateJson({
      systemPrompt: [
        "你是 Career OS 的能力差距解释 Agent。确定性算法已经完成所有等级和优先级计算，你只能解释，不能重新计算。",
        "每项只输出 competencyId、reasoning、evidenceSummary、improvementStrategy。",
        "不得输出或修改 currentLevel、targetLevel、gapLevel、levelDiff、priority、priorityScore、requirementType。",
        "只使用输入中的用户证据、JD证据标准和JD判断依据，不得虚构项目、经历、技能或岗位要求。",
        "必须区分能力不足与证据不足。assessmentStatus=unknown 时，只能说明现有证据不足，不能断言用户不会或能力不足。",
        "assessmentStatus=not_capable 表示动态验证已有明确证据证明当前能力不足，应按给定等级解释差距，不得改写成 Unknown，也不得要求重复验证。",
        "reasoning 用不超过120字解释岗位为何要求该能力，以及当前评估结果为何成立。",
        "evidenceSummary 不是简历复述，必须压缩为50-100字，采用“项目/经历：核心动作与能力证明”的格式；只保留一个最有代表性的项目及其关键动作和结果，不得复制完整经历。",
        "improvementStrategy 用不超过100字给出下一步应补的能力证明或能力方向。",
        "assessmentStatus=unknown 时，evidenceSummary 必须说明当前简历或项目材料缺少哪类案例，暂时无法评估；improvementStrategy 只能建议补充验证材料，不能生成学习建议。",
        "使用准确、克制、可追溯的中文。",
        "只输出 JSON：{\"explanations\":[{\"competencyId\":\"\",\"reasoning\":\"\",\"evidenceSummary\":\"\",\"improvementStrategy\":\"\"}]}。",
      ].join("\n"),
      userPrompt: JSON.stringify({
        deterministicGaps: gaps.map((gap) => ({
          competencyId: gap.competencyId,
          competencyName: gap.competencyName,
          requirementType: gap.requirementType,
          currentLevel: gap.currentLevel,
          targetLevel: gap.targetLevel,
          assessmentStatus: gap.assessmentStatus,
          levelDiff: gap.levelDiff,
          gapLevel: gap.gapLevel,
          priorityScore: gap.priorityScore,
          priority: gap.priority,
          userEvidence: gap.evidence,
          userEvidenceText: gap.evidenceText,
          jdEvidenceCriteria: gap.jdEvidenceCriteria,
          jdReasoning: gap.jdReasoning,
        })),
      }),
      temperature: 0.1,
      maxTokens: 2_400,
    });

    return parseExplanations(output, allowedCompetencyIds);
  }
}

export const deepSeekGapExplanationService =
  new DeepSeekGapExplanationService();
