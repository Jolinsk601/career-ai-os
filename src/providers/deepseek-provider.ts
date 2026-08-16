import { parseJsonOutput } from "@/lib/parse-json-output";

import type {
  GenerateJsonRequest,
  GenerateJsonResult,
  MeteredAIProvider,
} from "./ai-provider";
import { AIProviderResponseError } from "./ai-provider";
import { withNetworkRetry } from "./network-retry";

const DEFAULT_BASE_URL = "https://api.deepseek.com";
const DEFAULT_MODEL = "deepseek-v4-flash";
const REQUEST_TIMEOUT_MS = 60_000;
const MAX_NETWORK_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 1_000;

interface DeepSeekResponse {
  choices?: Array<{
    finish_reason?: string | null;
    message?: {
      content?: string | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

function parseTokenCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

/** 仅供服务端 Route Handler 使用，API Key 不会进入浏览器请求体。 */
export class DeepSeekProvider implements MeteredAIProvider {
  async generateJson(request: GenerateJsonRequest): Promise<unknown> {
    return (await this.generateJsonWithUsage(request)).data;
  }

  async generateJsonWithUsage({
    systemPrompt,
    userPrompt,
    temperature = 0.2,
    maxTokens = 1_400,
  }: GenerateJsonRequest): Promise<GenerateJsonResult> {
    const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("未配置 DEEPSEEK_API_KEY。");
    }

    const baseUrl = (process.env.DEEPSEEK_BASE_URL ?? DEFAULT_BASE_URL).replace(
      /\/+$/,
      "",
    );
    const model = process.env.DEEPSEEK_MODEL?.trim() || DEFAULT_MODEL;
    const response = await withNetworkRetry(
      () =>
        fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
            response_format: { type: "json_object" },
            thinking: { type: "disabled" },
            temperature,
            max_tokens: maxTokens,
            stream: false,
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }),
      {
        maxRetries: MAX_NETWORK_RETRIES,
        baseDelayMs: RETRY_BASE_DELAY_MS,
        operationName: "DeepSeek",
      },
    );

    if (!response.ok) {
      throw new Error(`DeepSeek 请求失败（HTTP ${response.status}）。`);
    }

    const payload = (await response.json()) as DeepSeekResponse;
    const usage = {
      inputTokens: parseTokenCount(payload.usage?.prompt_tokens),
      outputTokens: parseTokenCount(payload.usage?.completion_tokens),
      totalTokens: parseTokenCount(payload.usage?.total_tokens),
    };
    const choice = payload.choices?.[0];
    if (!choice || choice.finish_reason !== "stop") {
      throw new AIProviderResponseError("DeepSeek 未完整生成结果。", usage);
    }

    const content = choice.message?.content;
    if (typeof content !== "string") {
      throw new AIProviderResponseError(
        "DeepSeek 响应缺少可解析内容。",
        usage,
      );
    }

    let data: unknown;
    try {
      data = parseJsonOutput(content);
    } catch (error) {
      throw new AIProviderResponseError(
        error instanceof Error ? error.message : "AI 输出不是有效 JSON。",
        usage,
      );
    }

    return {
      data,
      usage,
    };
  }
}

export const deepSeekProvider = new DeepSeekProvider();
