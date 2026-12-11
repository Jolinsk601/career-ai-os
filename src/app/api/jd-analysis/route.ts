import { httpStatusForAiCode } from "@/lib/ai-client-error";
import { aiGateway } from "@/services/ai-gateway";
import { resolveAIUsagePrincipal } from "@/services/ai-usage-identity";
import { AIUsageError } from "@/services/ai-usage-service";
import { jdAnalysisService } from "@/services/jd-analysis-service";
import { resolveCareerCompetencyModel } from "@/utils/careerCompetency";

export const runtime = "nodejs";

const DEFAULT_ROLE = "AI产品经理";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseInput(value: unknown): {
  jdText: string;
  roleName: string;
  companyName?: string;
  templateGoalId?: string;
  goalId?: string;
} | null {
  if (!isRecord(value) || typeof value.jdText !== "string") return null;
  const jdText = value.jdText.trim();
  const roleName =
    typeof value.roleName === "string" && value.roleName.trim()
      ? value.roleName.trim()
      : typeof value.role === "string" && value.role.trim()
        ? value.role.trim()
      : DEFAULT_ROLE;
  const companyName =
    typeof value.companyName === "string" && value.companyName.trim()
      ? value.companyName.trim()
      : undefined;
  const templateGoalId =
    typeof value.templateGoalId === "string" && value.templateGoalId.trim()
      ? value.templateGoalId.trim()
      : undefined;
  const goalId =
    typeof value.goalId === "string" && value.goalId.trim()
      ? value.goalId.trim()
      : undefined;
  if (
    !jdText ||
    jdText.length > 30_000 ||
    roleName.length > 160 ||
    (companyName?.length ?? 0) > 160
  ) {
    return null;
  }
  return {
    jdText,
    roleName,
    ...(companyName ? { companyName } : {}),
    ...(templateGoalId ? { templateGoalId } : {}),
    ...(goalId ? { goalId } : {}),
  };
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = (await request.json()) as unknown;
  } catch {
    return Response.json({ error: "请求体必须是有效 JSON。" }, { status: 400 });
  }

  const input = parseInput(body);
  if (!input) {
    return Response.json({ error: "请输入目标岗位JD。" }, { status: 400 });
  }

  const model = resolveCareerCompetencyModel({
    roleName: input.roleName,
    templateGoalId: input.templateGoalId,
    goalId: input.goalId,
  });
  if (!model) {
    return Response.json(
      { error: `暂未建立“${input.roleName}”的职业胜任力模型。` },
      { status: 422 },
    );
  }

  try {
    const principal = await resolveAIUsagePrincipal();
    const analysis = await aiGateway.execute(principal, "jd_analysis", () =>
      jdAnalysisService.analyzeJobDescription(input.jdText, model, {
        targetRoleName: input.roleName,
        companyName: input.companyName,
      }),
    );
    return Response.json({ analysis });
  } catch (error) {
    if (error instanceof AIUsageError) {
      console.error(`[jd-analysis] ${error.code}`);
      return Response.json(
        { success: false, error: error.code, message: error.message },
        { status: httpStatusForAiCode(error.code) },
      );
    }
    const message =
      error instanceof Error ? error.message : "目标岗位画像生成失败。";
    console.error(`[jd-analysis] ${message}`);
    const isConfigurationError = message.includes("DEEPSEEK_API_KEY");
    return Response.json(
      { error: message, message },
      { status: isConfigurationError ? 503 : 422 },
    );
  }
}
