import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type PolicyModule = typeof import("@/lib/rate-limit-policy");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { evaluateLoginLock, evaluateHourlyAttempts, secondsUntil } =
  (await jiti.import("@/lib/rate-limit-policy.ts")) as PolicyModule;

const config = {
  loginMaxFailures: 5,
  loginLockMinutes: 15,
  loginAttemptsPerIpPerHour: 30,
  registerPerIpPerHour: 5,
  registerPerIpPerDay: 20,
  aiPlatformUserDailyCalls: 30,
  aiPlatformUserDailyTokens: 300_000,
  aiPlatformGuestDailyCalls: 3,
  aiGuestPerIpPerHour: 30,
  aiUserKeyPerHour: 120,
  attachmentDailyFiles: 20,
  attachmentDailyBytes: 100 * 1024 * 1024,
};

test("连续失败 5 次后登录被锁，并给出 15 分钟剩余时间", () => {
  const decision = evaluateLoginLock({
    consecutiveFailures: 5,
    blockedUntil: null,
    config,
  });
  assert.equal(decision.allowed, false);
  if (!decision.allowed) {
    assert.equal(decision.code, "LOGIN_LOCKED");
    assert.equal(decision.retryAfterSeconds, 900);
  }
});

test("4 次失败仍可尝试（第 5 次失败才锁）", () => {
  assert.equal(
    evaluateLoginLock({ consecutiveFailures: 4, blockedUntil: null, config })
      .allowed,
    true,
  );
});

test("锁定未到期时直接拒绝，并返回剩余秒数", () => {
  const now = new Date("2026-11-28T10:00:00.000Z");
  const blockedUntil = new Date("2026-11-28T10:10:00.000Z").toISOString();
  const decision = evaluateLoginLock({
    consecutiveFailures: 0,
    blockedUntil,
    now,
    config,
  });
  assert.equal(decision.allowed, false);
  if (!decision.allowed) assert.equal(decision.retryAfterSeconds, 600);
});

test("锁定已过期时放行（blockedUntil 不再生效）", () => {
  const now = new Date("2026-11-28T10:20:00.000Z");
  const blockedUntil = new Date("2026-11-28T10:10:00.000Z").toISOString();
  assert.equal(
    evaluateLoginLock({ consecutiveFailures: 0, blockedUntil, now, config })
      .allowed,
    true,
  );
});

test("IP 每小时登录尝试达到上限后拒绝", () => {
  const decision = evaluateHourlyAttempts({
    attempts: 30,
    limit: 30,
    code: "LOGIN_IP_RATE_LIMITED",
    message: "登录尝试次数过多，请稍后再试。",
  });
  assert.equal(decision.allowed, false);
  if (!decision.allowed) assert.equal(decision.retryAfterSeconds, 3600);
  assert.equal(
    evaluateHourlyAttempts({
      attempts: 29,
      limit: 30,
      code: "LOGIN_IP_RATE_LIMITED",
      message: "x",
    }).allowed,
    true,
  );
});

test("secondsUntil 对非法时间返回 0，避免误锁", () => {
  assert.equal(secondsUntil("not-a-date"), 0);
});
