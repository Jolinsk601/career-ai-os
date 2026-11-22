import { requireCurrentUser } from "@/lib/auth";
import { retrieveKnowledge } from "@/lib/rag/knowledge-retriever";
import type { RetrievedChunk } from "@/lib/rag/types";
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

// 检索到的最相关知识卡达到这个分数，就认为这条消息很可能是 AI 知识类问题：
// 模型调用失败时不再用本地模板兜底（模板只会讲职业建议，答非所问），而是如实提示稍后再试
const KNOWLEDGE_INTENT_SCORE = 0.5;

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

/**
 * 从知识库检索与这条消息相关的知识卡。
 * - 检索失败（百炼不可用、索引缺失等）不影响职业类问题，返回空数组继续回答；
 * - 追问（如"那它和微调比呢？"）单独检索可能命中不了，这时再拼上上一条用户消息重试一次。
 */
async function retrieveForMessage(
  message: string,
  history: readonly CareerCoachMessage[],
): Promise<RetrievedChunk[]> {
  try {
    const chunks = await retrieveKnowledge(message, 5);
    if (chunks.length > 0) return chunks;

    const previousUserMessage = [...history]
      .reverse()
      .find((item) => item?.role === "user" && typeof item.content === "string")
      ?.content.slice(0, 500);
    if (!previousUserMessage) return [];
    return await retrieveKnowledge(`${previousUserMessage}\n${message}`, 5);
  } catch (error) {
    console.warn(
      "[CareerCoach] knowledge retrieval unavailable, answering without knowledge base",
      error instanceof Error ? error.message : error,
    );
    return [];
  }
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

  const knowledgeChunks = await retrieveForMessage(input.message, input.history);

  try {
    const principal = await resolveAIUsagePrincipal();
    const reply = await aiGateway.execute(principal, "career_coach", () =>
      deepSeekCareerCoachService.reply(
        input.context,
        input.history,
        input.message,
        knowledgeChunks,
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
    console.error("[CareerCoach] request failed", error);

    // 很可能是知识类问题：不用只会讲职业建议的本地模板兜底，如实提示
    if ((knowledgeChunks[0]?.score ?? 0) >= KNOWLEDGE_INTENT_SCORE) {
      return Response.json(
        { error: "职业教练暂时无法回答这个问题，请稍后再试。" },
        { status: 503 },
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
