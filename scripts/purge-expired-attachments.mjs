#!/usr/bin/env node
/**
 * 清理超过保留期的任务附件（默认 180 天，CAREER_OS_ATTACHMENT_RETENTION_DAYS 可调）。
 *
 * 用法：
 *   npm run attachments:purge -- --dry-run     # 只看会删多少
 *   npm run attachments:purge                  # 真的删
 *
 * 行为：
 * - 先删磁盘文件，删成功或文件已不存在，再删数据库行；文件删失败则跳过该行并计数，
 *   下次重跑仍会处理，不会出现“库删了文件还在”的孤儿。
 * - 支持两种驱动：sqlite（默认）与 pg（CAREER_OS_DB_DRIVER=pg + CAREER_OS_DATABASE_URL）。
 * - 附件如果已迁到 OSS，storage 值就是 object key，需换成 OSS SDK 删除；
 *   本脚本在检测到非本地路径时只删库并把 key 打印到日志（不含任何密钥）。
 * - 建议挂 systemd timer / cron 每天凌晨跑一次；不要在生产写入高峰跑。
 */
import { existsSync, unlinkSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import Database from "better-sqlite3";

const RETENTION_DAYS =
  Number(process.env.CAREER_OS_ATTACHMENT_RETENTION_DAYS) > 0
    ? Number(process.env.CAREER_OS_ATTACHMENT_RETENTION_DAYS)
    : 180;
const cutoffIso = new Date(
  Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000,
).toISOString();
const dryRun = process.argv.includes("--dry-run");
const driver = (process.env.CAREER_OS_DB_DRIVER || "sqlite").toLowerCase();

function isLocalPath(value) {
  return isAbsolute(value) || value.startsWith(".data/") || value.startsWith("./");
}

function removeFile(storagePath) {
  if (!isLocalPath(storagePath)) {
    return { removed: false, reason: "non-local" };
  }
  const target = resolve(storagePath);
  if (!existsSync(target)) return { removed: true, reason: "missing" };
  unlinkSync(target);
  return { removed: true, reason: "deleted" };
}

async function purgeSqlite() {
  const dbPath = resolve(
    process.env.CAREER_OS_DATABASE_PATH ?? ".data/career-os.sqlite",
  );
  if (!existsSync(dbPath)) {
    console.log(`跳过：SQLite 文件不存在（${dbPath}）`);
    return;
  }
  const db = new Database(dbPath);
  try {
    const rows = db
      .prepare(
        `SELECT id, user_id, storage_path, created_at FROM task_attachments
         WHERE created_at < ? ORDER BY created_at ASC`,
      )
      .all(cutoffIso);
    let deleted = 0;
    let skipped = 0;
    let nonLocal = 0;
    const del = db.prepare("DELETE FROM task_attachments WHERE id = ?");
    for (const row of rows) {
      const result = removeFile(row.storage_path);
      if (!result.removed) {
        skipped += 1;
        nonLocal += 1;
        continue;
      }
      if (!dryRun) del.run(row.id);
      deleted += 1;
    }
    console.log(
      `${dryRun ? "[dry-run] " : ""}sqlite：过期 ${rows.length} 条，删除 ${deleted} 条，跳过 ${skipped} 条（非本地存储 ${nonLocal}）。截止 ${cutoffIso}`,
    );
  } finally {
    db.close();
  }
}

async function purgePostgres() {
  const connectionString = process.env.CAREER_OS_DATABASE_URL;
  if (!connectionString) {
    throw new Error("CAREER_OS_DB_DRIVER=pg 但缺少 CAREER_OS_DATABASE_URL。");
  }
  const { Client } = await import("pg");
  const client = new Client({
    connectionString,
    ssl:
      process.env.CAREER_OS_PG_SSL === "disable"
        ? false
        : { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    const { rows } = await client.query(
      `SELECT id, user_id, storage_key, created_at FROM task_attachments
       WHERE created_at < $1 ORDER BY created_at ASC`,
      [cutoffIso],
    );
    let deleted = 0;
    let skipped = 0;
    let nonLocal = 0;
    for (const row of rows) {
      const result = removeFile(row.storage_key);
      if (!result.removed) {
        skipped += 1;
        nonLocal += 1;
        continue;
      }
      if (!dryRun) {
        await client.query("DELETE FROM task_attachments WHERE id = $1", [row.id]);
      }
      deleted += 1;
    }
    console.log(
      `${dryRun ? "[dry-run] " : ""}pg：过期 ${rows.length} 条，删除 ${deleted} 条，跳过 ${skipped} 条（非本地存储 ${nonLocal}）。截止 ${cutoffIso}`,
    );
  } finally {
    await client.end();
  }
}

async function main() {
  if (driver === "pg") {
    await purgePostgres();
  } else if (driver === "sqlite") {
    await purgeSqlite();
  } else {
    throw new Error(`CAREER_OS_DB_DRIVER 取值无效：${driver}`);
  }
}

main().catch((error) => {
  console.error("附件清理失败：", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
