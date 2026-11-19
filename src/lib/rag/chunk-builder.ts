import { KnowledgeCard, KnowledgeChunk } from "./types";

/**
 * 把一张知识卡拼成一个"自包含"的 Chunk 文本。
 * 按知识库 0.5 节的原则：标题、定义、机制要完整保留在 chunk 文本里，不能切断，
 * 这样检索召回这一条时，不需要依赖上下文就能看懂。
 */
export function buildChunkContent(card: KnowledgeCard): string {
  const parts: string[] = [];
  parts.push(`【${card.title}】`);
  if (card.summary) parts.push(card.summary);
  if (card.definition) parts.push(card.definition);
  if (card.mechanism) parts.push(`机制：${card.mechanism}`);
  if (card.use_cases.length) parts.push(`适用场景：${card.use_cases.join("；")}`);
  if (card.limitations.length) parts.push(`局限：${card.limitations.join("；")}`);
  if (card.common_misconceptions.length) {
    parts.push(`常见误解澄清：${card.common_misconceptions.join("；")}`);
  }
  if (card.example) parts.push(`例子：${card.example}`);
  return parts.join("\n");
}

export function cardToChunk(card: KnowledgeCard): KnowledgeChunk {
  return {
    chunkId: card.id,
    cardId: card.id,
    content: buildChunkContent(card),
    metadata: {
      phase: card.phase,
      domain: card.domain,
      level: card.level,
      updatedAt: card.updated_at,
    },
  };
}
