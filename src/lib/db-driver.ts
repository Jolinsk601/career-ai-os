/**
 * 数据库驱动开关。
 *
 * 默认 sqlite（本地开发与现有测试零依赖）；生产迁移后设 CAREER_OS_DB_DRIVER=pg。
 * 未知取值直接报错，不做“猜一个”的降级——宁可启动失败也不要连错库。
 */
export type DbDriver = "sqlite" | "pg";

export function resolveDbDriver(
  env: Record<string, string | undefined> = process.env,
): DbDriver {
  const raw = env.CAREER_OS_DB_DRIVER?.trim().toLocaleLowerCase();
  if (!raw || raw === "sqlite") return "sqlite";
  if (raw === "pg" || raw === "postgres" || raw === "postgresql") return "pg";
  throw new Error(
    `CAREER_OS_DB_DRIVER 取值无效：${raw}（只支持 sqlite 或 pg）。`,
  );
}
