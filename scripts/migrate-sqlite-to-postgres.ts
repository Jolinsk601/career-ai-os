#!/usr/bin/env node
/**
 * SQLite → PostgreSQL 一次性数据迁移脚本（阿里云 RDS PG 16）。
 *
 * 用法：
 *   CAREER_OS_SQLITE_SOURCE=/path/career-os.sqlite \
 *   CAREER_OS_DATABASE_URL=postgres://user:***@host:5432/career_os \
 *   npx tsx scripts/migrate-sqlite-to-postgres.ts [--dry-run]
 *
 * 原则：
 * - 全程只打印各表迁移条数，不打印任何口令、邮箱、简历正文、API Key。
 * - 主键/外键保持原值，用户不需要重新注册或重新登录（auth_sessions 也迁移）。
 * - 幂等：重复执行不会产生重复行（ON CONFLICT DO NOTHING）。
 * - 先跑 --dry-run 看条数，再正式执行；执行前请停写或置维护页。
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import Database from "better-sqlite3";
import { Pool } from "pg";

interface TablePlan {
  table: string;
  columns: string[];
  /** SQLite 的 JSON 文本列在 PG 里是 jsonb，需要 ::jsonb 转换。 */
  jsonColumns?: string[];
  /** SQLite 与 PG 列名不一致的映射。 */
  rename?: Record<string, string>;
  orderBy?: string;
}

const PLANS: TablePlan[] = [
  {
    table: "users",
    columns: ["id", "email", "password_hash", "created_at", "updated_at"],
  },
  {
    table: "auth_sessions",
    columns: ["token_hash", "user_id", "expires_at", "created_at"],
  },
  {
    table: "career_workspaces",
    columns: ["user_id", "snapshot_json", "revision", "updated_at"],
    jsonColumns: ["snapshot_json"],
  },
  {
    table: "career_profiles",
    columns: [
      "id",
      "user_id",
      "target_role",
      "career_stage",
      "profile_summary",
      "strengths_json",
      "weaknesses_json",
      "created_at",
      "updated_at",
    ],
    jsonColumns: ["strengths_json", "weaknesses_json"],
  },
  {
    table: "resume_records",
    columns: [
      "id",
      "user_id",
      "file_name",
      "file_url",
      "raw_text",
      "experience_facts_json",
      "created_at",
    ],
    rename: { file_url: "file_key" },
    jsonColumns: ["experience_facts_json"],
  },
  {
    table: "competency_assessments",
    columns: [
      "id",
      "user_id",
      "competency_name",
      "assessment_status",
      "level",
      "confidence",
      "reasoning",
      "evidence_json",
      "created_at",
    ],
    jsonColumns: ["evidence_json"],
  },
  {
    table: "growth_records",
    columns: ["id", "user_id", "record_type", "content_json", "created_at"],
    jsonColumns: ["content_json"],
  },
  {
    table: "user_memories",
    columns: [
      "id",
      "user_id",
      "memory_type",
      "content_json",
      "importance",
      "created_at",
    ],
    jsonColumns: ["content_json"],
  },
  {
    table: "ai_usage_records",
    columns: [
      "id",
      "user_id",
      "feature",
      "status",
      "input_tokens",
      "output_tokens",
      "total_tokens",
      "created_at",
    ],
  },
  {
    table: "task_attachments",
    columns: [
      "id",
      "user_id",
      "file_name",
      "mime_type",
      "size_bytes",
      "storage_path",
      "extracted_text",
      "parse_status",
      "created_at",
    ],
    rename: { storage_path: "storage_key" },
  },
  {
    table: "user_provider_keys",
    columns: [
      "user_id",
      "provider_id",
      "encrypted_key",
      "key_last4",
      "created_at",
      "updated_at",
    ],
  },
  {
    table: "user_ai_settings",
    columns: ["user_id", "provider_id", "model", "updated_at"],
  },
  {
    table: "rate_limit_events",
    columns: ["id", "bucket", "subject", "outcome", "weight", "created_at"],
  },
  {
    table: "rate_limit_blocks",
    columns: ["key", "blocked_until", "created_at"],
  },
];

const BATCH_SIZE = 200;

function tableExists(sqlite: Database.Database, table: string): boolean {
  const row = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?")
    .get(table) as { name?: string } | undefined;
  return Boolean(row?.name);
}

async function migrateTable(
  sqlite: Database.Database,
  pool: Pool,
  plan: TablePlan,
  dryRun: boolean,
): Promise<{ read: number; written: number }> {
  if (!tableExists(sqlite, plan.table)) return { read: 0, written: 0 };
  const rows = sqlite
    .prepare(`SELECT * FROM ${plan.table} ORDER BY rowid`)
    .all() as Array<Record<string, unknown>>;
  if (dryRun || rows.length === 0) return { read: rows.length, written: 0 };

  const targetColumns = plan.columns.map(
    (column) => plan.rename?.[column] ?? column,
  );
  const placeholders = plan.columns.map((column, index) => {
    const isJson = plan.jsonColumns?.includes(column);
    return `$${index + 1}${isJson ? "::jsonb" : ""}`;
  });
  const sql = `INSERT INTO ${plan.table} (${targetColumns.join(", ")})
    VALUES (${placeholders.join(", ")})
    ON CONFLICT DO NOTHING`;

  let written = 0;
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const batch = rows.slice(start, start + BATCH_SIZE);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const row of batch) {
        const values = plan.columns.map((column) =>
          plan.jsonColumns?.includes(column)
            ? typeof row[column] === "string"
              ? row[column]
              : JSON.stringify(row[column] ?? null)
            : (row[column] ?? null),
        );
        const result = await client.query(sql, values);
        written += result.rowCount ?? 0;
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  return { read: rows.length, written };
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");
  const sqlitePath = resolve(
    process.env.CAREER_OS_SQLITE_SOURCE ?? ".data/career-os.sqlite",
  );
  const connectionString = process.env.CAREER_OS_DATABASE_URL;
  if (!connectionString) {
    throw new Error("缺少 CAREER_OS_DATABASE_URL。");
  }

  const sqlite = new Database(sqlitePath, { readonly: true, fileMustExist: true });
  const pool = new Pool({
    connectionString,
    ssl:
      process.env.CAREER_OS_PG_SSL === "disable"
        ? false
        : { rejectUnauthorized: false },
  });

  try {
    const schema = readFileSync(
      join(process.cwd(), "src", "data", "sql", "postgres-schema.sql"),
      "utf8",
    );
    if (!dryRun) await pool.query(schema);

    const summary: Array<{ table: string; read: number; written: number }> = [];
    for (const plan of PLANS) {
      const result = await migrateTable(sqlite, pool, plan, dryRun);
      summary.push({ table: plan.table, ...result });
    }

    console.log(dryRun ? "== 预演（未写入）==" : "== 迁移完成 ==");
    for (const item of summary) {
      console.log(
        `${item.table.padEnd(24)} 读取 ${String(item.read).padStart(6)}  写入 ${String(item.written).padStart(6)}`,
      );
    }
    console.log(
      "提醒：附件文件本体仍在本地磁盘/对象存储，需另行按 storage_key 上传到 OSS。",
    );
  } finally {
    sqlite.close();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    "迁移失败：",
    error instanceof Error ? error.message : "未知错误",
  );
  process.exitCode = 1;
});
