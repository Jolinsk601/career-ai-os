import { requireCurrentUser } from "@/lib/auth";
import { aiGateway } from "@/services/ai-gateway";
import { resolveAIUsagePrincipal } from "@/services/ai-usage-identity";
import { AIUsageError } from "@/services/ai-usage-service";
import { deepSeekGapExplanationService } from "@/services/deepseek-gap-explanation-service";
import type { AbilityGap } from "@/types/career-analysis";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseGaps(value: unknown): AbilityGap[] | null {
  if (!isRecord(value) || !Array.isArray(value.gaps)) return null;
  if (value.gaps.length === 0 || value.gaps.length > 40) return null;
  const gaps = value.gaps as unknown[];
  if (!gaps.every((gap) =>
    isRecord(gap) &&
    typeof gap.competencyId === "string" &&
    typeof gap.competencyName === "string" &&
    (gap.requirementType === "required" || gap.requirementType === "bonus") &&
    (gap.assessmentStatus === "assessed" ||
      gap.assessmentStatus === "unknown" ||
      gap.assessmentStatus === "not_capable") &&
    typeof gap.targetLevel === "string" &&
    Array.isArray(gap.evidence) &&
    Array.isArray(gap.evidenceText) &&
    Array.isArray(gap.jdEvidenceCriteria)
  )) return null;
  return gaps as AbilityGap[];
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
    return Response.json({ error: "请求体必须是有效 JSON。" }, { status: 400 });
  }
  const gaps = parseGaps(body);
  if (!gaps) {
    return Response.json({ error: "能力差距解释输入无效。" }, { status: 400 });
  }

  try {
    const principal = await resolveAIUsagePrincipal();
    const explanations = await aiGateway.execute(
      principal,
      "gap_analysis",
      () => deepSeekGapExplanationService.explain(gaps),
    );
    return Response.json({ explanations });
  } catch (error) {
    if (error instanceof AIUsageError) {
      return Response.json(
        { success: false, error: error.code, message: error.message },
        { status: 429 },
      );
    }
    console.error("[CareerGapExplanation] request failed", error);
    return Response.json(
      { error: "能力差距解释暂不可用。" },
      { status: 503 },
    );
  }
}
