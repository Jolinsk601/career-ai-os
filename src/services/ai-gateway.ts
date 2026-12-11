import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import type {
  AIProvider,
  GenerateJsonRequest,
  GenerateJsonResult,
  MeteredAIProvider,
} from "@/providers/ai-provider";
import { AIProviderResponseError } from "@/providers/ai-provider";
import { createProviderAdapter } from "@/providers/http-llm-providers";
import { aiModelSettingsService } from "@/services/ai-model-settings-service";
import {
  AIUsageError,
  aiUsageService,
  type AIUsageReservation,
} from "@/services/ai-usage-service";
import { rateLimitService } from "@/services/rate-limit-service";
import type {
  AIUsageFeature,
  AIUsagePrincipal,
  AIUsageTokenCount,
} from "@/types/ai-usage";

interface AIGatewayContext {
  adapter: MeteredAIProvider;
  reservation: AIUsageReservation | null;
  usage: AIUsageTokenCount;
}

const gatewayStorage = new AsyncLocalStorage<AIGatewayContext>();

function addTokenCount(current: number | null, next: number | null): number | null {
  if (current === null && next === null) return null;
  return (current ?? 0) + (next ?? 0);
}

function estimateRequestTokens(request: GenerateJsonRequest): number {
  const promptCharacters =
    request.systemPrompt.length + request.userPrompt.length;
  return Math.ceil(promptCharacters / 2) + (request.maxTokens ?? 1_400);
}

function accumulateUsage(
  context: AIGatewayContext,
  usage: AIUsageTokenCount,
): void {
  context.usage = {
    inputTokens: addTokenCount(context.usage.inputTokens, usage.inputTokens),
    outputTokens: addTokenCount(context.usage.outputTokens, usage.outputTokens),
    totalTokens: addTokenCount(context.usage.totalTokens, usage.totalTokens),
  };
}

class AIGatewayProvider implements MeteredAIProvider {
  async generateJson(request: GenerateJsonRequest): Promise<unknown> {
    return (await this.generateJsonWithUsage(request)).data;
  }

  async generateJsonWithUsage(
    request: GenerateJsonRequest,
  ): Promise<GenerateJsonResult> {
    const context = gatewayStorage.getStore();
    if (!context) {
      throw new Error("AI_GATEWAY_CONTEXT_REQUIRED");
    }

    if (context.reservation) {
      aiUsageService.assertTokenBudget(
        context.reservation,
        estimateRequestTokens(request) + (context.usage.totalTokens ?? 0),
      );
    }
    try {
      const result = await context.adapter.generateJsonWithUsage(request);
      accumulateUsage(context, result.usage);
      return result;
    } catch (error) {
      if (error instanceof AIProviderResponseError) {
        accumulateUsage(context, error.usage);
      }
      throw error;
    }
  }
}

export const aiGatewayProvider: AIProvider = new AIGatewayProvider();

export class AIGateway {
  /**
   * 统一入口：只使用环境变量托管的平台模型，并计入每日额度。
   * 不读取用户保存的个人 API Key，也不能用它跳过日限额。
   */
  async execute<T>(
    principal: AIUsagePrincipal,
    feature: AIUsageFeature,
    operation: () => Promise<T>,
  ): Promise<T> {
    const runtime = await aiModelSettingsService.resolveRuntime(principal);
    const resolvedPrincipal: AIUsagePrincipal = {
      ...principal,
      keySource: "platform",
    };

    // 游客：先过 IP 维度防刷，再走 cookie 的每日额度（BUG-REAL-03）。
    if (resolvedPrincipal.userType === "guest" && resolvedPrincipal.ip) {
      const ipGate = await rateLimitService.checkGuestAiIp(
        resolvedPrincipal.ip,
      );
      if (!ipGate.allowed) {
        throw new AIUsageError("GUEST_IP_RATE_LIMITED", ipGate.message);
      }
      await rateLimitService.recordGuestAiIp(resolvedPrincipal.ip);
    }

    const reservation = await aiUsageService.beginUsage(resolvedPrincipal, feature);

    const context: AIGatewayContext = {
      adapter: createProviderAdapter(runtime.provider, {
        apiKey: runtime.apiKey,
        model: runtime.model,
        baseUrl: process.env.CAREER_OS_LLM_BASE_URL_OVERRIDE || null,
      }),
      reservation,
      usage: { inputTokens: null, outputTokens: null, totalTokens: null },
    };

    try {
      const result = await gatewayStorage.run(context, operation);
      if (reservation) {
        await aiUsageService.recordUsage(reservation.recordId, "succeeded", context.usage);
      }
      return result;
    } catch (error) {
      if (reservation) {
        await aiUsageService.recordUsage(reservation.recordId, "failed", context.usage);
      }
      throw error;
    }
  }
}

export const aiGateway = new AIGateway();
