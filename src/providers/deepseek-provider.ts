import { parseJsonOutput } from "@/lib/parse-json-output";

import type { AIProvider, GenerateJsonRequest } from "./ai-provider";

const DEFAULT_BASE_URL = "https://api.deepseek.com";
const DEFAULT_MODEL = "deepseek-v4-flash";
const REQUEST_TIMEOUT_MS = 20_000;

interface DeepSeekResponse {
  choices?: Array<{
    finish_reason?: string | null;
    message?: {
      content?: string | null;
    };
  }>;
}

/** 仅供服务端 Route Handler 使用，API Key 不会进入浏览器请求体。 */
export class DeepSeekProvider implements AIProvider {
  async generateJson({
    systemPrompt,
    userPrompt,
    temperature = 0.2,
    maxTokens = 1_400,
  }: GenerateJsonRequest): Promise<unknown> {
    const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("未配置 DEEPSEEK_API_KEY。");
    }

    const baseUrl = (process.env.DEEPSEEK_BASE_URL ?? DEFAULT_BASE_URL).replace(
      /\/+$/,
      "",
    );
    const model = process.env.DEEPSEEK_MODEL?.trim() || DEFAULT_MODEL;
    const response = await fetch(`${baseUrl}/chat/completions`, {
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
    });

    if (!response.ok) {
      throw new Error(`DeepSeek 请求失败（HTTP ${response.status}）。`);
    }

    const payload = (await response.json()) as DeepSeekResponse;
    const choice = payload.choices?.[0];
    if (!choice || choice.finish_reason !== "stop") {
      throw new Error("DeepSeek 未完整生成结果。");
    }

    const content = choice.message?.content;
    if (typeof content !== "string") {
      throw new Error("DeepSeek 响应缺少可解析内容。");
    }

    return parseJsonOutput(content);
  }
}

export const deepSeekProvider = new DeepSeekProvider();
