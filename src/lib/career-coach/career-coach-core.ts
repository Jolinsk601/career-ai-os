/**
 * 职业教练（合并版）的核心逻辑：拼 Prompt、调用模型、校验输出。
 * 纯函数 + 依赖注入，不依赖 Next.js 运行时，方便脚本直接测试。
 *
 * 和原来两个 Agent 保持同一套边界：
 * - 关于用户本人的判断只能来自 careerContext；AI 知识类事实只能来自本次检索到的知识卡；
 * - 引用的知识卡必须在本次检索结果里，否则丢弃，代码不会替模型补引用；
 * - 知识类问题如果本次根本没检索到资料，代码直接替换为"知识库未覆盖"，不展示模型可能编出来的内容；
 * - 跳转链接只能是白名单里的页面。
 */
import type { AIProvider } from "../../providers/ai-provider";
import type {
  CareerCoachAction,
  CareerCoachAnswerType,
  CareerCoachContext,
  CareerCoachKnowledgeCoverage,
  CareerCoachKnowledgeSource,
  CareerCoachMessage,
  CareerCoachReply,
  CareerCoachScenario,
} from "../../types/career-coach";
import { chunkTitle } from "../rag/knowledge-qa-core";
import type { RetrievedChunk } from "../rag/types";
import { CAREER_COACH_SYSTEM_PROMPT } from "./career-coach-system-prompt";

export const KNOWLEDGE_NOT_COVERED_REPLY =
  "这个问题目前的知识库还没有覆盖到，我不想凭空编一个答案给你。你可以换个说法再问一次；如果想聊和你目标、路线、任务相关的问题，我可以结合你的成长数据给建议。";

const MAX_CONTENT_LENGTH = 2_000;

const VALID_SCENARIOS = new Set<CareerCoachScenario>([
  "career-goal",
  "roadmap",
  "task-adjustment",
  "ability-explanation",
  "general",
]);

const VALID_ACTION_HREFS = new Set<CareerCoachAction["href"]>([
  "/career-goals",
  "/growth-roadmap",
  "/daily-tasks",
  "/ability-growth",
  "/career-assets",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseActions(value: unknown): CareerCoachAction[] {
  if (!Array.isArray(value)) return [];
  return value
    .flatMap((item) => {
      if (
        !isRecord(item) ||
        typeof item.label !== "string" ||
        typeof item.href !== "string" ||
        !VALID_ACTION_HREFS.has(item.href as CareerCoachAction["href"])
      ) {
        return [];
      }
      return [{ label: item.label.trim().slice(0, 24), href: item.href as CareerCoachAction["href"] }];
    })
    .slice(0, 3);
}

export function buildCareerCoachPrompts(
  context: CareerCoachContext,
  history: readonly CareerCoachMessage[],
  message: string,
  chunks: readonly RetrievedChunk[],
) {
  const userPrompt = JSON.stringify({
    careerContext: {
      userProfile: {
        careerState: context.userProfile.careerState,
        headline: context.userProfile.headline,
        summary: context.userProfile.summary,
        currentRole: context.userProfile.currentRole,
        strengths: context.userProfile.strengths,
        weaknesses: context.userProfile.weaknesses,
        preference: context.userProfile.careerPreference,
      },
      targetRole: context.targetRole,
      targetDuration: context.targetDuration,
      abilityProfile: context.abilityProfile,
      gapAnalysis: context.gapAnalysis,
      currentStage: context.currentStage,
      roadmapStages: context.roadmap.stages,
      currentTasks: context.currentTasks,
      recentTaskHistory: context.taskHistory,
      growthRecord: context.growthRecord,
      careerAssets: context.careerAssets,
    },
    knowledgeMaterials: chunks.map((c) => ({ id: c.chunkId, content: c.content })),
    recentConversation: history.slice(-8).map(({ role, content }) => ({ role, content })),
    userMessage: message,
  });
  return { systemPrompt: CAREER_COACH_SYSTEM_PROMPT, userPrompt };
}

export function parseCareerCoachOutput(
  output: unknown,
  chunks: readonly RetrievedChunk[],
): CareerCoachReply {
  if (!isRecord(output) || typeof output.content !== "string") {
    throw new Error("Career Coach 返回了无效响应。");
  }
  let content = output.content.trim();
  if (!content) {
    throw new Error("Career Coach 响应为空。");
  }
  if (content.length > MAX_CONTENT_LENGTH) {
    content = `${content.slice(0, MAX_CONTENT_LENGTH)}…`;
  }

  const scenario =
    typeof output.scenario === "string" && VALID_SCENARIOS.has(output.scenario as CareerCoachScenario)
      ? (output.scenario as CareerCoachScenario)
      : "general";

  const answerType: CareerCoachAnswerType =
    output.answerType === "knowledge" || output.answerType === "mixed" ? output.answerType : "career";

  let knowledgeCoverage: CareerCoachKnowledgeCoverage =
    output.knowledgeCoverage === "full" || output.knowledgeCoverage === "partial"
      ? output.knowledgeCoverage
      : "none";

  // 引用校验：只保留本次确实检索到的知识卡
  const byId = new Map(chunks.map((c) => [c.chunkId, c]));
  const seen = new Set<string>();
  const knowledgeSources: CareerCoachKnowledgeSource[] = [];
  if (answerType !== "career") {
    for (const id of Array.isArray(output.citedIds) ? output.citedIds : []) {
      if (typeof id !== "string" || seen.has(id)) continue;
      const chunk = byId.get(id);
      if (!chunk) {
        console.warn(`[CareerCoach] filtered citation not in retrieved set ${JSON.stringify({ id })}`);
        continue;
      }
      seen.add(id);
      knowledgeSources.push({ id, title: chunkTitle(chunk), score: Number(chunk.score.toFixed(3)) });
    }
  }

  // 兜底：纯知识类问题，但本次一张相关知识卡都没检索到 → 不展示模型写的内容
  if (answerType === "knowledge" && chunks.length === 0) {
    content = KNOWLEDGE_NOT_COVERED_REPLY;
    knowledgeCoverage = "none";
  }
  if (answerType !== "career" && knowledgeCoverage !== "none" && knowledgeSources.length === 0) {
    console.warn("[CareerCoach] knowledge answer has no valid citation");
  }

  return {
    content,
    scenario,
    suggestedActions: parseActions(output.suggestedActions),
    source: "deepseek",
    answerType,
    knowledgeCoverage: answerType === "career" ? undefined : knowledgeCoverage,
    knowledgeSources: answerType === "career" ? [] : knowledgeSources,
  };
}

export async function generateCareerCoachReply(
  context: CareerCoachContext,
  history: readonly CareerCoachMessage[],
  message: string,
  chunks: readonly RetrievedChunk[],
  provider: AIProvider,
): Promise<CareerCoachReply> {
  const { systemPrompt, userPrompt } = buildCareerCoachPrompts(context, history, message, chunks);
  const output = await provider.generateJson({
    systemPrompt,
    userPrompt,
    temperature: 0.3,
    // 知识类回答比原来的职业建议长，留足余量避免被截断
    maxTokens: 1_800,
  });
  return parseCareerCoachOutput(output, chunks);
}
