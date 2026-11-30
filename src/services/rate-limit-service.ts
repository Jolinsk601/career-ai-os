import "server-only";

import { randomUUID } from "node:crypto";

import { userDataRepository } from "@/data/repository";
import {
  evaluateHourlyAttempts,
  evaluateLoginLock,
  loadRateLimitConfig,
  type RateLimitDecision,
} from "@/lib/rate-limit-policy";
import { isoBefore } from "@/lib/time-window";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

async function record(
  bucket: string,
  subject: string,
  outcome: "attempt" | "failure" | "success",
  weight = 1,
): Promise<void> {
  await userDataRepository.recordRateLimitEvent({
    id: `rl_${randomUUID()}`,
    bucket,
    subject,
    outcome,
    weight,
    createdAt: new Date().toISOString(),
  });
}

function loginBlockKey(email: string, ip: string): string {
  return `login:${email.toLocaleLowerCase()}:${ip}`;
}

export const rateLimitService = {
  /** 登录前检查：IP 小时配额 + 账号&IP 连续失败锁定。 */
  async checkLogin(input: { ip: string; email: string }): Promise<RateLimitDecision> {
    const config = loadRateLimitConfig();
    const now = new Date();
    const ipAttempts = await userDataRepository.countRateLimitEvents(
      "login:ip",
      input.ip,
      isoBefore(now, HOUR_MS),
    );
    const ipDecision = evaluateHourlyAttempts({
      attempts: ipAttempts,
      limit: config.loginAttemptsPerIpPerHour,
      code: "LOGIN_IP_RATE_LIMITED",
      message: "登录尝试次数过多，请稍后再试。",
    });
    if (!ipDecision.allowed) return ipDecision;

    const blockKey = loginBlockKey(input.email, input.ip);
    const blockedUntil = await userDataRepository.getRateLimitBlock(
      blockKey,
      now.toISOString(),
    );
    const consecutiveFailures =
      await userDataRepository.countConsecutiveRateLimitFailures(
        "login:account",
        blockKey,
        isoBefore(now, config.loginLockMinutes * 60 * 1000 * 4),
      );
    return evaluateLoginLock({
      consecutiveFailures,
      blockedUntil,
      now,
      config,
    });
  },

  async recordLoginAttempt(ip: string): Promise<void> {
    await record("login:ip", ip, "attempt");
  },

  /**
   * 记录一次登录失败：连续失败达到阈值时写入锁定，直到 N 分钟后。
   * 失败事件按“账号+IP”聚合，避免同一 IP 上 A 账号被 B 账号的失败连坐。
   */
  async recordLoginFailure(input: { ip: string; email: string }): Promise<void> {
    const config = loadRateLimitConfig();
    const blockKey = loginBlockKey(input.email, input.ip);
    await record("login:account", blockKey, "failure");
    const failures = await userDataRepository.countConsecutiveRateLimitFailures(
      "login:account",
      blockKey,
      isoBefore(new Date(), config.loginLockMinutes * 60 * 1000 * 4),
    );
    if (failures >= config.loginMaxFailures) {
      const blockedUntil = new Date(
        Date.now() + config.loginLockMinutes * 60 * 1000,
      ).toISOString();
      await userDataRepository.setRateLimitBlock(
        blockKey,
        blockedUntil,
        new Date().toISOString(),
      );
    }
  },

  /** 登录成功清空该账号+IP 的失败计数。 */
  async recordLoginSuccess(input: { ip: string; email: string }): Promise<void> {
    const blockKey = loginBlockKey(input.email, input.ip);
    await userDataRepository.clearRateLimitEvents("login:account", blockKey);
  },

  async checkRegister(ip: string): Promise<RateLimitDecision> {
    const config = loadRateLimitConfig();
    const now = new Date();
    const hourly = await userDataRepository.countRateLimitEvents(
      "register:ip",
      ip,
      isoBefore(now, HOUR_MS),
    );
    const hourlyDecision = evaluateHourlyAttempts({
      attempts: hourly,
      limit: config.registerPerIpPerHour,
      code: "REGISTER_IP_RATE_LIMITED",
      message: "注册过于频繁，请稍后再试。",
    });
    if (!hourlyDecision.allowed) return hourlyDecision;

    const daily = await userDataRepository.countRateLimitEvents(
      "register:ip",
      ip,
      isoBefore(now, DAY_MS),
    );
    return evaluateHourlyAttempts({
      attempts: daily,
      limit: config.registerPerIpPerDay,
      code: "REGISTER_IP_DAILY_LIMITED",
      message: "今天注册次数已达上限，请明天再试。",
      windowSeconds: DAY_MS / 1000,
    });
  },

  async recordRegisterAttempt(ip: string): Promise<void> {
    await record("register:ip", ip, "attempt");
  },

  /** 游客 AI 的 IP 维度防刷（清 cookie 不能重置；不影响登录用户）。 */
  async checkGuestAiIp(ip: string): Promise<RateLimitDecision> {
    const config = loadRateLimitConfig();
    const calls = await userDataRepository.countRateLimitEvents(
      "ai:guest-ip",
      ip,
      isoBefore(new Date(), HOUR_MS),
    );
    return evaluateHourlyAttempts({
      attempts: calls,
      limit: config.aiGuestPerIpPerHour,
      code: "GUEST_IP_RATE_LIMITED",
      message:
        "当前网络下的游客 AI 试用次数过多，请稍后再试；登录后可使用你的每日额度。",
    });
  },

  async recordGuestAiIp(ip: string): Promise<void> {
    await record("ai:guest-ip", ip, "attempt");
  },

  /** 用户自填 Key 的防滥用限速（不占平台额度）。 */
  async checkUserKeyAiCall(userId: string): Promise<RateLimitDecision> {
    const config = loadRateLimitConfig();
    const calls = await userDataRepository.countRateLimitEvents(
      "ai:user-key",
      userId,
      isoBefore(new Date(), HOUR_MS),
    );
    return evaluateHourlyAttempts({
      attempts: calls,
      limit: config.aiUserKeyPerHour,
      code: "AI_USER_KEY_RATE_LIMITED",
      message: "请求过于频繁，请稍后再试。",
    });
  },

  async recordUserKeyAiCall(userId: string): Promise<void> {
    await record("ai:user-key", userId, "attempt");
  },
};
