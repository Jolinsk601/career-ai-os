import type Database from "better-sqlite3";
import { EmbeddingProvider } from "./embedding-client";
import { loadAllChunksWithEmbeddings } from "./store";
import { RetrievedChunk } from "./types";

// 几百条向量规模下，暴力算余弦相似度是微秒级开销，不需要 sqlite-vec 之类的索引扩展。
function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB) + 1e-8);
}

/**
 * 输入一句话问题，返回最相关的 Top-K 知识块（按余弦相似度从高到低）。
 * minScore：低于这个分数的直接丢弃，避免"硬凑"不相关的引用——
 * 对应知识库原则"资料未覆盖时应明确说不知道，不应补造结论"。
 * 这个阈值需要用真实问题跑一跑再定，0.35 只是起点。
 */
export async function retrieveTopK(
  db: Database.Database,
  provider: EmbeddingProvider,
  query: string,
  topK = 5,
  minScore = 0.35
): Promise<RetrievedChunk[]> {
  const allChunks = loadAllChunksWithEmbeddings(db);
  if (allChunks.length === 0) {
    throw new Error("知识库索引是空的，请先运行建库脚本 scripts/build-knowledge-index.ts");
  }

  // 建库和查询必须用同一个模型、同一个维度，否则相似度没有意义
  const indexModel = allChunks[0].embeddingModel;
  if (indexModel !== provider.name) {
    throw new Error(`知识库索引是用 ${indexModel} 建的，但当前查询用的是 ${provider.name}，请重新建库`);
  }

  const [queryEmbedding] = await provider.embed([query]);
  const queryVec = new Float32Array(queryEmbedding);
  if (queryVec.length !== allChunks[0].embedding.length) {
    throw new Error(
      `向量维度不一致：索引是 ${allChunks[0].embedding.length} 维，查询是 ${queryVec.length} 维，请重新建库`
    );
  }

  const scored = allChunks
    .map((c) => ({ ...c, score: cosineSimilarity(queryVec, c.embedding) }))
    .filter((c) => c.score >= minScore);

  scored.sort((a, b) => b.score - a.score);

  return scored.slice(0, topK).map((c) => ({
    chunkId: c.chunkId,
    cardId: c.cardId,
    content: c.content,
    metadata: c.metadata,
    score: c.score,
  }));
}
