import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Pool } from "pg";

/**
 * PostgreSQL 连接与建表。
 *
 * 只从环境变量取连接串，不接受默认值：缺配置时启动即报错，
 * 避免悄悄连到错误实例。连接串里的口令由部署环境注入（KMS/环境变量）。
 */
export interface PgQueryExecutor {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[]; rowCount: number | null }>;
}

let pool: Pool | null = null;

export function getPostgresPool(): Pool {
  if (pool) return pool;
  const connectionString = process.env.CAREER_OS_DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      "缺少 CAREER_OS_DATABASE_URL，无法连接 PostgreSQL。",
    );
  }
  pool = new Pool({
    connectionString,
    max: Number(process.env.CAREER_OS_PG_POOL_MAX ?? 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    // 阿里云 RDS 默认要求 SSL；本地/内网可关。
    ssl:
      process.env.CAREER_OS_PG_SSL === "disable"
        ? false
        : { rejectUnauthorized: false },
  });
  return pool;
}

export function createPoolExecutor(): PgQueryExecutor {
  const poolInstance = getPostgresPool();
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      const result = await poolInstance.query(sql, params);
      return { rows: result.rows as T[], rowCount: result.rowCount };
    },
  };
}

/** 读取并执行 schema（幂等，可重复用于新库初始化）。 */
export async function ensurePostgresSchema(
  executor: PgQueryExecutor,
): Promise<void> {
  const schemaPath = join(process.cwd(), "src", "data", "sql", "postgres-schema.sql");
  const sql = readFileSync(schemaPath, "utf8");
  await executor.query(sql);
}

/** 测试/脚本用：注入自定义执行器（例如 PGlite）。 */
export function setPostgresPoolForTesting(next: Pool | null): void {
  pool = next;
}
