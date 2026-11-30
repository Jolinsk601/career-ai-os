import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type CatalogModule = typeof import("@/providers/model-catalog");
type ProvidersModule = typeof import("@/providers/http-llm-providers");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const {
  PROVIDER_DEFINITIONS,
  getProviderDefinition,
  isValidModelId,
  isProviderId,
} = (await jiti.import("@/providers/model-catalog.ts")) as CatalogModule;
const { createProviderAdapter } = (await jiti.import(
  "@/providers/http-llm-providers.ts",
)) as ProvidersModule;

interface CapturedRequest {
  url: string;
  init: RequestInit;
  body: Record<string, unknown>;
}

function mockFetch(responseBody: unknown, status = 200): CapturedRequest[] {
  const captured: CapturedRequest[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const asString = typeof url === "string" ? url : url.toString();
    captured.push({
      url: asString,
      init: init ?? {},
      body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
    });
    return new Response(JSON.stringify(responseBody), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  return captured;
}

const request = {
  systemPrompt: "只输出 JSON",
  userPrompt: "给出结果",
  maxTokens: 100,
  temperature: 0,
};

test("七家供应商都已登记，且默认模型可用", () => {
  assert.deepEqual(
    PROVIDER_DEFINITIONS.map((provider) => provider.id),
    ["deepseek", "openai", "anthropic", "minimax", "openrouter", "gemini", "zhipu"],
  );
  for (const provider of PROVIDER_DEFINITIONS) {
    assert.ok(isValidModelId(provider.defaultModel), provider.id);
    assert.ok(provider.docsUrl.startsWith("https://"), provider.id);
  }
  assert.equal(isProviderId("claude"), false);
  assert.equal(getProviderDefinition("minimax")?.protocol, "openai-chat");
});

test("OpenAI 兼容协议：DeepSeek 用官方地址与 Bearer 鉴权", async () => {
  const captured = mockFetch({
    choices: [{ finish_reason: "stop", message: { content: '{"ok":true}' } }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  });
  const adapter = createProviderAdapter(getProviderDefinition("deepseek")!, {
    apiKey: "test-key",
    model: "deepseek-chat",
  });
  const result = await adapter.generateJsonWithUsage(request);
  assert.deepEqual(result.data, { ok: true });
  assert.equal(captured[0].url, "https://api.deepseek.com/chat/completions");
  assert.equal(
    (captured[0].init.headers as Record<string, string>).Authorization,
    "Bearer test-key",
  );
  assert.equal(captured[0].body.model, "deepseek-chat");
  assert.deepEqual(captured[0].body.response_format, { type: "json_object" });
});

test("OpenAI / 智谱 / MiniMax / OpenRouter 的地址符合官方文档", async () => {
  const cases: Array<[string, string]> = [
    ["openai", "https://api.openai.com/v1/chat/completions"],
    ["zhipu", "https://open.bigmodel.cn/api/paas/v4/chat/completions"],
    ["minimax", "https://api.minimax.chat/v1/text/chatcompletion_v2"],
    ["openrouter", "https://openrouter.ai/api/v1/chat/completions"],
  ];
  for (const [providerId, expectedUrl] of cases) {
    const captured = mockFetch({
      choices: [{ finish_reason: "stop", message: { content: '{"ok":1}' } }],
    });
    const adapter = createProviderAdapter(getProviderDefinition(providerId)!, {
      apiKey: "k",
      model: "m",
    });
    await adapter.generateJson(request);
    assert.equal(captured[0].url, expectedUrl, providerId);
  }
});

test("Anthropic 用 x-api-key + anthropic-version，并解析 content 数组", async () => {
  const captured = mockFetch({
    content: [{ type: "text", text: '{"ok":"claude"}' }],
    usage: { input_tokens: 12, output_tokens: 8 },
  });
  const adapter = createProviderAdapter(getProviderDefinition("anthropic")!, {
    apiKey: "anthropic-key",
    model: "claude-sonnet-4-5-20250929",
  });
  const result = await adapter.generateJsonWithUsage(request);
  assert.deepEqual(result.data, { ok: "claude" });
  assert.deepEqual(result.usage, {
    inputTokens: 12,
    outputTokens: 8,
    totalTokens: 20,
  });
  assert.equal(captured[0].url, "https://api.anthropic.com/v1/messages");
  const headers = captured[0].init.headers as Record<string, string>;
  assert.equal(headers["x-api-key"], "anthropic-key");
  assert.equal(headers["anthropic-version"], "2023-06-01");
});

test("Gemini 用 x-goog-api-key 与 responseMimeType，解析 usageMetadata", async () => {
  const captured = mockFetch({
    candidates: [{ content: { parts: [{ text: '{"ok":"gemini"}' }] } }],
    usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 4, totalTokenCount: 13 },
  });
  const adapter = createProviderAdapter(getProviderDefinition("gemini")!, {
    apiKey: "gemini-key",
    model: "gemini-2.5-flash",
  });
  const result = await adapter.generateJsonWithUsage(request);
  assert.deepEqual(result.data, { ok: "gemini" });
  assert.equal(result.usage.totalTokens, 13);
  assert.equal(
    captured[0].url,
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
  );
  assert.equal(
    (captured[0].init.headers as Record<string, string>)["x-goog-api-key"],
    "gemini-key",
  );
  const generationConfig = captured[0].body.generationConfig as Record<string, unknown>;
  assert.equal(generationConfig.responseMimeType, "application/json");
});

test("供应商返回非 JSON 内容时报 AIProviderResponseError，而不是静默返回空对象", async () => {
  mockFetch({
    choices: [{ finish_reason: "stop", message: { content: "这不是 JSON" } }],
  });
  const adapter = createProviderAdapter(getProviderDefinition("deepseek")!, {
    apiKey: "k",
    model: "m",
  });
  await assert.rejects(() => adapter.generateJson(request), /JSON|解析/);
});

test("HTTP 4xx 抛错且不重试成假成功", async () => {
  mockFetch({ error: "invalid key" }, 401);
  const adapter = createProviderAdapter(getProviderDefinition("openai")!, {
    apiKey: "bad",
    model: "gpt-4.1-mini",
  });
  await assert.rejects(() => adapter.generateJson(request), /HTTP 401/);
});

test("自建网关覆盖时只替换 origin，不把两段地址拼接", async () => {
  const captured = mockFetch({
    choices: [{ message: { content: '{"ok":true}' } }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  });
  const adapter = createProviderAdapter(getProviderDefinition("deepseek")!, {
    apiKey: "test-key",
    model: "deepseek-chat",
    baseUrl: "http://127.0.0.1:3399",
  });
  await adapter.generateJson({
    systemPrompt: "s",
    userPrompt: "u",
    maxTokens: 100,
  });
  assert.equal(captured[0]!.url, "http://127.0.0.1:3399/chat/completions");
});
