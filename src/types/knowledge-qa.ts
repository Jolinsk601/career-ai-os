/** 知识库对答案的覆盖程度：完整覆盖 / 部分覆盖 / 未覆盖 */
export type KnowledgeQaCoverage = "full" | "partial" | "none";

export interface KnowledgeQaSource {
  id: string;
  title: string;
  /** 检索相似度，0-1，越高越相关 */
  score: number;
}

export interface KnowledgeQaGlossaryItem {
  term: string;
  meaning: string;
}

export interface KnowledgeQaAnswer {
  /** 一句话结论 */
  conclusion: string;
  /** 核心解释 */
  explanation: string;
  /** 假设性产品场景，可为空 */
  example: string;
  /** 最多 3 条 */
  keyPoints: string[];
  /** 最多 5 个 */
  glossary: KnowledgeQaGlossaryItem[];
  /** coverage=partial 时说明资料没覆盖的部分 */
  uncovered: string;
  coverage: KnowledgeQaCoverage;
  /** 只包含模型实际引用、且确实出现在本次检索结果里的资料 */
  sources: KnowledgeQaSource[];
  /** false 表示检索不到相关资料，没有调用大模型，直接返回"未覆盖" */
  generated: boolean;
}
