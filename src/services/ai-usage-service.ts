import "server-only";

import { userDataRepository } from "@/data/repository";
import { buildDailyQuotaMessage } from "@/lib/quota-message";
import { loadRateLimitConfig } from "@/lib/rate-limit-policy";
import type { UserDataRepository } from "@/data/user-data-repository";
import type {
  AIUsageFeature,
  AIUsagePrincipal,
  AIUsageRecord,
  AIUsageStatus,
  AIUsageTokenCount,
} from "@/types/ai-usage";

// 默认值：登录 50 次/天、50 万 token/天，游客 3 次/天（用户 2026-11-29 拍板）。
const GUEST_DAILY_LIMIT = 3;
const USER_DAILY_LIMIT = 50;
const GUEST_DAILY_TOKEN_LIMIT = 120_000;
const USER_DAILY_TOKEN_LIMIT = 500_000;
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
        buildDailyQuotaMessage({ kind: "calls", limit: dailyLimit, now }),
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
        buildDailyQuotaMessage({
          kind: "calls",
          limit: dailyLimit ?? loadRateLimitConfig().aiPlatformUserDailyCalls,
          now,
        }),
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

  async recordUsage(
    recordId: string,
    status: AIUsageStatus,
    usage: AIUsageTokenCount,
  ): Promise<void> {
    await this.repository.updateAIUsageRecord(recordId, status, usage);
  }
}

export const aiUsageService = new AIUsageService(userDataRepository);
