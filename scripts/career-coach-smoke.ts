/**
 * 职业教练（合并版）冒烟测试：真实检索（百炼）+ 真实生成（DeepSeek），不经过网页和登录。
 *
 * 用的是一份【虚构的测试用户】职业数据（见下方 TEST_CONTEXT），只用来验证
 * "职业类 / 知识类 / 混合类 / 无关问题 / 多轮追问" 五种情况下 Prompt 和解析是否正常。
 * 这里直接用 deepSeekProvider，没有走 AI Gateway（Gateway 依赖 Next.js 运行时和用户库），不会写用量记录。
 *
 * 用法（项目根目录）：
 *   set -a; source .env.local; set +a; npx --yes tsx scripts/career-coach-smoke.ts
 */
import fs from "fs";
import Database from "better-sqlite3";
import { generateCareerCoachReply } from "../src/lib/career-coach/career-coach-core";
import { DashScopeEmbeddingProvider } from "../src/lib/rag/embedding-client";
import { KNOWLEDGE_INDEX_PATH } from "../src/lib/rag/paths";
import { retrieveTopK } from "../src/lib/rag/retrieve";
import type { RetrievedChunk } from "../src/lib/rag/types";
import { deepSeekProvider } from "../src/providers/deepseek-provider";
import type { CareerCoachContext, CareerCoachMessage } from "../src/types/career-coach";

// 虚构的测试用户：运营转 AI 产品经理，当前在打基础阶段，核心 Gap 是 RAG 方案设计
const TEST_CONTEXT = {
  profileId: "test-profile",
  goalId: "test-goal",
  userProfile: {
    careerState: "career-switch",
    headline: "（测试用户）2 年互联网运营，想转 AI 产品经理",
    summary: "（测试用户）做过活动运营和内容运营，熟悉用户增长和数据复盘，没有算法和工程背景。",
    currentRole: "活动运营",
    strengths: ["用户洞察", "活动策划", "数据复盘"],
    weaknesses: ["AI 技术理解", "产品方案设计"],
    careerPreference: "希望做 AI 应用类产品",
  },
  targetRole: { goalId: "test-goal", profileId: "test-profile", roleName: "AI 产品经理（应用方向）" },
  targetDuration: { days: 90, intensity: "standard", assessment: "周期合理" },
  abilityProfile: {
    overallMatchScore: 0.42,
    abilities: [
      { abilityName: "RAG 方案设计", currentLevel: 0, targetLevel: 2, gapLevel: 2, confidence: 0.6 },
      { abilityName: "AI 产品评估", currentLevel: 1, targetLevel: 2, gapLevel: 1, confidence: 0.5 },
      { abilityName: "需求分析", currentLevel: 2, targetLevel: 3, gapLevel: 1, confidence: 0.7 },
    ],
  },
  gapAnalysis: { goalId: "test-goal", priorityOrder: ["RAG 方案设计", "AI 产品评估", "需求分析"] },
  currentStage: {
    stageId: "stage-1",
    stageName: "AI 基础认知",
    objective: "理解 LLM、Prompt、RAG 的基本概念和适用场景，能判断一个需求该用哪种方案。",
  },
  roadmap: {
    stages: [
      { stageId: "stage-1", stageName: "AI 基础认知" },
      { stageId: "stage-2", stageName: "RAG 方案实践" },
      { stageId: "stage-3", stageName: "AI 产品评估与上线" },
    ],
  },
  currentTasks: [
    { title: "对比 Prompt、RAG、Fine-tuning 的适用场景", status: "in_progress", learningLevel: 1, objective: "写一页对比笔记" },
  ],
  taskHistory: [],
  growthRecord: { abilityChanges: [], stageTransitions: [] },
  careerAssets: [],
  generatedAt: new Date().toISOString(),
} as unknown as CareerCoachContext;

function msg(role: "user" | "assistant", content: string): CareerCoachMessage {
  return { messageId: `${role}-${content.length}`, role, content, scenario: null, source: null, suggestedActions: [], createdAt: new Date().toISOString() };
}

const CASES: Array<{ label: string; question: string; history?: CareerCoachMessage[] }> = [
  { label: "职业类", question: "当前任务太难了怎么办？" },
  { label: "知识类", question: "RAG 和 Fine-tuning 有什么区别？" },
  { label: "混合类", question: "我现在该先学 RAG 吗？" },
  { label: "无关问题", question: "推荐几部好看的电影吧" },
  {
    label: "多轮追问",
    question: "那它和 Prompt 优化比呢？",
    history: [msg("user", "Fine-tuning 是什么？"), msg("assistant", "Fine-tuning 是通过继续训练调整模型参数……")],
  },
];

async function retrieve(db: Database.Database, embedding: DashScopeEmbeddingProvider, question: string, history: CareerCoachMessage[]): Promise<RetrievedChunk[]> {
  // 和线上 /api/career-coach 的检索策略一致：先单独检索；命中为空时拼上上一条用户消息再试一次
  const chunks = await retrieveTopK(db, embedding, question, 5);
  if (chunks.length > 0) return chunks;
  const prev = [...history].reverse().find((m) => m.role === "user")?.content;
  return prev ? retrieveTopK(db, embedding, `${prev}\n${question}`, 5) : [];
}

async function main() {
  if (!fs.existsSync(KNOWLEDGE_INDEX_PATH)) throw new Error("还没有知识库索引，请先运行建库脚本");
  const db = new Database(KNOWLEDGE_INDEX_PATH, { readonly: true });
  const embedding = new DashScopeEmbeddingProvider();
  try {
    for (const c of CASES) {
      const started = Date.now();
      const history = c.history ?? [];
      const chunks = await retrieve(db, embedding, c.question, history);
      const reply = await generateCareerCoachReply(TEST_CONTEXT, history, c.question, chunks, deepSeekProvider);
      console.log(`\n================ [${c.label}] ${c.question}`);
      console.log(
        `检索命中 ${chunks.length} 条 | 判定类型 ${reply.answerType} | 知识覆盖 ${reply.knowledgeCoverage ?? "-"} | 场景 ${reply.scenario} | 耗时 ${Date.now() - started}ms | 正文 ${reply.content.length} 字`,
      );
      console.log(`引用知识卡：${reply.knowledgeSources?.length ? reply.knowledgeSources.map((s) => `${s.title}(${s.score})`).join("、") : "无"}`);
      console.log(`建议跳转：${reply.suggestedActions.length ? reply.suggestedActions.map((a) => `${a.label}→${a.href}`).join("、") : "无"}`);
      console.log("---- 回答 ----");
      console.log(reply.content);
    }
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error("❌ 冒烟测试失败：", err instanceof Error ? err.message : err);
  process.exit(1);
});
