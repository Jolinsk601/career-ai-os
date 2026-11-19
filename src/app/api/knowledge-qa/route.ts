import { requireCurrentUser } from "@/lib/auth";
import { generateKnowledgeAnswer, notCoveredAnswer } from "@/lib/rag/knowledge-qa-core";
import {
  KnowledgeBaseUnavailableError,
  retrieveKnowledge,
} from "@/lib/rag/knowledge-retriever";
import { aiGateway, aiGatewayProvider } from "@/services/ai-gateway";
import { resolveAIUsagePrincipal } from "@/services/ai-usage-identity";
import { AIUsageError } from "@/services/ai-usage-service";

export const runtime = "nodejs";

const MAX_QUESTION_LENGTH = 300;

function parseQuestion(value: unknown): string | null {
  if (typeof value !== "object" || value === null || !("question" in value)) return null;
  const raw = (value as { question: unknown }).question;
  if (typeof raw !== "string") return null;
  const question = raw.trim();
  return question && question.length <= MAX_QUESTION_LENGTH ? question : null;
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

  const question = parseQuestion(body);
  if (!question) {
    return Response.json(
      { error: `问题不能为空，且不超过 ${MAX_QUESTION_LENGTH} 字。` },
      { status: 400 },
    );
  }

  try {
    // 先检索：检索不到相关资料就直接返回"未覆盖"，不进 AI Gateway、不调用 DeepSeek
    const chunks = await retrieveKnowledge(question, 5);
    if (chunks.length === 0) {
      return Response.json({ result: notCoveredAnswer() });
    }

    const principal = await resolveAIUsagePrincipal();
    const result = await aiGateway.execute(principal, "knowledge_qa", () =>
      generateKnowledgeAnswer(question, chunks, aiGatewayProvider),
    );
    return Response.json({ result });
  } catch (error) {
    if (error instanceof AIUsageError) {
      return Response.json(
        { success: false, error: error.code, message: error.message },
        { status: 429 },
      );
    }
    if (error instanceof KnowledgeBaseUnavailableError) {
      console.error("[KnowledgeQA] knowledge base unavailable", error.message);
      return Response.json({ error: "学习教练的知识库暂未就绪，请稍后再试。" }, { status: 503 });
    }
    console.error("[KnowledgeQA] request failed", error);
    return Response.json({ error: "学习教练暂时无法回答，请稍后再试。" }, { status: 503 });
  }
}
