import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import type {
  AIProvider,
  GenerateJsonRequest,
} from "@/providers/ai-provider";
import { AIProviderResponseError } from "@/providers/ai-provider";
import { deepSeekProvider } from "@/providers/deepseek-provider";
import {
  aiUsageService,
  type AIUsageReservation,
} from "@/services/ai-usage-service";
import type {
  AIUsageFeature,
  AIUsagePrincipal,
  AIUsageTokenCount,
} from "@/types/ai-usage";

interface AIGatewayContext {
  reservation: AIUsageReservation;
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

class AIGatewayProvider implements AIProvider {
  async generateJson(request: GenerateJsonRequest): Promise<unknown> {
    const context = gatewayStorage.getStore();
    if (!context) {
      throw new Error("AI_GATEWAY_CONTEXT_REQUIRED");
    }

    aiUsageService.assertTokenBudget(
      context.reservation,
      estimateRequestTokens(request) + (context.usage.totalTokens ?? 0),
    );
    try {
      const result = await deepSeekProvider.generateJsonWithUsage(request);
      accumulateUsage(context, result.usage);
      return result.data;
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
  async execute<T>(
    principal: AIUsagePrincipal,
    feature: AIUsageFeature,
    operation: () => Promise<T>,
  ): Promise<T> {
    const reservation = aiUsageService.beginUsage(principal, feature);
    const context: AIGatewayContext = {
      reservation,
      usage: { inputTokens: null, outputTokens: null, totalTokens: null },
    };

    try {
      const result = await gatewayStorage.run(context, operation);
      aiUsageService.recordUsage(
        reservation.recordId,
        "succeeded",
        context.usage,
      );
      return result;
    } catch (error) {
      aiUsageService.recordUsage(
        reservation.recordId,
        "failed",
        context.usage,
      );
      throw error;
    }
  }
}

export const aiGateway = new AIGateway();
