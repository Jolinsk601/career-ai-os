/**
 * 建库脚本：读知识卡 JSON → 每张卡转成 Chunk → 调百炼 Embedding → 写入独立的知识库索引 SQLite。
 *
 * 用法（项目根目录，先把 .env.local 里的变量加载进来）：
 *   set -a; source .env.local; set +a; npx --yes tsx scripts/build-knowledge-index.ts
 * 或者直接双击根目录的"双击运行-建立RAG知识库.command"。
 *
 * 知识卡内容更新后重新跑一遍即可：按 chunk_id 覆盖更新，被删掉的卡会从索引里清除。
 */
import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { cardToChunk } from "../src/lib/rag/chunk-builder";
import { DashScopeEmbeddingProvider } from "../src/lib/rag/embedding-client";
import { KNOWLEDGE_CARDS_PATH, KNOWLEDGE_INDEX_PATH } from "../src/lib/rag/paths";
import { deleteChunksNotIn, ensureKnowledgeTables, setMeta, upsertChunk } from "../src/lib/rag/store";
import { KnowledgeBaseFile } from "../src/lib/rag/types";

const EMBED_BATCH = 10;

async function main() {
  if (!fs.existsSync(KNOWLEDGE_CARDS_PATH)) {
    throw new Error(`找不到知识卡文件：${KNOWLEDGE_CARDS_PATH}`);
  }
  const kb = JSON.parse(fs.readFileSync(KNOWLEDGE_CARDS_PATH, "utf-8")) as KnowledgeBaseFile;
  const chunks = kb.cards.map(cardToChunk);
  console.log(`读取知识卡 ${chunks.length} 张（知识库版本 ${kb.kb_version}）`);

  // 先把全部向量算完，确认都成功了再写库——中途失败不会留下"一半新一半旧"的索引
  const provider = new DashScopeEmbeddingProvider();
  const embeddings: number[][] = [];
  for (let i = 0; i < chunks.length; i += EMBED_BATCH) {
    const batch = chunks.slice(i, i + EMBED_BATCH);
    const vecs = await provider.embed(batch.map((c) => c.content));
    embeddings.push(...vecs);
    console.log(`向量化进度 ${Math.min(i + EMBED_BATCH, chunks.length)}/${chunks.length}`);
  }

  fs.mkdirSync(path.dirname(KNOWLEDGE_INDEX_PATH), { recursive: true });
  const db = new Database(KNOWLEDGE_INDEX_PATH);
  try {
    ensureKnowledgeTables(db);
    const writeAll = db.transaction(() => {
      chunks.forEach((chunk, idx) => upsertChunk(db, chunk, embeddings[idx], provider.name));
      const removed = deleteChunksNotIn(db, chunks.map((c) => c.chunkId));
      setMeta(db, {
        kb_version: kb.kb_version,
        embedding_model: provider.name,
        embedding_dim: String(provider.dimensions),
        chunk_count: String(chunks.length),
        built_at: new Date().toISOString(),
      });
      return removed;
    });
    const removed = writeAll();

    const count = (db.prepare(`SELECT COUNT(*) AS n FROM knowledge_chunks`).get() as { n: number }).n;
    console.log(
      `✅ 建库完成：索引中共 ${count} 个知识块（清除旧数据 ${removed} 条），` +
        `模型 ${provider.name}，${provider.dimensions} 维`
    );
    console.log(`索引文件：${path.relative(process.cwd(), KNOWLEDGE_INDEX_PATH)}`);
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error("❌ 建库失败：", err instanceof Error ? err.message : err);
  process.exit(1);
});
