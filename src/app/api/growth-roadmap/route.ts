import { requireCurrentUser } from "@/lib/auth";
import { parseGrowthRoadmapGenerationRequest } from "@/lib/growth-roadmap-contract";
import { aiGateway } from "@/services/ai-gateway";
import { resolveAIUsagePrincipal } from "@/services/ai-usage-identity";
import { deepSeekGrowthRoadmapService } from "@/services/deepseek-growth-roadmap-service";
import {
  deterministicGrowthRoadmapService,
  resolveRoadmapModel,
} from "@/services/growth-roadmap-service";
import { AIUsageError } from "@/services/ai-usage-service";
import { getCompetencyDependencyGraph } from "@/utils/careerCompetency";

export const runtime = "nodejs";

/**
 * 生成路线时的复评基线预检（只提示、不阻断）。
 * 这里拿不到用户画像标签，只能按客户端提交的 abilityAssessment 判断：
 * 第一阶段的每个能力是否有 assessed 记录；没有的列进 needsCalibration。
 */
function buildReassessmentReadiness(
  abilityAssessment: ReadonlyArray<{
    competencyId: string;
    competency?: string;
    assessmentStatus: string;
  }>,
  competencyIds: readonly string[],
) {
  const assessed = new Map(
    abilityAssessment
      .filter((item) => item.assessmentStatus === "assessed")
      .map((item) => [item.competencyId, item]),
  );
  const needsCalibration = competencyIds
    .filter((competencyId) => !assessed.has(competencyId))
    .map((competencyId) => ({
      competencyId,
      competencyName:
        abilityAssessment.find((item) => item.competencyId === competencyId)
          ?.competency ?? competencyId,
      reason:
        "生成路线时该能力还没有明确等级，建议先完成能力校准，否则阶段复评无法把它计入基线。",
    }));
  return { needsCalibration };
}

export async function POST(request: Request): Promise<Response> {
  try {
    await requireCurrentUser();
  } catch {
    return Response.json({ error: "请先登录。" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = (await request.json()) as unknown;
  } catch {
    return Response.json({ error: "请求体必须是有效JSON。" }, { status: 400 });
  }
  const parsed = parseGrowthRoadmapGenerationRequest(body);
  if (!parsed) {
    return Response.json({ error: "Growth Roadmap输入无效。" }, { status: 400 });
  }

  const targetRole = parsed.input.targetRole.roleName;
  const model = resolveRoadmapModel({
    roleName: targetRole,
    templateGoalId: parsed.input.targetRole.templateGoalId,
    goalId: parsed.input.goalId,
  });
  if (!model) {
    return Response.json(
      {
        error: `暂未建立"${targetRole}"的职业胜任力模型，暂时无法生成成长路线。`,
      },
      { status: 422 },
    );
  }
  const trustedInput = {
    ...parsed.input,
    competencyDependencyGraph: getCompetencyDependencyGraph(model),
  };
  const deterministicRoadmap =
    await deterministicGrowthRoadmapService.generateGrowthRoadmap(
      trustedInput,
      parsed.options,
    );
  const firstStage = deterministicRoadmap.stages[0] ?? null;
  const reassessmentReadiness = buildReassessmentReadiness(
    parsed.input.abilityAssessment,
    firstStage?.relatedCompetencies ?? [],
  );

  try {
    const principal = await resolveAIUsagePrincipal();
    const roadmap = await aiGateway.execute(principal, "growth_plan", () =>
      deepSeekGrowthRoadmapService.enhance(
        deterministicRoadmap,
        trustedInput.gapAnalysis,
      ),
    );
    return Response.json({ ...roadmap, reassessmentReadiness });
  } catch (error) {
    if (error instanceof AIUsageError) {
      console.warn(`[GrowthRoadmap] AI usage受限：${error.code}`);
    } else {
      console.error("[GrowthRoadmap] DeepSeek文案生成失败。", error);
    }
    return Response.json({ ...deterministicRoadmap, reassessmentReadiness });
  }
}
