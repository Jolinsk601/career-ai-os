import type {
  CareerCoachAction,
  CareerCoachAnswerType,
  CareerCoachContext,
  CareerCoachKnowledgeCoverage,
  CareerCoachKnowledgeSource,
  CareerCoachMessage,
  CareerCoachReply,
  CareerCoachScenario,
} from "@/types/career-coach";

import { readAiClientError } from "@/lib/ai-client-error";

import type { CareerCoachService } from "./career-coach-service";

const scenarios = new Set<CareerCoachScenario>([
  "career-goal",
  "roadmap",
  "task-adjustment",
  "ability-explanation",
  "general",
]);

const actionHrefs = new Set<CareerCoachAction["href"]>([
  "/career-goals",
  "/growth-roadmap",
  "/daily-tasks",
  "/ability-growth",
  "/career-assets",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseReply(value: unknown): CareerCoachReply {
  if (!isRecord(value) || typeof value.content !== "string") {
    throw new Error("职业教练响应无效。");
  }
  const scenario =
    typeof value.scenario === "string" &&
    scenarios.has(value.scenario as CareerCoachScenario)
      ? value.scenario as CareerCoachScenario
      : "general";
  const suggestedActions = Array.isArray(value.suggestedActions)
    ? value.suggestedActions.filter(
        (item): item is CareerCoachAction =>
          isRecord(item) &&
          typeof item.label === "string" &&
          typeof item.href === "string" &&
          actionHrefs.has(item.href as CareerCoachAction["href"]),
      )
    : [];
  const answerType: CareerCoachAnswerType | undefined =
    value.answerType === "career" || value.answerType === "knowledge" || value.answerType === "mixed"
      ? value.answerType
      : undefined;
  const knowledgeCoverage: CareerCoachKnowledgeCoverage | undefined =
    value.knowledgeCoverage === "full" ||
    value.knowledgeCoverage === "partial" ||
    value.knowledgeCoverage === "none"
      ? value.knowledgeCoverage
      : undefined;
  const knowledgeSources = Array.isArray(value.knowledgeSources)
    ? value.knowledgeSources.filter(
        (item): item is CareerCoachKnowledgeSource =>
          isRecord(item) &&
          typeof item.id === "string" &&
          typeof item.title === "string" &&
          typeof item.score === "number",
      )
    : [];

  return {
    content: value.content,
    scenario,
    suggestedActions,
    source: value.source === "deepseek" ? "deepseek" : "mock",
    answerType,
    knowledgeCoverage,
    knowledgeSources,
  };
}

export class HttpCareerCoachService implements CareerCoachService {
  async reply(
    context: CareerCoachContext,
    history: readonly CareerCoachMessage[],
    message: string,
  ): Promise<CareerCoachReply> {
    const response = await fetch("/api/career-coach", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ context, history, message }),
    });
    if (!response.ok) throw await readAiClientError(response);

    const payload = (await response.json()) as { reply?: unknown };
    return parseReply(payload.reply);
  }
}

export const httpCareerCoachService = new HttpCareerCoachService();
