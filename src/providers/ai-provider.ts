export interface GenerateJsonRequest {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
}

/** LLM 厂商无关的结构化输出接口。 */
export interface AIProvider {
  generateJson(request: GenerateJsonRequest): Promise<unknown>;
}
