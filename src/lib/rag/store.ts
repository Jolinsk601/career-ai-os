import type Database from "better-sqlite3";
import { KnowledgeChunk } from "./types";

/**
 * 知识库索引表（存在独立的 data/knowledge/knowledge-index.sqlite 里，不碰用户数据库）。
 */
export function ensureKnowledgeTables(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS knowledge_chunks (
      chunk_id        TEXT PRIMARY KEY,
      card_id         TEXT NOT NULL,
      content         TEXT NOT NULL,
      phase           TEXT NOT NULL,
      domain          TEXT NOT NULL,
      level           TEXT NOT NULL,
      embedding_model TEXT NOT NULL,
      embedding_dim   INTEGER NOT NULL,
      embedding       BLOB NOT NULL,
      updated_at      TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_domain ON knowledge_chunks(domain);

    CREATE TABLE IF NOT EXISTS knowledge_index_meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

// 向量用 Float32Array 存成 BLOB，比 JSON 字符串更省空间、读取更快
export function encodeEmbedding(vec: number[]): Buffer {
  return Buffer.from(new Float32Array(vec).buffer);
}

export function decodeEmbedding(blob: Buffer): Float32Array {
  // 复制一份再转，避免 Buffer 底层内存没有按 4 字节对齐时报错
  const copy = new Uint8Array(blob);
  return new Float32Array(copy.buffer, copy.byteOffset, copy.byteLength / 4);
}

export function upsertChunk(
  db: Database.Database,
  chunk: KnowledgeChunk,
  embedding: number[],
  embeddingModel: string
) {
  db.prepare(
    `
    INSERT INTO knowledge_chunks
      (chunk_id, card_id, content, phase, domain, level, embedding_model, embedding_dim, embedding, updated_at)
    VALUES
      (@chunk_id, @card_id, @content, @phase, @domain, @level, @embedding_model, @embedding_dim, @embedding, @updated_at)
    ON CONFLICT(chunk_id) DO UPDATE SET
      card_id = excluded.card_id,
      content = excluded.content,
      phase = excluded.phase,
      domain = excluded.domain,
      level = excluded.level,
      embedding_model = excluded.embedding_model,
      embedding_dim = excluded.embedding_dim,
      embedding = excluded.embedding,
      updated_at = excluded.updated_at
  `
  ).run({
    chunk_id: chunk.chunkId,
    card_id: chunk.cardId,
    content: chunk.content,
    phase: String(chunk.metadata.phase),
    domain: chunk.metadata.domain,
    level: chunk.metadata.level,
    embedding_model: embeddingModel,
    embedding_dim: embedding.length,
    embedding: encodeEmbedding(embedding),
    updated_at: chunk.metadata.updatedAt,
  });
}

/** 知识卡被删掉后，把索引里对应的旧数据也清掉，避免检索到已经不存在的卡 */
export function deleteChunksNotIn(db: Database.Database, keepIds: string[]): number {
  const all = db.prepare(`SELECT chunk_id FROM knowledge_chunks`).all() as { chunk_id: string }[];
  const keep = new Set(keepIds);
  const stale = all.map((r) => r.chunk_id).filter((id) => !keep.has(id));
  const del = db.prepare(`DELETE FROM knowledge_chunks WHERE chunk_id = ?`);
  for (const id of stale) del.run(id);
  return stale.length;
}

export function setMeta(db: Database.Database, values: Record<string, string>) {
  const stmt = db.prepare(
    `INSERT INTO knowledge_index_meta (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  );
  for (const [k, v] of Object.entries(values)) stmt.run(k, v);
}

export function getMeta(db: Database.Database): Record<string, string> {
  const rows = db.prepare(`SELECT key, value FROM knowledge_index_meta`).all() as { key: string; value: string }[];
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

interface ChunkRow {
  chunk_id: string;
  card_id: string;
  content: string;
  phase: string;
  domain: string;
  level: string;
  updated_at: string;
  embedding_model: string;
  embedding_dim: number;
  embedding: Buffer;
}

export function loadAllChunksWithEmbeddings(db: Database.Database) {
  const rows = db.prepare(`SELECT * FROM knowledge_chunks`).all() as ChunkRow[];
  return rows.map((row) => ({
    chunkId: row.chunk_id,
    cardId: row.card_id,
    content: row.content,
    metadata: { phase: row.phase, domain: row.domain, level: row.level, updatedAt: row.updated_at },
    embeddingModel: row.embedding_model,
    embedding: decodeEmbedding(row.embedding),
  }));
}
