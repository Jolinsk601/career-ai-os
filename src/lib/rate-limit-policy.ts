/**
 * 限流口径（用户已拍板，数字全部可配置）。
 *
 * - 登录：同一账号 + 同一 IP 连续失败 5 次锁 15 分钟；同 IP 每小时登录尝试 ≤ 30 次。
 * - 注册：同 IP 每小时 5 次、每天 20 次。
 * - AI：只限平台 Key。登录用户每天 30 次 / 30 万 token，游客每天 3 次。
 *   用户自填 Key 不占平台额度，只做防滥用小时限速。
 * - 附件：每用户每天 20 个、总量 100MB。
 *
 * 所有阈值都从环境变量读取，读取不到用这里的默认值。
 */
export interface RateLimitConfig {
  loginMaxFailures: number;
  loginLockMinutes: number;
  loginAttemptsPerIpPerHour: number;
  registerPerIpPerHour: number;
  registerPerIpPerDay: number;
  aiPlatformUserDailyCalls: number;
  aiPlatformUserDailyTokens: number;
  aiPlatformGuestDailyCalls: number;
  aiGuestPerIpPerHour: number;
  aiUserKeyPerHour: number;
  attachmentDailyFiles: number;
  attachmentDailyBytes: number;
}

function readInt(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export function loadRateLimitConfig(): RateLimitConfig {
  return {
    loginMaxFailures: readInt("RATE_LIMIT_LOGIN_MAX_FAILURES", 5),
    loginLockMinutes: readInt("RATE_LIMIT_LOGIN_LOCK_MINUTES", 15),
    loginAttemptsPerIpPerHour: readInt(
      "RATE_LIMIT_LOGIN_IP_PER_HOUR",
      30,
    ),
    registerPerIpPerHour: readInt("RATE_LIMIT_REGISTER_IP_PER_HOUR", 5),
    registerPerIpPerDay: readInt("RATE_LIMIT_REGISTER_IP_PER_DAY", 20),
    aiPlatformUserDailyCalls: readInt(
      "RATE_LIMIT_AI_USER_DAILY_CALLS",
      50,
    ),
    // Token 上限按次数同比例放宽（30→50 次，300k→500k token），
    // 避免“次数够但 token 不够”成为新的先到瓶颈。
    aiPlatformUserDailyTokens: readInt(
      "RATE_LIMIT_AI_USER_DAILY_TOKENS",
      500_000,
    ),
    aiPlatformGuestDailyCalls: readInt(
      "RATE_LIMIT_AI_GUEST_DAILY_CALLS",
      3,
    ),
    // 游客除了 cookie 额度，还按 IP 叠一层小时限速：清 cookie 不能无限重置。
    // 只作用于游客，登录用户不受影响（共享出口 IP 的正常用户不会被误伤）。
    aiGuestPerIpPerHour: readInt("RATE_LIMIT_AI_GUEST_IP_PER_HOUR", 30),
    aiUserKeyPerHour: readInt("RATE_LIMIT_AI_USER_KEY_PER_HOUR", 120),
    attachmentDailyFiles: readInt("RATE_LIMIT_ATTACHMENT_DAILY_FILES", 20),
    attachmentDailyBytes: readInt(
      "RATE_LIMIT_ATTACHMENT_DAILY_BYTES",
      100 * 1024 * 1024,
    ),
  };
}

export type RateLimitDecision =
  | { allowed: true }
  | {
      allowed: false;
      code: string;
      message: string;
      retryAfterSeconds: number;
    };

/** 已解锁时间 → 剩余秒数（最少 1 秒）。 */
export function secondsUntil(isoTime: string, now = new Date()): number {
  const until = Date.parse(isoTime);
  if (!Number.isFinite(until)) return 0;
  const remaining = Math.ceil((until - now.getTime()) / 1000);
  // 已过期返回 0，不能钳成 1 秒，否则过期锁永远放行不了。
  return remaining > 0 ? remaining : 0;
}

/**
 * 登录失败锁定的判定（纯函数，便于测试）。
 * consecutiveFailures 截至本次尝试前的连续失败次数。
 */
export function evaluateLoginLock(input: {
  consecutiveFailures: number;
  blockedUntil: string | null;
  now?: Date;
  config?: RateLimitConfig;
}): RateLimitDecision {
  const config = input.config ?? loadRateLimitConfig();
  const now = input.now ?? new Date();
  if (input.blockedUntil) {
    const remaining = secondsUntil(input.blockedUntil, now);
    if (remaining > 0) {
      return {
        allowed: false,
        code: "LOGIN_LOCKED",
        message: `登录尝试过于频繁，请 ${Math.ceil(remaining / 60)} 分钟后再试。`,
        retryAfterSeconds: remaining,
      };
    }
  }
  if (input.consecutiveFailures >= config.loginMaxFailures) {
    return {
      allowed: false,
      code: "LOGIN_LOCKED",
      message: `连续输错次数过多，请 ${config.loginLockMinutes} 分钟后再试。`,
      retryAfterSeconds: config.loginLockMinutes * 60,
    };
  }
  return { allowed: true };
}

export function evaluateHourlyAttempts(input: {
  attempts: number;
  limit: number;
  code: string;
  message: string;
  windowSeconds?: number;
}): RateLimitDecision {
  if (input.attempts >= input.limit) {
    return {
      allowed: false,
      code: input.code,
      message: input.message,
      retryAfterSeconds: input.windowSeconds ?? 3600,
    };
  }
  return { allowed: true };
}
