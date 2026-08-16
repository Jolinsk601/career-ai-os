import type { AIUsageTokenCount } from "@/types/ai-usage";

export interface GenerateJsonRequest {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
}

export interface GenerateJsonResult {
  data: unknown;
  usage: AIUsageTokenCount;
}

export class AIProviderResponseError extends Error {
  constructor(
    message: string,
    readonly usage: AIUsageTokenCount,
  ) {
    super(message);
    this.name = "AIProviderResponseError";
  }
}

/** LLM 厂商无关的结构化输出接口。 */
export interface AIProvider {
  generateJson(request: GenerateJsonRequest): Promise<unknown>;
}

export interface MeteredAIProvider extends AIProvider {
  generateJsonWithUsage(request: GenerateJsonRequest): Promise<GenerateJsonResult>;
}
