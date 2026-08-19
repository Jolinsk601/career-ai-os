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

  try {
    const principal = await resolveAIUsagePrincipal();
    const roadmap = await aiGateway.execute(principal, "growth_plan", () =>
      deepSeekGrowthRoadmapService.enhance(
        deterministicRoadmap,
        trustedInput.gapAnalysis,
      ),
    );
    return Response.json(roadmap);
  } catch (error) {
    if (error instanceof AIUsageError) {
      console.warn(`[GrowthRoadmap] AI usage受限：${error.code}`);
    } else {
      console.error("[GrowthRoadmap] DeepSeek文案生成失败。", error);
    }
    return Response.json(deterministicRoadmap);
  }
}
