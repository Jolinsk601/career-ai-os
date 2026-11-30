import { getCurrentUser } from "@/lib/auth";
import { createProviderAdapter } from "@/providers/http-llm-providers";
import {
  ModelSettingsError,
  aiModelSettingsService,
} from "@/services/ai-model-settings-service";
import { AIUsageError } from "@/services/ai-usage-service";
import { rateLimitService } from "@/services/rate-limit-service";

export const runtime = "nodejs";
export const maxDuration = 30;

const TEST_TIMEOUT_MS = 20_000;

/**
 * 连通性测试：真的向供应商发一个最小 JSON 请求。
 * 只返回成功/失败与耗时，不回传 Key，也不把供应商原始错误体透出（可能含请求 id 之外的信息）。
 */
export async function POST(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "请先登录。" }, { status: 401 });
  }

  let providerId = "";
  try {
    const body = (await request.json()) as Record<string, unknown>;
    providerId = typeof body.providerId === "string" ? body.providerId : "";
  } catch {
    return Response.json({ error: "请求体必须是有效 JSON。" }, { status: 400 });
  }

  // 测试也会真实消耗供应商额度，做一层防刷。
  const gate = await rateLimitService.checkUserKeyAiCall(`test:${user.id}`);
  if (!gate.allowed) {
    return Response.json(
      { error: gate.message, code: gate.code },
      { status: 429, headers: { "Retry-After": String(gate.retryAfterSeconds) } },
    );
  }

  let runtime;
  try {
    runtime = await aiModelSettingsService.resolveRuntimeForProvider(
      user.id,
      providerId,
    );
  } catch (error) {
    if (error instanceof ModelSettingsError) {
      return Response.json(
        { ok: false, error: error.message, code: error.code },
        { status: 400 },
      );
    }
    if (error instanceof AIUsageError) {
      return Response.json(
        { ok: false, error: error.message, code: error.code },
        { status: 400 },
      );
    }
    return Response.json({ ok: false, error: "连通性测试失败。" }, { status: 500 });
  }

  await rateLimitService.recordUserKeyAiCall(`test:${user.id}`);
  const startedAt = Date.now();
  try {
    const adapter = createProviderAdapter(runtime.provider, {
      apiKey: runtime.apiKey,
      model: runtime.model,
      baseUrl: process.env.CAREER_OS_LLM_BASE_URL_OVERRIDE || null,
    });
    await Promise.race([
      adapter.generateJson({
        systemPrompt: "你是连通性测试。只输出 JSON。",
        userPrompt: '返回 {"ok":true}。',
        maxTokens: 32,
        temperature: 0,
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("timeout")), TEST_TIMEOUT_MS),
      ),
    ]);
    return Response.json({
      ok: true,
      providerId: runtime.provider.id,
      model: runtime.model,
      keySource: runtime.keySource,
      latencyMs: Date.now() - startedAt,
    });
  } catch (error) {
    const message =
      error instanceof Error && error.message === "timeout"
        ? "连接超时，请检查网络或 Key 是否有效。"
        : "连接失败：Key 无效、额度不足或网络不可达。";
    console.warn(
      "[AIConnectivityTest] failed",
      runtime.provider.id,
      error instanceof Error ? error.message : error,
    );
    return Response.json(
      {
        ok: false,
        providerId: runtime.provider.id,
        model: runtime.model,
        keySource: runtime.keySource,
        latencyMs: Date.now() - startedAt,
        error: message,
      },
      { status: 200 },
    );
  }
}
