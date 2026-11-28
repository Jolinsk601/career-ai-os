import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createJiti } from "jiti";

type PgRepositoryModule = typeof import("@/data/pg-user-data-repository");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { PgUserDataRepository } = (await jiti.import(
  "@/data/pg-user-data-repository.ts",
)) as PgRepositoryModule;
// 直接读 schema 文件：postgres-database.ts 带 server-only，只允许在 Next 运行时导入。
const schemaSql = readFileSync(
  join(process.cwd(), "src", "data", "sql", "postgres-schema.sql"),
  "utf8",
);

/**
 * 用 PGlite（PostgreSQL 16 编译到 wasm）验证阿里云 PG 的 SQL：
 * 建表、workspace 版本号条件更新、附件配额、限流、用户 Key、AI 设置。
 * 这不能替代真机联调，但能保证 SQL 与类型在真实 PG 方言下成立。
 */
async function createRepository() {
  const db = new PGlite();
  await db.exec(schemaSql);
  const repository = new PgUserDataRepository({
    async query(sql, params = []) {
      const result = await db.query(sql, params);
      return { rows: result.rows as never[], rowCount: result.affectedRows ?? null };
    },
  });
  return { db, repository };
}

const workspace = (status: string) =>
  ({
    userProfile: {
      id: "profile-1",
      careerState: "career-growth",
      status: "analyzed",
      headline: "运营转 AI 产品经理",
      summary: "3 年运营经验",
      strengths: ["需求分析"],
      weaknesses: ["LLM 应用"],
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    },
    selectedCareerGoal: {
      goalId: "goal-1",
      profileId: "profile-1",
      roleName: "AI产品经理",
      roleCategory: "自定义成长目标",
      description: "",
      matchScore: 0,
      matchReasons: [],
      requiredAbilities: [],
      userCurrentAdvantages: [],
      userGapPreview: [],
      selected: true,
      createdAt: "2026-11-01T00:00:00.000Z",
    },
    growthRoadmap: { goalId: "goal-1", roadmapStatus: status, currentStage: "stage-1" },
    dailyTasks: [],
    abilityProgress: [],
    taskHistory: [],
    careerAssets: [],
  }) as never;

test("schema 能在 PostgreSQL 方言下建表（含 JSONB 索引）", async () => {
  const { db } = await createRepository();
  const tables = await db.query<{ table_name: string }>(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
  );
  const names = tables.rows.map((row) => row.table_name);
  for (const table of [
    "users",
    "career_workspaces",
    "career_profiles",
    "task_attachments",
    "user_provider_keys",
    "user_ai_settings",
    "rate_limit_events",
    "rate_limit_blocks",
  ]) {
    assert.ok(names.includes(table), table);
  }
  const indexes = await db.query<{ indexname: string }>(
    "SELECT indexname FROM pg_indexes WHERE schemaname = 'public'",
  );
  assert.ok(
    indexes.rows.some((row) => row.indexname === "idx_workspaces_roadmap_status"),
  );
});

test("workspace 版本号条件更新：旧版本 409，新版本递增", async () => {
  const { repository } = await createRepository();
  const user = await repository.createUser("pg-user@example.com", "hash");

  const first = await repository.saveWorkspace(user.id, workspace("planning"), 0);
  assert.deepEqual(first, { status: "saved", revision: 1 });

  const conflict = await repository.saveWorkspace(user.id, workspace("planning"), 0);
  assert.deepEqual(conflict, { status: "conflict", revision: 1 });

  const second = await repository.saveWorkspace(user.id, workspace("executing"), 1);
  assert.deepEqual(second, { status: "saved", revision: 2 });

  const record = await repository.loadWorkspaceRecord(user.id);
  assert.equal(record?.revision, 2);
  assert.equal(
    (record?.workspace as { growthRoadmap?: { roadmapStatus?: string } })
      .growthRoadmap?.roadmapStatus,
    "executing",
  );
});

test("BUG-BE-01：另一个账号的 profile.id 不会撞主键（PG 主键是 user_id）", async () => {
  const { repository } = await createRepository();
  const userA = await repository.createUser("a@example.com", "hash");
  const userB = await repository.createUser("b@example.com", "hash");

  await repository.saveWorkspace(userA.id, workspace("planning"), 0);
  // 同一份快照（同一个 profile.id）保存到另一个账号，SQLite 时代这里会 500。
  const result = await repository.saveWorkspace(userB.id, workspace("planning"), 0);
  assert.equal(result.status, "saved");
});

