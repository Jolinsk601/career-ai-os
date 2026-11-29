import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type DriverModule = typeof import("@/lib/db-driver");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { resolveDbDriver } = (await jiti.import(
  "@/lib/db-driver.ts",
)) as DriverModule;

test("默认使用 sqlite（不配置也不破坏现有测试）", () => {
  assert.equal(resolveDbDriver({}), "sqlite");
  assert.equal(resolveDbDriver({ CAREER_OS_DB_DRIVER: "" }), "sqlite");
  assert.equal(resolveDbDriver({ CAREER_OS_DB_DRIVER: "sqlite" }), "sqlite");
});

test("pg / postgres / postgresql 都识别为 pg（大小写不敏感）", () => {
  assert.equal(resolveDbDriver({ CAREER_OS_DB_DRIVER: "pg" }), "pg");
  assert.equal(resolveDbDriver({ CAREER_OS_DB_DRIVER: "PG" }), "pg");
  assert.equal(resolveDbDriver({ CAREER_OS_DB_DRIVER: "postgres" }), "pg");
  assert.equal(resolveDbDriver({ CAREER_OS_DB_DRIVER: "postgresql" }), "pg");
});

test("未知驱动直接报错，不静默回退到 sqlite", () => {
  assert.throws(
    () => resolveDbDriver({ CAREER_OS_DB_DRIVER: "mysql" }),
    /CAREER_OS_DB_DRIVER 取值无效/,
  );
});
