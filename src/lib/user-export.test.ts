import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type ExportModule = typeof import("@/lib/user-export");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { buildUserExport, USER_EXPORT_VERSION } = (await jiti.import(
  "@/lib/user-export.ts",
)) as ExportModule;

const user = {
  id: "u1",
  email: "a@example.com",
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
};

const workspace = {
  userProfile: { id: "profile-1", summary: "运营转产品" },
  selectedCareerGoal: { goalId: "g1", roleName: "AI产品经理" },
  careerGoalAnalysis: { summary: "分析" },
  resumeProfileDraft: { textContent: "简历正文" },
  careerProfileCalibration: { abilityAssessments: [] },
  careerGapAnalysis: { abilityGaps: [] },
  growthRoadmap: { goalId: "g1", roadmapStatus: "executing" },
  dailyTasks: [{ taskId: "t1" }],
  taskHistory: [{ taskId: "t1", action: "completed" }],
  growthRecord: { entries: [] },
  careerAssets: [{ assetId: "a1" }],
  completedCapabilities: [{ competencyId: "c1" }],
  targetRoleProfiles: [{ id: "jd1" }],
  careerCoachConversation: { messages: [] },
  // 故意塞进来的内部字段：绝不能被导出
  providerKeys: [{ providerId: "openai", apiKey: "sk-should-not-leak" }],
  passwordHash: "scrypt:salt:hash",
} as never;

const attachments = [
  {
    id: "att-1",
    userId: "u1",
    fileName: "产出.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    sizeBytes: 1234,
    storagePath: "/tmp/att-1.docx",
    extractedText: "正文",
    parseStatus: "parsed" as const,
    createdAt: "2026-11-20T00:00:00.000Z",
  },
  {
    id: "att-old",
    userId: "u1",
    fileName: "old.png",
    mimeType: "image/png",
    sizeBytes: 100,
    storagePath: "/tmp/old.png",
    extractedText: "",
    parseStatus: "empty" as const,
    createdAt: "2025-01-01T00:00:00.000Z",
  },
];

test("导出包含画像/目标/路线/任务/证据与附件清单", () => {
  const payload = buildUserExport({
    user,
    workspace,
    attachments,
    now: new Date("2026-11-29T00:00:00.000Z"),
  });
  assert.equal(payload.exportVersion, USER_EXPORT_VERSION);
  assert.equal(payload.account.email, "a@example.com");
  assert.deepEqual(payload.profile, { id: "profile-1", summary: "运营转产品" });
  assert.deepEqual(payload.dailyTasks, [{ taskId: "t1" }]);
  assert.equal(payload.attachments.length, 2);
  assert.equal(payload.attachments[0].downloadUrl, "/api/daily-tasks/attachments/att-1");
  // 超过 180 天的附件标记为过期（下载会 410）
  assert.equal(payload.attachments[1].expired, true);
  assert.equal(payload.attachments[1].expiryStatus, "expired");
  // 未到期附件带到期时间与剩余天数
  assert.equal(payload.attachments[0].expiryStatus, "active");
  assert.ok(payload.attachments[0].expiresAt > payload.attachments[0].createdAt);
  assert.ok(payload.attachments[0].daysUntilExpiry > 7);
  assert.equal(payload.retention.attachmentRetentionDays, 180);
});

test("导出不含密码哈希、API Key（明文/密文/后 4 位）", () => {
  const payload = buildUserExport({
    user,
    workspace,
    attachments,
    now: new Date("2026-11-29T00:00:00.000Z"),
  });
  // excludedFields 本身会列出这些名字，扫描时先排除该字段
  const { excludedFields: _excluded, ...rest } = payload;
  void _excluded;
  const json = JSON.stringify(rest);
  for (const forbidden of [
    "passwordHash",
    "scrypt:",
    "sk-should-not-leak",
    "providerKeys",
    "apiKey",
    "authSessions",
  ]) {
    assert.equal(json.includes(forbidden), false, forbidden);
  }
  assert.ok(payload.excludedFields.includes("passwordHash"));
  assert.ok(payload.excludedFields.includes("providerApiKeys"));
});

test("空工作区也能导出（不报错、数组为空）", () => {
  const payload = buildUserExport({
    user,
    workspace: null,
    attachments: [],
    now: new Date("2026-11-29T00:00:00.000Z"),
  });
  assert.equal(payload.profile, null);
  assert.deepEqual(payload.dailyTasks, []);
  assert.deepEqual(payload.attachments, []);
});
