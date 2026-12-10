import "server-only";

import { userDataRepository } from "@/data/repository";
import {
  DAILY_AI_QUOTA_EXHAUSTED_MESSAGE,
  buildDailyQuotaMessage,
} from "@/lib/quota-message";
import type { UserDataRepository } from "@/data/user-data-repository";
import type {
  AIUsageFeature,
  AIUsagePrincipal,
  AIUsageRecord,
  AIUsageStatus,
  AIUsageTokenCount,
} from "@/types/ai-usage";

// 默认值：登录用户每天 30 次、30 万 token，游客每天 3 次。
const GUEST_DAILY_LIMIT = 3;
const USER_DAILY_LIMIT = 30;
const GUEST_DAILY_TOKEN_LIMIT = 120_000;
const USER_DAILY_TOKEN_LIMIT = 300_000;
const CHINA_TIME_OFFSET_MS = 8 * 60 * 60 * 1000;

export type AIUsageErrorCode =
  | "DAILY_LIMIT_REACHED"
  | "TOKEN_BUDGET_EXCEEDED"
  | "PROVIDER_KEY_MISSING"
  | "KEY_STORAGE_UNAVAILABLE"
  | "GUEST_IP_RATE_LIMITED";

export class AIUsageError extends Error {
  constructor(
    public readonly code: AIUsageErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AIUsageError";
  }
}

export interface AIUsageReservation {
  recordId: string;
  principal: AIUsagePrincipal;
  feature: AIUsageFeature;
  tokenLimit: number | null;
  usedTokens: number;
}

function readPositiveInteger(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function getChinaDayBounds(now = new Date()): { startAt: string; endAt: string } {
  const shifted = new Date(now.getTime() + CHINA_TIME_OFFSET_MS);
  const startTimestamp =
    Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate(),
    ) - CHINA_TIME_OFFSET_MS;
  return {
    startAt: new Date(startTimestamp).toISOString(),
    endAt: new Date(startTimestamp + 24 * 60 * 60 * 1000).toISOString(),
  };
}

function getDailyLimit(
  principal: AIUsagePrincipal,
  feature: AIUsageFeature,
): number | null {
  if (principal.userType === "developer") return null;
  // 用户自填 Key 不占平台额度，只做小时级防滥用限速。
  if (principal.keySource === "user") return null;
  void feature;
  return principal.userType === "guest"
    ? readPositiveInteger(
        "RATE_LIMIT_AI_GUEST_DAILY_CALLS",
        readPositiveInteger("AI_GATEWAY_GUEST_DAILY_LIMIT", GUEST_DAILY_LIMIT),
      )
    : readPositiveInteger(
        "RATE_LIMIT_AI_USER_DAILY_CALLS",
        readPositiveInteger("AI_GATEWAY_USER_DAILY_LIMIT", USER_DAILY_LIMIT),
      );
}

function getDailyTokenLimit(
  principal: AIUsagePrincipal,
  feature: AIUsageFeature,
): number | null {
  if (principal.userType === "developer") return null;
  if (principal.keySource === "user") return null;
  void feature;
  return principal.userType === "guest"
    ? readPositiveInteger(
        "AI_GATEWAY_GUEST_DAILY_TOKEN_LIMIT",
        GUEST_DAILY_TOKEN_LIMIT,
      )
    : readPositiveInteger(
        "RATE_LIMIT_AI_USER_DAILY_TOKENS",
        readPositiveInteger(
          "AI_GATEWAY_USER_DAILY_TOKEN_LIMIT",
          USER_DAILY_TOKEN_LIMIT,
        ),
      );
}

export class AIUsageService {
  constructor(private readonly repository: UserDataRepository) {}

  async checkUsage(
    principal: AIUsagePrincipal,
    feature: AIUsageFeature,
    now = new Date(),
  ): Promise<void> {
    const dailyLimit = getDailyLimit(principal, feature);
    if (dailyLimit === null) return;
    const { startAt, endAt } = getChinaDayBounds(now);
    const count = await this.repository.countAIUsageRecords(
      principal.id,
      feature,
      startAt,
      endAt,
    );
    if (count >= dailyLimit) {
      throw new AIUsageError(
        "DAILY_LIMIT_REACHED",
        DAILY_AI_QUOTA_EXHAUSTED_MESSAGE,
      );
    }
  }

  async beginUsage(
    principal: AIUsagePrincipal,
    feature: AIUsageFeature,
    now = new Date(),
  ): Promise<AIUsageReservation> {
    const dailyLimit = getDailyLimit(principal, feature);
    const tokenLimit = getDailyTokenLimit(principal, feature);
    const { startAt, endAt } = getChinaDayBounds(now);
    const usedTokens = await this.repository.sumAIUsageTokens(
      principal.id,
      startAt,
      endAt,
    );
    if (tokenLimit !== null && usedTokens >= tokenLimit) {
      throw new AIUsageError(
        "TOKEN_BUDGET_EXCEEDED",
        buildDailyQuotaMessage({ kind: "tokens", limit: tokenLimit, now }),
      );
    }

    const record: AIUsageRecord = {
      id: crypto.randomUUID(),
      userId: principal.id,
      feature,
      status: "pending",
      inputTokens: null,
      outputTokens: null,
      totalTokens: null,
      createdAt: now.toISOString(),
    };
    const reserved = await this.repository.reserveAIUsageRecord(
      record,
      dailyLimit,
      startAt,
      endAt,
    );
    if (!reserved) {
      throw new AIUsageError(
        "DAILY_LIMIT_REACHED",
        DAILY_AI_QUOTA_EXHAUSTED_MESSAGE,
      );
    }

    return { recordId: record.id, principal, feature, tokenLimit, usedTokens };
  }

  assertTokenBudget(
    reservation: AIUsageReservation,
    estimatedTokens: number,
  ): void {
    if (
      reservation.tokenLimit !== null &&
      reservation.usedTokens + estimatedTokens > reservation.tokenLimit
    ) {
      throw new AIUsageError(
        "TOKEN_BUDGET_EXCEEDED",
        "本次AI分析预计超出今日Token预算",
      );
    }
  }

  async getDailyQuota(
    principal: AIUsagePrincipal,
    now = new Date(),
  ): Promise<{ used: number; limit: number | null; remaining: number | null }> {
    const limit = getDailyLimit(principal, "career_coach");
    const { startAt, endAt } = getChinaDayBounds(now);
    const used = await this.repository.countAIUsageRecords(
      principal.id,
      "career_coach",
      startAt,
      endAt,
    );
    return {
      used,
      limit,
      remaining: limit === null ? null : Math.max(0, limit - used),
    };
  }

  async recordUsage(
    recordId: string,
    status: AIUsageStatus,
    usage: AIUsageTokenCount,
  ): Promise<void> {
    await this.repository.updateAIUsageRecord(recordId, status, usage);
  }
}

export const aiUsageService = new AIUsageService(userDataRepository);
