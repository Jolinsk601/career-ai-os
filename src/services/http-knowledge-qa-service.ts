import type {
  KnowledgeQaAnswer,
  KnowledgeQaCoverage,
  KnowledgeQaGlossaryItem,
  KnowledgeQaSource,
} from "@/types/knowledge-qa";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function parseResult(value: unknown): KnowledgeQaAnswer {
  if (!isRecord(value) || typeof value.conclusion !== "string") {
    throw new Error("学习教练响应无效。");
  }
  const coverage: KnowledgeQaCoverage =
    value.coverage === "full" || value.coverage === "partial" || value.coverage === "none"
      ? value.coverage
      : "partial";
  const sources = Array.isArray(value.sources)
    ? value.sources.filter(
        (item): item is KnowledgeQaSource =>
          isRecord(item) &&
          typeof item.id === "string" &&
          typeof item.title === "string" &&
          typeof item.score === "number",
      )
    : [];
  const keyPoints = Array.isArray(value.keyPoints)
    ? value.keyPoints.filter((item): item is string => typeof item === "string")
    : [];
  const glossary = Array.isArray(value.glossary)
    ? value.glossary.filter(
        (item): item is KnowledgeQaGlossaryItem =>
          isRecord(item) && typeof item.term === "string" && typeof item.meaning === "string",
      )
    : [];

  return {
    conclusion: value.conclusion,
    explanation: readString(value.explanation),
    example: readString(value.example),
    keyPoints,
    glossary,
    uncovered: readString(value.uncovered),
    coverage,
    sources,
    generated: value.generated === true,
  };
}

export class HttpKnowledgeQaService {
  async ask(question: string): Promise<KnowledgeQaAnswer> {
    const response = await fetch("/api/knowledge-qa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });

    const payload = (await response.json().catch(() => null)) as
      | { result?: unknown; error?: unknown; message?: unknown }
      | null;

    if (!response.ok) {
      const message =
        (typeof payload?.message === "string" && payload.message) ||
        (typeof payload?.error === "string" && payload.error) ||
        "学习教练暂时无法回答，请稍后再试。";
      throw new Error(message);
    }
    return parseResult(payload?.result);
  }
}

export const httpKnowledgeQaService = new HttpKnowledgeQaService();