test("附件配额统计只算当天之后", async () => {
  const { repository } = await createRepository();
  const user = await repository.createUser("att@example.com", "hash");
  const base = {
    userId: user.id,
    fileName: "a.png",
    mimeType: "image/png",
    sizeBytes: 1024,
    storagePath: "/tmp/none.png",
    extractedText: "",
    parseStatus: "empty" as const,
  };
  await repository.insertTaskAttachment({
    ...base,
    id: "att-1",
    createdAt: "2026-11-27T15:00:00.000Z",
  });
  await repository.insertTaskAttachment({
    ...base,
    id: "att-2",
    createdAt: "2026-11-28T15:00:00.000Z",
  });
  const usage = await repository.summarizeTaskAttachmentsSince(
    user.id,
    "2026-11-28T16:00:00.000Z",
  );
  assert.deepEqual(usage, { count: 0, bytes: 0 });
  const all = await repository.summarizeTaskAttachmentsSince(
    user.id,
    "2026-11-01T00:00:00.000Z",
  );
  assert.deepEqual(all, { count: 2, bytes: 2048 });
});

test("限流事件：连续失败计数遇到成功即停止，锁定可读写", async () => {
  const { repository } = await createRepository();
  const now = new Date("2026-11-28T10:00:00.000Z");
  const record = (outcome: "failure" | "success" | "attempt", second: number) =>
    repository.recordRateLimitEvent({
      id: `rl-${outcome}-${second}`,
      bucket: "login:account",
      subject: "acct:1.2.3.4",
      outcome,
      weight: 1,
      createdAt: new Date(now.getTime() + second * 1000).toISOString(),
    });
  await record("failure", 0);
  await record("failure", 1);
  await record("failure", 2);
  assert.equal(
    await repository.countConsecutiveRateLimitFailures(
      "login:account",
      "acct:1.2.3.4",
      "2026-11-28T09:00:00.000Z",
    ),
    3,
  );
  await record("success", 3);
  assert.equal(
    await repository.countConsecutiveRateLimitFailures(
      "login:account",
      "acct:1.2.3.4",
      "2026-11-28T09:00:00.000Z",
    ),
    0,
  );

  await repository.setRateLimitBlock(
    "login:acct:1.2.3.4",
    "2026-11-28T10:15:00.000Z",
    now.toISOString(),
  );
  assert.equal(
    await repository.getRateLimitBlock(
      "login:acct:1.2.3.4",
      "2026-11-28T10:05:00.000Z",
    ),
    "2026-11-28T10:15:00.000Z",
  );
  assert.equal(
    await repository.getRateLimitBlock(
      "login:acct:1.2.3.4",
      "2026-11-28T10:20:00.000Z",
    ),
    null,
  );
});

test("用户 Key 与模型选择：覆盖保存、删除后可查", async () => {
  const { repository } = await createRepository();
  const user = await repository.createUser("key@example.com", "hash");
  await repository.upsertProviderKey({
    userId: user.id,
    providerId: "openai",
    encryptedKey: "v1:a:b:c",
    keyLast4: "abcd",
  });
  await repository.upsertProviderKey({
    userId: user.id,
    providerId: "openai",
    encryptedKey: "v1:d:e:f",
    keyLast4: "wxyz",
  });
  const keys = await repository.listProviderKeys(user.id);
  assert.deepEqual(
    keys.map((key) => [key.providerId, key.keyLast4]),
    [["openai", "wxyz"]],
  );
  assert.equal(
    (await repository.getProviderKey(user.id, "openai"))?.encryptedKey,
    "v1:d:e:f",
  );
  await repository.deleteProviderKey(user.id, "openai");
  assert.equal(await repository.getProviderKey(user.id, "openai"), null);

  await repository.saveAiSettings(user.id, "gemini", "gemini-2.5-flash");
  assert.deepEqual(await repository.loadAiSettings(user.id), {
    providerId: "gemini",
    model: "gemini-2.5-flash",
  });
});

test("schema 文件与 SQLite 的表集合一致（防止迁移漏表）", async () => {
  const schema = readFileSync(
    join(process.cwd(), "src", "data", "sql", "postgres-schema.sql"),
    "utf8",
  );
  const tables = [...schema.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map(
    (match) => match[1],
  );
  const sqliteSource = readFileSync(
    join(process.cwd(), "src", "data", "sqlite-user-data-repository.ts"),
    "utf8",
  );
  for (const table of tables) {
    assert.ok(sqliteSource.includes(`CREATE TABLE IF NOT EXISTS ${table}`), table);
  }
});
