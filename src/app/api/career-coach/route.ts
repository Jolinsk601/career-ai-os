import { requireCurrentUser } from "@/lib/auth";
import { deepSeekCareerCoachService } from "@/services/deepseek-career-coach-service";
import { mockCareerCoachService } from "@/services/career-coach-service";
import { aiGateway } from "@/services/ai-gateway";
import { AIUsageError } from "@/services/ai-usage-service";
import { resolveAIUsagePrincipal } from "@/services/ai-usage-identity";
import type {
  CareerCoachContext,
  CareerCoachMessage,
} from "@/types/career-coach";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseRequest(value: unknown): {
  context: CareerCoachContext;
  history: CareerCoachMessage[];
  message: string;
} | null {
  if (!isRecord(value) || !isRecord(value.context)) return null;
  if (
    typeof value.context.profileId !== "string" ||
    typeof value.context.goalId !== "string" ||
    typeof value.message !== "string" ||
    !Array.isArray(value.history)
  ) {
    return null;
  }
  const message = value.message.trim();
  if (!message || message.length > 500) return null;

  return {
    context: value.context as unknown as CareerCoachContext,
    history: (value.history as CareerCoachMessage[]).slice(-8),
    message,
  };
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

  const input = parseRequest(body);
  if (!input) {
    return Response.json({ error: "职业教练输入数据不完整。" }, { status: 400 });
  }

  try {
    const principal = await resolveAIUsagePrincipal();
    const reply = await aiGateway.execute(principal, "career_coach", () =>
      deepSeekCareerCoachService.reply(
        input.context,
        input.history,
        input.message,
      ),
    );
    return Response.json({ reply });
  } catch (error) {
    if (error instanceof AIUsageError) {
      return Response.json(
        { success: false, error: error.code, message: error.message },
        { status: 429 },
      );
    }
    const reply = await mockCareerCoachService.reply(
      input.context,
      input.history,
      input.message,
    );
    return Response.json({ reply });
  }
}
