import { httpStatusForAiCode } from "@/lib/ai-client-error";
import { aiGateway } from "@/services/ai-gateway";
import { resolveAIUsagePrincipal } from "@/services/ai-usage-identity";
import { AIUsageError } from "@/services/ai-usage-service";
import {
  deepSeekCareerGoalNarrativeService,
  type CareerGoalNarrativeRequestInput,
} from "@/services/deepseek-career-goal-narrative-service";

export const runtime = "nodejs";

const VALID_CAREER_STATES = new Set([
  "job-seeking",
  "career-change",
  "career-growth",
  "exploring",
]);

const VALID_EXPERIENCE_LEVELS = new Set([
  "unknown",
  "entry",
  "junior",
  "mid",
  "senior",
  "expert",
]);

const VALID_POSITIONING_TENDENCIES = new Set([
  "entry",
  "core",
  "mid-senior",
  "senior-management",
]);

const VALID_PACES = new Set(["aggressive", "tight", "moderate", "relaxed"]);
const VALID_RISK_LEVELS = new Set(["low", "medium", "high"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readStringArray(value: unknown, maxItems: number): string[] | null {
  if (!Array.isArray(value) || value.length > maxItems) return null;
  if (!value.every((item) => typeof item === "string")) return null;
  return value as string[];
}

/** 与调用方（career-goal-analysis-service.ts）约定的请求体格式；这里独立校验，不信任客户端。 */
function parseInput(value: unknown): CareerGoalNarrativeRequestInput | null {
  if (!isRecord(value)) return null;
  if (!VALID_CAREER_STATES.has(value.careerState as string)) return null;
  if (!VALID_EXPERIENCE_LEVELS.has(value.experienceLevel as string)) return null;
  if (!VALID_POSITIONING_TENDENCIES.has(value.positioningTendency as string)) return null;
  if (!VALID_PACES.has(value.pace as string)) return null;
  if (!VALID_RISK_LEVELS.has(value.riskLevel as string)) return null;

  const currentRole =
    typeof value.currentRole === "string" || value.currentRole === null
      ? (value.currentRole as string | null)
      : undefined;
  const yearsOfExperience =
    typeof value.yearsOfExperience === "number" || value.yearsOfExperience === null
      ? (value.yearsOfExperience as number | null)
      : undefined;
  const incomeExpectation =
    typeof value.incomeExpectation === "string" || value.incomeExpectation === null
      ? (value.incomeExpectation as string | null)
      : undefined;
  const targetPeriod =
    typeof value.targetPeriod === "string" || value.targetPeriod === null
      ? (value.targetPeriod as string | null)
      : undefined;

  const industryExperience = readStringArray(value.industryExperience, 20);
  const interestDirections = readStringArray(value.interestDirections, 20);
  const strengths = readStringArray(value.strengths, 20);
  const weaknesses = readStringArray(value.weaknesses, 20);
  const recommendedRoleNames = readStringArray(value.recommendedRoleNames, 10);
  const positioningLabel =
    typeof value.positioningLabel === "string" ? value.positioningLabel : null;
  const paceLabel = typeof value.paceLabel === "string" ? value.paceLabel : null;

  if (
    currentRole === undefined ||
    yearsOfExperience === undefined ||
    incomeExpectation === undefined ||
    targetPeriod === undefined ||
    !industryExperience ||
    !interestDirections ||
    !strengths ||
    !weaknesses ||
    !recommendedRoleNames ||
    !positioningLabel ||
    !paceLabel ||
    !Array.isArray(value.abilityHighlights) ||
    value.abilityHighlights.length > 10
  ) {
    return null;
  }

  const abilityHighlights: CareerGoalNarrativeRequestInput["abilityHighlights"] = [];
  for (const item of value.abilityHighlights) {
    if (
      !isRecord(item) ||
      typeof item.name !== "string" ||
      typeof item.category !== "string" ||
      typeof item.level !== "number" ||
      !Array.isArray(item.evidence) ||
      !item.evidence.every((entry) => typeof entry === "string")
    ) {
      return null;
    }
    abilityHighlights.push({
      name: item.name,
      category: item.category,
      level: item.level,
      evidence: item.evidence as string[],
    });
  }

  return {
    careerState: value.careerState as CareerGoalNarrativeRequestInput["careerState"],
    currentRole,
    experienceLevel:
      value.experienceLevel as CareerGoalNarrativeRequestInput["experienceLevel"],
    yearsOfExperience,
    industryExperience,
    interestDirections,
    incomeExpectation,
    targetPeriod,
    strengths,
    weaknesses,
    abilityHighlights,
    positioningTendency:
      value.positioningTendency as CareerGoalNarrativeRequestInput["positioningTendency"],
    positioningLabel,
    pace: value.pace as CareerGoalNarrativeRequestInput["pace"],
    paceLabel,
    riskLevel: value.riskLevel as CareerGoalNarrativeRequestInput["riskLevel"],
    recommendedRoleNames,
    targetDirectionStatus:
      typeof value.targetDirectionStatus === "string"
        ? value.targetDirectionStatus
        : null,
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
    return Response.json({ error: "职业目标分析报告输入无效。" }, { status: 400 });
  }

  try {
    const principal = await resolveAIUsagePrincipal();
    const narrative = await aiGateway.execute(
      principal,
      "career_goal_analysis",
      () => deepSeekCareerGoalNarrativeService.generateNarrative(input),
    );
    return Response.json({ narrative });
  } catch (error) {
    if (error instanceof AIUsageError) {
      console.error(`[career-goal-narrative] ${error.code}`);
      return Response.json(
        { success: false, error: error.code, message: error.message },
        { status: httpStatusForAiCode(error.code) },
      );
    }
    const message =
      error instanceof Error ? error.message : "职业目标分析报告生成失败。";
    console.error(`[career-goal-narrative] ${message}`);
    const isConfigurationError = message.includes("DEEPSEEK_API_KEY");
    return Response.json(
      { error: message, message },
      { status: isConfigurationError ? 503 : 422 },
    );
  }
}
