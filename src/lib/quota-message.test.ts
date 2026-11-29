import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type QuotaModule = typeof import("@/lib/quota-message");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { getQuotaResetInfo, buildDailyQuotaMessage } = (await jiti.import(
  "@/lib/quota-message.ts",
)) as QuotaModule;

test("重置时间固定在下一个北京时间 0 点", () => {
  // 2026-11-29T08:00Z = 北京 16:00 → 次日 0 点 = 2026-11-29T16:00Z
  const info = getQuotaResetInfo(new Date("2026-11-29T08:00:00.000Z"));
  assert.equal(info.resetAt, "2026-11-29T16:00:00.000Z");
  assert.equal(info.resetLabel, "11-30 00:00");
  assert.equal(info.hoursUntilReset, 8);
});

test("北京时间凌晨也正确指向次日 0 点", () => {
  // 北京 11-30 00:30 = 2026-11-29T16:30Z → 下次重置 12-01 00:00
  const info = getQuotaResetInfo(new Date("2026-11-29T16:30:00.000Z"));
  assert.equal(info.resetLabel, "12-01 00:00");
  assert.equal(info.hoursUntilReset, 24);
});

test("次数超额文案带额度数字与重置时间", () => {
  const message = buildDailyQuotaMessage({
    kind: "calls",
    limit: 50,
    now: new Date("2026-11-29T08:00:00.000Z"),
  });
  assert.match(message, /每天 50 次/);
  assert.match(message, /11-30 00:00/);
  assert.match(message, /约 8 小时后/);
});

test("Token 超额文案把 token 折成万并带上限", () => {
  const message = buildDailyQuotaMessage({
    kind: "tokens",
    limit: 500_000,
    now: new Date("2026-11-29T08:00:00.000Z"),
  });
  assert.match(message, /50 万 token/);
  assert.match(message, /11-30 00:00/);
});
