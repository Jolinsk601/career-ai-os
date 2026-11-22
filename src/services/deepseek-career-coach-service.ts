import { generateCareerCoachReply } from "@/lib/career-coach/career-coach-core";
import type { RetrievedChunk } from "@/lib/rag/types";
import type { AIProvider } from "@/providers/ai-provider";
import { aiGatewayProvider } from "@/services/ai-gateway";
import type {
  CareerCoachContext,
  CareerCoachMessage,
  CareerCoachReply,
} from "@/types/career-coach";

import type { CareerCoachService } from "./career-coach-service";

/**
 * 职业教练（合并版）：同一次调用里同时处理职业规划问题和 AI 知识问题。
 * Prompt 在 src/lib/career-coach/career-coach-system-prompt.ts，解析校验在 career-coach-core.ts。
 */
export class DeepSeekCareerCoachService implements CareerCoachService {
  constructor(private readonly provider: AIProvider = aiGatewayProvider) {}

  async reply(
    context: CareerCoachContext,
    history: readonly CareerCoachMessage[],
    message: string,
    knowledgeChunks: readonly RetrievedChunk[] = [],
  ): Promise<CareerCoachReply> {
    return generateCareerCoachReply(context, history, message, knowledgeChunks, this.provider);
  }
}

export const deepSeekCareerCoachService = new DeepSeekCareerCoachService();
