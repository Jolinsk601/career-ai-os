import "server-only";

import { randomUUID } from "node:crypto";

import { userDataRepository } from "@/data/sqlite-user-data-repository";
import {
  evaluateHourlyAttempts,
  evaluateLoginLock,
  loadRateLimitConfig,
  type RateLimitDecision,
} from "@/lib/rate-limit-policy";
import { isoBefore } from "@/lib/time-window";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function record(
  bucket: string,
  subject: string,
  outcome: "attempt" | "failure" | "success",
  weight = 1,
): void {
  userDataRepository.recordRateLimitEvent({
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
  checkLogin(input: { ip: string; email: string }): RateLimitDecision {
    const config = loadRateLimitConfig();
    const now = new Date();
    const ipAttempts = userDataRepository.countRateLimitEvents(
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
    const blockedUntil = userDataRepository.getRateLimitBlock(
      blockKey,
      now.toISOString(),
    );
    const consecutiveFailures =
      userDataRepository.countConsecutiveRateLimitFailures(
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

  recordLoginAttempt(ip: string): void {
    record("login:ip", ip, "attempt");
  },

  /**
   * 记录一次登录失败：连续失败达到阈值时写入锁定，直到 N 分钟后。
   * 失败事件按“账号+IP”聚合，避免同一 IP 上 A 账号被 B 账号的失败连坐。
   */
  recordLoginFailure(input: { ip: string; email: string }): void {
    const config = loadRateLimitConfig();
    const blockKey = loginBlockKey(input.email, input.ip);
    record("login:account", blockKey, "failure");
    const failures = userDataRepository.countConsecutiveRateLimitFailures(
      "login:account",
      blockKey,
      isoBefore(new Date(), config.loginLockMinutes * 60 * 1000 * 4),
    );
    if (failures >= config.loginMaxFailures) {
      const blockedUntil = new Date(
        Date.now() + config.loginLockMinutes * 60 * 1000,
      ).toISOString();
      userDataRepository.setRateLimitBlock(
        blockKey,
        blockedUntil,
        new Date().toISOString(),
      );
    }
  },

  /** 登录成功清空该账号+IP 的失败计数。 */
  recordLoginSuccess(input: { ip: string; email: string }): void {
    const blockKey = loginBlockKey(input.email, input.ip);
    userDataRepository.clearRateLimitEvents("login:account", blockKey);
  },

  checkRegister(ip: string): RateLimitDecision {
    const config = loadRateLimitConfig();
    const now = new Date();
    const hourly = userDataRepository.countRateLimitEvents(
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

    const daily = userDataRepository.countRateLimitEvents(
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

  recordRegisterAttempt(ip: string): void {
    record("register:ip", ip, "attempt");
  },

  /** 用户自填 Key 的防滥用限速（不占平台额度）。 */
  checkUserKeyAiCall(userId: string): RateLimitDecision {
    const config = loadRateLimitConfig();
    const calls = userDataRepository.countRateLimitEvents(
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

  recordUserKeyAiCall(userId: string): void {
    record("ai:user-key", userId, "attempt");
  },
};
