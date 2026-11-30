import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type RetentionModule = typeof import("@/lib/attachment-retention");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const {
  getAttachmentRetentionDays,
  retentionCutoffIso,
  isAttachmentExpired,
  getAttachmentExpiry,
  ATTACHMENT_EXPIRY_WARNING_DAYS,
} = (await jiti.import("@/lib/attachment-retention.ts")) as RetentionModule;

const now = new Date("2026-11-29T00:00:00.000Z");

test("默认保留 180 天，可用环境变量覆盖", () => {
  assert.equal(getAttachmentRetentionDays({}), 180);
  assert.equal(
    getAttachmentRetentionDays({ CAREER_OS_ATTACHMENT_RETENTION_DAYS: "30" }),
    30,
  );
  // 非法值回落到默认，避免误把保留期设成 0 导致全量删除
  assert.equal(
    getAttachmentRetentionDays({ CAREER_OS_ATTACHMENT_RETENTION_DAYS: "0" }),
    180,
  );
  assert.equal(
    getAttachmentRetentionDays({ CAREER_OS_ATTACHMENT_RETENTION_DAYS: "abc" }),
    180,
  );
});

test("截止时间正好是 now 往前 180 天", () => {
  assert.equal(
    retentionCutoffIso(now, 180),
    "2026-06-02T00:00:00.000Z",
  );
});

test("超过保留期才算过期；刚好 180 天前的不算", () => {
  assert.equal(isAttachmentExpired("2026-06-01T23:59:59.000Z", now), true);
  assert.equal(isAttachmentExpired("2026-06-02T00:00:00.000Z", now), false);
  assert.equal(isAttachmentExpired("2026-11-28T00:00:00.000Z", now), false);
});

test("非法时间当作未过期（宁可保留也不误删）", () => {
  assert.equal(isAttachmentExpired("not-a-date", now), false);
});


test("到期时间 = 创建时间 + 保留天数", () => {
  const info = getAttachmentExpiry("2026-06-01T00:00:00.000Z", now, 180);
  assert.equal(info.expiresAt, "2026-11-28T00:00:00.000Z");
  assert.equal(info.status, "expired");
  assert.match(info.message ?? "", /已到期/);
});

test("剩余 ≤7 天标记 expiring_soon 并给出可直接展示的文案", () => {
  assert.equal(ATTACHMENT_EXPIRY_WARNING_DAYS, 7);
  // now = 2026-11-29，保留 6 天、创建于 11-26 → 到期 12-02，剩 3 天
  const threeDays = getAttachmentExpiry("2026-11-26T00:00:00.000Z", now, 6);
  assert.equal(threeDays.daysUntilExpiry, 3);
  assert.equal(threeDays.status, "expiring_soon");
  assert.match(threeDays.message ?? "", /3 天后到期/);

  // 恰好 7 天也算“即将到期”（边界值）
  const sevenDays = getAttachmentExpiry("2026-11-23T00:00:00.000Z", now, 13); // 到期 12-06
  assert.equal(sevenDays.daysUntilExpiry, 7);
  assert.equal(sevenDays.status, "expiring_soon");
});

test("剩余 >7 天为 active 且无提示文案", () => {
  const info = getAttachmentExpiry("2026-11-20T00:00:00.000Z", now, 30); // 到期 12-20
  assert.equal(info.status, "active");
  assert.equal(info.message, null);
  assert.ok(info.daysUntilExpiry > ATTACHMENT_EXPIRY_WARNING_DAYS);
});

test("非法创建时间按“现在”计算，不会误判到期", () => {
  const info = getAttachmentExpiry("not-a-date", now, 180);
  assert.equal(info.status, "active");
  assert.equal(info.daysUntilExpiry, 180);
});
