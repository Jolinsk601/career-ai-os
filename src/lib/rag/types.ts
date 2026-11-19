// 对应 ai_pm_knowledge_cards_v1.json 里每张知识卡的字段结构
export interface KnowledgeCard {
  id: string;
  title: string;
  phase: number | string;
  domain: string;
  level: string;
  prerequisites: string[];
  summary: string;
  definition: string;
  mechanism: string;
  use_cases: string[];
  limitations: string[];
  related_concepts: string[];
  common_misconceptions: string[];
  evaluation_metrics: string[];
  example: string;
  assessment_questions: string[];
  source_urls: string[];
  version: string;
  updated_at: string;
}

export interface KnowledgeBaseFile {
  kb_version: string;
  source_document: string;
  generated_at: string;
  card_count: number;
  card_schema_note: string;
  cards: KnowledgeCard[];
  curriculum: Record<string, { title: string; acceptance?: string; card_ids: string[] }>;
  learning_agent_system_prompt: string;
}

// 一张知识卡 = 一个 Chunk（粒度沿用你 0.4/0.5 节自己定的规则）
export interface KnowledgeChunk {
  chunkId: string; // 目前等于 card.id
  cardId: string;
  content: string; // 拼接好的、自包含的 chunk 文本，用于 embedding 和展示引用来源
  metadata: {
    phase: number | string;
    domain: string;
    level: string;
    updatedAt: string;
  };
}

export interface RetrievedChunk extends KnowledgeChunk {
  score: number; // cosine similarity，越大越相关
}
