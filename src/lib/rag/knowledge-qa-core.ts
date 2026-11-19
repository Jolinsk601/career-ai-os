/**
 * 知识问答的核心逻辑（纯函数 + 依赖注入，不依赖 Next.js，方便脚本直接测试）。
 *
 * 设计边界，和 Gap Explanation Agent 保持同一套原则：
 * - 事实只能来自本次检索到的知识卡（规则写在 prompts/knowledge-qa-system-prompt.ts）；
 * - 引用来源由模型声明，但必须通过校验：不在本次检索结果里的 id 一律丢弃，代码不会替模型补引用；
 * - 检索不到相关资料时根本不调用模型，直接返回"未覆盖"，不给模型编造的机会。
 */
import type { AIProvider } from "../../providers/ai-provider";
import type {
  KnowledgeQaAnswer,
  KnowledgeQaCoverage,
  KnowledgeQaGlossaryItem,
  KnowledgeQaSource,
} from "../../types/knowledge-qa";
import { KNOWLEDGE_QA_SYSTEM_PROMPT } from "./prompts/knowledge-qa-system-prompt";
import type { RetrievedChunk } from "./types";

export const NOT_COVERED_ANSWER =
  "当前知识库没有检索到能回答这个问题的依据，我不想凭空编一个答案给你。可以换个说法再问一次，或者先查阅官方最新资料确认。";

// 长度上限比 Prompt 里的要求宽松：Prompt 管"写多长合适"，这里只防异常输出
const LIMITS = {
  conclusion: 120,
  explanation: 1_500,
  example: 800,
  keyPoint: 200,
  uncovered: 400,
  term: 40,
  meaning: 200,
} as const;
const MAX_KEY_POINTS = 3;
const MAX_GLOSSARY = 5;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  const text = value.trim();
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

/** 知识卡 chunk 文本的第一行是【标题】 */
export function chunkTitle(chunk: RetrievedChunk): string {
  const firstLine = chunk.content.split("\n")[0] ?? "";
  return firstLine.replace(/^【/, "").replace(/】$/, "").trim() || chunk.chunkId;
}

function emptyAnswer(coverage: KnowledgeQaCoverage, generated: boolean): KnowledgeQaAnswer {
  return {
    conclusion: NOT_COVERED_ANSWER,
    explanation: "",
    example: "",
    keyPoints: [],
    glossary: [],
    uncovered: "",
    coverage,
    sources: [],
    generated,
  };
}

export function notCoveredAnswer(): KnowledgeQaAnswer {
  return emptyAnswer("none", false);
}

export function buildKnowledgeQaPrompts(question: string, chunks: readonly RetrievedChunk[]) {
  const userPrompt = JSON.stringify({
    question,
    materials: chunks.map((c) => ({ id: c.chunkId, content: c.content })),
  });
  return { systemPrompt: KNOWLEDGE_QA_SYSTEM_PROMPT, userPrompt };
}

export function parseKnowledgeQaOutput(
  value: unknown,
  chunks: readonly RetrievedChunk[],
): KnowledgeQaAnswer {
  if (!isRecord(value)) {
    throw new Error("知识问答模型返回结构无效。");
  }

  const coverage: KnowledgeQaCoverage =
    value.coverage === "full" || value.coverage === "partial" || value.coverage === "none"
      ? value.coverage
      : "partial";

  // 模型自己判断资料不够：统一用标准"未覆盖"文案，不展示它可能写出的任何解释
  if (coverage === "none") {
    return emptyAnswer("none", true);
  }

  const conclusion = readText(value.conclusion, LIMITS.conclusion);
  const explanation = readText(value.explanation, LIMITS.explanation);
  if (!conclusion || !explanation) {
    throw new Error("知识问答模型缺少结论或核心解释。");
  }

  const keyPoints = (Array.isArray(value.keyPoints) ? value.keyPoints : [])
    .map((item) => readText(item, LIMITS.keyPoint))
    .filter(Boolean)
    .slice(0, MAX_KEY_POINTS);

  const glossary: KnowledgeQaGlossaryItem[] = (Array.isArray(value.glossary) ? value.glossary : [])
    .flatMap((item) => {
      if (!isRecord(item)) return [];
      const term = readText(item.term, LIMITS.term);
      const meaning = readText(item.meaning, LIMITS.meaning);
      return term && meaning ? [{ term, meaning }] : [];
    })
    .slice(0, MAX_GLOSSARY);

  const byId = new Map(chunks.map((c) => [c.chunkId, c]));
  const seen = new Set<string>();
  const sources: KnowledgeQaSource[] = [];
  for (const id of Array.isArray(value.citedIds) ? value.citedIds : []) {
    if (typeof id !== "string" || seen.has(id)) continue;
    const chunk = byId.get(id);
    if (!chunk) {
      // 模型声称引用了本次没有检索到的资料 —— 丢弃，不展示
      console.warn(`[KnowledgeQA] filtered citation not in retrieved set ${JSON.stringify({ id })}`);
      continue;
    }
    seen.add(id);
    sources.push({ id, title: chunkTitle(chunk), score: Number(chunk.score.toFixed(3)) });
  }
  if (sources.length === 0) {
    console.warn("[KnowledgeQA] answer has no valid citation");
  }

  return {
    conclusion,
    explanation,
    example: readText(value.example, LIMITS.example),
    keyPoints,
    glossary,
    uncovered: coverage === "partial" ? readText(value.uncovered, LIMITS.uncovered) : "",
    coverage,
    sources,
    generated: true,
  };
}

export async function generateKnowledgeAnswer(
  question: string,
  chunks: readonly RetrievedChunk[],
  provider: AIProvider,
): Promise<KnowledgeQaAnswer> {
  if (chunks.length === 0) return notCoveredAnswer();
  const { systemPrompt, userPrompt } = buildKnowledgeQaPrompts(question, chunks);
  const output = await provider.generateJson({
    systemPrompt,
    userPrompt,
    // 讲解需要自然一些；事实准确性靠 Prompt 规则和检索资料约束，不靠调低这个参数
    temperature: 0.4,
    // 700 字中文 + JSON 结构 + 术语表，留足余量，避免被截断导致整次回答失败
    maxTokens: 2_000,
  });
  return parseKnowledgeQaOutput(output, chunks);
}
