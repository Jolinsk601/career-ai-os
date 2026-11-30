import "server-only";

import { resolveDbDriver } from "@/lib/db-driver";

import { createPoolExecutor } from "./postgres-database";
import { PgUserDataRepository } from "./pg-user-data-repository";
import { SqliteUserDataRepository } from "./sqlite-user-data-repository";
import type { UserDataRepository } from "./user-data-repository";

/**
 * 唯一的仓储入口：按 CAREER_OS_DB_DRIVER 选择实现。
 *
 * - sqlite（默认）：本地开发、现有测试、单机内测。
 * - pg：阿里云 RDS PostgreSQL 16。构造时只建连接池，首次查询才真正连库。
 *
 * 所有方法都是 async，调用方必须 await；这也是切库改造的核心变化。
 */
let instance: UserDataRepository | null = null;

function getRepository(): UserDataRepository {
  if (!instance) {
    instance =
      resolveDbDriver() === "pg"
        ? new PgUserDataRepository(createPoolExecutor())
        : new SqliteUserDataRepository();
  }
  return instance;
}

/**
 * 懒加载代理：首次真正调用方法时才打开数据库。
 *
 * 原因：Next 在构建阶段会为收集页面数据而 import 路由模块。若在这里就打开 SQLite，
 * 构建进程会和本地 dev / 生产实例争抢同一个库文件，出现过 SQLITE_BUSY 导致构建失败。
 * 改为首次查询才初始化，构建阶段不再触碰数据库。
 */
export const userDataRepository: UserDataRepository = new Proxy(
  {} as UserDataRepository,
  {
    get(_target, property, receiver) {
      const repository = getRepository();
      const value = Reflect.get(repository, property, receiver);
      return typeof value === "function" ? value.bind(repository) : value;
    },
  },
);
