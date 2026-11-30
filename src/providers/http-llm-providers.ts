import { parseJsonOutput } from "@/lib/parse-json-output";

import type {
  GenerateJsonRequest,
  GenerateJsonResult,
  MeteredAIProvider,
} from "./ai-provider";
import { AIProviderResponseError } from "./ai-provider";
import { withNetworkRetry } from "./network-retry";
import type { ProviderDefinition } from "./model-catalog";

const REQUEST_TIMEOUT_MS = 60_000;
const MAX_NETWORK_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 1_000;

export interface ProviderRuntimeOptions {
  apiKey: string;
  model: string;
  /** 可选覆盖接口地址（自建代理/网关）。 */
  baseUrl?: string | null;
}

function parseTokenCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}${path}`;
}

/**
 * OpenAI 兼容供应商的 endpoint 是完整地址；自建网关覆盖时只能替换
 * origin，不能把 `http://gw` 和 `https://api.deepseek.com/chat/completions`
 * 拼在一起（否则 fetch 直接 ERR_INVALID_URL）。
 */
function endpointPath(endpoint: string): string {
  if (!/^https?:\/\//i.test(endpoint)) return endpoint;
  try {
    const url = new URL(endpoint);
    return `${url.pathname}${url.search}`;
  } catch {
    return endpoint;
  }
}

export function resolveOpenAICompatibleUrl(
  baseUrl: string | null | undefined,
  endpoint: string,
): string {
  const base = (baseUrl ?? "").trim();
  if (!base) return endpoint;
  return joinUrl(base, endpointPath(endpoint));
}

function extractJsonContent(
  providerLabel: string,
  content: string | null | undefined,
  usage: GenerateJsonResult["usage"],
): unknown {
  if (typeof content !== "string" || content.trim().length === 0) {
    throw new AIProviderResponseError(`${providerLabel} 响应缺少可解析内容。`, usage);
  }
  try {
    return parseJsonOutput(content);
  } catch (error) {
    throw new AIProviderResponseError(
      error instanceof Error ? error.message : "AI 输出不是有效 JSON。",
      usage,
    );
  }
}

interface OpenAICompatibleConfig {
  provider: ProviderDefinition;
  endpoint: string;
  extraHeaders?: Record<string, string>;
  /** MiniMax 等需要额外字段时在这里加。 */
  extraBody?: Record<string, unknown>;
}

interface OpenAICompatibleResponse {
  choices?: Array<{
    finish_reason?: string | null;
    message?: { content?: string | null };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

/** OpenAI Chat Completions 协议（DeepSeek / OpenAI / MiniMax / OpenRouter / 智谱都兼容）。 */
export class OpenAICompatibleProvider implements MeteredAIProvider {
  constructor(
    private readonly config: OpenAICompatibleConfig,
    private readonly options: ProviderRuntimeOptions,
  ) {}

  async generateJson(request: GenerateJsonRequest): Promise<unknown> {
    return (await this.generateJsonWithUsage(request)).data;
  }

  async generateJsonWithUsage({
    systemPrompt,
    userPrompt,
    temperature = 0.2,
    maxTokens = 1_400,
  }: GenerateJsonRequest): Promise<GenerateJsonResult> {
    const { provider } = this.config;
    const response = await withNetworkRetry(
      () =>
        fetch(resolveOpenAICompatibleUrl(this.options.baseUrl, this.config.endpoint), {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.options.apiKey}`,
            "Content-Type": "application/json",
            ...(this.config.extraHeaders ?? {}),
          },
          body: JSON.stringify({
            model: this.options.model,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
            response_format: { type: "json_object" },
            temperature,
            max_tokens: maxTokens,
            stream: false,
            ...(this.config.extraBody ?? {}),
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }),
      {
        maxRetries: MAX_NETWORK_RETRIES,
        baseDelayMs: RETRY_BASE_DELAY_MS,
        operationName: provider.label,
      },
    );

    if (!response.ok) {
      throw new Error(`${provider.label} 请求失败（HTTP ${response.status}）。`);
    }

    const payload = (await response.json()) as OpenAICompatibleResponse;
    const usage = {
      inputTokens: parseTokenCount(payload.usage?.prompt_tokens),
      outputTokens: parseTokenCount(payload.usage?.completion_tokens),
      totalTokens: parseTokenCount(payload.usage?.total_tokens),
    };
    return {
      data: extractJsonContent(
        provider.label,
        payload.choices?.[0]?.message?.content,
        usage,
      ),
      usage,
    };
  }
}

interface AnthropicResponse {
  content?: Array<{ type?: string; text?: string }>;
  usage?: { input_tokens?: number; output_tokens?: number };
}

export class AnthropicProvider implements MeteredAIProvider {
  constructor(
    private readonly provider: ProviderDefinition,
    private readonly options: ProviderRuntimeOptions,
  ) {}

  async generateJson(request: GenerateJsonRequest): Promise<unknown> {
    return (await this.generateJsonWithUsage(request)).data;
  }

  async generateJsonWithUsage({
    systemPrompt,
    userPrompt,
    temperature = 0.2,
    maxTokens = 1_400,
  }: GenerateJsonRequest): Promise<GenerateJsonResult> {
    const base = (this.options.baseUrl ?? "https://api.anthropic.com").replace(
      /\/+$/,
      "",
    );
    const response = await withNetworkRetry(
      () =>
        fetch(`${base}/v1/messages`, {
          method: "POST",
          headers: {
            "x-api-key": this.options.apiKey,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: this.options.model,
            max_tokens: maxTokens,
            temperature,
            system: systemPrompt,
            messages: [{ role: "user", content: userPrompt }],
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }),
      {
        maxRetries: MAX_NETWORK_RETRIES,
        baseDelayMs: RETRY_BASE_DELAY_MS,
        operationName: this.provider.label,
      },
    );

    if (!response.ok) {
      throw new Error(`${this.provider.label} 请求失败（HTTP ${response.status}）。`);
    }

    const payload = (await response.json()) as AnthropicResponse;
    const text = (payload.content ?? [])
      .filter((part) => part.type === "text" && typeof part.text === "string")
      .map((part) => part.text)
      .join("\n");
    const inputTokens = parseTokenCount(payload.usage?.input_tokens);
    const outputTokens = parseTokenCount(payload.usage?.output_tokens);
    const usage = {
      inputTokens,
      outputTokens,
      totalTokens:
        inputTokens === null && outputTokens === null
          ? null
          : (inputTokens ?? 0) + (outputTokens ?? 0),
    };
    return {
      data: extractJsonContent(this.provider.label, text, usage),
      usage,
    };
  }
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

export class GeminiProvider implements MeteredAIProvider {
  constructor(
    private readonly provider: ProviderDefinition,
    private readonly options: ProviderRuntimeOptions,
  ) {}

  async generateJson(request: GenerateJsonRequest): Promise<unknown> {
    return (await this.generateJsonWithUsage(request)).data;
  }

  async generateJsonWithUsage({
    systemPrompt,
    userPrompt,
    temperature = 0.2,
    maxTokens = 1_400,
  }: GenerateJsonRequest): Promise<GenerateJsonResult> {
    const base = (
      this.options.baseUrl ?? "https://generativelanguage.googleapis.com"
    ).replace(/\/+$/, "");
    const model = encodeURIComponent(this.options.model);
    const response = await withNetworkRetry(
      () =>
        fetch(`${base}/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: {
            "x-goog-api-key": this.options.apiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
            generationConfig: {
              temperature,
              maxOutputTokens: maxTokens,
              responseMimeType: "application/json",
            },
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }),
      {
        maxRetries: MAX_NETWORK_RETRIES,
        baseDelayMs: RETRY_BASE_DELAY_MS,
        operationName: this.provider.label,
      },
    );

    if (!response.ok) {
      throw new Error(`${this.provider.label} 请求失败（HTTP ${response.status}）。`);
    }

    const payload = (await response.json()) as GeminiResponse;
    const text = (payload.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text ?? "")
      .join("");
    const usage = {
      inputTokens: parseTokenCount(payload.usageMetadata?.promptTokenCount),
      outputTokens: parseTokenCount(payload.usageMetadata?.candidatesTokenCount),
      totalTokens: parseTokenCount(payload.usageMetadata?.totalTokenCount),
    };
    return {
      data: extractJsonContent(this.provider.label, text, usage),
      usage,
    };
  }
}

const OPENAI_COMPATIBLE_ENDPOINTS: Record<string, string> = {
  // 配置的是“基础地址 + 路径”，baseUrl 为空时用 provider 官方地址。
  deepseek: "https://api.deepseek.com/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
  minimax: "https://api.minimax.chat/v1/text/chatcompletion_v2",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  zhipu: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
};

/** 按协议创建适配器；未知协议直接报错，不静默降级。 */
export function createProviderAdapter(
  provider: ProviderDefinition,
  options: ProviderRuntimeOptions,
): MeteredAIProvider {
  if (provider.protocol === "anthropic-messages") {
    return new AnthropicProvider(provider, options);
  }
  if (provider.protocol === "gemini-generate") {
    return new GeminiProvider(provider, options);
  }
  const endpoint = OPENAI_COMPATIBLE_ENDPOINTS[provider.id];
  if (!endpoint) {
    throw new Error(`未配置 ${provider.label} 的接口地址。`);
  }
  return new OpenAICompatibleProvider(
    {
      provider,
      endpoint,
      extraHeaders:
        provider.id === "openrouter"
          ? {
              // OpenRouter 文档建议带来源标识，便于其统计与限流。
              "HTTP-Referer": "https://career-ai-os.local",
              "X-Title": "Career OS",
            }
          : undefined,
    },
    options,
  );
}
