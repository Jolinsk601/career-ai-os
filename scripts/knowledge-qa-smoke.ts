/**
 * 知识问答冒烟测试：真实检索（百炼）+ 真实生成（DeepSeek），不经过网页和登录。
 * 说明：这里直接用 deepSeekProvider，没有走 AI Gateway（Gateway 依赖 Next.js 运行时和用户库），
 * 所以不会写入 AI 用量记录。（知识问答已合并进职业教练 /api/career-coach，这个脚本只单独测试知识库检索 + 生成。）
 *
 * 用法（项目根目录）：
 *   set -a; source .env.local; set +a; npx --yes tsx scripts/knowledge-qa-smoke.ts "问题1" "问题2"
 */
import fs from "fs";
import Database from "better-sqlite3";
import { deepSeekProvider } from "../src/providers/deepseek-provider";
import { DashScopeEmbeddingProvider } from "../src/lib/rag/embedding-client";
import { generateKnowledgeAnswer } from "../src/lib/rag/knowledge-qa-core";
import { KNOWLEDGE_INDEX_PATH } from "../src/lib/rag/paths";
import { retrieveTopK } from "../src/lib/rag/retrieve";

async function main() {
  const questions = process.argv.slice(2);
  if (questions.length === 0) questions.push("RAG 和 Fine-tuning 应该怎么选？");
  if (!fs.existsSync(KNOWLEDGE_INDEX_PATH)) throw new Error("还没有知识库索引，请先运行建库脚本");

  const db = new Database(KNOWLEDGE_INDEX_PATH, { readonly: true });
  const embedding = new DashScopeEmbeddingProvider();
  try {
    for (const question of questions) {
      const started = Date.now();
      const chunks = await retrieveTopK(db, embedding, question, 5);
      const result = await generateKnowledgeAnswer(question, chunks, deepSeekProvider);
      const ms = Date.now() - started;

      console.log(`\n================ 问题：${question}`);
      console.log(`检索命中 ${chunks.length} 条 | 调用了大模型：${result.generated ? "是" : "否"} | 覆盖：${result.coverage} | 耗时 ${ms}ms`);
      console.log(`引用来源：${result.sources.length ? result.sources.map((s) => `${s.title}(${s.score})`).join("、") : "无"}`);
      console.log(`---- 结论 ----\n${result.conclusion}`);
      if (result.explanation) console.log(`---- 解释 ----\n${result.explanation}`);
      if (result.example) console.log(`---- 举个例子 ----\n${result.example}`);
      if (result.keyPoints.length) console.log(`---- 要点 ----\n${result.keyPoints.map((p) => `· ${p}`).join("\n")}`);
      if (result.glossary.length) console.log(`---- 术语小抄 ----\n${result.glossary.map((g) => `${g.term}：${g.meaning}`).join("\n")}`);
      if (result.uncovered) console.log(`---- 未覆盖 ----\n${result.uncovered}`);
      const total = [result.conclusion, result.explanation, result.example, ...result.keyPoints, ...result.glossary.map((g) => g.term + g.meaning), result.uncovered].join("").length;
      console.log(`（本次回答总字数约 ${total}）`);
    }
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error("❌ 冒烟测试失败：", err instanceof Error ? err.message : err);
  process.exit(1);
});
