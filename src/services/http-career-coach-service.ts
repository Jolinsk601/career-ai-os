import type {
  CareerCoachAction,
  CareerCoachContext,
  CareerCoachMessage,
  CareerCoachReply,
  CareerCoachScenario,
} from "@/types/career-coach";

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

function parseReply(value: unknown): CareerCoachReply {
  if (
    typeof value !== "object" ||
    value === null ||
    !("content" in value) ||
    typeof value.content !== "string"
  ) {
    throw new Error("职业教练响应无效。");
  }
  const record = value as Record<string, unknown>;
  const scenario =
    typeof record.scenario === "string" &&
    scenarios.has(record.scenario as CareerCoachScenario)
      ? record.scenario as CareerCoachScenario
      : "general";
  const suggestedActions = Array.isArray(record.suggestedActions)
    ? record.suggestedActions.filter(
        (item): item is CareerCoachAction =>
          typeof item === "object" &&
          item !== null &&
          "label" in item &&
          typeof item.label === "string" &&
          "href" in item &&
          typeof item.href === "string" &&
          actionHrefs.has(item.href as CareerCoachAction["href"]),
      )
    : [];

  return {
    content: value.content,
    scenario,
    suggestedActions,
    source: record.source === "deepseek" ? "deepseek" : "mock",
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
    if (!response.ok) throw new Error("职业教练服务暂时不可用。");

    const payload = (await response.json()) as { reply?: unknown };
    return parseReply(payload.reply);
  }
}

export const httpCareerCoachService = new HttpCareerCoachService();
