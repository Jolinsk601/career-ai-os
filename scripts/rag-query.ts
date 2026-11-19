/**
 * 检索验证脚本：提问 → 检索 Top-K 知识块 → 打印命中结果和拼好的 Prompt。
 * 这一步只验证"检索准不准"，还没有调用 DeepSeek。
 *
 * 用法（项目根目录）：
 *   set -a; source .env.local; set +a; npx --yes tsx scripts/rag-query.ts "你的问题"
 */
import fs from "fs";
import Database from "better-sqlite3";
import { DashScopeEmbeddingProvider } from "../src/lib/rag/embedding-client";
import { KNOWLEDGE_INDEX_PATH } from "../src/lib/rag/paths";
import { retrieveTopK } from "../src/lib/rag/retrieve";
import { RetrievedChunk } from "../src/lib/rag/types";

function buildGroundedPrompt(question: string, chunks: RetrievedChunk[]): string {
  if (chunks.length === 0) {
    // 检索不到就老实说不知道，不让模型自由发挥——呼应现有的证据溯源机制
    return `用户问题："${question}"\n\n知识库里没有检索到相关资料，请直接回复用户："这个问题知识库暂未覆盖，建议先查阅官方最新资料确认。"不要编造答案。`;
  }
  const context = chunks.map((c) => `[来源:${c.chunkId}]\n${c.content}`).join("\n\n");
  return `你是 Career OS 的 AI 产品经理学习教练。只根据下面提供的资料回答问题，资料未覆盖的内容必须明确说"资料未覆盖，不确定"，不允许编造。
回答中在相关句子后面用方括号标注引用的来源 id，例如 [ai_pm.phase2.rag.overview]。

可用资料：
${context}

用户问题：${question}`;
}

async function main() {
  const questions = process.argv.slice(2);
  if (questions.length === 0) {
    questions.push("RAG 和 Fine-tuning 应该怎么选？");
  }
  if (!fs.existsSync(KNOWLEDGE_INDEX_PATH)) {
    throw new Error("还没有知识库索引，请先运行建库脚本");
  }

  const db = new Database(KNOWLEDGE_INDEX_PATH, { readonly: true });
  const provider = new DashScopeEmbeddingProvider();
  try {
    for (const question of questions) {
      const hits = await retrieveTopK(db, provider, question, 5);
      console.log(`\n================ 问题：${question}`);
      if (hits.length === 0) {
        console.log("（没有分数超过阈值的知识块 —— 会走'资料未覆盖'的回复）");
      }
      hits.forEach((h, i) => {
        const title = h.content.split("\n")[0];
        console.log(`  ${i + 1}. ${h.score.toFixed(3)}  ${title}  (${h.chunkId})`);
      });
      if (questions.length === 1) {
        console.log("\n---------------- 拼好的 Prompt：\n" + buildGroundedPrompt(question, hits));
      }
    }
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error("❌ 检索失败：", err instanceof Error ? err.message : err);
  process.exit(1);
});
