/**
 * 配额时间窗口。中国市场统一用北京时间（UTC+8，无夏令时），
 * 用固定偏移而不是 Intl，避免运行时/容器时区差异导致“今天”不一致。
 */
const CHINA_OFFSET_MS = 8 * 60 * 60 * 1000;

/** 返回北京时间“今天 00:00”的 UTC ISO 字符串。 */
export function startOfDayInChina(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + CHINA_OFFSET_MS);
  const startUtcMs =
    Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate(),
    ) - CHINA_OFFSET_MS;
  return new Date(startUtcMs).toISOString();
}

/** 返回从 now 往前推 windowMs 的 ISO 时间，用于滑动窗口限流。 */
export function isoBefore(now: Date, windowMs: number): string {
  return new Date(now.getTime() - windowMs).toISOString();
}
