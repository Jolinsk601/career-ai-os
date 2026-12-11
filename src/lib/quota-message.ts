/**
 * 「今日额度已用完」提示文案：带额度数字与北京时间重置时间。
 *
 * 只提示不改变判定；重置时刻固定为北京时间次日 00:00（UTC+8，无夏令时）。
 */
const CHINA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface QuotaResetInfo {
  /** 下次重置时间（ISO，UTC）。 */
  resetAt: string;
  /** 例如「11-30 00:00」。 */
  resetLabel: string;
  /** 距重置还有几小时（向上取整，最小 1）。 */
  hoursUntilReset: number;
}

export function getQuotaResetInfo(now: Date = new Date()): QuotaResetInfo {
  const shifted = new Date(now.getTime() + CHINA_OFFSET_MS);
  const startOfTodayUtc =
    Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate(),
    ) - CHINA_OFFSET_MS;
  const resetMs = startOfTodayUtc + DAY_MS;
  const resetLocal = new Date(resetMs + CHINA_OFFSET_MS);
  const month = String(resetLocal.getUTCMonth() + 1).padStart(2, "0");
  const day = String(resetLocal.getUTCDate()).padStart(2, "0");
  return {
    resetAt: new Date(resetMs).toISOString(),
    resetLabel: `${month}-${day} 00:00`,
    hoursUntilReset: Math.max(
      1,
      Math.ceil((resetMs - now.getTime()) / (60 * 60 * 1000)),
    ),
  };
}

/** 登录用户日调用用尽时，所有 AI 入口统一展示这句。 */
export const DAILY_AI_QUOTA_EXHAUSTED_MESSAGE =
  "今日免费 AI 额度（30次）已用完，将于明日 00:00 自动恢复";

export function buildDailyQuotaMessage(input: {
  kind: "calls" | "tokens";
  limit: number;
  now?: Date;
}): string {
  const reset = getQuotaResetInfo(input.now);
  const amount =
    input.kind === "calls"
      ? `每天 ${input.limit} 次`
      : `每天 ${(input.limit / 10_000).toFixed(0)} 万 token`;
  return `今日 AI 分析${input.kind === "calls" ? "次数" : " Token 额度"}已用完（${amount}）。额度将在北京时间 ${reset.resetLabel} 重置（约 ${reset.hoursUntilReset} 小时后）。`;
}
