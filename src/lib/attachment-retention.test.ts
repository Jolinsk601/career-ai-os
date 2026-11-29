import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type RetentionModule = typeof import("@/lib/attachment-retention");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { getAttachmentRetentionDays, retentionCutoffIso, isAttachmentExpired } =
  (await jiti.import("@/lib/attachment-retention.ts")) as RetentionModule;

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
