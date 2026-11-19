import "server-only";

import fs from "fs";

import Database from "better-sqlite3";

import { DashScopeEmbeddingProvider } from "./embedding-client";
import { KNOWLEDGE_INDEX_PATH } from "./paths";
import { retrieveTopK } from "./retrieve";
import type { RetrievedChunk } from "./types";

/** 知识库不可用（索引文件不存在 / 没配置 DASHSCOPE_API_KEY），区别于普通运行时错误 */
export class KnowledgeBaseUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KnowledgeBaseUnavailableError";
  }
}

let indexDb: Database.Database | null = null;
let embeddingProvider: DashScopeEmbeddingProvider | null = null;

function getIndexDb(): Database.Database {
  if (indexDb) return indexDb;
  if (!fs.existsSync(KNOWLEDGE_INDEX_PATH)) {
    throw new KnowledgeBaseUnavailableError("知识库索引文件不存在，请先运行建库脚本。");
  }
  // 只读打开：线上请求永远不会改动知识库索引
  indexDb = new Database(KNOWLEDGE_INDEX_PATH, { readonly: true, fileMustExist: true });
  return indexDb;
}

function getEmbeddingProvider(): DashScopeEmbeddingProvider {
  if (embeddingProvider) return embeddingProvider;
  try {
    embeddingProvider = new DashScopeEmbeddingProvider();
  } catch (error) {
    throw new KnowledgeBaseUnavailableError(
      error instanceof Error ? error.message : "Embedding 服务未配置。",
    );
  }
  return embeddingProvider;
}

/** 仅供服务端使用：检索与问题最相关的知识卡 */
export async function retrieveKnowledge(question: string, topK = 5): Promise<RetrievedChunk[]> {
  return retrieveTopK(getIndexDb(), getEmbeddingProvider(), question, topK);
}
